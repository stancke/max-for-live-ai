'use strict';
const fs=require('fs'),vm=require('vm'),assert=require('assert');
let masterGroup=true,sourceTrack=3,sourceDevice=73,outputs=[];
const parents={1:0,2:1,3:2,4:0};
class LiveAPI {
 constructor(path){this.id=0;this.type='';this.unquotedpath=path;
  if(path==='this_device'){this.id=sourceDevice;return;}
  if(path==='live_set'){this.id=1;return;}
  if(path==='this_device canonical_parent'){this.id=90;this.type='Chain';this.unquotedpath='chain';return;}
  if(path==='chain canonical_parent'){this.id=91;this.type='Device';this.unquotedpath='rack';return;}
  if(path==='rack canonical_parent'){this.id=sourceTrack;this.type='Track';this.unquotedpath='track '+sourceTrack;return;}
  let m=path.match(/^track (\d+)( group_track)?$/);if(m){let id=Number(m[1]);if(m[2])id=parents[id];this.id=id||0;this.type='Track';this.unquotedpath='track '+id;}
 }
 get(name){
  if(name==='is_foldable')return [masterGroup?1:0];
  if(name==='is_active')return [1];
  if(name==='name')return [this.path==='this_device'?'Gerador':'Faixa '+this.id];
  if(name==='root_note')return [5];
  if(name==='scale_name')return ['Minor'];
  if(name==='scale_intervals')return [0,2,3,5,7,8,10];
  throw Error(name);
 }
}
let task;
function context(file, extra = {}){
 const c={LiveAPI,outlet(...a){outputs.push(a)},messnamed(...a){outputs.push(a)},post(){},...extra};
 vm.createContext(c);vm.runInContext(fs.readFileSync(file,'utf8'),c);return c;
}
const receiver=context('src/m4l-group-receiver.js');receiver.msg_int(1);assert.equal(outputs.length,1);outputs=[];receiver.msg_int(2);assert.equal(outputs.length,1);outputs=[];receiver.msg_int(4);assert.equal(outputs.length,0);receiver.msg_int(0);assert.equal(outputs.length,0);
const master=context('src/m4l-group-master.js');sourceTrack=1;master.generate();assert(outputs.some(x=>x[0]===1&&x[1]===1));outputs=[];masterGroup=false;master.generate();assert(!outputs.some(x=>x[0]===1));assert(outputs.some(x=>String(x[2]).includes('faixa de grupo')));
sourceTrack=3;
outputs=[];
receiver.scanGenerators(1, 90, 1);
const [bus, selector, targetPanel, scan, data] = outputs.at(-1);
assert.deepStrictEqual([bus, selector, targetPanel, scan], ['m4l-generator-panel-v1', 'generatorFound', 90, 1]);
assert.equal(JSON.parse(data).id, 73);
outputs=[];
receiver.scanGenerators(4, 90, 1);
receiver.generateFor(4, 73);
receiver.generateFor(1, 74);
assert.deepStrictEqual(outputs, []);
receiver.generateFor(1, 73);
receiver.generateFor(1, 73);
assert.deepStrictEqual(outputs, [[1,'bang'],[1,'bang']]);

const panel=context('src/m4l-painel-live.js',{
 jsarguments:['m4l-painel-live.js','m4l-painel-live.html'],
 Task:class{constructor(run){this.run=run;} schedule(){task=this.run;} freepeer(){task=null;}},
});
sourceTrack=1;
sourceDevice=90;
masterGroup=true;
outputs=[];
vm.runInContext('opened = true', panel);
panel.pageReady();
assert(outputs.some(x=>x.join(' ')==='2 scanGenerators 1 90 1'));
panel.generatorFound(90,1,data);
panel.generatorFound(999,1,JSON.stringify({id:78,group:2}));
panel.generatorFound(90,1,JSON.stringify({id:74,group:1,trackName:'BASS'}));
task();
assert.equal(JSON.parse(outputs.at(-1)[2]).scale,'F Minor');
outputs=[];
panel.generateDevice(73);
assert.deepStrictEqual(outputs.filter(x=>x[0]===2),[[2,'generateFor',1,73]]);
outputs=[];
panel.generateGroup(2);
assert.deepStrictEqual(outputs.filter(x=>x[0]===2),[[2,'generateFor',1,73]]);
outputs=[];
panel.generateGroup(0);
assert.deepStrictEqual(outputs.filter(x=>x[0]===2),[[2,'generateFor',1,73],[2,'generateFor',1,74]]);

