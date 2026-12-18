'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { build } = require('../devices/m4l-painel-dj');

const names = ['LOW', 'Médios', 'HIGH', 'Filtro DJ'];
const tracks = [
  { name: 'CANAL A', group: 99, eq: [-14, 0, 3, 0], volume: 0.8 },
  { name: 'CANAL B', group: 99, eq: [0, 0, 0, 0], volume: 0.7 },
  { name: 'CANAL A', group: 88, eq: [0, 0, 0, 0], volume: 0.6 },
];
const outputs = [];
const writes = [];

class LiveAPI {
  constructor(path) {
    this.unquotedpath = path;
    this.id = path === 'live_set' ? 1 : 0;
    const match = /^live_set tracks (\d+)(?: (.*))?$/.exec(path);
    if (!match) return;
    this.index = Number(match[1]);
    this.track = tracks[this.index];
    this.tail = match[2] || '';
    this.id = 10 + this.index * 100;
    if (this.tail === 'group_track') this.id = this.track.group;
    if (this.tail === 'devices 0') this.id += 1;
    if (this.tail === 'devices 1') this.id += 2;
    if (this.tail === 'devices 0 canonical_parent') this.id = this.track.eqParent || this.id;
    const band = /^devices 0 parameters (\d+)$/.exec(this.tail);
    if (band) {
      this.band = Number(band[1]);
      this.id += 3 + this.band;
    }
    this.volume = this.tail === 'mixer_device volume';
    if (this.volume) this.id += 20;
  }

  getcount(property) {
    if (property === 'tracks') return tracks.length;
    if (property === 'devices') return this.track.missingEq ? 0 : 2;
    if (property === 'parameters') return names.length;
    throw Error(property);
  }

  get(property) {
    switch (property) {
      case 'name':
        if (this.tail === 'devices 0') return ['M4L DJ EQ Filter'];
        if (this.tail === 'devices 1') return ['M4L Transicao Deck'];
        return [names[this.band] || this.track.name];
      case 'has_audio_input': return [1];
      case 'is_foldable': return [0];
      case 'is_active': return [this.track.bypassEq ? 0 : 1];
      case 'is_enabled': return [this.track.disabledBand === this.band && !this.volume ? 0 : 1];
      case 'min': return [this.volume ? 0 : this.band === 3 ? -1 : -70];
      case 'max': return [this.volume ? 1.25 : this.band === 3 ? 1 : 6];
      case 'value': return [this.volume ? this.track.volume : this.track.eq[this.band]];
      default: throw Error(property);
    }
  }

  set(property, value) {
    assert.equal(property, 'value');
    if (this.volume) this.track.volume = value;
    else this.track.eq[this.band] = value;
    writes.push([this.index, this.tail, value]);
  }

  call(method, value) {
    assert.equal(method, 'str_for_value');
    assert(this.volume);
    return [value.toFixed(2) + ' dB'];
  }
}

const context = vm.createContext({
  LiveAPI, jsarguments: ['m4l-transicao-master.js', 'panel'],
  outlet: (...args) => outputs.push(args), post() {},
});
vm.runInContext(fs.readFileSync(require.resolve('../src/m4l-transicao-master'), 'utf8'), context);
const received = (deck, key, message, value) =>
  outputs.some(entry => entry[0] === 2 && entry[1] === deck && entry[2] === key && entry[3] === message && entry[4] === value);

assert.equal(context.outlets, 4);
context.mixerSync(99);
assert.equal(writes.length, 0, 'abrir o mixer não deve alterar áudio ou volume');
assert(received('A', 'Agudos', 'set', 0.5));
assert(received('A', 'Graves', 'set', -0.2));
assert(received('A', 'VolumeText', 'set', '0.80 dB'));
context.mixerSet('A', 'Agudos', 2);
context.mixerSet('B', 'Medios', -0.5);
context.mixerSet('A', 'Filtro', -0.75);
context.mixerSet('B', 'Filtro', 0.4);
context.mixerSet('B', 'Volume', 0.5);
assert.deepEqual(tracks[0].eq, [-14, 0, 6, -0.75]);
assert.deepEqual(tracks[1].eq, [0, -35, 0, 0.4]);
assert.equal(tracks[1].volume, 0.625);
assert.deepEqual(tracks[2].eq, [0, 0, 0, 0]);
context.mixerSet('A', 'Filtro', 0.01);
assert.equal(tracks[0].eq[3], 0);

