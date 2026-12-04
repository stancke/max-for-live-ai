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

context.job = { inTrack: { id: 10 }, outTrack: { id: 110 } };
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
  LiveAPI: class { constructor() { apiCalls++; this.id = 0; } },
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
desk.waveform('B', 'B.wav', 16000000, 320);
now += 400;
desk.waveform('A', 'A.wav', 32000000, 640);
desk.waveform('B', 'B.wav', 16000000, 320);
const imports = () => messages.filter(message => message[1] === 'import');
assert.equal(imports().length, 1, 'uma importação de áudio por vez');
assert(imports()[0][4] < 640000, 'usa uma prévia parcial para arquivos muito longos');
assert.equal(imports()[0][5], 1, 'prévia mono');
desk.waveReady('A');
assert.equal(reads, 0, 'leitura de amostras adiada');
advance();
assert.equal(reads, 32, 'cada tarefa tem um lote limitado');
while (pending.size) advance();
assert.equal(reads, 320, 'uma única chamada por ponto de forma de onda');
desk.waveform('B', 'B.wav', 16000000, 320);
assert.equal(imports().length, 2, 'libera o segundo deck quando a análise do primeiro acaba');
desk.waveReady('B');
advance();
desk.consoleClose();
assert.equal(pending.size, 0, 'fecha e cancela a análise pendente');
assert.deepEqual(messages.findLast(message => message[0] === 4), [4, 0]);
console.log('OK: inicialização sob demanda, temporizadores suspensos e prévia de áudio em lotes de 32.');
