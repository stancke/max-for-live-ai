'use strict';
const {PatchBuilder}=require('../src/patch');
function build(){
 const p=new PatchBuilder({deviceType:'midi_effect',width:450,title:'M4L MuseScore MIDI'});
 p.comment('MUSESCORE → MIDI',{rect:[8,5,300,18]});
 p.comment('Selecione uma faixa MIDI e escolha a partitura.',{rect:[8,28,420,18]});
 const button=p.textButton({name:'Importar partitura',text:'IMPORTAR PARTITURA',rect:[8,53,190,25]});
 p.comment('Primeiro slot vazio • todas as partes juntas',{rect:[8,86,415,18]});
 const show=p.textButton({name:'Ver partitura',text:'VER PARTITURA',rect:[215,53,170,25]});
 const status=p.add({maxclass:'live.comment',text:'Pronto.',numinlets:1,numoutlets:0,patching_rect:[8,112,425,36],presentation:1,presentation_rect:[8,112,425,36]});
 const input=p.midiIn([500,20,50,20]),output=p.midiOut([500,50,50,20]);p.connect(input,0,output,0);
 const trigger=p.obj('t b b',{inlets:1,outlets:2,outlettype:['bang','bang'],rect:[500,110,50,20]});
 const begin=p.message('begin',{rect:[570,80,50,20]});
 const dialog=p.obj('opendialog',{inlets:1,outlets:2,outlettype:['',''],rect:[570,130,80,20]});
 const prep=p.obj('prepend convert',{rect:[680,130,110,20]});
 const node=p.obj('node.script m4l-musescore-node.js @autostart 1',{inlets:1,outlets:2,outlettype:['',''],rect:[810,130,275,20]});
 const defer=p.obj('deferlow',{rect:[810,170,65,20]});
 const runtime=p.obj('v8 m4l-musescore-runtime.js',{inlets:1,outlets:3,outlettype:['','',''],rect:[810,210,190,20]});
 const buttonDefer=p.obj('deferlow',{rect:[500,80,65,20]});p.connect(button,0,buttonDefer,0);p.connect(buttonDefer,0,trigger,0);p.connect(trigger,1,begin,0);p.connect(begin,0,runtime,0);p.connect(trigger,0,dialog,0);p.connect(dialog,0,prep,0);p.connect(prep,0,node,0);p.connect(node,0,defer,0);p.connect(defer,0,runtime,0);p.connect(runtime,0,status,0);
 const viewMessage=p.message('view',{rect:[500,250,50,20]});p.connect(show,0,viewMessage,0);p.connect(viewMessage,0,node,0);
 const openMessage=p.message('open',{rect:[570,250,50,20]});const control=p.obj('pcontrol',{rect:[630,250,70,20]});p.connect(show,0,openMessage,0);p.connect(openMessage,0,control,0);
 const sub=p.obj('p Partitura',{inlets:1,outlets:0,outlettype:[],rect:[750,250,90,20]});
 sub.patcher={fileversion:1,appversion:{major:9,minor:0,revision:0,architecture:'x64',modernui:1},classnamespace:'box',rect:[120,100,1100,760],openinpresentation:1,bglocked:1,boxes:[{box:{id:'in',maxclass:'inlet',index:1,patching_rect:[20,20,25,25],numinlets:0,numoutlets:1,outlettype:['']}},{box:{id:'web',maxclass:'jweb',numinlets:1,numoutlets:2,outlettype:['',''],patching_rect:[30,80,1000,650],presentation:1,presentation_rect:[0,0,1090,740]}}],lines:[{patchline:{source:['in',0],destination:['web',0]}}]};
 p.connect(control,0,sub,0);p.connect(runtime,2,sub,0);p.connect(runtime,1,node,0);
 const auto=p.obj('loadmess 1',{rect:[500,315,80,20]}),clock=p.obj('qmetro 100',{rect:[590,315,75,20]}),tick=p.message('tick',{rect:[680,315,45,20]});p.connect(auto,0,clock,0);p.connect(clock,0,tick,0);p.connect(tick,0,runtime,0);
 return p.finish();
}
module.exports={slug:'m4l-musescore-midi',name:'M4L MuseScore MIDI',type:'midi_effect',width:450,dependencies:['src/m4l-musescore-node.js','src/m4l-musescore-runtime.js','src/m4l-musescore-viewer.html','src/opensheetmusicdisplay.min.js','src/opensheetmusicdisplay-LICENSE.txt'],build};