context.job = { inTrack: { id: 10 }, outTrack: { id: 110 }, style: 'criativa' };
context.mixerSet('A', 'Graves', -1);
assert.equal(tracks[0].eq[0], -14, 'o EQ continua sob comando da transição');
context.mixerSet('A', 'Filtro', 0.5);
context.mixerSet('A', 'Volume', 0.4);
assert.equal(tracks[0].eq[3], 0.5);
assert.equal(tracks[0].volume, 0.5);
context.mixerSync(99);
assert(received('A', 'Graves', 'active', 0));
assert(received('A', 'Filtro', 'active', 1));
context.job = null;

tracks[0].eqParent = 110;
context.mixerSet('A', 'Filtro', -1);
assert.equal(tracks[0].eq[3], 0.5, 'um dispositivo que mudou de faixa não pode mais ser controlado');
delete tracks[0].eqParent;
tracks[1].missingEq = true;
tracks[0].disabledBand = 2;
context.mixerSync(99);
assert(received('B', 'status', 'set', 'Instale o DJ EQ Filter'));
assert(received('A', 'Agudos', 'active', 0));
context.mixerSet('B', 'Volume', 0);
assert.equal(tracks[1].volume, 0, 'o fader funciona mesmo sem o efeito de EQ');
context.mixerClose();
const writesAtClose = writes.length;
context.mixerSet('B', 'Volume', 1);
assert.equal(writes.length, writesAtClose);

const root = build().patcher;
const rootControls = root.boxes.filter(({ box }) => box.presentation);
assert.deepEqual(rootControls.map(({ box }) => box.text), ['Abrir painel DJ']);
const popup = root.boxes.find(({ box }) => box.patcher).box.patcher;
const boxes = new Map(popup.boxes.map(({ box }) => [box.id, box]));
assert.equal(boxes.size, popup.boxes.length);
const visible = [...boxes.values()].filter(box => box.presentation);
assert.deepEqual(visible.map(box => box.maxclass), ['live.comment']);
assert(![...boxes.values()].some(box => box.maxclass === 'jweb'));
assert([...boxes.values()].some(box => box.varname === 'consoleToWeb'));
assert([...boxes.values()].some(box => box.varname === 'consoleFromWeb'));
assert([...boxes.values()].some(box => box.text === 'v8 m4l-dj-console.js #0-djwave-a #0-djwave-b m4l-dj-console.html'));
assert.equal([...boxes.values()].filter(box => box.text?.startsWith('buffer~ ')).length, 2);
for (const { patchline: { source: [from, outlet], destination: [to, inlet] } } of popup.lines) {
  assert(outlet < boxes.get(from).numoutlets, 'porta de saída inválida em ' + from);
  assert(inlet < boxes.get(to).numinlets, 'porta de entrada inválida em ' + to);
}

console.log('OK: mixer A/B, isolamento por grupo, filtros, faders, sincronização e prioridade da transição.');

