'use strict';

function connectGeneratorPanel(patch, receiver, toggle, runtime, clock, midiSelector) {
  const order = patch.obj('t b b b', { outlets: 3, rect: [1900, 110, 64, 20] });
  const showEnabled = patch.message('set 1', { rect: [2010, 145, 48, 20] });
  const startClock = patch.message('1', { rect: [1950, 145, 32, 20] });
  const generate = patch.message('internal 1 1', { rect: [1850, 145, 86, 20] });
  patch.connect(receiver, 1, order, 0);
  patch.connect(order, 2, showEnabled, 0);
  patch.connect(showEnabled, 0, toggle, 0);
  patch.connect(order, 1, startClock, 0);
  patch.connect(startClock, 0, clock, 0);
  if (midiSelector) patch.connect(startClock, 0, midiSelector, 0);
  patch.connect(order, 0, generate, 0);
  patch.connect(generate, 0, runtime, 0);
}

module.exports = { connectGeneratorPanel };
