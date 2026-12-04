#include "PluginProcessor.h"
#include "PluginEditor.h"
#include <iostream>
#include <cmath>
struct FakeHead : juce::AudioPlayHead {
    bool on=false; double bpm=120;
    juce::Optional<PositionInfo> getPosition() const override { PositionInfo p; p.setIsPlaying(on); p.setBpm(bpm); p.setPpqPosition(0.0); return p; }
};
int main(int argc, char** argv)
{
    if (argc>1 && juce::String(argv[1])=="--webview") {
        juce::ScopedJuceInitialiser_GUI init; ScoreProcessor p; auto* editor=p.createEditor(); juce::DocumentWindow window("Teste",juce::Colours::white,0); window.setUsingNativeTitleBar(true); window.setContentOwned(editor,true); window.setBounds(-2000,-2000,1000,760); window.setVisible(true);
        juce::WebBrowserComponent* browser=nullptr; for(auto* child:editor->getChildren()) if(auto* b=dynamic_cast<juce::WebBrowserComponent*>(child))browser=b; if(!browser)return 11;
        if(argc<4)return 12; auto xml=juce::File(juce::String::fromUTF8(argv[2])).loadFileAsString(); juce::MemoryBlock midi; if(xml.isEmpty() || !juce::File(juce::String::fromUTF8(argv[3])).loadFileAsData(midi))return 12;
        int resultCode=13;
        juce::Timer::callAfterDelay(2000,[&]{p.setScore(xml,midi,"Teste");browser->evaluateJavascript("if(window.scoreChanged)window.scoreChanged();");});
        juce::Timer::callAfterDelay(9000,[&]{browser->evaluateJavascript("JSON.stringify({script:typeof window.scoreChanged,loaded:typeof scoreLoaded!==\"undefined\"?scoreLoaded:false,meter:typeof changeMeter,figure:typeof changeFigure,move:typeof shiftNote,clef:typeof changeClef,svgs:document.querySelectorAll(\"#score svg\").length,notes:document.querySelectorAll(\".draggable-head\").length,message:document.querySelector(\"#editstatus\").textContent})",[&](auto result){if(auto* r=result.getResult()){auto v=juce::JSON::parse(r->toString());std::cout<<"WEBVIEW: "<<r->toString()<<std::endl;if((bool)v.getProperty("loaded",false) && (int)v.getProperty("svgs",0)>0 && (int)v.getProperty("notes",0)>0 && v.getProperty("meter",{}).toString()=="function" && v.getProperty("figure",{}).toString()=="function" && v.getProperty("move",{}).toString()=="function" && v.getProperty("clef",{}).toString()=="function")resultCode=0;}else if(auto* e=result.getError())std::cout<<"ERRO JS: "<<e->message<<std::endl;juce::MessageManager::getInstance()->stopDispatchLoop();});});
        juce::Timer::callAfterDelay(15000,[]{juce::MessageManager::getInstance()->stopDispatchLoop();});juce::MessageManager::getInstance()->runDispatchLoop();window.clearContentComponent();return resultCode;
    }
    juce::ScopedJuceInitialiser_GUI init; ScoreProcessor p; p.prepareToPlay(48000, 480); FakeHead head; p.setPlayHead(&head);
    juce::MidiMessageSequence seq; auto on=juce::MidiMessage::noteOn(1,60,(juce::uint8)90); on.setTimeStamp(0); seq.addEvent(on); auto off=juce::MidiMessage::noteOff(1,60); off.setTimeStamp(480); seq.addEvent(off); seq.updateMatchedPairs();
    juce::MidiFile file; file.setTicksPerQuarterNote(480); file.addTrack(seq); juce::MemoryOutputStream out; if (!file.writeTo(out)) return 1;
    p.setScore("<score-partwise/>",out.getMemoryBlock(),"Teste"); if (!p.exportFile().existsAsFile()) return 2;
    head.on=true; juce::AudioBuffer<float> audio(2,480); juce::MidiBuffer midi; p.processBlock(audio,midi); bool hasOn=false; for (const auto md : midi) if (md.getMessage().isNoteOn()) hasOn=true; if (!hasOn||!p.playing.load()) return 3;
    midi.clear(); head.on=false; p.processBlock(audio,midi); bool hasStop=false; for (const auto md : midi) if (md.getMessage().isAllNotesOff()) hasStop=true; if (!hasStop||p.playing.load()) return 4;
    p.startPlayback(); midi.clear(); p.processBlock(audio,midi); hasOn=false; for (const auto md : midi) if (md.getMessage().isNoteOn()) hasOn=true; if (!hasOn) return 5;
    p.editsPending.store(true); p.startPlayback(); midi.clear(); p.processBlock(audio,midi); for (const auto md : midi) if (md.getMessage().isNoteOn()) return 7;
    p.editsPending.store(false); juce::MidiMessageSequence edited; auto newOn=juce::MidiMessage::noteOn(1,62,(juce::uint8)90); newOn.setTimeStamp(0); edited.addEvent(newOn); auto newOff=juce::MidiMessage::noteOff(1,62); newOff.setTimeStamp(480); edited.addEvent(newOff); edited.updateMatchedPairs(); juce::MidiFile changed; changed.setTicksPerQuarterNote(480); changed.addTrack(edited); juce::MemoryOutputStream editedOut; if (!changed.writeTo(editedOut) || !p.setScore("<score-partwise/>",editedOut.getMemoryBlock(),"Teste")) return 8;
    p.startPlayback(); midi.clear(); p.processBlock(audio,midi); bool newPitch=false; for (const auto md : midi) if (md.getMessage().isNoteOn() && md.getMessage().getNoteNumber()==62) newPitch=true; if (!newPitch) return 9;
    p.setDraft("<score-partwise><draft/></score-partwise>");
    juce::MemoryBlock state; p.getStateInformation(state); ScoreProcessor restored; restored.setStateInformation(state.getData(),(int)state.getSize()); if (restored.title()!="Teste" || restored.score()!="<score-partwise/>" || !restored.exportFile().existsAsFile() || !restored.editsPending.load() || restored.displayScore()!="<score-partwise><draft/></score-partwise>") return 6; restored.discardDraft(); if(restored.editsPending.load() || restored.displayScore()!=restored.score()) return 10;
    std::cout << "OK: edicoes bloqueiam play, MIDI editado toca, play/stop e restauracao." << std::endl; return 0;
}