const pending = new Set();
const messages = [];
const browserConnections = [];
let browsers = 0;
let apiCalls = 0;
let reads = 0;
let now = 0;
function advance() {
  const task = [...pending].sort((a, b) => a.at - b.at)[0];
  if (!task) return;
  now = task.at;
  pending.delete(task);
  task.run();
}
class MaxTask {
  constructor(run) { this.run = run; }
  schedule(ms) { this.at = now + ms; pending.add(this); }
  cancel() { pending.delete(this); }
  freepeer() { this.cancel(); }
}
class MaxBuffer {
  framecount() { return 16000000; }
  channelcount() { return 1; }
  peek(_, __, count) { reads++; return Array(count).fill(0.5); }
  freepeer() {}
}
const desk = vm.createContext({
  patcher: {
    newdefault: () => { browsers++; return { valid: true, message() {} }; },
    getnamed: name => name,
    hiddenconnect: (...connection) => browserConnections.push(connection),
  },
  jsarguments: ['m4l-dj-console.js', 'a', 'b', 'm4l-dj-console.html'],
  Date: class extends Date { static now() { return now; } },
  File: class { isopen = false; },
  Task: MaxTask,
  Buffer: MaxBuffer,
  LiveAPI: class { constructor(path) { apiCalls++; this.id = path === 'this_device' ? 42 : 0; } },
  post() {},
  outlet: (...message) => messages.push(message),
});
vm.runInContext(fs.readFileSync(require.resolve('../src/m4l-dj-console'), 'utf8'), desk);
desk.tick();
assert.equal(browsers + apiCalls + pending.size, 0, 'inserção inativa');
desk.bounds(0, 0, 1920, 1080);
desk.tick();
assert.equal(browsers + apiCalls, 0, 'o navegador espera a janela e a Live API espera a página');
advance();
assert.equal(browsers, 1);
assert.equal(browserConnections.length, 2);
assert(messages.some(message => message[1] === 'readfile'));
assert(!messages.some(message => message[0] === 4), 'polling desligado até pageReady');
desk.pageReady();
assert(messages.some(message => message[0] === 4 && message[1] === 1));
desk.bounds(0, 0, 1920, 1080);
assert.equal(browsers, 1, 'reabrir reutiliza a janela');

desk.waveform('A', 'A.wav', 32000000, 640);
desk.waveform('B', 'B.mp3', 16000000, 320);
now += 400;
desk.waveform('A', 'A.wav', 32000000, 640);
desk.waveform('B', 'B.mp3', 16000000, 320);
const imports = () => messages.filter(message => ['read', 'import'].includes(message[1]));
assert.equal(imports().length, 1, 'uma importação de áudio por vez');
assert.equal(imports()[0][1], 'read', 'usa o leitor nativo para PCM');
assert(messages.some(message => message[1] === 'name' && message[2] === 'm4l-djwave-42-A'));
assert(messages.some(message => message[1] === 'sizeinsamps' && message[2] === 16 * 1024 * 1024));
assert(imports()[0][4] < 640000, 'usa uma prévia parcial para arquivos muito longos');
assert.equal(imports()[0][5], 1, 'prévia mono');
desk.waveReady('A');
assert.equal(reads, 0, 'leitura de amostras adiada');
advance();
assert.equal(reads, 32, 'cada tarefa tem um lote limitado');
while (pending.size) advance();
assert.equal(reads, 320, 'uma única chamada por ponto de forma de onda');
desk.waveform('B', 'B.mp3', 16000000, 320);
assert.equal(imports().length, 2, 'libera o segundo deck quando a análise do primeiro acaba');
assert.equal(imports()[1][1], 'import', 'mantém o importador para áudio comprimido');
desk.waveReady('B');
advance();
desk.consoleClose();
assert.equal(pending.size, 0, 'fecha e cancela a análise pendente');
assert.deepEqual(messages.findLast(message => message[0] === 4), [4, 0]);
console.log('OK: inicialização sob demanda, temporizadores suspensos e prévia de áudio em lotes de 32.');

