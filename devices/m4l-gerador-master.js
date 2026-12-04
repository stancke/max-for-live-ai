'use strict';
const {PatchBuilder}=require('../src/patch');
function build(){
 const p=new PatchBuilder({deviceType:'audio_effect',width:300,title:'M4L Gerador Master'});
 p.comment('GERADOR MASTER',{rect:[8,6,284,20]});
 p.comment('Gera novos padrões nos devices do grupo.',{rect:[8,35,284,18]});
 const button=p.textButton({name:'Gerar Todos',shortname:'Gerar',text:'GERAR TODOS',rect:[25,65,250,28]});
 p.comment('Coloque este device na faixa de grupo.',{rect:[8,105,284,17]});
 const status=p.add({maxclass:'live.comment',text:'Pronto para gerar.',numinlets:1,numoutlets:0,patching_rect:[8,130,284,20],presentation:1,presentation_rect:[8,130,284,20]});
 const input=p.audioIn([330,20,60,20]),output=p.audioOut([330,60,60,20]);
 p.connect(input,0,output,0);p.connect(input,1,output,1);
 const defer=p.obj('deferlow',{rect:[430,20,65,20]}),msg=p.message('generate',{rect:[430,50,70,20]});
 const runtime=p.obj('v8 m4l-group-master.js',{inlets:1,outlets:2,outlettype:['','int'],rect:[430,80,170,20]});
 const send=p.obj('send m4l-generator-group-v1',{inlets:1,outlets:0,rect:[430,110,180,20]});
 p.connect(button,0,defer,0);p.connect(defer,0,msg,0);p.connect(msg,0,runtime,0);p.connect(runtime,0,status,0);p.connect(runtime,1,send,0);
 return p.finish();
}
module.exports={slug:'m4l-gerador-master',name:'M4L Gerador Master',type:'audio_effect',width:300,dependencies:['src/m4l-group-master.js'],build};
