'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { PatchBuilder } = require('../src/patch');

const width = 780;
const { modes, globals } = require('../src/tension-engine-controls.json');

function embeddedDSP(patch) {
  const code = fs.readFileSync(path.join(__dirname, '../src/tension-engine.genexpr'), 'utf8');
  const inlets = ['Left', 'Right', 'Mode', 'Cycles', 'Depth', 'Tempo BPM', 'Quarter notes per bar', 'Host phase', 'Transport'];
  const outlets = ['Left', 'Right', 'Progress'];
  const genBoxes = [{
    box: {
      id: 'obj-1',
      maxclass: 'codebox',
      numinlets: inlets.length,
      numoutlets: outlets.length,
      outlettype: Array(outlets.length).fill(''),
      patching_rect: [20, 66, 680, 340],
      code,
    },
  }];
  const genLines = [];
  for (const [index, name] of inlets.entries()) {
    const id = `obj-${index + 2}`;
    genBoxes.push({ box: {
      id, maxclass: 'newobj', text: `in ${index + 1} @comment "${name}"`,
      numinlets: 0, numoutlets: 1, outlettype: [''],
      patching_rect: [20 + index * 76, 20, 40, 22],
    } });
    genLines.push({ patchline: { source: [id, 0], destination: ['obj-1', index] } });
  }
  for (const [index, name] of outlets.entries()) {
    const id = `obj-${inlets.length + index + 2}`;
    genBoxes.push({ box: {
      id, maxclass: 'newobj', text: `out ${index + 1} @comment ${name}`,
      numinlets: 1, numoutlets: 0, outlettype: [],
      patching_rect: [20 + index * 110, 440, 55, 22],
    } });
    genLines.push({ patchline: { source: ['obj-1', index], destination: [id, 0] } });
  }
  return patch.obj('gen~', {
    inlets: inlets.length,
    outlets: outlets.length,
    outlettype: Array(outlets.length).fill('signal'),
    rect: [20, 425, 385, 22],
    patcher: {
      fileversion: 1,
      appversion: patch.patcher.appversion,
      classnamespace: 'dsp.gen',
      rect: [0, 0, 720, 490],
      boxes: genBoxes,
      lines: genLines,
    },
  });
}

function numberBox(patch, name, rect, min, max, initial, unitstyle, annotation) {
  return patch.present(patch.add({
    maxclass: 'live.numbox',
    numinlets: 1,
    numoutlets: 2,
    outlettype: ['', 'float'],
    parameter_enable: 1,
    patching_rect: rect,
    varname: name,
    annotation,
    saved_attribute_attributes: {
      valueof: {
        parameter_longname: name,
        parameter_shortname: name,
        parameter_type: max - min > 255 ? 0 : 1,
        parameter_mmin: min,
        parameter_mmax: max,
        parameter_initial_enable: 1,
        parameter_initial: [initial],
        parameter_unitstyle: unitstyle,
      },
    },
  }), rect);
}