const layout = require('../src/tension-engine-controls.json');
const feedback = [];
function tensionInstance(id) {
  const events = [];
  const controls = new Map([['tension_intensity', 75]]);
  const ctx = vm.createContext({
    LiveAPI: class { constructor() { this.id = id; } get() { return [1]; } },
    Task: MaxTask,
    File: class {
      isopen = true;
      eof = 10000;
      readstring() { return JSON.stringify(layout); }
      close() {}
    },
    patcher: {
      getnamed(name) {
        return {
          valid: controls.has(name),
          message(type, value) {
            if (type === 'int') controls.set(name, value);
            ctx.setting(name.slice(8), controls.get(name));
          },
        };
      },
    },
    messnamed: (...args) => feedback.push(args),
    outlet(index, mode) {
      events.push([index, mode]);
      ctx.localMode(index === 0 ? mode : 0);
    },
    post() {},
  });
  vm.runInContext(fs.readFileSync(require.resolve('../src/m4l-tension-remote'), 'utf8'), ctx);
  return { ctx, events, controls };
}
const a = tensionInstance(101);
const b = tensionInstance(102);
a.ctx.setting('intensity', 60);
for (const instance of [a, b]) {
  instance.ctx.tensionQuery(42, 101);
  instance.ctx.tensionQuery(42, 102);
}
assert.deepEqual(feedback.filter(event => event[1] === 'tensionState').map(event => event[3]), [101, 102]);
assert.equal(JSON.parse(feedback[0][4]).values.intensity, 60);
for (const instance of [a, b]) instance.ctx.tensionPress(42, 101, 3, 7);
assert.deepEqual(a.events, [[0, 3]]);
assert.deepEqual(b.events, []);
a.ctx.progress(34.2);
assert.deepEqual(feedback.at(-1).slice(1), ['tensionMotion', 42, 101, 3, 34]);
a.ctx.tensionPress(42, 101, 4, 8);
a.ctx.tensionRelease(42, 101, 7);
assert.deepEqual(a.events.at(-1), [0, 4], 'soltura antiga não cancela novo efeito');
a.ctx.tensionKeep(42, 101, 8);
advance();
assert.deepEqual(a.events.at(-1), [1, 4], 'perda do heartbeat desativa a subida');
b.ctx.tensionSet(42, 102, 'intensity', 91);
assert.equal(b.controls.get('tension_intensity'), 91);
assert.equal(a.controls.get('tension_intensity'), 75);
b.ctx.tensionPress(42, 102, 2, 9);
b.ctx.tensionDetach(42, 102);
assert.deepEqual(b.events, [[0, 2], [1, 2]]);
assert.equal(pending.size, 0);

a.ctx.tensionPress(42, 101, 1, 10, 1);
a.ctx.tensionRelease(42, 101, 10);
a.ctx.tensionKeep(42, 101, 10);
assert.equal(pending.size, 0, 'automático não depende do heartbeat');
a.ctx.progress(100);
assert.deepEqual(a.events.at(-1), [0, 1], 'amostra antiga de progresso é descartada');
a.ctx.progress(35);
a.ctx.progress(99.99);
assert.deepEqual(feedback.at(-1).slice(1), ['tensionMotion', 42, 101, 1, 99]);
a.ctx.tensionDetach(42, 101);
a.ctx.progress(100);
assert.deepEqual(a.events.at(-1), [1, 1], 'termina aos 100% mesmo fora da aba');
a.ctx.tensionQuery(42, 101);
assert.equal(JSON.parse(feedback.at(-1)[4]).progress, 100);
assert.equal(JSON.parse(feedback.at(-1)[4]).mode, 0);
a.ctx.tensionPress(42, 101, 1, 11, 1);
a.ctx.progress(20);
a.ctx.tensionPress(42, 101, 1, 12, 1);
assert.deepEqual(a.events.at(-1), [1, 1], 'segundo toque cancela a subida automática');

const engine = require('../devices/tension-engine').build().patcher;
const engineBoxes = engine.boxes.map(({ box }) => box);
const remote = engineBoxes.find(box => box.text === 'v8 m4l-tension-remote.js');
const receive = engineBoxes.find(box => box.text === 'receive m4l-tension-control-v1');
assert(remote && receive);
assert.equal(engineBoxes.filter(box => box.text?.startsWith('prepend setting ')).length, 21);
assert.equal(engineBoxes.filter(box => box.varname?.startsWith('tension_')).length, 21);
assert(engine.lines.some(({ patchline }) => patchline.source[0] === remote.id && patchline.source[1] === 1 &&
  engineBoxes.find(box => box.id === patchline.destination[0]).text === 'if $i1 == $i2 then 0'));
