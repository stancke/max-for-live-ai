inlets = 1;
outlets = 6;

const decks = ['A', 'B'];
const loaded = { A: null, B: null };
const waves = { A: {}, B: {} };
const bufferNames = { A: jsarguments[1], B: jsarguments[2] };
const pageFile = jsarguments[3];
const patch = this.patcher;
const clipCache = { A: {}, B: {} };
const sdkCache = {};
const maxWaveFrames = 16 * 1024 * 1024;
let groupId = 0;
let channels = {};
let cueReturn = -1;
let lastState = '';
let opened = false;
let ready = false;
let view = null;
let viewTask = null;
let viewAttempt = 0;
let visiblePage = 'mix';
let screen = null;
let lastError = '';
const tension = { A: {}, B: {} };
let tensionPanel = 0;
let tensionTask = null;

function send(key, value) {
  outlet(0, key, JSON.stringify(value));
}

function action(run) {
  try { run(); }
  catch (error) { outlet(0, 'notice', String(error.message || error)); }
}

function number(api, property) { return Number(api.get(property)); }
function text(api, property) {
  const value = api.get(property);
  return Array.isArray(value) ? value.join(' ') : String(value || '');
}
function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
function getPath(api, suffix) { return new LiveAPI(api.unquotedpath + ' ' + suffix); }
function master() { return sdkCache.main?.id ? sdkCache.main : (sdkCache.main = new LiveAPI('live_set master_track')); }

function context(id) {
  groupId = Number(id) || 0;
  const matches = { A: [], B: [] };
  const returns = [];
  if (groupId) {
    const song = new LiveAPI('live_set');
    for (let index = 0, total = song.getcount('tracks'); index < total; index++) {
      const track = getPath(song, 'tracks ' + index);
      if (!track.id) continue;
      const name = text(track, 'name').trim().toUpperCase();
      if ((name === 'CANAL A' || name === 'CANAL B') &&
          Number(getPath(track, 'group_track').id) === groupId && number(track, 'has_audio_input') === 1) {
        matches[name.slice(-1)].push(track);
      }
    }
    for (let index = 0, total = song.getcount('return_tracks'); index < total; index++) {
      const channel = getPath(song, 'return_tracks ' + index);
      if (channel.id && text(channel, 'name').trim().toUpperCase() === 'DJ CUE') returns.push(index);
    }
  }
  const previousChannels = channels;
  channels = {};
  for (const deck of decks) {
    if (matches[deck].length === 1) channels[deck] = matches[deck][0];
    if (channels[deck]?.id !== previousChannels[deck]?.id) clipCache[deck] = {};
  }
  sdkCache.until = 0;
  cueReturn = returns.length === 1 ? returns[0] : -1;
  if (tensionVisible() && decks.some(deck => channels[deck]?.id !== previousChannels[deck]?.id)) tensionRefresh();
}

function channelFor(deck) {
  const channel = channels[deck];
  if (!channel || !channel.id || text(channel, 'name').trim().toUpperCase() !== 'CANAL ' + deck ||
      Number(getPath(channel, 'group_track').id) !== groupId) throw Error('CANAL ' + deck + ' indisponível no grupo da LIB.');
  return channel;
}

function slotAt(channel, index, count) {
  if (!Number.isInteger(index) || index < 0 || index >= (count ?? channel.getcount('clip_slots'))) return null;
  const slot = getPath(channel, 'clip_slots ' + index);
  return slot.id && number(slot, 'has_clip') === 1 ? slot : null;
}

function deckLoaded(deck, index) {
  action(() => {
    const slot = slotAt(channelFor(deck), index);
    if (slot) loaded[deck] = { slot: slot, pending: true };
    clipCache[deck] = {};
    tick();
  });
}

