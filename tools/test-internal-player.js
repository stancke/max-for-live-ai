'use strict';
const fs=require('fs'),vm=require('vm'),assert=require('assert');
let playing=1,beat=0,bytes=[];
class LiveAPI { constructor(){this.id=1;} get(p){return p==='is_playing'?[playing]:p==='tempo'?[120]:[beat];} }
const c={LiveAPI,outlet(i,v){bytes.push(v)},post(){}};vm.createContext(c);vm.runInContext(fs.readFileSync('src/m4l-internal-player.js','utf8'),c);
c.pattern(JSON.stringify({length:4,notes:[{pitch:60,start_time:0,duration:0.5,velocity:90},{pitch:64,start_time:1,duration:0.5,velocity:80}]}));
c.bang();assert.deepStrictEqual(bytes,[144,60,90]);bytes=[];beat=.5;c.bang();assert.deepStrictEqual(bytes,[128,60,0]);bytes=[];beat=1;c.bang();assert.deepStrictEqual(bytes,[144,64,80]);bytes=[];playing=0;c.bang();assert.deepStrictEqual(bytes,[128,64,0]);bytes=[];playing=1;beat=4;c.bang();assert.deepStrictEqual(bytes,[144,60,90]);bytes=[];c.stop();assert.deepStrictEqual(bytes,[128,60,0]);
// O primeiro poll pode ocorrer depois da cabeça do compasso.
bytes=[];beat=0.02;c.pattern(JSON.stringify({length:4,notes:[{pitch:60,start_time:0,duration:0.25,velocity:90}]}));c.bang();assert.deepStrictEqual(bytes,[144,60,90]);bytes=[];beat=.25;c.bang();assert.deepStrictEqual(bytes,[128,60,0]);
// Reinício após loop também recupera a nota da cabeça.
bytes=[];beat=3.99;c.bang();beat=0.01;c.bang();assert.deepStrictEqual(bytes,[144,60,90]);bytes=[];c.stop();assert.deepStrictEqual(bytes,[128,60,0]);
console.log('OK: notas, transporte, inicio tardio, loop e desligamento.');