const controls = [
 { id:101, name:'Device On', options:['Off','On'], min:0, max:1, value:1, enabled:1 },
 { id:102, name:'Style', options:['Techno','Psytrance','House'], min:0, max:2, value:0, enabled:1 },
 { id:103, name:'Bars', options:['1','2','4'], min:0, max:2, value:1, enabled:1 },
 { id:104, name:'Generate', options:['val1','val2'], min:0, max:1, value:0, enabled:1 },
 { id:105, name:'Cutoff', options:[], min:80, max:8000, value:600, enabled:1 },
];
let moved=false;
panel.LiveAPI = class extends LiveAPI {
 constructor(path, target){
  super(path || '');
  if(target==='id 73'){this.id=73;this.unquotedpath='device';}
  if(path==='device canonical_parent'){this.id=3;this.type='Track';this.unquotedpath=moved?'track 4':'track 3';}
  const match=/^device parameters (\d+)$/.exec(path);
  if(match){this.control=controls[Number(match[1])];this.id=this.control.id;}
 }
 getcount(property){assert.equal(property,'parameters');return controls.length;}
 get(property){
  if(!this.control)return super.get(property);
  const param=this.control;
  if(property==='value_items')return param.options;
  if(property==='is_quantized')return [Number(param.options.length>0)];
  if(property==='is_enabled')return [param.enabled];
  return [param[property]];
 }
 call(method,value){assert.equal(method,'str_for_value');return [this.control.options[value]||String(value)];}
 set(property,value){assert.equal(property,'value');this.control.value=value;}
};
outputs=[];
panel.readParameters(73);
const menu=JSON.parse(outputs.at(-1)[3]);
assert.deepStrictEqual(menu.map(p=>p.name),['Style','Bars','Cutoff']);
assert.deepStrictEqual(menu[0].options,['Techno','Psytrance','House']);
panel.setParameter(73,102,1);
assert.equal(controls[1].value,1);
assert.equal(JSON.parse(outputs.at(-1)[3]).display,'Psytrance');
panel.setParameter(73,104,1);
assert.equal(controls[3].value,0);
panel.setParameter(73,105,660.75);
assert.equal(controls[4].value,660.75);
controls[2].enabled=0;
panel.setParameter(73,103,2);
assert.equal(controls[2].value,1);
moved=true;
panel.setParameter(73,102,2);
assert.equal(controls[1].value,1);

for(const f of ['m4l-drum-generator','m4l-bassline-generator','m4l-harmonia','m4l-mono-101','m4l-acid-303']){
 const mod=require('../devices/'+f),patch=mod.build().patcher, boxes=patch.boxes.map(x=>x.box),lines=patch.lines.map(x=>x.patchline);const box=text=>boxes.find(x=>x.text===text);const has=(a,b)=>lines.some(l=>l.source[0]===a.id&&l.destination[0]===b.id);
 const receive=box('receive m4l-generator-group-v1'), checker=box('v8 m4l-group-receiver.js'), defer=boxes.find(b=>b.text==='deferlow'&&has(receive,b)), enable=boxes.find(b=>b.text==='1'&&has(checker,b));assert(receive&&checker&&defer&&has(defer,checker)&&enable,f);assert(mod.dependencies.includes('src/m4l-group-receiver.js'));
 const order=boxes.find(b=>b.text==='t b b b'&&has(checker,b));
 assert(order&&has(order,box('internal 1 1'))&&has(order,box('set 1')),f);
}
for (const file of ['m4l-acid-clip-runtime','m4l-bassline-runtime','m4l-harmonia-runtime','m4l-mono-101-lead']){
 const generator=context('src/'+file+'.js');
 outputs=[];
 generator.follow(0);
 generator.internal(1,1);
 const pattern=JSON.parse(outputs.find(x=>x[1]==='pattern')[2]);
 const allowed=new Set([5,7,8,10,0,1,3]);
 assert(pattern.notes.length&&pattern.notes.every(note=>allowed.has(note.pitch%12)),file);
}
console.log('OK: descoberta, endereçamento, subgrupos, isolamento, conexões e escala do Live.');
