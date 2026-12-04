'use strict';
const {PatchBuilder}=require('../src/patch');
function build(){
 const p=new PatchBuilder({deviceType:'audio_effect',width:320,title:'M4L Transicao Master'});
 p.comment('TRANSICAO AUTOMATICA',{rect:[8,6,304,20]});p.comment('COMPASSOS',{rect:[15,35,110,15]});
 const bars=p.menu({name:'Compassos Transicao',shortname:'Compassos',items:['1','2','4','8','16','32'],initial:2,rect:[15,53,110,20]});
 const go=p.textButton({name:'Iniciar Transicao',shortname:'Transicao',text:'TRANSICAO',rect:[140,50,165,27]});
 const status=p.add({maxclass:'live.comment',text:'Pronto. Prepare o outro canal.',numinlets:1,numoutlets:0,patching_rect:[10,96,300,43],presentation:1,presentation_rect:[10,96,300,43]});
 const input=p.audioIn([350,20,60,20]),output=p.audioOut([350,60,60,20]);p.connect(input,0,output,0);p.connect(input,1,output,1);
 const js=p.obj('v8 m4l-transicao-master.js',{inlets:1,outlets:2,outlettype:['',''],rect:[600,190,180,20]}),send=p.obj('send m4l-transition-v1',{inlets:1,outlets:0,rect:[600,230,170,20]});p.connect(js,0,status,0);p.connect(js,1,send,0);
 const prep=p.obj('prepend bars',{rect:[450,20,90,20]}),def=p.obj('deferlow',{rect:[450,50,65,20]}),msg=p.message('generate',{rect:[525,50,70,20]});p.connect(bars,0,prep,0);p.connect(prep,0,js,0);p.connect(go,0,def,0);p.connect(def,0,msg,0);p.connect(msg,0,js,0);
 const dev=p.thisDevice([450,100,80,20]),init=p.message('bang',{rect:[540,100,50,20]}),clock=p.obj('qmetro 50',{rect:[450,135,70,20]}),start=p.message('1',{rect:[540,135,35,20]});p.connect(dev,0,init,0);p.connect(init,0,bars,0);p.connect(dev,0,start,0);p.connect(start,0,clock,0);p.connect(clock,0,js,0);
 return p.finish();
}
module.exports={slug:'m4l-transicao-master',name:'M4L Transicao Master',type:'audio_effect',width:320,dependencies:['src/m4l-transicao-master.js'],build};
