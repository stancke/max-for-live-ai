'use strict';
const fs=require('fs'),vm=require('vm'),assert=require('assert');
let masterGroup=true,sourceTrack=3,outputs=[];
const parents={1:0,2:1,3:2,4:0};
class LiveAPI {
 constructor(path){this.id=0;this.type='';this.unquotedpath=path;
  if(path==='this_device canonical_parent'){this.id=90;this.type='Chain';this.unquotedpath='chain';return;}
  if(path==='chain canonical_parent'){this.id=91;this.type='Device';this.unquotedpath='rack';return;}
  if(path==='rack canonical_parent'){this.id=sourceTrack;this.type='Track';this.unquotedpath='track '+sourceTrack;return;}
  let m=path.match(/^track (\d+)( group_track)?$/);if(m){let id=Number(m[1]);if(m[2])id=parents[id];this.id=id||0;this.type='Track';this.unquotedpath='track '+id;}
 }
 get(name){if(name==='is_foldable')return [masterGroup?1:0];throw Error(name);}
}
function context(file){const c={LiveAPI,outlet(...a){outputs.push(a)},post(){}};vm.createContext(c);vm.runInContext(fs.readFileSync(file,'utf8'),c);return c;}
const receiver=context('src/m4l-group-receiver.js');receiver.msg_int(1);assert.equal(outputs.length,1);outputs=[];receiver.msg_int(2);assert.equal(outputs.length,1);outputs=[];receiver.msg_int(4);assert.equal(outputs.length,0);receiver.msg_int(0);assert.equal(outputs.length,0);
const master=context('src/m4l-group-master.js');sourceTrack=1;master.generate();assert(outputs.some(x=>x[0]===1&&x[1]===1));outputs=[];masterGroup=false;master.generate();assert(!outputs.some(x=>x[0]===1));assert(outputs.some(x=>String(x[2]).includes('faixa de grupo')));
for(const f of ['m4l-drum-generator','m4l-bassline-generator','m4l-harmonia','m4l-mono-101','m4l-acid-303']){
 const mod=require('../devices/'+f),patch=mod.build().patcher, boxes=patch.boxes.map(x=>x.box),lines=patch.lines.map(x=>x.patchline);const box=text=>boxes.find(x=>x.text===text);const has=(a,b)=>lines.some(l=>l.source[0]===a.id&&l.destination[0]===b.id);
 const receive=box('receive m4l-generator-group-v1'), checker=box('v8 m4l-group-receiver.js'), defer=boxes.find(b=>b.text==='deferlow'&&has(receive,b)), enable=boxes.find(b=>b.text==='1'&&has(checker,b));assert(receive&&checker&&defer&&has(defer,checker)&&enable,f);assert(mod.dependencies.includes('src/m4l-group-receiver.js'));
}
console.log('OK: grupos, subgrupos, racks, isolamento e conexoes dos cinco geradores.');
