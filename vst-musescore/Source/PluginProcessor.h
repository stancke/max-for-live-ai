#pragma once
#include <JuceHeader.h>
#include <atomic>
#include <mutex>
#include <memory>
#include <vector>

class ScoreProcessor final : public juce::AudioProcessor
{
public:
    ScoreProcessor();
    ~ScoreProcessor() override;
    void prepareToPlay(double rate, int) override { sampleRateHz = rate; }
    void releaseResources() override {}
    void processBlock(juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    bool isBusesLayoutSupported(const BusesLayout&) const override;
    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }
    const juce::String getName() const override { return "MuseScore MIDI"; }
    bool acceptsMidi() const override { return true; }
    bool producesMidi() const override { return true; }
    bool isMidiEffect() const override { return false; }
    double getTailLengthSeconds() const override { return 0; }
    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram(int) override {}
    const juce::String getProgramName(int) override { return {}; }
    void changeProgramName(int, const juce::String&) override {}
    void getStateInformation(juce::MemoryBlock&) override;
    void setStateInformation(const void*, int) override;
    bool setScore(const juce::String&, const juce::MemoryBlock&, const juce::String&);
    juce::String score() const;
    juce::String displayScore() const;
    void setDraft(const juce::String&);
    void discardDraft();
    juce::String title() const;
    juce::File exportFile() const;
    void startPlayback();
    void stopPlayback();
    std::atomic<double> playbackBeat { 0.0 }, tempo { 120.0 };
    std::atomic<bool> playing { false }, hostSync { true }, editsPending { false };
    struct Event { double beat; juce::MidiMessage message; };
    struct Sequence { std::vector<Event> events; double length = 0.0; double initialTempo = 120.0; };
    static std::shared_ptr<const Sequence> parseMidi(const juce::MemoryBlock&);
private:
    mutable std::mutex dataMutex;
    juce::String musicXml, scoreTitle, draftScore;
    juce::File tempDir, midiFile;
    std::shared_ptr<const Sequence> sequence;
    std::atomic<bool> resetRequested { false };
    double sampleRateHz = 44100.0, audioBeat = 0.0;
    size_t eventIndex = 0;
    bool wasPlaying = false, hostWasPlaying = false;
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(ScoreProcessor)
};
