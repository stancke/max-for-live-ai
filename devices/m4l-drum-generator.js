'use strict';
const { connectGeneratorPanel } = require('../src/connect-generator-panel');
const { PatchBuilder } = require('../src/patch');
const { styles } = require('../src/m4l-drum-generator-runtime');

function build() {
  const p = new PatchBuilder({ deviceType: 'midi_effect', width: 360, title: 'M4L Drum Generator' });
  p.comment('DRUM LINE GENERATOR', { rect: [8, 5, 342, 20] });
  p.comment('ESTILO', { rect: [8, 30, 220, 15] });
  p.comment('COMPASSOS (4/4)', { rect: [240, 30, 110, 15] });
  const style = p.menu({ name: 'Style', items: styles, rect: [10, 48, 220, 20] });
  const bars = p.menu({ name: 'Bars', items: ['1', '2', '4', '8', '16'], initial: 2, rect: [245, 48, 70, 20] });
  const generate = p.textButton({ name: 'Generate Drums', shortname: 'Generate', text: 'GERAR CLIPE', rect: [10, 84, 220, 24] });
  p.comment('Usa o primeiro slot vazio da faixa.', { rect: [8, 116, 220, 16] });
  const status = p.add({ maxclass: 'live.comment', text: 'Pronto: primeiro slot vazio da faixa.', numinlets: 1, numoutlets: 0, patching_rect: [8, 137, 344, 18], presentation: 1, presentation_rect: [8, 137, 344, 18] });
  const input = p.midiIn([420, 20, 45, 20]);
  const output = p.midiOut([420, 60, 45, 20]);
  p.connect(input, 0, output, 0);
  const js = p.obj('v8 m4l-drum-generator-runtime.js', { inlets: 1, outlets: 2, outlettype: ['', ''], rect: [590, 210, 200, 20] });
  const styleMsg = p.obj('prepend style', { rect: [450, 100, 85, 20] });
  const barsMsg = p.obj('prepend bars', { rect: [450, 130, 85, 20] });
  const defer = p.obj('deferlow', { rect: [510, 160, 60, 20] });
  const gen = p.message('generate', { rect: [580, 160, 70, 20] });
  const init = p.message('bang', { rect: [700, 50, 50, 20] });
  const device = p.thisDevice([700, 20, 90, 20]);
  p.connect(style, 0, styleMsg, 0); p.connect(styleMsg, 0, js, 0);
  p.connect(bars, 0, barsMsg, 0); p.connect(barsMsg, 0, js, 0);
  // live.text em modo button envia bang, não o número 1.
  p.connect(generate, 0, defer, 0); p.connect(defer, 0, gen, 0); p.connect(gen, 0, js, 0);
  p.connect(device, 0, init, 0); p.connect(init, 0, style, 0); p.connect(init, 0, bars, 0);
  p.connect(js, 0, status, 0);

  p.comment('INTERNO', {rect:[270,88,75,16]});
  const internal=p.toggle({name:'Reproducao Interna',shortname:'Interno',rect:[245,86,20,20]});
  const randomize=p.textButton({name:'Gerar Padrao Interno',shortname:'Gerar',text:'GERAR',rect:[240,108,95,22]});
  const enableInternal=p.message('1',{rect:[850,270,35,20]});
  const groupReceive=p.obj('receive m4l-generator-group-v1',{inlets:0,outlets:1,outlettype:[''],rect:[1900,20,190,20]});
  const groupDefer=p.obj('deferlow',{rect:[1900,50,65,20]});
  const groupCheck=p.obj('v8 m4l-group-receiver.js',{inlets:1,outlets:2,outlettype:['bang','bang'],rect:[1900,80,180,20]});
  p.connect(groupReceive,0,groupDefer,0);p.connect(groupDefer,0,groupCheck,0);p.connect(groupCheck,0,enableInternal,0);
  p.connect(randomize,0,enableInternal,0); p.connect(enableInternal,0,internal,0);
  const internalPrep=p.obj('prepend internal',{rect:[850,300,110,20]});
  const internalDefer=p.obj('deferlow',{rect:[850,330,65,20]});
  const player=p.obj('v8 m4l-internal-player.js',{inlets:1,outlets:1,outlettype:['int'],rect:[850,390,180,20]});
  const clock=p.obj('qmetro 2',{rect:[1040,330,70,20]});
  const pushInternal=p.message('outputvalue',{rect:[1040,300,80,20]});
  p.connect(internal,0,internalPrep,0); p.connect(internalPrep,0,internalDefer,0); p.connect(internalDefer,0,js,0);
  p.connect(internal,0,clock,0); p.connect(clock,0,player,0); p.connect(js,1,player,0); p.connect(player,0,output,0);
  p.connect(device,0,pushInternal,0); p.connect(pushInternal,0,internal,0);
  connectGeneratorPanel(p, groupCheck, internal, js, clock);
  return p.finish();
}
module.exports = { slug: 'm4l-drum-generator', name: 'M4L Drum Generator', type: 'midi_effect', width: 360, dependencies: ['src/m4l-drum-generator-runtime.js', 'src/m4l-internal-player.js', 'src/m4l-group-receiver.js'], build };