function selectedSlot(channel, deck, playingIndex, search) {
  const previous = loaded[deck];
  if (previous && previous.pending && previous.slot.id && number(previous.slot, 'has_clip') === 1) {
    if (Number(slotAt(channel, playingIndex)?.id) === Number(previous.slot.id)) previous.pending = false;
    else if (playingIndex < 0) return previous.slot;
  }
  const playing = slotAt(channel, playingIndex);
  if (playing) {
    if (!previous?.pending) loaded[deck] = { slot: playing };
    return playing;
  }
  if (previous?.slot.id && number(previous.slot, 'has_clip') === 1 &&
      Number(getPath(previous.slot, 'canonical_parent').id) === Number(channel.id)) return previous.slot;
  const count = Number(channel.getcount('clip_slots'));
  if (search && search.count !== count) {
    search.count = count;
    search.next = count - 1;
  }
  if (search && search.next < 0 && Date.now() < search.retryAt) return null;
  const first = search && search.next >= 0 ? search.next : count - 1;
  const last = search ? Math.max(0, first - 15) : 0;
  for (let index = first; index >= last; index--) {
    const slot = slotAt(channel, index, count);
    if (slot) {
      loaded[deck] = { slot };
      return slot;
    }
  }
  if (search) {
    search.next = last - 1;
    if (search.next < 0) search.retryAt = Date.now() + 5000;
  }
  return null;
}

function cueSend(channel) {
  if (cueReturn < 0) return null;
  const target = new LiveAPI('live_set return_tracks ' + cueReturn);
  if (!target.id || text(target, 'name').trim().toUpperCase() !== 'DJ CUE') return null;
  const parameter = getPath(channel, 'mixer_device sends ' + cueReturn);
  return parameter.id ? parameter : null;
}

function normalized(parameter) {
  return parameter.id ? (number(parameter, 'value') - number(parameter, 'min')) /
    (number(parameter, 'max') - number(parameter, 'min')) : 0;
}

function setNormalized(parameter, value) {
  if (!parameter.id || number(parameter, 'is_enabled') !== 1) throw Error('Parâmetro indisponível no Live.');
  const min = number(parameter, 'min');
  parameter.set('value', min + clamp(value, 0, 1) * (number(parameter, 'max') - min));
}

function makeDeckState(deck, tempo, now) {
  const channel = channels[deck];
  if (!channel?.id) { waveform(deck, ''); return { connected: false }; }
  const cache = clipCache[deck];
  const playingIndex = number(channel, 'playing_slot_index');
  if (playingIndex !== cache.index || !(now < cache.until) || (cache.clip && !cache.clip.id)) {
    if (!cache.search || playingIndex !== cache.index) cache.search = {};
    cache.index = playingIndex;
    cache.until = now + 1200;
    const slot = selectedSlot(channel, deck, playingIndex, cache.search);
    if (!slot && cache.search.next >= 0) cache.until = now + 200;
    const cue = cueSend(channel);
    cache.info = { connected: true, cue: cue ? normalized(cue) > 0.0001 : false, cueReady: Boolean(cue) };
    cache.clip = slot ? getPath(slot, 'clip') : null;
    if (cache.clip?.id) {
      const clip = cache.clip;
      const audio = number(clip, 'is_audio_clip') === 1;
      const title = text(clip, 'name');
      const labeled = /^(.+?)\s+-\s+(.+)$/.exec(title);
      const taggedKey = title.match(/(?:^|\s|\[)(1[0-2]|[1-9])[AB](?=$|\s|\])/i);
      cache.start = number(clip, 'loop_start');
      cache.end = number(clip, 'loop_end');
      cache.frames = audio ? number(clip, 'sample_length') : 0;
      cache.duration = audio ? cache.frames / number(clip, 'sample_rate') : 0;
      cache.path = audio ? text(clip, 'file_path') : '';
      Object.assign(cache.info, {
        title: labeled ? labeled[2] : title, artist: labeled ? labeled[1] : '',
        warped: !audio || number(clip, 'warping') === 1, looping: number(clip, 'looping') === 1,
        key: taggedKey ? taggedKey[0].trim().replace('[', '').toUpperCase() : '',
      });
      const slotMatch = /(?:^| )clip_slots (\d+)$/.exec(slot.unquotedpath);
      if (audio && slotMatch) {
        cache.info.clipId = Number(clip.id);
        cache.info.slotIndex = Number(slotMatch[1]);
      }
    }
  }
  if (!cache.clip?.id) { waveform(deck, ''); return cache.info; }
  waveform(deck, cache.path, cache.frames, cache.duration);
  const playing = playingIndex >= 0 && number(cache.clip, 'is_playing') === 1;
  const position = playing ? number(cache.clip, 'playing_position') : cache.start;
  return Object.assign({}, cache.info, {
    playing, bpm: tempo,
    progress: clamp(cache.info.warped ? (position - cache.start) / Math.max(0.001, cache.end - cache.start) :
      position / (cache.duration || 1), 0, 1),
    remaining: Math.max(0, cache.end - position) * (cache.info.warped ? 60 / tempo : 1),
  });
}

