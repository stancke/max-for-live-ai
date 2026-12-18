'use strict';

const { PatchBuilder } = require('../src/patch');
const name = 'M4L Painel DJ';
const windowSize = [1460, 750];
const pageFile = 'm4l-dj-console.html';

function relay(p, source, selector, target, rect, outlet = 0) {
  const message = p.message(selector, { rect });
  p.connect(source, outlet, message, 0);
  p.connect(message, 0, target, 0);
  return message;
}

function prepend(p, source, outlet, selector, target, rect) {
  const box = p.obj('prepend ' + selector, { rect });
  p.connect(source, outlet, box, 0);
  p.connect(box, 0, target, 0);
}

function buildPanel() {
  const [width, height] = windowSize;
  const p = new PatchBuilder({ deviceType: 'audio_effect', width });
  const inlet = (index, rect) => p.add({
    maxclass: 'inlet', index, numinlets: 0, numoutlets: 1, outlettype: [''], patching_rect: rect,
  });
  const open = inlet(1, [20, 33, 25, 25]);
  const init = inlet(2, [65, 33, 25, 25]);
  const close = p.add({ maxclass: 'outlet', index: 1, numinlets: 1, numoutlets: 0, patching_rect: [108, 570, 25, 25] });
  const viewport = p.obj('deferlow', { varname: 'consoleToWeb', rect: [800, 25, 74, 22] });
  p.comment('Carregando painel DJ…', {
    rect: [18, 16, 490, 24], justification: 0,
    extra: { varname: 'consoleLoading', textcolor: [0.88, 0.90, 0.93, 1] },
  });
  const library = p.obj('v8 m4l-biblioteca-lib.js console', { outlets: 4, rect: [205, 243, 200, 22] });
  const transition = p.obj('v8 m4l-transicao-master.js panel', { outlets: 4, rect: [219, 369, 199, 22] });
  const desk = p.obj('v8 m4l-dj-console.js #0-djwave-a #0-djwave-b ' + pageFile, {
    outlets: 6, rect: [470, 422, 365, 22],
  });
  const window = p.obj('thispatcher', { outlets: 2, rect: [674, 478, 77, 22] });

  const launch = p.obj('t b b', { outlets: 2, rect: [20, 75, 75, 22] });
  const ready = p.obj('gate 1', { inlets: 2, rect: [102, 67, 52, 22] });
  const screen = p.obj('screensize', { outlets: 2, rect: [20, 107, 78, 22] });
  p.connect(open, 0, ready, 1);
  relay(p, init, '1', ready, [114, 36, 35, 22]);
  p.connect(ready, 0, launch, 0);
  relay(p, launch, 'window flags float, window flags nomenu, window flags nogrow, window flags nozoom, window exec',
    window, [485, 33, 275, 22], 1);
  p.connect(launch, 0, screen, 0);
  prepend(p, screen, 0, 'bounds', desk, [20, 139, 99, 22]);
  const routeUi = p.obj('route pageReady closeWindow url title', {
    outlets: 5, varname: 'consoleFromWeb', rect: [799, 384, 206, 22],
  });
  relay(p, routeUi, 'pageReady', desk, [1045, 460, 81, 22]);
  relay(p, routeUi, 'close', close, [107, 536, 45, 22], 1);

  const libCommands = ['browse', 'selectLine', 'loadA', 'loadB', 'playA', 'playB', 'previous', 'next'];
  const routeLib = p.obj('route ' + libCommands.join(' '), { outlets: libCommands.length + 1, rect: [800, 507, 537, 22] });
  p.connect(routeUi, 4, routeLib, 0);
  libCommands.forEach((command, index) => {
    const rect = [810 + (index % 5) * 105, 574 + 32 * Math.floor(index / 5), 96, 22];
    if (command === 'selectLine') prepend(p, routeLib, index, command, library, rect);
    else relay(p, routeLib, command, library, rect, index);
  });
  const routeTransition = p.obj('routepass mixerSet startTransition transitionClips', { outlets: 4, rect: [799, 541, 257, 22] });
  p.connect(routeLib, libCommands.length, routeTransition, 0);
  p.connect(routeTransition, 0, transition, 0);
  p.connect(routeTransition, 1, transition, 0);
  p.connect(routeTransition, 2, transition, 0);
  p.connect(routeTransition, 3, desk, 0);

  ['libraryTitle', 'libraryStatus', 'transitionStatus'].forEach((selector, index) => {
    const route = p.obj('route set', { outlets: 2, rect: [389, 68 + index * 27, 68, 22] });
    p.connect(index === 2 ? transition : library, index === 1 ? 1 : 0, route, 0);
    prepend(p, route, 0, selector, viewport, [477, 68 + index * 27, 140, 22]);
    if (index === 2) p.connect(route, 1, viewport, 0);
  });
  const fromLibrary = p.obj('route deckLoaded mixerSync', { outlets: 3, rect: [204, 288, 180, 22] });
  p.connect(library, 2, fromLibrary, 0);
  prepend(p, fromLibrary, 0, 'deckLoaded', desk, [479, 298, 134, 22]);
  prepend(p, fromLibrary, 1, 'context', desk, [479, 328, 125, 22]);
  prepend(p, fromLibrary, 1, 'mixerSync', transition, [219, 331, 126, 22]);
  p.connect(library, 3, viewport, 0);
  const effectBus = p.obj('send m4l-transition-v1', { outlets: 0, rect: [219, 412, 145, 22] });
  p.connect(transition, 1, effectBus, 0);
  prepend(p, transition, 2, 'mix', viewport, [218, 446, 91, 22]);
  p.connect(desk, 0, viewport, 0);
  p.connect(desk, 3, window, 0);
  const tensionSend = p.obj('send m4l-tension-control-v1', { outlets: 0, rect: [470, 478, 185, 22] });
  const tensionReceive = p.obj('receive m4l-tension-feedback-v1', { inlets: 0, rect: [470, 362, 205, 22] });
  const tensionDefer = p.obj('deferlow', { rect: [470, 392, 65, 22] });
  p.connect(desk, 5, tensionSend, 0);
  p.connect(tensionReceive, 0, tensionDefer, 0);
  p.connect(tensionDefer, 0, desk, 0);

  ['A', 'B'].forEach((deck, index) => {
    const buffer = p.obj('buffer~ #0-djwave-' + deck.toLowerCase(), {
      outlets: 2, outlettype: ['float', 'bang'], rect: [470 + 165 * index, 541, 145, 22],
    });
    p.connect(desk, index + 1, buffer, 0);
    relay(p, buffer, 'waveReady ' + deck, desk, [470 + 165 * index, 577, 94, 22], 1);
  });

  const transitionClock = p.obj('qmetro 50', { rect: [20, 201, 74, 22] });
  p.connect(transition, 3, transitionClock, 0);
  p.connect(transitionClock, 0, transition, 0);
  const uiClock = p.obj('qmetro 200', { rect: [20, 322, 80, 22] });
  const mixerClock = p.obj('qmetro 3200', { rect: [20, 390, 87, 22] });
  const valueClock = p.obj('qmetro 600', { rect: [20, 611, 80, 22] });
  const uiReady = p.obj('sel 1', { outlets: 2, rect: [20, 282, 48, 22] });
  const started = p.obj('t b b', { outlets: 2, rect: [80, 282, 45, 22] });
  p.connect(desk, 4, uiReady, 0);
  p.connect(uiReady, 0, started, 0);
  relay(p, started, 'mixerContext', library, [127, 270, 82, 22], 1);
  relay(p, started, 'refresh', library, [127, 298, 57, 22]);
  for (const clock of [uiClock, mixerClock, valueClock]) p.connect(desk, 4, clock, 0);
  relay(p, uiClock, 'tick', desk, [113, 322, 45, 22]);
  relay(p, mixerClock, 'mixerContext', library, [111, 391, 86, 22]);
  relay(p, valueClock, 'mixerPoll', transition, [110, 611, 74, 22]);
  const cpu = p.obj('adstatus cpu', { outlets: 2, rect: [114, 422, 83, 22] });
  p.connect(mixerClock, 0, cpu, 0);
  prepend(p, cpu, 0, 'cpu', viewport, [113, 454, 83, 22]);
  const closed = p.obj('closebang', { rect: [20, 452, 65, 22] });
  relay(p, closed, 'consoleClose', desk, [70, 485, 81, 22]);
  relay(p, closed, 'mixerClose', transition, [160, 485, 79, 22]);

  const panel = p.finish().patcher;
  delete panel.project;
  delete panel.devicewidth;
  delete panel.openrect;
  return Object.assign(panel, {
    rect: [120, 120, width, height], bglocked: 1, locked_bgcolor: [0.03, 0.03, 0.04, 1],
    toolbarvisible: 0, statusbarvisible: 0, enablehscroll: 0, enablevscroll: 0,
  });
}

