'use strict';
const fs=require('fs'),vm=require('vm'),assert=require('assert');
let tracks=[{name:'LIVE',group:0,fold:1},{name:'LIB',group:1,slots:['Musica X',null,'Musica Y']},{name:'CANAL A',group:1,slots:['ocupado',null,null]},{name:'CANAL B',group:1,slots:[null,null,null]},{name:'CANAL A',group:9,slots:[null]}],actions=[],out=[];
class LiveAPI{
 constructor(path){this.id=0;this.type='';this.unquotedpath=path;
 if(path==='this_device canonical_parent'){this.id=77;this.type='Chain';this.unquotedpath='chain';return;}
 if(path==='chain canonical_parent'){this.id=2;this.type='Track';this.unquotedpath='live_set tracks 1';return;}
 if(path==='live_set'||path==='live_set view'){this.id=50;return;}
 let scene=path.match(/^live_set scenes (\d+)$/);if(scene){this.id=100+Number(scene[1]);return;}
 let m=path.match(/^live_set tracks (\d+)(?: (group_track|clip_slots (\d+)(?: (clip))?))?$/);if(!m)return;
 let i=Number(m[1]),t=tracks[i];if(!t)return;
 if(m[2]==='group_track'){this.id=t.group;this.type='Track';this.unquotedpath='live_set tracks '+(t.group-1);return;}
 if(m[3]!==undefined){let n=Number(m[3]);this.id=1000+i*100+n;if(m[4]&&!t.slots[n])this.id=0;return;}
 this.id=i+1;this.type='Track';
 }
 get(prop){let m=this.unquotedpath.match(/^live_set tracks (\d+)(?: clip_slots (\d+)(?: (clip))?)?$/);if(!m)throw Error('bad '+this.unquotedpath);let t=tracks[+m[1]],n=+m[2];if(prop==='name')return [m[3]?t.slots[n]:t.name];if(prop==='has_clip')return [t.slots[n]?1:0];if(prop==='is_foldable')return [t.fold||0];if(prop==='has_audio_input')return [t.fold?0:1];throw Error(prop);}
 getcount(prop){if(prop==='tracks')return tracks.length;if(prop==='clip_slots')return tracks[Number(this.unquotedpath.split(' ')[2])].slots.length;throw Error(prop);}
 set(...args){actions.push(['set',this.unquotedpath,...args]);}
 call(...args){actions.push(['call',this.unquotedpath,...args]);if(args[0]==='duplicate_clip_to'){let src=this.unquotedpath.match(/tracks (\d+) clip_slots (\d+)/),id=Number(String(args[1]).slice(3)),t=Math.floor((id-1000)/100),n=(id-1000)%100;assert.equal(tracks[t].slots[n],null);tracks[t].slots[n]=tracks[+src[1]].slots[+src[2]];}}
}
const c={LiveAPI,outlet(...a){out.push(a)},post(){}};vm.createContext(c);vm.runInContext(fs.readFileSync('src/m4l-biblioteca-lib.js','utf8'),c);
c.refresh();assert(out.some(v=>String(v[2]).includes('Musica X')));c.playA();assert.equal(tracks[2].slots[1],'Musica X');assert(actions.some(v=>v[1]==='live_set tracks 2 clip_slots 1'&&v[2]==='fire'));assert.equal(tracks[1].slots[0],'Musica X');
actions=[];c.playB();assert.equal(tracks[3].slots[0],'Musica X');assert(actions.some(v=>v[1]==='live_set tracks 3 clip_slots 0'&&v[2]==='fire'));
actions=[];c.next();c.playA();assert(!actions.some(v=>v[2]==='duplicate_clip_to'));c.next();tracks[2].slots=['ocupado','ocupado','ocupado'];actions=[];c.playA();assert(!actions.some(v=>v[2]==='duplicate_clip_to'));assert(out.some(v=>String(v[2]).includes('sem linha vazia')));
tracks[2].slots[2]=null;tracks.push({name:'CANAL A',group:1,slots:[null]});actions=[];c.playA();assert(!actions.some(v=>v[2]==='duplicate_clip_to'));assert(out.some(v=>String(v[2]).includes('mais de um')));
console.log('OK: biblioteca, decks A/B, primeiro slot vazio, grupo, duplicados e linhas vazias.');