function deckMeter(deck) {
  const channel = channels[deck];
  return channel?.id ? clamp(number(channel, 'output_meter_level') || 0, 0, 1) : 0;
}

function tick() {
  if (!opened || !ready || visiblePage !== 'mix') return;
  try {
    const now = Date.now();
    const main = master();
    if (!main.id) return;
    if (!(now < sdkCache.until)) {
      sdkCache.until = now + 900;
      sdkCache.tempo = number(new LiveAPI('live_set'), 'tempo') || 120;
      sdkCache.volume = getPath(main, 'mixer_device volume');
      sdkCache.cross = getPath(main, 'mixer_device crossfader');
      sdkCache.linked = crossLinked();
      sdkCache.volumeMin = number(sdkCache.volume, 'min');
      sdkCache.volumeSpan = number(sdkCache.volume, 'max') - sdkCache.volumeMin;
      sdkCache.crossMin = number(sdkCache.cross, 'min');
      sdkCache.crossSpan = number(sdkCache.cross, 'max') - sdkCache.crossMin;
    }
    const volume = number(sdkCache.volume, 'value');
    if (sdkCache.lastVolume !== volume) {
      sdkCache.lastVolume = volume;
      sdkCache.volumeText = String(sdkCache.volume.call('str_for_value', volume));
    }
    const state = {
      A: makeDeckState('A', sdkCache.tempo, now), B: makeDeckState('B', sdkCache.tempo, now), linked: sdkCache.linked,
      level: decks.map(deckMeter),
      master: sdkCache.volumeSpan ? (volume - sdkCache.volumeMin) / sdkCache.volumeSpan : 0,
      volumeText: sdkCache.volumeText,
      cross: sdkCache.crossSpan ? (number(sdkCache.cross, 'value') - sdkCache.crossMin) / sdkCache.crossSpan : 0,
    };
    const serialized = JSON.stringify(state);
    if (serialized !== lastState) {
      lastState = serialized;
      outlet(0, 'consoleState', serialized);
    }
    lastError = '';
  } catch (error) {
    const message = String(error.message || error);
    if (message !== lastError) outlet(0, 'notice', message);
    lastError = message;
  }
}

function crossLinked() {
  return decks.every((deck, index) => channels[deck]?.id &&
    number(getPath(channels[deck], 'mixer_device'), 'crossfade_assign') === index * 2);
}

function pageMode(page) {
  const wasTensionVisible = tensionVisible();
  visiblePage = page;
  if (wasTensionVisible && !tensionVisible()) tensionDisconnect();
  if (tensionVisible() && (!wasTensionVisible || !decks.some(deck => tension[deck].id))) tensionRefresh();
  if (page === 'mix') { lastState = ''; tick(); }
  if (page === 'settings') send('routing', { linked: crossLinked(), cueReady: cueReturn >= 0 });
}

function tensionVisible() { return visiblePage === 'mix' || visiblePage === 'tension'; }

function tensionDisconnect() {
  if (tensionTask) { tensionTask.cancel(); tensionTask.freepeer(); tensionTask = null; }
  for (const deck of decks) {
    if (tension[deck].id) outlet(5, 'tensionDetach', tensionPanel, tension[deck].id);
    tension[deck] = {};
  }
}

function tensionRefresh() {
  if (!opened || !ready || !tensionVisible()) return;
  tensionDisconnect();
  tensionPanel = Number(new LiveAPI('this_device').id);
  for (const deck of decks) {
    try {
      const channel = channelFor(deck);
      const devices = [];
      for (let index = 0, count = channel.getcount('devices'); index < count; index++) {
        const device = getPath(channel, 'devices ' + index);
        if (device.id && text(device, 'name').trim() === 'Tension Engine') devices.push(device);
      }
      if (devices.length !== 1) throw Error(devices.length ? 'Mantenha um único Tension Engine neste canal.' : 'Instale Tension Engine neste canal.');
      if (number(devices[0], 'is_active') !== 1) throw Error('Ative o Tension Engine neste canal.');
      const id = Number(devices[0].id);
      tension[deck] = { id, ready: false };
      send('tensionDeck', { deck, message: 'Conectando…' });
      outlet(5, 'tensionQuery', tensionPanel, id);
    } catch (error) {
      send('tensionDeck', { deck, message: String(error.message || error) });
    }
  }
  tensionTask = new Task(() => {
    tensionTask.freepeer();
    tensionTask = null;
    for (const deck of decks) {
      if (tension[deck].id && !tension[deck].ready) send('tensionDeck', { deck, message: 'Recarregue o Tension Engine atualizado neste canal.' });
    }
  });
  tensionTask.schedule(900);
}

