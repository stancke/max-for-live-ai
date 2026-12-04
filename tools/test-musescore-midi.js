'use strict';
const assert=require('assert'),vm=require('vm'),fs=require('fs');
const {parseMidi,executable}=require('../src/m4l-musescore-node');
function chunk(name,b){let h=Buffer.alloc(8);h.write(name);h.writeUInt32BE(b.length,4);return Buffer.concat([h,b]);}
const header=Buffer.from([0,1,0,2,1,224]);
const conductor=Buffer.from([0,0xff,0x2f,0]);
const track=Buffer.from([0,0x90,60,100,0x83,0x60,60,0,0,0x90,64,90,0x83,0x60,0x80,64,0,0,0xff,0x2f,0]);
const midi=Buffer.concat([chunk('MThd',header),chunk('MTrk',conductor),chunk('MTrk',track)]);
const parsed=parseMidi(midi);assert.equal(parsed.length,2);assert.deepEqual(parsed.notes,[{pitch:60,start_time:0,duration:1,velocity:100},{pitch:64,start_time:1,duration:1,velocity:90}]);assert.throws(()=>parseMidi(midi.subarray(0,-1)));assert(executable(),'MuseScore nao localizado');
let calls=[],messages=[],occupied=true;
function LiveAPI(path){this.id=1;this.unquotedpath=path;this.type='Track';if(path.includes('clip_slots'))this.type='ClipSlot';this.get=(key)=>key==='selected_track'?['id',42]:key==='has_midi_input'?1:key==='has_clip'?(occupied?1:0):key==='is_playing'?1:key==='playing_position'?1.25:null;this.getcount=()=>1;this.call=(...a)=>calls.push(a);this.set=(...a)=>calls.push(a);}
let c={LiveAPI,outlet:(...x)=>messages.push(x),post:()=>{},arrayfromargs:x=>Array.from(x)};vm.createContext(c);vm.runInContext(fs.readFileSync('src/m4l-musescore-runtime.js','utf8'),c);c.begin();c.start(parsed.length);for(const n of parsed.notes)c.note(n.pitch,n.start_time,n.duration,n.velocity);c.done();assert.equal(calls.length,0,'slot ocupado nao deve ser alterado');occupied=false;c.begin();c.start(parsed.length);for(const n of parsed.notes)c.note(n.pitch,n.start_time,n.duration,n.velocity);c.done();assert.equal(calls[0][0],'create_clip');assert.equal(calls[0][1],2);assert.equal(calls[1][0],'add_new_notes');assert.equal(calls[1][1].notes.length,2);assert(messages.some(x=>x[0]===1&&x[1]==='commit'));c.tick();assert(messages.some(x=>x[0]===1&&x[1]==='position'&&x[2]===1.25&&x[3]===1));console.log('OK: leitura MIDI, destino, slot ocupado e criacao de clipe simulados.');