function build() {
  const patch = new PatchBuilder({ deviceType: 'audio_effect', width, title: 'Tension Engine' });
  patch.patcher.description = 'Cinco efeitos de tensão para tocar segurando um botão.';
  const dsp = embeddedDSP(patch);
  const settings = [];
  const remoteControls = [];

  function label(text, rect, fontsize, textcolor, justification = 0) {
    return patch.comment(text, {
      rect,
      justification,
      extra: { fontsize, fontname: 'Arial Bold', textcolor, ignoreclick: 1 },
    });
  }

  const ink = [0.92, 0.95, 0.98, 1];
  const muted = [0.69, 0.76, 0.83, 1];
  const accent = [0.42, 0.84, 0.86, 1];
  const background = [0.08, 0.11, 0.16, 1];
  const tile = [0.15, 0.19, 0.25, 1];
  function panel(rect, bgcolor) {
    return patch.present(patch.add({
      maxclass: 'panel',
      numinlets: 1,
      numoutlets: 0,
      mode: 0,
      rounded: 4,
      bgcolor,
      border: 0,
      background: 1,
      ignoreclick: 1,
      patching_rect: rect,
    }), rect);
  }

  panel([0, 0, width, 164], background);
  label('TENSION ENGINE', [12, 7, 210, 24], 19, ink);
  label('Segure para subir · solte para cortar', [12, 32, 246, 16], 11, muted);
  label('CICLOS', [266, 8, 98, 15], 10, muted);
  label('INTENSIDADE', [393, 8, 98, 15], 10, muted);
  label('CORTE DE GRAVES', [510, 8, 112, 15], 10, muted);
  label('PROGRESSO', [637, 8, 130, 15], 10, muted);
  const cycles = numberBox(patch, globals[0][0], [266, 27, 42, 19], ...globals[0][3].slice(0, 2), globals[0][2], globals[0][3][2], 'Duração da subida de 1 a 8 ciclos. Cada ciclo tem 4 compassos.');
  label('× 4 comp.', [312, 27, 61, 18], 10, muted);
  const intensity = numberBox(patch, globals[1][0], [393, 27, 92, 19], ...globals[1][3].slice(0, 2), globals[1][2], globals[1][3][2], 'Intensidade máxima dos cinco efeitos.');
  const lowCut = numberBox(patch, globals[2][0], [510, 27, 104, 19], ...globals[2][3].slice(0, 2), globals[2][2], globals[2][3][2], 'Passa-altas na saída inteira enquanto um botão estiver pressionado.');

  function registerRemote(control, key) {
    control.varname = 'tension_' + key;
    remoteControls.push([control, key]);
  }
  registerRemote(cycles, 'cycles');
  registerRemote(intensity, 'intensity');

  function bindSetting(control, parameter, x, y) {
    const message = patch.obj(`prepend ${parameter}`, { rect: [x, y, 164, 22] });
    patch.connect(control, 0, message, 0);
    patch.connect(message, 0, dsp, 0);
    settings.push(control);
    registerRemote(control, parameter);
  }
  bindSetting(lowCut, 'bass_cut', 20, 570);

  // Press selects a mode directly. Only releasing the active mode clears it.
  const releaseMode = patch.obj('if $i1 == $i2 then 0', {
    inlets: 2, rect: [170, 256, 131, 22],
  });
  const modeState = patch.obj('t i i', { rect: [110, 289, 45, 22] });
  patch.connect(releaseMode, 0, modeState, 0);
  patch.connect(modeState, 1, releaseMode, 1);

  for (const [index, [name, description, color, options]] of modes.entries()) {
    const x = 12 + index * 153;
    const rect = [x, 54, 144, 31];
    panel(rect, tile);
    label(name, [x, 54, 144, 17], 12, color, 1);
    label(description, [x, 70, 144, 13], 10, ink, 1);
    const button = patch.present(patch.add({
      maxclass: 'ubutton',
      numinlets: 1,
      numoutlets: 4,
      outlettype: ['bang', 'bang', 'list', 'int'],
      hilite: 1,
      toggle: 0,
      stay: 0,
      hltcolor: [...color.slice(0, 3), 0.26],
      patching_rect: rect,
      annotation: `${name} · ${description}. Segure para aplicar e solte para cortar.`,
    }), rect);
    const press = patch.message(String(index + 1), { rect: [x, 183, 35, 22] });
    const release = patch.message(String(index + 1), { rect: [x + 40, 213, 35, 22] });
    patch.connect(button, 1, press, 0);
    patch.connect(button, 0, release, 0);
    patch.connect(press, 0, modeState, 0);
    patch.connect(release, 0, releaseMode, 0);
    for (const [row, [shortname, parameter, initial, values]] of options.entries()) {
      const y = 90 + row * 18;
      const rect = [x + 78, y, 66, 16];
      const displayName = `${name} ${shortname}`;
      label(shortname, [x, y, 76, 16], 10, muted);
      let control;
      if (typeof values[0] === 'string') {
        control = patch.menu({ name: displayName, shortname, rect, initial, items: values });
      } else {
        const [min, max, unitstyle] = values;
        control = numberBox(patch, displayName, rect, min, max, initial, unitstyle, displayName);
        control.saved_attribute_attributes.valueof.parameter_shortname = shortname;
      }
      bindSetting(control, parameter, 20 + index * 180, 605 + row * 27);
    }
  }

  const progressRect = [637, 30, 126, 12];
  const progress = patch.present(patch.add({
    maxclass: 'slider',
    numinlets: 1,
    numoutlets: 1,
    outlettype: [''],
    ignoreclick: 1,
    orientation: 1,
    size: 101,
    bgcolor: tile,
    knobcolor: accent,
    patching_rect: progressRect,
  }), progressRect);

  const input = patch.audioIn([20, 371, 70, 22]);
  const output = patch.audioOut([20, 525, 70, 22]);
  for (let channel = 0; channel < 2; channel += 1) {
    patch.connect(input, channel, dsp, channel);
    patch.connect(dsp, channel, output, channel);
  }

  function signal(source, outlet, inlet, initial, x) {
    const sig = patch.obj(`sig~ ${initial}`, { rect: [x, 371, 59, 22] });
    patch.connect(source, outlet, sig, 0);
    patch.connect(sig, 0, dsp, inlet);
  }

  signal(modeState, 0, 2, 0, 110);
  signal(cycles, 0, 3, 1, 180);
  // The second outlet is the normalized 0–1 value.
  signal(intensity, 1, 4, 0.75, 250);

  const ready = patch.thisDevice([350, 180, 90, 22]);
  const setPath = patch.message('goto live_set', { rect: [445, 180, 90, 22] });
  const song = patch.obj('live.path', { rect: [445, 212, 70, 22] });
  patch.connect(ready, 0, setPath, 0);
  patch.connect(setPath, 0, song, 0);

  function observe(property, x) {
    const observer = patch.obj(`live.observer ${property}`, {
      inlets: 2, outlets: 2, rect: [x, 252, 180, 22],
    });
    patch.connect(song, 0, observer, 1);
    return observer;
  }

  const tempo = observe('tempo', 445);
  const numerator = observe('signature_numerator', 630);
  const denominator = observe('signature_denominator', 815);
  const playing = observe('is_playing', 1000);
  const signature = patch.obj('pak 4 4', { inlets: 2, rect: [630, 283, 75, 22] });
  const meter = patch.obj('unpack i i', { rect: [630, 312, 75, 22] });
  const barLength = patch.obj('expr $i1 * 4. / ($i2 + ($i2 == 0))', {
    inlets: 2, rect: [630, 341, 205, 22],
  });
  patch.connect(numerator, 0, signature, 0);
  patch.connect(denominator, 0, signature, 1);
  patch.connect(signature, 0, meter, 0);
  patch.connect(meter, 1, barLength, 1);
  patch.connect(meter, 0, barLength, 0);
  signal(tempo, 0, 5, '120.', 445);
  signal(barLength, 0, 6, '4.', 630);
  signal(playing, 0, 8, 0, 1000);
  const phase = patch.obj('plugphasor~', { rect: [815, 371, 80, 22], outlettype: ['signal'] });
  patch.connect(phase, 0, dsp, 7);

  const sample = patch.obj('snapshot~ 40', { rect: [133, 466, 85, 22] });
  const percent = patch.obj('* 100.', { rect: [133, 496, 52, 22], outlettype: ['float'] });
  const setProgress = patch.obj('prepend set', { rect: [133, 526, 80, 22] });
  patch.connect(dsp, 2, sample, 0);
  patch.connect(sample, 0, percent, 0);
  patch.connect(percent, 0, setProgress, 0);
  patch.connect(setProgress, 0, progress, 0);

  const outputValues = patch.message('outputvalue', { rect: [350, 210, 76, 22] });
  patch.connect(ready, 0, outputValues, 0);
  const controls = [cycles, intensity, ...settings];
  patch.patcher.parameters = Object.fromEntries(controls.map((control) => {
    patch.connect(outputValues, 0, control, 0);
    const names = control.saved_attribute_attributes.valueof;
    return [control.id, [names.parameter_longname, names.parameter_shortname, 0]];
  }));

  const receive = patch.obj('receive m4l-tension-control-v1', { inlets: 0, rect: [1450, 170, 198, 22] });
  const defer = patch.obj('deferlow', { rect: [1450, 201, 65, 22] });
  const remote = patch.obj('v8 m4l-tension-remote.js', { outlets: 2, rect: [1450, 232, 172, 22] });
  patch.connect(receive, 0, defer, 0);
  patch.connect(defer, 0, remote, 0);
  patch.connect(remote, 0, modeState, 0);
  patch.connect(remote, 1, releaseMode, 0);
  function feedback(control, selector, x, y) {
    const message = patch.obj('prepend ' + selector, { rect: [x, y, 190, 22] });
    patch.connect(control, 0, message, 0);
    patch.connect(message, 0, remote, 0);
  }
  feedback(modeState, 'localMode', 1450, 270);
  const progressDefer = patch.obj('deferlow', { rect: [1450, 300, 65, 22] });
  patch.connect(percent, 0, progressDefer, 0);
  feedback(progressDefer, 'progress', 1450, 330);
  remoteControls.forEach(([control, key], index) => {
    feedback(control, 'setting ' + key, 1450 + 210 * (index % 3), 370 + 27 * Math.floor(index / 3));
  });
  return patch.finish();
}

module.exports = {
  slug: 'tension-engine', name: 'Tension Engine', type: 'audio_effect', width,
  dependencies: ['src/m4l-tension-remote.js', 'src/tension-engine-controls.json'], build,
};