function tensionDeckFor(panel, id) {
  if (!opened || !tensionVisible() || panel !== tensionPanel) return null;
  return decks.find(deck => tension[deck].id === id);
}

function tensionState(panel, id, data) {
  const deck = tensionDeckFor(panel, id);
  if (!deck) return;
  const state = JSON.parse(data);
  tension[deck].ready = true;
  tension[deck].automaticSupported = state.automaticSupported;
  send('tensionDeck', { deck, ...state });
}

function tensionValue(panel, id, key, value) {
  const deck = tensionDeckFor(panel, id);
  if (deck) send('tensionParameter', { deck, key, value });
}

function tensionMotion(panel, id, mode, progress) {
  const deck = tensionDeckFor(panel, id);
  if (deck) send('tensionProgress', { deck, mode, progress });
}

function tensionCommand(deck, selector, ...args) {
  const target = tension[deck];
  if (opened && tensionVisible() && target?.ready) outlet(5, selector, tensionPanel, target.id, ...args);
}

function tensionPress(deck, mode, token, automatic = 0) {
  if (automatic && tension[deck]?.ready && !tension[deck].automaticSupported) {
    outlet(0, 'notice', 'Recarregue o Tension Engine atualizado do canal ' + deck + ' para usar o modo automático.');
    return;
  }
  tensionCommand(deck, 'tensionPress', mode, token, automatic);
}
function tensionKeep(deck, token) { tensionCommand(deck, 'tensionKeep', token); }
function tensionRelease(deck, token) { tensionCommand(deck, 'tensionRelease', token); }
function tensionSet(deck, key, value) { tensionCommand(deck, 'tensionSet', key, value); }

function deckAction(deck, command, amount) {
  action(() => {
    const channel = channelFor(deck);
    const current = number(channel, 'playing_slot_index');
    const target = command === 'play' && loaded[deck]?.pending ? loaded[deck].slot : selectedSlot(channel, deck, current);
    if (!target?.id || Number(getPath(target, 'canonical_parent').id) !== Number(channel.id) ||
        number(target, 'has_clip') !== 1) throw Error('Carregue uma faixa no deck ' + deck + ' pelo Browser.');
    const clip = getPath(target, 'clip');
    const playing = number(clip, 'is_playing') === 1;
    switch (command) {
      case 'play':
        if (playing) target.call('stop');
        else target.call('fire');
        break;
      case 'cue':
        if (playing) target.call('stop');
        break;
      case 'jump':
      case 'seek':
        if (!playing || (number(clip, 'is_audio_clip') === 1 && number(clip, 'warping') !== 1)) {
          throw Error('Beat jump e busca exigem um clipe com Warp tocando.');
        }
        if (!Number.isFinite(amount)) return;
        if (command === 'seek') {
          const start = number(clip, 'loop_start');
          const end = number(clip, 'loop_end');
          amount = start + clamp(amount, 0, 0.999) * (end - start) - number(clip, 'playing_position');
        }
        clip.call('move_playing_pos', clamp(amount, -4096, 4096));
        break;
      case 'loop':
        clip.set('looping', number(clip, 'looping') === 1 ? 0 : 1);
        clipCache[deck].until = 0;
        break;
    }
    sdkCache.until = 0;
    if (visiblePage === 'settings') pageMode('settings');
    else tick();
  });
}

function masterSet(control, value) {
  if (!Number.isFinite(value) || (control !== 'volume' && control !== 'crossfader')) return;
  action(() => {
    if (control === 'crossfader' && !decks.every((deck, index) =>
      number(getPath(channelFor(deck), 'mixer_device'), 'crossfade_assign') === index * 2)) {
      throw Error('Vincule os canais A e B ao crossfader em Settings.');
    }
    setNormalized(getPath(master(), 'mixer_device ' + control), value);
  });
}

