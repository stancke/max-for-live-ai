'use strict';
const {PatchBuilder}=require('../src/patch');
function build(){
 const p=new PatchBuilder({deviceType:'audio_effect',width:340,title:'M4L DJ EQ Filter'});
 p.comment('DJ EQ  |  3 BANDAS + FILTRO',{rect:[5,5,330,17]});
 const params=[['LOW','Graves',18],['MID','Medios',98],['HIGH','Agudos',178]].map(([label,name,x])=>{
  p.comment(label,{rect:[x,30,65,14]});return p.dial({name,shortname:label,min:-70,max:6,initial:0,unitstyle:4,rect:[x,48,65,65],annotation:'Ganho da banda em dB; mínimo silencia a banda.'});
 });
 p.comment('FILTER',{rect:[258,30,70,14]});
 const filter=p.dial({name:'Filtro DJ',shortname:'Filter',min:-1,max:1,initial:0,unitstyle:1,rect:[260,48,65,65],annotation:'Esquerda: passa-graves. Centro: neutro. Direita: passa-agudos.'});
 p.comment('LPF    •    HPF',{rect:[250,118,85,16]});
 p.comment('LOW       MID       HIGH',{rect:[8,137,235,15]});
 const input=p.audioIn([390,20,55,20]),output=p.audioOut([390,600,55,20]);
 function smooth(control,expr,x,y,initial=0){const e=p.obj(expr,{rect:[x,y,200,20]});const pack=p.obj('pack f 20',{rect:[x,y+25,70,20]});const line=p.obj('line~ '+initial,{rect:[x,y+50,60,20]});p.connect(control,0,e,0);p.connect(e,0,pack,0);p.connect(pack,0,line,0);return line;}
 const gains=params.map((c,i)=>smooth(c,'expr pow(10., $f1 / 20.) * ($f1 > -69.9)',400+i*210,90,1));
 const lpFreq=smooth(filter,'expr 80. * pow(100., max(0., min(1., $f1 + 1.)))',400,200);
 const hpFreq=smooth(filter,'expr 30. * pow(200., max(0., min(1., $f1)))',610,200);
 const lpMix=smooth(filter,'expr min(1., max(0., -$f1 * 10.))',820,200);
 const hpMix=smooth(filter,'expr min(1., max(0., $f1 * 10.))',1030,200);
 const dryMix=smooth(filter,'expr max(0., 1. - max($f1, -$f1) * 10.)',1240,200,1);
 function obj(text,x,y){return p.obj(text,{rect:[x,y,100,20]});}
 for(let c=0;c<2;c++){
  const x=400+c*500;
  const low=obj('onepole~ 250',x,330),hiLow=obj('onepole~ 2500',x+110,330),mid=obj('-~',x+110,360),high=obj('-~',x+220,360);
  p.connect(input,c,low,0);p.connect(input,c,hiLow,0);p.connect(hiLow,0,mid,0);p.connect(low,0,mid,1);p.connect(input,c,high,0);p.connect(hiLow,0,high,1);
  const lg=obj('*~',x,390),mg=obj('*~',x+110,390),hg=obj('*~',x+220,390),sum1=obj('+~',x,420),sum2=obj('+~',x,450);
  for(const [sig,gain,mul] of [[low,gains[0],lg],[mid,gains[1],mg],[high,gains[2],hg]]){p.connect(sig,0,mul,0);p.connect(gain,0,mul,1);}
  p.connect(lg,0,sum1,0);p.connect(mg,0,sum1,1);p.connect(sum1,0,sum2,0);p.connect(hg,0,sum2,1);
  const lpf=obj('onepole~',x,480),hplow=obj('onepole~',x+110,480),hpf=obj('-~',x+220,480);
  p.connect(sum2,0,lpf,0);p.connect(lpFreq,0,lpf,1);p.connect(sum2,0,hplow,0);p.connect(hpFreq,0,hplow,1);p.connect(sum2,0,hpf,0);p.connect(hplow,0,hpf,1);
  const dry=obj('*~',x,510),wetL=obj('*~',x+110,510),wetH=obj('*~',x+220,510),mix1=obj('+~',x,540),mix2=obj('+~',x,570);
  for(const [sig,gain,mul] of [[sum2,dryMix,dry],[lpf,lpMix,wetL],[hpf,hpMix,wetH]]){p.connect(sig,0,mul,0);p.connect(gain,0,mul,1);}
  p.connect(dry,0,mix1,0);p.connect(wetL,0,mix1,1);p.connect(mix1,0,mix2,0);p.connect(wetH,0,mix2,1);p.connect(mix2,0,output,c);
 }
 const device=p.thisDevice([390,10,80,20]),init=p.message('bang',{rect:[480,10,50,20]});p.connect(device,0,init,0);for(const control of [...params,filter])p.connect(init,0,control,0);
 return p.finish();
}
module.exports={slug:'m4l-dj-eq-filter',name:'M4L DJ EQ Filter',type:'audio_effect',width:340,build};
