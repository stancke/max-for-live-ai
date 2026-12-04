#include "PluginEditor.h"
#include <BinaryData.h>

static juce::File findMuseScore()
{
    auto exe = juce::File(juce::SystemStats::getEnvironmentVariable("MUSESCORE_PATH", {}));
       #if JUCE_WINDOWS
    if (!exe.existsAsFile()) exe = juce::File::getSpecialLocation(juce::File::globalApplicationsDirectory).getChildFile("MuseScore 4/bin/MuseScore4.exe");
       #elif JUCE_MAC
    if (!exe.existsAsFile()) exe = juce::File("/Applications/MuseScore 4.app/Contents/MacOS/mscore");
       #else
    if (!exe.existsAsFile()) exe = juce::File("/usr/bin/mscore");
       #endif
    return exe;
}


struct ScoreEditor::ImportWorker : juce::Thread
{
    juce::File input;
    juce::Component::SafePointer<ScoreEditor> owner;
    ImportWorker(juce::File f, ScoreEditor* editor) : Thread("MuseScore conversion"), input(std::move(f)), owner(editor) {}
    ~ImportWorker() override { stopThread(3000); }
    bool convert(const juce::File& exe, const juce::File& output)
    {
        juce::ChildProcess process;
        if (!process.start(juce::StringArray { exe.getFullPathName(), "-o", output.getFullPathName(), input.getFullPathName() }, 0)) return false;
        const auto deadline = juce::Time::getMillisecondCounter() + 120000u;
        while (process.isRunning()) { if (threadShouldExit() || (int)(juce::Time::getMillisecondCounter() - deadline) >= 0) { process.kill(); return false; } wait(100); }
        return process.getExitCode() == 0 && output.existsAsFile();
    }
    void run() override
    {
        juce::String error, xml; juce::MemoryBlock midi; const auto name = input.getFileNameWithoutExtension();
        auto dir = juce::File::getSpecialLocation(juce::File::tempDirectory).getNonexistentChildFile("MuseScore-convert-", "", false); dir.createDirectory();
        auto exe=findMuseScore();
        auto midiPath = dir.getChildFile("score.mid"), xmlPath = dir.getChildFile("score.musicxml");
        if (!exe.existsAsFile()) error = "MuseScore nao encontrado. Configure MUSESCORE_PATH.";
        else if ((input.hasFileExtension("mid;midi") ? !input.copyFileTo(midiPath) : !convert(exe, midiPath)) || !convert(exe, xmlPath)) error = "Falha ao converter a partitura no MuseScore.";
        else if (!midiPath.loadFileAsData(midi) || !ScoreProcessor::parseMidi(midi)) error = "MIDI invalido ou sem eventos.";
        else { xml = xmlPath.loadFileAsString(); if (xml.isEmpty()) error = "MusicXML vazio."; }
        dir.deleteRecursively();
        auto safe = owner;
        juce::MessageManager::callAsync([safe, xml, midi, name, error]() { if (safe != nullptr) safe->importFinished(xml, midi, name, error); });
    }
};

