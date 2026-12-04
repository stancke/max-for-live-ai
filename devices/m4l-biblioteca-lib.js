'use strict';
const {PatchBuilder}=require('../src/patch');
function build(){
 const p=new PatchBuilder({deviceType:'audio_effect',width:360,title:'M4L Biblioteca LIB'});
 p.comment('BIBLIOTECA  |  LIB',{rect:[8,5,344,18]});
 const title=p.add({maxclass:'live.comment',text:'Carregando biblioteca...',fontsize:16,fontface:1,numinlets:1,numoutlets:0,patching_rect:[10,25,340,46],presentation:1,presentation_rect:[10,25,340,46]});
 const prev=p.textButton({name:'Linha Anterior',shortname:'Anterior',text:'< ANTERIOR',rect:[10,78,100,25]});
 const next=p.textButton({name:'Proxima Linha',shortname:'Proxima',text:'PROXIMA >',rect:[115,78,100,25]});
 const playA=p.textButton({name:'Tocar no Canal A',shortname:'Play A',text:'PLAY A',rect:[225,78,60,25]});
 const playB=p.textButton({name:'Tocar no Canal B',shortname:'Play B',text:'PLAY B',rect:[290,78,60,25]});
 const status=p.add({maxclass:'live.comment',text:'Coloque este device na faixa LIB.',numinlets:1,numoutlets:0,patching_rect:[10,116,340,34],presentation:1,presentation_rect:[10,116,340,34]});
 const input=p.audioIn([400,20,55,20]),output=p.audioOut([400,60,55,20]);p.connect(input,0,output,0);p.connect(input,1,output,1);
 const js=p.obj('v8 m4l-biblioteca-lib.js',{inlets:1,outlets:2,outlettype:['',''],rect:[650,160,180,20]});
 for(const [button,method,y] of [[prev,'previous',20],[next,'next',55],[playA,'playA',90],[playB,'playB',125]]){
  const defer=p.obj('deferlow',{rect:[480,y,60,20]}),msg=p.message(method,{rect:[555,y,70,20]});p.connect(button,0,defer,0);p.connect(defer,0,msg,0);p.connect(msg,0,js,0);
 }
 const device=p.thisDevice([850,20,80,20]),initDefer=p.obj('deferlow',{rect:[850,50,60,20]}),init=p.message('refresh',{rect:[850,80,60,20]});
 p.connect(device,0,initDefer,0);p.connect(initDefer,0,init,0);p.connect(init,0,js,0);p.connect(js,0,title,0);p.connect(js,1,status,0);
 return p.finish();
}
module.exports={slug:'m4l-biblioteca-lib',name:'M4L Biblioteca LIB',type:'audio_effect',width:360,dependencies:['src/m4l-biblioteca-lib.js'],build};
