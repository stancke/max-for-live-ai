#include "PluginProcessor.h"
#include "PluginEditor.h"

ScoreProcessor::ScoreProcessor() : AudioProcessor(BusesProperties().withOutput("Output", juce::AudioChannelSet::stereo(), true))
{
    tempDir = juce::File::getSpecialLocation(juce::File::tempDirectory).getNonexistentChildFile("MuseScore-MIDI-", "", false);
    tempDir.createDirectory();
    midiFile = tempDir.getChildFile("partitura.mid");
}
ScoreProcessor::~ScoreProcessor() { tempDir.deleteRecursively(); }
bool ScoreProcessor::isBusesLayoutSupported(const BusesLayout& b) const
{
    const auto out = b.getMainOutputChannelSet();
    return out == juce::AudioChannelSet::mono() || out == juce::AudioChannelSet::stereo();
}
std::shared_ptr<const ScoreProcessor::Sequence> ScoreProcessor::parseMidi(const juce::MemoryBlock& bytes)
{
    juce::MemoryInputStream input(bytes, false); juce::MidiFile file;
    if (!file.readFrom(input) || file.getTimeFormat() <= 0) return {};
    auto result = std::make_shared<Sequence>(); const double ppq = file.getTimeFormat(); bool foundTempo = false;
    for (int t = 0; t < file.getNumTracks(); ++t) if (auto* track = file.getTrack(t))
        for (int i = 0; i < track->getNumEvents(); ++i)
        {
            const auto& message = track->getEventPointer(i)->message;
            double beat = message.getTimeStamp() / ppq;
            result->length = juce::jmax(result->length, beat);
            if (message.isTempoMetaEvent() && !foundTempo) { const double seconds = message.getTempoSecondsPerQuarterNote(); if (seconds > 0) result->initialTempo = 60.0 / seconds; foundTempo = true; }
            if (message.isForChannel(1) || message.getChannel() > 0) result->events.push_back({beat, message});
        }
    std::stable_sort(result->events.begin(), result->events.end(), [](const Event& x, const Event& y){return x.beat < y.beat;});
    if (result->events.empty()) return {};
    result->length = juce::jmax(result->length, result->events.back().beat + 0.001);
    return result;
}
void ScoreProcessor::startPlayback() { if (!editsPending.load()) { resetRequested.store(true); playing.store(true); } }
void ScoreProcessor::stopPlayback() { playing.store(false); }
void ScoreProcessor::processBlock(juce::AudioBuffer<float>& buffer, juce::MidiBuffer& midi)
{
    buffer.clear();
    bool hostIsPlaying = false, hostKnown = false;
    if (auto* head = getPlayHead()) if (auto pos = head->getPosition()) { hostKnown = true; hostIsPlaying = pos->getIsPlaying(); if (hostSync.load()) if (auto bpm = pos->getBpm()) if (*bpm >= 20.0 && *bpm <= 400.0) tempo.store(*bpm); }
    if (hostSync.load() && hostKnown && hostIsPlaying != hostWasPlaying) { if (hostIsPlaying) startPlayback(); else stopPlayback(); }
    if (hostKnown) hostWasPlaying = hostIsPlaying;
    if (editsPending.load()) playing.store(false);
    auto current = std::atomic_load(&sequence); const bool run = playing.load();
    if (resetRequested.exchange(false)) { audioBeat = 0.0; eventIndex = 0; if (wasPlaying) for (int ch=1;ch<=16;++ch) midi.addEvent(juce::MidiMessage::allNotesOff(ch),0); }
    if (!run || !current)
    {
        if (wasPlaying) for (int ch=1;ch<=16;++ch) midi.addEvent(juce::MidiMessage::allNotesOff(ch),0);
        wasPlaying = false; return;
    }
    wasPlaying = true; const int samples = buffer.getNumSamples(); const double step = juce::jlimit(20.0, 400.0, tempo.load()) / (60.0 * sampleRateHz); const double end = audioBeat + samples * step;
    while (eventIndex < current->events.size() && current->events[eventIndex].beat < end)
    {
        const auto& e=current->events[eventIndex++]; const int offset=juce::jlimit(0, juce::jmax(0,samples-1), (int) ((e.beat-audioBeat)/step)); midi.addEvent(e.message,offset);
    }
    audioBeat=end; playbackBeat.store(audioBeat, std::memory_order_relaxed);
    if (audioBeat >= current->length) { for (int ch=1;ch<=16;++ch) midi.addEvent(juce::MidiMessage::allNotesOff(ch),juce::jmax(0,samples-1)); playing.store(false); wasPlaying=false; }
}
bool ScoreProcessor::setScore(const juce::String& xml, const juce::MemoryBlock& midi, const juce::String& name)
{
    auto parsed = parseMidi(midi); if (!parsed) return false;
    std::lock_guard<std::mutex> lock(dataMutex);
    if (!midiFile.replaceWithData(midi.getData(), midi.getSize())) return false;
    musicXml = xml; scoreTitle = name; draftScore.clear(); playing.store(false); resetRequested.store(true); tempo.store(juce::jlimit(20.0,400.0,parsed->initialTempo)); std::atomic_store(&sequence, parsed); editsPending.store(false); return true;
}
juce::String ScoreProcessor::score() const { std::lock_guard<std::mutex> lock(dataMutex); return musicXml; }
juce::String ScoreProcessor::displayScore() const { std::lock_guard<std::mutex> lock(dataMutex); return draftScore.isNotEmpty() ? draftScore : musicXml; }
void ScoreProcessor::setDraft(const juce::String& xml) { std::lock_guard<std::mutex> lock(dataMutex); draftScore=xml; editsPending.store(xml.isNotEmpty()); if(xml.isNotEmpty()) playing.store(false); }
void ScoreProcessor::discardDraft() { std::lock_guard<std::mutex> lock(dataMutex); draftScore.clear(); editsPending.store(false); }
juce::String ScoreProcessor::title() const { std::lock_guard<std::mutex> lock(dataMutex); return scoreTitle; }
juce::File ScoreProcessor::exportFile() const { std::lock_guard<std::mutex> lock(dataMutex); return midiFile.existsAsFile() ? midiFile : juce::File(); }
void ScoreProcessor::getStateInformation(juce::MemoryBlock& dest)
{
    std::lock_guard<std::mutex> lock(dataMutex); juce::MemoryBlock bytes; midiFile.loadFileAsData(bytes);
    juce::XmlElement root("MUSESCORE_VST"); root.setAttribute("title", scoreTitle); root.setAttribute("tempo", tempo.load()); root.setAttribute("hostSync",hostSync.load());
    root.createNewChildElement("SCORE")->addTextElement(musicXml);
    root.createNewChildElement("DRAFT")->addTextElement(draftScore);
    root.createNewChildElement("MIDI")->addTextElement(bytes.toBase64Encoding()); copyXmlToBinary(root, dest);
}
void ScoreProcessor::setStateInformation(const void* data, int size)
{
    if (auto xml = getXmlFromBinary(data, size)) if (xml->hasTagName("MUSESCORE_VST"))
    {
        auto* scoreNode = xml->getChildByName("SCORE"); auto* midiNode = xml->getChildByName("MIDI");
        if (scoreNode != nullptr && midiNode != nullptr) { juce::MemoryBlock bytes; if (bytes.fromBase64Encoding(midiNode->getAllSubText())) setScore(scoreNode->getAllSubText(), bytes, xml->getStringAttribute("title")); }
        if (auto* draft=xml->getChildByName("DRAFT")) setDraft(draft->getAllSubText());
        tempo.store(juce::jlimit(20.0,400.0,xml->getDoubleAttribute("tempo", 120.0))); hostSync.store(xml->getBoolAttribute("hostSync", true));
    }
}
juce::AudioProcessorEditor* ScoreProcessor::createEditor() { return new ScoreEditor(*this); }
juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new ScoreProcessor(); }