ScoreEditor::ScoreEditor(ScoreProcessor& p)
    : AudioProcessorEditor(&p), processor(p), browser(juce::WebBrowserComponent::Options{}
        .withBackend(juce::WebBrowserComponent::Options::Backend::webview2)
        .withWinWebView2Options(juce::WebBrowserComponent::Options::WinWebView2{}.withUserDataFolder(juce::File::getSpecialLocation(juce::File::tempDirectory).getChildFile("MuseScoreVST-WebView2")))
        .withNativeIntegrationEnabled()
        .withEventListener("scoreDirty", [this](juce::var value){scoreDirty(value);})
        .withEventListener("discardEdits", [this](juce::var){discardEdits();})
        .withEventListener("applyScore", [this](juce::var value){applyEdits(value);})
        .withResourceProvider([this](const juce::String& path) { return resource(path); }))
{
    setSize(1000, 760); setResizable(true, true); setResizeLimits(700, 500, 1800, 1400);
    for (juce::Component* c : std::array<juce::Component*, 10> { &importButton, &dragButton, &playButton, &stopButton, &hostSyncButton, &tempoSlider, &titleLabel, &statusLabel, &tempoLabel, &browser }) addAndMakeVisible(c);
    titleLabel.setText("MUSESCORE MIDI   /   EDITOR DE PARTITURAS", juce::dontSendNotification); titleLabel.setFont(juce::FontOptions(16.0f, juce::Font::bold)); titleLabel.setColour(juce::Label::textColourId, juce::Colour(0xff253c58));
    statusLabel.setText(processor.title().isEmpty() ? "Importe uma partitura." : processor.title(), juce::dontSendNotification); statusLabel.setColour(juce::Label::textColourId, juce::Colour(0xff526377));
    tempoLabel.setText("BPM",juce::dontSendNotification); tempoLabel.setColour(juce::Label::textColourId,juce::Colour(0xff344b63));
    tempoSlider.setRange(20,400,1); tempoSlider.setSliderStyle(juce::Slider::LinearHorizontal); tempoSlider.setTextBoxStyle(juce::Slider::TextBoxRight,false,55,24); tempoSlider.setValue(processor.tempo.load());
    tempoSlider.onValueChange=[this]{processor.tempo.store(tempoSlider.getValue());};
    hostSyncButton.setToggleState(processor.hostSync.load(),juce::dontSendNotification); hostSyncButton.setColour(juce::ToggleButton::textColourId,juce::Colour(0xff344b63)); hostSyncButton.onClick=[this]{processor.hostSync.store(hostSyncButton.getToggleState());};
    playButton.onClick=[this]{if(processor.editsPending.load()){statusLabel.setText("Aplique ou descarte as edicoes antes de tocar.",juce::dontSendNotification); return;} if (processor.exportFile().existsAsFile()) processor.startPlayback(); else statusLabel.setText("Importe uma partitura primeiro.",juce::dontSendNotification);};
    stopButton.onClick=[this]{processor.stopPlayback();}; importButton.onClick=[this]{chooseScore();};
    for (auto* button : { &importButton, &dragButton, &stopButton }) { button->setColour(juce::TextButton::buttonColourId,juce::Colours::white); button->setColour(juce::TextButton::textColourOffId,juce::Colour(0xff263344)); }
    playButton.setColour(juce::TextButton::buttonColourId,juce::Colour(0xff1c72d9)); playButton.setColour(juce::TextButton::textColourOffId,juce::Colours::white);
    tempoSlider.setColour(juce::Slider::textBoxTextColourId,juce::Colour(0xff263344)); tempoSlider.setColour(juce::Slider::textBoxOutlineColourId,juce::Colour(0xffcbd2dc));
    dragButton.addMouseListener(this,false); browser.goToURL(juce::WebBrowserComponent::getResourceProviderRoot()); startTimerHz(15);
}
ScoreEditor::~ScoreEditor() { stopTimer(); dragButton.removeMouseListener(this); worker.reset(); if (pendingInput.existsAsFile()) pendingInput.deleteFile(); }
void ScoreEditor::paint(juce::Graphics& g) { g.fillAll(juce::Colour(0xffedf1f5)); }
void ScoreEditor::resized()
{
    auto r=getLocalBounds().reduced(12); titleLabel.setBounds(r.removeFromTop(28)); auto row=r.removeFromTop(32);
    importButton.setBounds(row.removeFromLeft(145).reduced(2)); playButton.setBounds(row.removeFromLeft(60).reduced(2)); stopButton.setBounds(row.removeFromLeft(60).reduced(2)); hostSyncButton.setBounds(row.removeFromLeft(145)); tempoLabel.setBounds(row.removeFromLeft(36)); tempoSlider.setBounds(row.removeFromLeft(150));
    auto statusRow=r.removeFromTop(30); dragButton.setBounds(statusRow.removeFromRight(245).reduced(2)); statusLabel.setBounds(statusRow); browser.setBounds(r);
}
void ScoreEditor::timerCallback()
{
    auto beat=processor.playbackBeat.load(); auto playing=processor.playing.load();
    browser.evaluateJavascript("if(window.updatePosition)window.updatePosition("+juce::String(beat, 5)+","+(playing?"true":"false")+",true);");
    if (processor.hostSync.load()) tempoSlider.setValue(processor.tempo.load(),juce::dontSendNotification);
    tempoSlider.setEnabled(!processor.hostSync.load());
}
void ScoreEditor::mouseDrag(const juce::MouseEvent& e)
{
    if (e.eventComponent != &dragButton || !e.mouseWasDraggedSinceMouseDown()) return;
    if (processor.editsPending.load()) { statusLabel.setText("Aplique as edicoes antes de arrastar.",juce::dontSendNotification); return; }
    auto f=processor.exportFile(); if (!f.existsAsFile()) { statusLabel.setText("Importe uma partitura antes de arrastar.",juce::dontSendNotification); return; }
    juce::DragAndDropContainer::performExternalDragDropOfFiles({f.getFullPathName()},false,&dragButton);
}
void ScoreEditor::chooseScore()
{
    if (worker && worker->isThreadRunning()) return;
    if (processor.editsPending.load()) { statusLabel.setText("Aplique ou descarte as edicoes antes de importar.",juce::dontSendNotification); return; }
    chooser=std::make_unique<juce::FileChooser>("Escolha a partitura",juce::File(),"*.mscz;*.mscx;*.musicxml;*.xml;*.mxl;*.mid;*.midi");
    auto safe=juce::Component::SafePointer<ScoreEditor>(this);
    chooser->launchAsync(juce::FileBrowserComponent::openMode|juce::FileBrowserComponent::canSelectFiles,[safe](const juce::FileChooser& fc){if (safe == nullptr) return; auto file=fc.getResult(); if (!file.existsAsFile()) return; safe->statusLabel.setText("Convertendo com MuseScore...",juce::dontSendNotification); safe->worker=std::make_unique<ImportWorker>(file,safe.getComponent()); safe->worker->startThread();});
}
void ScoreEditor::scoreDirty(const juce::var& value)
{
    if (applyingEdits) return;
    auto xml=value.getProperty("xml",{}).toString();
    processor.editsPending.store(true); processor.stopPlayback();
    if (xml.isEmpty() || xml.length()>16000000) { statusLabel.setText("Rascunho invalido ou grande demais; descarte as edicoes.",juce::dontSendNotification); return; }
    processor.setDraft(xml);
    statusLabel.setText("Edicoes pendentes: aplique para atualizar o MIDI.",juce::dontSendNotification);
}
void ScoreEditor::discardEdits()
{
    if (applyingEdits) return;
    processor.discardDraft(); browser.evaluateJavascript("window.scoreChanged();");
    statusLabel.setText("Edicoes descartadas.",juce::dontSendNotification);
}
void ScoreEditor::applyEdits(const juce::var& value)
{
    if (applyingEdits || (worker && worker->isThreadRunning())) return;
    auto xml=value.getProperty("xml",{}).toString();
    if (xml.isEmpty() || xml.length() > 16000000) { statusLabel.setText("Partitura invalida ou grande demais.",juce::dontSendNotification); browser.evaluateJavascript("window.applyFinished(false);"); return; }
    pendingInput=juce::File::createTempFile(".musicxml");
    if (!pendingInput.replaceWithText(xml)) { statusLabel.setText("Nao foi possivel preparar a edicao.",juce::dontSendNotification); browser.evaluateJavascript("window.applyFinished(false);"); return; }
    applyingEdits=true; processor.stopPlayback(); statusLabel.setText("Atualizando MIDI com as edicoes...",juce::dontSendNotification);
    worker=std::make_unique<ImportWorker>(pendingInput,this); worker->startThread();
}
void ScoreEditor::importFinished(const juce::String& xml, const juce::MemoryBlock& midi, const juce::String& name, const juce::String& error)
{
    const bool edited=applyingEdits; applyingEdits=false;
    if (edited && pendingInput.existsAsFile()) pendingInput.deleteFile();
    auto title=edited ? processor.title() : name;
    const double previousTempo=processor.tempo.load();
    if (error.isNotEmpty() || !processor.setScore(xml,midi,title))
    {
        statusLabel.setText(error.isNotEmpty()?error:"Nao foi possivel atualizar o MIDI.",juce::dontSendNotification);
        if (edited) browser.evaluateJavascript("window.applyFinished(false);");
        return;
    }
    if (edited) processor.tempo.store(previousTempo);
    statusLabel.setText(title+"  -  MIDI atualizado",juce::dontSendNotification); tempoSlider.setValue(processor.tempo.load(),juce::dontSendNotification);
    browser.evaluateJavascript(edited ? "window.applyFinished(true);" : "window.scoreChanged();");
}
std::optional<juce::WebBrowserComponent::Resource> ScoreEditor::resource(const juce::String& uri)
{
    const void* ptr=nullptr; size_t size=0; juce::String mime; juce::MemoryBlock data;
    if (uri == "/" || uri == "/index.html") { int bytes=0; ptr=BinaryData::getNamedResource("viewer_html",bytes); size=(size_t) bytes; mime="text/html; charset=utf-8"; }
    else if (uri.startsWith("/opensheetmusicdisplay.min.js")) { int bytes=0; ptr=BinaryData::getNamedResource("opensheetmusicdisplay_min_js",bytes); size=(size_t) bytes; mime="text/javascript; charset=utf-8"; }
    else if (uri.startsWith("/score-state.json")) { auto text=processor.editsPending.load() ? juce::String("{\"dirty\":true}") : juce::String("{\"dirty\":false}"); auto utf8=text.toUTF8(); data.append(utf8.getAddress(),utf8.sizeInBytes()-1); ptr=data.getData(); size=data.getSize(); mime="application/json"; }
    else if (uri.startsWith("/score.xml")) { auto text=processor.displayScore(); if (text.isEmpty()) return {}; auto utf8=text.toUTF8(); data.append(utf8.getAddress(),utf8.sizeInBytes()-1); ptr=data.getData(); size=data.getSize(); mime="application/xml"; }
    else return {};
    if (ptr==nullptr || size==0) return {};
    auto bytes=static_cast<const std::byte*>(ptr); return juce::WebBrowserComponent::Resource { std::vector<std::byte>(bytes,bytes+size), mime };
}