function build() {
  const p = new PatchBuilder({ deviceType: 'audio_effect', width: 136, title: name });
  const launch = p.textButton({
    name: 'Abrir painel DJ', shortname: 'Abrir painel', text: 'Abrir painel DJ',
    rect: [8, 61, 120, 34],
  });
  const panel = p.obj('p "DJ Mixer Pro"', { inlets: 2, outlets: 1, rect: [275, 96, 104, 22] });
  panel.patcher = buildPanel();
  const open = p.obj('deferlow', { rect: [175, 61, 65, 22] });
  p.connect(launch, 0, open, 0);
  p.connect(open, 0, panel, 0);
  const ready = p.obj('deferlow', { rect: [175, 127, 65, 22] });
  p.connect(p.thisDevice([50, 127, 87, 22]), 0, ready, 0);
  p.connect(ready, 0, panel, 1);
  const close = p.obj('pcontrol', { rect: [401, 96, 55, 22] });
  p.connect(panel, 0, close, 0);
  p.connect(close, 0, panel, 0);
  const input = p.audioIn([175, 193, 55, 22]);
  const output = p.audioOut([175, 248, 58, 22]);
  p.connect(input, 0, output, 0);
  p.connect(input, 1, output, 1);
  return p.finish();
}

module.exports = {
  slug: 'm4l-painel-dj', name, type: 'audio_effect',
  dependencies: ['src/m4l-biblioteca-lib.js', 'src/m4l-transicao-master.js', 'src/m4l-dj-console.js', 'src/' + pageFile],
  build,
};
