'use strict';
const fs=require('fs'),vm=require('vm'),assert=require('assert');
let beat=0,now=0,playing=[0,-1],params=[[-3,-2,1],[-4,-1,2]],actions=[],outputs=[];
let names=['LOW','MID','HIGH'];
class LiveAPI{
 constructor(path){this.path=path;this.unquotedpath=path;this.id=1;let t=path.match(/^live_set tracks (\d+)(?: (.*))?$/);if(t){this.track=+t[1];this.rest=t[2]||'';this.id=10+this.track;if(this.rest==='group_track')this.id=99;if(this.rest.startsWith('clip_slots '))this.id=200+this.track*10+Number(this.rest.split(' ')[1]);} }
 getcount(prop){if(this.path==='live_set'&&prop==='tracks')return 2;if(prop==='devices')return 2;if(prop==='parameters')return 3;if(prop==='clip_slots')return 3;throw Error('getcount '+this.path+' '+prop);}
 get(prop){if(this.path==='live_set'){return [{signature_numerator:4,signature_denominator:4,current_song_time:beat,is_playing:1,loop:0}[prop]];}
 if(prop==='name'){if(this.rest==='')return ['CANAL '+(this.track?'B':'A')];if(this.rest==='devices 0')return ['M4L DJ EQ Filter'];if(this.rest==='devices 1')return ['M4L Transicao Deck'];let m=this.rest.match(/^devices 0 parameters (\d+)$/);if(m)return [names[+m[1]]];}
 if(prop==='playing_slot_index')return [playing[this.track]];if(prop==='is_active')return [1];if(prop==='has_clip')return [this.rest.endsWith('2')?1:0];if(prop==='value'){let m=this.rest.match(/parameters (\d+)$/);return [params[this.track][+m[1]]];}throw Error('get '+this.path+' '+prop);}
 set(prop,v){let m=this.rest.match(/parameters (\d+)$/);assert.equal(prop,'value');params[this.track][+m[1]]=v;}
 call(...a){actions.push([this.path,...a]);}
}
class DateMock extends Date {static now(){return now;}}
const c={LiveAPI,Date:DateMock,Math,outlet(...v){outputs.push(v)},post(){}};vm.createContext(c);vm.runInContext(fs.readFileSync('src/m4l-transicao-master.js','utf8'),c);
c.bars(2);c.generate();assert(actions.some(a=>a[0]==='live_set tracks 1 clip_slots 2'&&a[1]==='fire'));assert.equal(params[1][0],-70);c.bang();assert.equal(c.job.phase,'waiting');playing[1]=2;c.bang();assert.equal(c.job.phase,'running');
for(let i=1;i<=16;i++){beat=i;c.bang();}assert.equal(c.job.phase,'finishing');now=101;c.bang();assert.equal(c.job,null);assert.deepStrictEqual(params,[[-3,-2,1],[-4,-1,2]]);assert(actions.some(a=>a[0]==='live_set tracks 0'&&a[1]==='stop_all_clips'&&a[2]===0));
actions=[];playing=[0,1];c.generate();assert.equal(c.job,null);assert(!actions.length);assert(outputs.some(v=>String(v[2]).includes('dois canais')));
names=['Graves','Medios','Agudos'];playing=[0,-1];c.generate();assert(c.job,'nomes longos aceitos');c.restore();c.job=null;
let ds=[],deckCtx={LiveAPI:class{constructor(p){this.id=10;this.type='Track';this.unquotedpath='track';}},outlet(...v){ds.push(v)},post(){},Math};vm.createContext(deckCtx);vm.runInContext(fs.readFileSync('src/m4l-transicao-deck.js','utf8'),deckCtx);deckCtx.transition(11,'in',0);assert.equal(ds.length,0);deckCtx.transition(10,'in',0);assert(ds.some(v=>v[0]===0&&v[1]===0));assert(ds.some(v=>v[0]===3&&v[1]===1));ds=[];deckCtx.reset(10);assert(ds.some(v=>v[0]===4&&v[1]===1));
console.log('OK: selecao do ultimo clipe, espera, duracao, EQ, encerramento e isolamento.');
