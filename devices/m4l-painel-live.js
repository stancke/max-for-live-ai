'use strict';

const { PatchBuilder } = require('../src/patch');
const name = 'M4L Painel LIVE';
const page = 'm4l-painel-live.html';

function buildWindow() {
  const p = new PatchBuilder({ deviceType: 'audio_effect', width: 1020 });
  const runtime = p.obj('v8 m4l-painel-live.js ' + page, { outlets: 3, rect: [30, 180, 345, 22] });
  const input = p.add({ maxclass: 'inlet', index: 1, numinlets: 0, numoutlets: 1, outlettype: [''], patching_rect: [30, 25, 25, 25] });
  const screen = p.obj('screensize', { outlets: 2, rect: [30, 60, 80, 22] });
  const bounds = p.obj('prepend bounds', { rect: [30, 95, 105, 22] });
  const host = p.obj('thispatcher', { outlets: 2, rect: [215, 218, 80, 22] });
  const toWeb = p.obj('deferlow', { varname: 'generatorToWeb', rect: [410, 218, 65, 22] });
  const fromWeb = p.obj('routepass pageReady refresh generateDevice generateGroup readParameters setParameter', {
    varname: 'generatorFromWeb', outlets: 7, rect: [410, 130, 530, 22],
  });
  const dispatch = p.obj('send m4l-generator-group-v1', { outlets: 0, rect: [30, 218, 175, 22] });
  const replies = p.obj('receive m4l-generator-panel-v1', { inlets: 0, rect: [188, 25, 185, 22] });
  const replyDefer = p.obj('deferlow', { rect: [188, 60, 70, 22] });
  const close = p.obj('closebang', { rect: [505, 25, 75, 22] });
  const closed = p.message('panelClosed', { rect: [505, 60, 88, 22] });
  p.connect(input, 0, screen, 0);
  p.connect(screen, 0, bounds, 0);
  p.connect(bounds, 0, runtime, 0);
  p.connect(runtime, 0, toWeb, 0);
  p.connect(runtime, 1, host, 0);
  p.connect(runtime, 2, dispatch, 0);
  for (let index = 0; index < 6; index++) p.connect(fromWeb, index, runtime, 0);
  p.connect(replies, 0, replyDefer, 0);
  p.connect(replyDefer, 0, runtime, 0);
  p.connect(close, 0, closed, 0);
  p.connect(closed, 0, runtime, 0);

  const window = p.finish().patcher;
  delete window.project;
  delete window.devicewidth;
  delete window.openrect;
  return Object.assign(window, {
    rect: [90, 90, 1020, 660], bglocked: 1, locked_bgcolor: [0.035, 0.045, 0.065, 1],
    toolbarvisible: 0, statusbarvisible: 0, enablehscroll: 0, enablevscroll: 0,
  });
}

function build() {
  const p = new PatchBuilder({ deviceType: 'audio_effect', width: 148, title: name });
  const button = p.textButton({ name: 'Abrir painel LIVE', shortname: 'Abrir', text: 'Abrir painel LIVE', rect: [8, 61, 132, 34] });
  const window = p.obj('p "Painel LIVE"', { outlets: 0, rect: [350, 56, 105, 22] });
  window.patcher = buildWindow();
  const ready = p.message('1', { rect: [242, 102, 32, 22] });
  const gate = p.obj('gate 1', { inlets: 2, rect: [202, 61, 58, 22] });
  const open = p.obj('deferlow', { rect: [273, 61, 65, 22] });
  p.connect(p.thisDevice([110, 102, 91, 22]), 0, ready, 0);
  p.connect(ready, 0, gate, 0);
  p.connect(button, 0, gate, 1);
  p.connect(gate, 0, open, 0);
  p.connect(open, 0, window, 0);
  const input = p.audioIn([202, 150, 65, 22]);
  const output = p.audioOut([202, 205, 65, 22]);
  p.connect(input, 0, output, 0);
  p.connect(input, 1, output, 1);
  return p.finish();
}

module.exports = {
  name, slug: 'm4l-painel-live', type: 'audio_effect',
  dependencies: ['src/m4l-painel-live.js', 'src/' + page],
  build,
};
