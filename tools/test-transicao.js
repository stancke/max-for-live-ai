'use strict';
const fs=require('fs'),vm=require('vm'),assert=require('assert');
let beat=0,now=0,playing=[0,-1],params=[[-3,-2,1],[-4,-1,2]],actions=[],outputs=[];
let names=['LOW','MID','HIGH'];
let clips=[{1:'Entrada A',2:'Última A'},{1:'Entrada B',2:'Última B'}];
class LiveAPI{
 constructor(path){this.path=path;this.unquotedpath=path;this.id=1;let t=path.match(/^live_set tracks (\d+)(?: (.*))?$/);if(t){this.track=+t[1];this.rest=t[2]||'';this.id=10+this.track;if(this.rest==='group_track')this.id=99;if(this.rest.startsWith('clip_slots ')){this.index=Number(this.rest.split(' ')[1]);this.id=200+this.track*10+this.index+(this.rest.endsWith(' clip')?100:0);}} }
 getcount(prop){if(this.path==='live_set'&&prop==='tracks')return 2;if(prop==='devices')return 2;if(prop==='parameters')return 3;if(prop==='clip_slots')return 3;throw Error('getcount '+this.path+' '+prop);}
 get(prop){if(this.path==='live_set'){return [{signature_numerator:4,signature_denominator:4,current_song_time:beat,is_playing:1,loop:0}[prop]];}
 if(prop==='name'){if(this.rest==='')return ['CANAL '+(this.track?'B':'A')];if(this.rest==='devices 0')return ['M4L DJ EQ Filter'];if(this.rest==='devices 1')return ['M4L Transicao Deck'];if(this.rest.endsWith(' clip'))return [clips[this.track][this.index]];let m=this.rest.match(/^devices 0 parameters (\d+)$/);if(m)return [names[+m[1]]];}
 if(prop==='playing_slot_index')return [playing[this.track]];if(prop==='fired_slot_index')return [-1];if(prop==='is_active'||prop==='is_audio_clip')return [1];if(prop==='has_clip')return [clips[this.track][this.index]?1:0];if(prop==='value'){let m=this.rest.match(/parameters (\d+)$/);return [params[this.track][+m[1]]];}throw Error('get '+this.path+' '+prop);}
 set(prop,v){let m=this.rest.match(/parameters (\d+)$/);assert.equal(prop,'value');params[this.track][+m[1]]=v;}
 call(...a){actions.push([this.path,...a]);}
}
class DateMock extends Date {static now(){return now;}}
const c={LiveAPI,Date:DateMock,Math,jsarguments:['m4l-transicao-master.js','panel'],outlet(...v){outputs.push(v)},post(){}};vm.createContext(c);vm.runInContext(fs.readFileSync('src/m4l-transicao-master.js','utf8'),c);
c.bars(2);c.generate();assert(actions.some(a=>a[0]==='live_set tracks 1 clip_slots 2'&&a[1]==='fire'));assert.equal(params[1][0],-70);c.bang();assert.equal(c.job.phase,'waiting');playing[1]=2;c.bang();assert.equal(c.job.phase,'running');
for(let i=1;i<=16;i++){beat=i;c.bang();}assert.equal(c.job.phase,'finishing');now=101;c.bang();assert.equal(c.job,null);assert.deepStrictEqual(params,[[-3,-2,1],[-4,-1,2]]);assert(actions.some(a=>a[0]==='live_set tracks 0'&&a[1]==='stop_all_clips'&&a[2]===0));
actions=[];playing=[0,1];c.generate();assert.equal(c.job,null);assert(!actions.length);assert(outputs.some(v=>String(v[2]).includes('dois canais')));
names=['Graves','Medios','Agudos'];playing=[0,-1];c.generate();assert(c.job,'nomes longos aceitos');c.restore();c.job=null;
let ds=[],deckCtx={LiveAPI:class{constructor(p){this.id=10;this.type='Track';this.unquotedpath='track';}},outlet(...v){ds.push(v)},post(){},Math};vm.createContext(deckCtx);vm.runInContext(fs.readFileSync('src/m4l-transicao-deck.js','utf8'),deckCtx);deckCtx.transition(11,'in',0);assert.equal(ds.length,0);deckCtx.transition(10,'in',0);assert(ds.some(v=>v[0]===0&&v[1]===0));assert(ds.some(v=>v[0]===3&&v[1]===1));ds=[];deckCtx.reset(10);assert(ds.some(v=>v[0]===4&&v[1]===1));

actions = [];
outputs = [];
playing = [-1, 2];
c.mixerGroupId = 99;
c.transitionClips('auto');
const list = JSON.parse(outputs.find(output => output[1] === 'transitionClips')[2]);
assert.equal(list.direction, 'BA', 'detecta B como deck de saída');
assert.deepStrictEqual(list.clips.map(clip => clip.title), ['Entrada A', 'Última A']);
c.startTransition('AB', 1, 311, 1, 'brusca');
assert.equal(c.job, null, 'direção explícita exige o deck de saída correspondente');
assert.equal(actions.length, 0);
c.startTransition('BA', 1, 311, 1, 'brusca');
assert.equal(c.job, null, 'rejeita um ID que não corresponde ao clipe do deck de entrada');
assert.equal(actions.length, 0);
c.startTransition('BA', 1, 301, 1, 'brusca');
assert.equal(c.job.length, 8);
assert.deepStrictEqual(actions, [['live_set tracks 0 clip_slots 1', 'fire']]);
assert(outputs.some(entry => entry.slice(1).join(' ') === 'transition 10 in 0 0'));
assert(outputs.some(entry => entry.slice(1).join(' ') === 'transition 11 out 0 0'));
playing[0] = 1;
c.bang();
for (let elapsed = 1; elapsed <= 8; elapsed++) { beat++; c.bang(); }
assert(outputs.some(entry => entry.join(' ') === '0 transitionMeter 50 1'));
now += 101;
c.bang();
assert.deepStrictEqual(actions.at(-1), ['live_set tracks 1', 'stop_all_clips', 0]);
assert.deepStrictEqual(outputs.filter(entry => entry[1] === 'transitionMeter').at(-1), [0, 'transitionMeter', 100, 0]);

actions = [];
playing = [1, -1];
c.transitionClips('auto');
const reverse = JSON.parse(outputs.filter(output => output[1] === 'transitionClips').at(-1)[2]);
assert.equal(reverse.direction, 'AB');
c.startTransition('AB', 1, 311, 0, 'suave');
assert.deepStrictEqual(actions, [['live_set tracks 1 clip_slots 1', 'fire']]);
assert.equal(c.transitionProgress('brusca', 0.4), 0);
assert.equal(c.transitionProgress('brusca', 0.6), 1);
assert.equal(c.transitionProgress('suave', 0.25), 0.15625);
assert.equal(c.transitionProgress('criativa', 0.25), 0.25);

ds = [];
deckCtx.transition(10, 'in', 0.5, 0);
assert.equal(ds[0][1], Math.sin(Math.PI / 4));
assert.deepStrictEqual(ds.slice(1), [[1, 0], [2, 0], [3, 0], [4, 1]]);
console.log('OK: selecao do ultimo clipe, espera, duracao, EQ, encerramento e isolamento.');
