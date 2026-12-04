'use strict';
const {PatchBuilder}=require('../src/patch');
function build(){
 const p=new PatchBuilder({deviceType:'audio_effect',width:220,title:'M4L Transicao Deck'});
 p.comment('TRANSICAO  |  DECK',{rect:[8,7,204,20]});p.comment('Filtro + reverb automaticos',{rect:[8,35,204,18]});p.comment('Insira no CANAL A ou CANAL B',{rect:[8,62,204,18]});p.comment('Controlado pelo Transicao Master',{rect:[8,88,204,18]});
 const input=p.audioIn([300,20,55,20]),output=p.audioOut([300,400,55,20]);
 const recv=p.obj('receive m4l-transition-v1',{inlets:0,outlets:1,outlettype:[''],rect:[700,20,180,20]}),defer=p.obj('deferlow',{rect:[700,50,60,20]}),js=p.obj('v8 m4l-transicao-deck.js',{inlets:1,outlets:5,outlettype:['float','float','float','float','float'],rect:[700,80,190,20]});p.connect(recv,0,defer,0);p.connect(defer,0,js,0);
 function smooth(outlet,initial,x){const pack=p.obj('pack f 60',{rect:[x,120,65,20]}),line=p.obj('line~ '+initial,{rect:[x,150,65,20]});p.connect(js,outlet,pack,0);p.connect(pack,0,line,0);return line;}
 const gain=smooth(0,1,700),cutoff=smooth(1,0,800),wet=smooth(2,0,900),filterWet=smooth(3,0,1000),filterDry=smooth(4,1,1100);
 for(let i=0;i<2;i++){
  let x=300+i*360;
  const low=p.obj('onepole~ 0',{rect:[x,200,90,20]}),high=p.obj('-~',{rect:[x+100,230,45,20]}),verb=p.obj('cverb~ 1800',{inlets:2,outlets:1,outlettype:['signal'],rect:[x+150,260,90,20]}),wetGain=p.obj('*~',{rect:[x+150,290,45,20]}),filterPart=p.obj('*~',{rect:[x+250,230,45,20]}),dryPart=p.obj('*~',{rect:[x+300,230,45,20]}),filterMix=p.obj('+~',{rect:[x+250,260,45,20]}),mix=p.obj('+~',{rect:[x+50,320,45,20]}),final=p.obj('*~',{rect:[x+50,350,45,20]});
  p.connect(input,i,low,0);p.connect(cutoff,0,low,1);p.connect(input,i,high,0);p.connect(low,0,high,1);p.connect(high,0,filterPart,0);p.connect(filterWet,0,filterPart,1);p.connect(input,i,dryPart,0);p.connect(filterDry,0,dryPart,1);p.connect(filterPart,0,filterMix,0);p.connect(dryPart,0,filterMix,1);p.connect(filterMix,0,verb,0);p.connect(verb,0,wetGain,0);p.connect(wet,0,wetGain,1);p.connect(filterMix,0,mix,0);p.connect(wetGain,0,mix,1);p.connect(mix,0,final,0);p.connect(gain,0,final,1);p.connect(final,0,output,i);
 }
 return p.finish();
}
module.exports={slug:'m4l-transicao-deck',name:'M4L Transicao Deck',type:'audio_effect',width:220,dependencies:['src/m4l-transicao-deck.js'],build};