console.log('OK: Tension Engine isolado por dispositivo, parâmetros, progresso, libertação e timeout.');

const meterLevels = { 11: 0, 12: 0.72 };
desk.LiveAPI = class {
  constructor(path) {
    this.unquotedpath = path;
    this.id = ({ 'this_device': 42, 'track A': 11, 'track B': 12,
      'track A group_track': 99, 'track B group_track': 99,
      'track A devices 0': 101, 'track B devices 0': 102 })[path] || 0;
  }
  get(property) {
    if (property === 'name') return [this.id === 11 ? 'CANAL A' : this.id === 12 ? 'CANAL B' : 'Tension Engine'];
    if (property === 'is_active') return [1];
    if (property === 'output_meter_level') return [meterLevels[this.id]];
    throw Error(property);
  }
  getcount(property) { assert.equal(property, 'devices'); return 1; }
};
vm.runInContext("opened=true; ready=true; groupId=99; channels={A:new LiveAPI('track A'),B:new LiveAPI('track B')}", desk);
const priorMessages = messages.length;
desk.pageMode('tension');
assert.deepEqual(messages.slice(priorMessages).filter(m => m[0] === 5), [
  [5, 'tensionQuery', 42, 101], [5, 'tensionQuery', 42, 102],
]);
desk.tensionState(42, 101, '{}');
desk.tensionState(42, 102, '{"automaticSupported":true}');
desk.tensionPress('A', 1, 8);
assert.deepEqual(messages.at(-1), [5, 'tensionPress', 42, 101, 1, 8, 0]);
desk.tensionPress('B', 2, 9, 1);
assert.deepEqual(messages.at(-1), [5, 'tensionPress', 42, 102, 2, 9, 1]);
desk.tensionSet('B', 'intensity', 50);
assert.deepEqual(messages.at(-1), [5, 'tensionSet', 42, 102, 'intensity', 50]);
desk.tensionMotion(42, 102, 1, 20);
assert.deepEqual(JSON.parse(messages.at(-1)[2]), { deck: 'B', mode: 1, progress: 20 });
const beforeMix = messages.length;
desk.pageMode('mix');
assert(!messages.slice(beforeMix).some(m => m[1] === 'tensionDetach'));
vm.runInContext(`
  makeDeckState = () => ({ connected: true });
  sdkCache.main = { id: 1, get() { throw Error('VU não deve consultar o master'); } };
  sdkCache.until = Infinity;
  sdkCache.volume = { get() { return [0.5]; } };
  sdkCache.cross = { get() { return [0.5]; } };
  sdkCache.lastVolume = 0.5;
`, desk);
desk.tick();
const latestLevels = () => JSON.parse(messages.findLast(m => m[1] === 'consoleState')[2]).level;
assert.deepEqual(latestLevels(), [0, 0.72], 'somente B acende o VU direito');
meterLevels[11] = 0.65;
meterLevels[12] = 0;
desk.tick();
assert.deepEqual(latestLevels(), [0.65, 0], 'somente A acende o VU esquerdo');
meterLevels[12] = 0.42;
desk.tick();
assert.deepEqual(latestLevels(), [0.65, 0.42], 'os dois decks acendem os VUs independentes');
desk.tensionPress('B', 5, 10, 1);
assert.deepEqual(messages.at(-1), [5, 'tensionPress', 42, 102, 5, 10, 1]);
desk.consoleClose();
assert(messages.some(m => m.join(' ') === '5 tensionDetach 42 101'));
assert(messages.some(m => m.join(' ') === '5 tensionDetach 42 102'));
assert.equal(pending.size, 0);
console.log('OK: tela do DJ endereça corretamente as duas instâncias.');
