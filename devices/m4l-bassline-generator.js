'use strict';
const { connectGeneratorPanel } = require('../src/connect-generator-panel');
const { PatchBuilder } = require('../src/patch');
function build() {
 const p = new PatchBuilder({deviceType:'midi_effect',width:520,title:'M4L Bassline Generator'});
 p.comment('BASSLINE GENERATOR', {rect:[8,3,300,18]});
 p.comment('ESTILO', {rect:[8,25,130,14]});
 p.comment('TOM', {rect:[165,25,70,14]});
 p.comment('ESCALA', {rect:[240,25,160,14]});
 p.comment('COMPASSOS', {rect:[410,25,100,14]});
 const style=p.menu({name:'Estilo',items:['Offbeat','Offbeat Groove','Offbeat Octave','Rolling','Rolling Triplet','Rolling Groove','Running'],rect:[8,41,148,20]});
 const key=p.menu({name:'Tom',items:['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'],rect:[165,41,66,20]});
 const scale=p.menu({name:'Escala',items:['Menor natural','Maior','Penta menor','Penta maior','Dorico','Frigio','Menor harmonica'],rect:[240,41,160,20]});
 const bars=p.menu({name:'Compassos',items:['1','2','4','8'],initial:1,rect:[410,41,65,20]});
 const gen=p.textButton({name:'Gerar Bassline',shortname:'Gerar',text:'GERAR BASSLINE',rect:[8,83,180,24]});
 p.comment('TOM LIVE', {rect:[315,80,80,16]});
 const follow=p.toggle({name:'Follow Live Scale',shortname:'Live',rect:[340,99,20,20]});
 p.comment('Primeiro slot vazio da propria faixa', {rect:[8,122,300,15]});
 const status=p.add({maxclass:'live.comment',text:'Pronto para gerar.',numinlets:1,numoutlets:0,patching_rect:[8,140,495,17],presentation:1,presentation_rect:[8,140,495,17]});
 const input=p.midiIn([550,20,50,20]),out=p.midiOut([550,50,50,20]);p.connect(input,0,out,0);
 const js=p.obj('v8 m4l-bassline-runtime.js',{inlets:1,outlets:2,outlettype:['',''],rect:[790,230,180,20]});
 for(const [control,method,y] of [[style,'style',20],[key,'key',50],[scale,'scale',80],[bars,'bars',110],[follow,'follow',140]]) {
  const prep=p.obj('prepend '+method,{rect:[650,y,105,20]});p.connect(control,0,prep,0);p.connect(prep,0,js,0);
 }
 const defer=p.obj('deferlow',{rect:[650,175,65,20]}),msg=p.message('generate',{rect:[730,175,70,20]});
 p.connect(gen,0,defer,0);p.connect(defer,0,msg,0);p.connect(msg,0,js,0);p.connect(js,0,status,0);
 const device=p.thisDevice([1010,20,80,20]),init=p.message('bang',{rect:[1010,50,50,20]}),toggleInit=p.message('outputvalue',{rect:[1010,80,80,20]});
 p.connect(device,0,init,0);for(const control of [style,key,scale,bars])p.connect(init,0,control,0);
 p.connect(device,0,toggleInit,0);p.connect(toggleInit,0,follow,0);

  p.comment('INTERNO', {rect:[220,85,75,16]});
  const internal=p.toggle({name:'Reproducao Interna',shortname:'Interno',rect:[195,85,20,20]});
  const randomize=p.textButton({name:'Gerar Padrao Interno',shortname:'Gerar',text:'GERAR',rect:[395,83,95,24]});
  const enableInternal=p.message('1',{rect:[850,270,35,20]});
  const groupReceive=p.obj('receive m4l-generator-group-v1',{inlets:0,outlets:1,outlettype:[''],rect:[1900,20,190,20]});
  const groupDefer=p.obj('deferlow',{rect:[1900,50,65,20]});
  const groupCheck=p.obj('v8 m4l-group-receiver.js',{inlets:1,outlets:2,outlettype:['bang','bang'],rect:[1900,80,180,20]});
  p.connect(groupReceive,0,groupDefer,0);p.connect(groupDefer,0,groupCheck,0);p.connect(groupCheck,0,enableInternal,0);
  p.connect(randomize,0,enableInternal,0); p.connect(enableInternal,0,internal,0);
  const internalPrep=p.obj('prepend internal',{rect:[850,300,110,20]});
  const internalDefer=p.obj('deferlow',{rect:[850,330,65,20]});
  const player=p.obj('v8 m4l-internal-player.js',{inlets:1,outlets:1,outlettype:['int'],rect:[850,390,180,20]});
  const clock=p.obj('qmetro 2',{rect:[1040,330,70,20]});
  const pushInternal=p.message('outputvalue',{rect:[1040,300,80,20]});
  p.connect(internal,0,internalPrep,0); p.connect(internalPrep,0,internalDefer,0); p.connect(internalDefer,0,js,0);
  p.connect(internal,0,clock,0); p.connect(clock,0,player,0); p.connect(js,1,player,0); p.connect(player,0,out,0);
  p.connect(device,0,pushInternal,0); p.connect(pushInternal,0,internal,0);
 connectGeneratorPanel(p, groupCheck, internal, js, clock);
 return p.finish();
}
module.exports={slug:'m4l-bassline-generator',name:'M4L Bassline Generator',type:'midi_effect',width:520,dependencies: ['src/m4l-bassline-runtime.js', 'src/m4l-internal-player.js', 'src/m4l-group-receiver.js'],build};
