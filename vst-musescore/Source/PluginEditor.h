#pragma once
#include "PluginProcessor.h"
#include <juce_gui_extra/juce_gui_extra.h>

class ScoreEditor final : public juce::AudioProcessorEditor, private juce::Timer
{
public:
    explicit ScoreEditor(ScoreProcessor&);
    ~ScoreEditor() override;
    void resized() override;
    void paint(juce::Graphics&) override;
private:
    struct ImportWorker;
    void timerCallback() override;
    void mouseDrag(const juce::MouseEvent&) override;
    void chooseScore();
    void scoreDirty(const juce::var&);
    void discardEdits();
    void applyEdits(const juce::var&);
    void importFinished(const juce::String&, const juce::MemoryBlock&, const juce::String&, const juce::String&);
    std::optional<juce::WebBrowserComponent::Resource> resource(const juce::String&);
    ScoreProcessor& processor;
    juce::TextButton importButton { "Importar partitura" }, dragButton { "Arraste MIDI para o Arrangement" }, playButton { "PLAY" }, stopButton { "STOP" };
    juce::Label titleLabel, statusLabel, tempoLabel;
    juce::Slider tempoSlider;
    juce::ToggleButton hostSyncButton { "Play do Ableton" };
    std::unique_ptr<juce::FileChooser> chooser;
    std::unique_ptr<ImportWorker> worker;
    juce::File pendingInput;
    bool applyingEdits = false;
    juce::WebBrowserComponent browser;
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(ScoreEditor)
};