function bindCross() {
  action(() => {
    const mixers = decks.map(deck => getPath(channelFor(deck), 'mixer_device'));
    if (mixers.some(mixer => !mixer.id)) throw Error('Mixer dos decks indisponível.');
    const before = mixers.map(mixer => number(mixer, 'crossfade_assign'));
    try {
      mixers.forEach((mixer, index) => mixer.set('crossfade_assign', index * 2));
    } catch (error) {
      mixers.forEach((mixer, index) => mixer.set('crossfade_assign', before[index]));
      throw error;
    }
    sdkCache.until = 0;
    if (visiblePage === 'settings') pageMode('settings');
    else tick();
  });
}

function headCue(deck) {
  action(() => {
    const parameter = cueSend(channelFor(deck));
    if (!parameter) throw Error('Configure um retorno exclusivo chamado DJ CUE em Settings.');
    setNormalized(parameter, normalized(parameter) > 0.0001 ? 0 : 0.75);
    clipCache[deck].until = 0;
    tick();
  });
}

function waveform(deck, path, frames, duration) {
  const wave = waves[deck];
  if (wave.path !== path) {
    wave.path = path;
    wave.peaks = null;
    wave.changed = Date.now();
    if (!wave.busy) wave.request = null;
    send('waveData', { deck, peaks: path ? null : [] });
  }
  if (wave.loading && Date.now() - wave.started >= 20000) {
    wave.loading = false;
    wave.busy = false;
    if (wave.request === path) {
      waveUnavailable(deck, 'tempo limite ao ler o áudio');
    }
  }
  if (!path || wave.request === path || Date.now() - wave.changed < 350 ||
      decks.some(name => waves[name].busy)) return;
  wave.request = path;
  if (!(Number.isFinite(frames) && frames > 1 && Number.isFinite(duration) && duration > 0)) {
    waveUnavailable(deck, 'duração ou taxa de amostragem indisponível');
    return;
  }
  const port = decks.indexOf(deck) + 1;
  if (!wave.bufferName) {
    const deviceId = Number(new LiveAPI('this_device').id);
    wave.bufferName = deviceId > 0 ? 'm4l-djwave-' + deviceId + '-' + deck : bufferNames[deck];
    if (deviceId > 0) outlet(port, 'name', wave.bufferName);
  }
  wave.busy = wave.loading = true;
  wave.started = Date.now();
  wave.coverage = Math.min(1, maxWaveFrames / frames);
  // Native PCM loading uses a bounded mono buffer. The media importer handles other formats.
  const nativeFile = /\.(wav|wave|aif|aiff|aifc)$/i.test(path);
  if (nativeFile) outlet(port, 'sizeinsamps', Math.min(frames, maxWaveFrames), 1);
  outlet(port, nativeFile ? 'read' : 'import', path, 0, Math.ceil(duration * wave.coverage * 1000), 1);
}

function waveUnavailable(deck, reason) {
  waves[deck].peaks = [];
  send('waveData', { deck, peaks: [] });
  post('[Painel DJ] Deck ' + deck + ': ' + reason + '\n');
}

function waveReady(deck) {
  const wave = waves[deck];
  if (!wave.loading) {
    if (!wave.busy) outlet(deck === 'A' ? 1 : 2, 'sizeinsamps', 1);
    return;
  }
  wave.loading = false;
  let buffer;
  try {
    buffer = new Buffer(wave.bufferName);
  } catch (error) {
    wave.busy = false;
    outlet(deck === 'A' ? 1 : 2, 'sizeinsamps', 1);
    waveUnavailable(deck, String(error.message || error));
    return;
  }
  const frames = buffer.framecount();
  const count = Math.min(frames, 320);
  const peaks = [];
  const request = wave.request;
  const task = new Task(readPeaks);
  wave.cancel = () => finish(false);

  function finish(publish, error) {
    task.cancel();
    task.freepeer();
    wave.cancel = null;
    wave.busy = false;
    try { buffer.freepeer(); }
    finally { outlet(deck === 'A' ? 1 : 2, 'sizeinsamps', 1); }
    if (error) {
      waveUnavailable(deck, error);
    } else if (publish) {
      wave.peaks = peaks;
      send('waveData', { deck, peaks, coverage: wave.coverage });
    } else {
      wave.request = null;
    }
  }

  function readPeaks() {
    if (!opened || visiblePage !== 'mix' || request !== wave.path) { finish(false); return; }
    if (frames < 2 || !buffer.channelcount()) { finish(true, 'buffer de áudio vazio'); return; }
    const end = Math.min(peaks.length + 32, count);
    try {
      while (peaks.length < end) {
        const point = peaks.length;
        const start = Math.floor(point * frames / count);
        const length = Math.min(64, Math.floor((point + 1) * frames / count) - start);
        const frame = start + Math.floor((frames / count - length) / 2);
        const samples = buffer.peek(1, frame, length);
        let peak = 0;
        if (length === 1) peak = Math.abs(Number(samples) || 0);
        else for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
        peaks.push(Math.round(clamp(peak, 0, 1) * 1000) / 1000);
      }
      if (peaks.length === count) finish(true);
      else task.schedule(12);
    } catch (error) {
      peaks.length = 0;
      finish(true, String(error.message || error));
    }
  }
  task.schedule(12);
}

function pageReady() {
  ready = true;
  if (!opened) return;
  lastState = '';
  for (const deck of decks) {
    const peaks = waves[deck].peaks;
    if (peaks) send('waveData', { deck, peaks, coverage: waves[deck].coverage });
  }
  outlet(4, 1);
  if (groupId && tensionVisible() && !decks.some(deck => tension[deck].id)) tensionRefresh();
}

function readView(filename) {
  const file = new File(filename, 'read');
  if (file.isopen) {
    const path = file.foldername.replace(/[\\/]$/, '') + '/' + filename;
    file.close();
    outlet(0, 'readfile', path);
  } else {
    outlet(0, 'readfile', filename);
  }
}

function bounds(left, top, right, bottom) {
  screen = [left, top, right, bottom];
  opened = true;
  fitWindow();
  if (ready) {
    lastState = '';
    outlet(4, 1);
    if (groupId && tensionVisible() && !decks.some(deck => tension[deck].id)) tensionRefresh();
  } else if (!viewTask && !view) {
    viewTask = new Task(createView);
    viewTask.schedule(70);
  } else if (view && Date.now() - viewAttempt > 2500) {
    viewAttempt = Date.now();
    readView(pageFile);
  }
}

function createView() {
  viewTask?.freepeer();
  viewTask = null;
  if (!opened) return;
  try {
    view = patch.newdefault(800, 25, 'jweb');
    if (!view?.valid) throw Error('O Max não conseguiu iniciar a janela do mixer.');
    view.varname = 'consoleView';
    view.message('rendermode', 0);
    patch.hiddenconnect(patch.getnamed('consoleToWeb'), 0, view, 0);
    patch.hiddenconnect(view, 0, patch.getnamed('consoleFromWeb'), 0);
    outlet(3, 'script', 'sendbox', 'consoleView', 'presentation', 1);
    fitWindow();
    viewAttempt = Date.now();
    readView(pageFile);
  } catch (error) {
    if (view?.valid) patch.remove(view);
    view = null;
    outlet(3, 'script', 'send', 'consoleLoading', 'set', String(error.message || error));
  }
}
function sizeWindow(fraction) {
  if (!screen) return;
  const [left, top, right, bottom] = screen;
  const width = Math.min(1680, Math.floor((right - left - 44) * fraction), Math.floor((bottom - top - 88) * 1.95 * fraction));
  const height = Math.round(width * 900 / 1752);
  const x = Math.round((left + right - width) / 2);
  const y = Math.round((top + bottom - height) / 2);
  if (view) outlet(3, 'script', 'sendbox', 'consoleView', 'presentation_rect', 0, 0, width, height);
  outlet(3, 'window', 'size', x, y, x + width, y + height);
  outlet(3, 'window', 'exec');
  outlet(3, 'front');
}
function fitWindow() { sizeWindow(1); }
function compactWindow() { sizeWindow(0.68); }
function consoleClose() {
  tensionDisconnect();
  opened = false;
  lastState = '';
  outlet(4, 0);
  if (viewTask) { viewTask.cancel(); viewTask.freepeer(); viewTask = null; }
  for (const deck of decks) waves[deck].cancel?.();
}
