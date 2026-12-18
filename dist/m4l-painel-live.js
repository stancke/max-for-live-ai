inlets = 1;
outlets = 3;

const patch = this.patcher;
const page = jsarguments[1];
const pitchNames = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const generators = new Map();
const parameterLists = new Map();
let browser;
let loadTask;
let scanTask;
let opened = false;
let ready = false;
let scanning = false;
let scanId = 0;
let groupId = 0;
let panelId = 0;
let groupName = '';
let scale = '';

function bounds(left, top, right, bottom) {
  const width = Math.min(1020, right - left - 56);
  const height = Math.min(660, bottom - top - 100);
  const x = Math.round((left + right - width) / 2);
  const y = Math.round((top + bottom - height) / 2);
  opened = true;
  outlet(1, 'window', 'flags', 'float');
  outlet(1, 'window', 'flags', 'nomenu');
  outlet(1, 'window', 'size', x, y, x + width, y + height);
  outlet(1, 'window', 'exec');
  outlet(1, 'front');
  if (browser?.valid) outlet(1, 'script', 'sendbox', 'generatorView', 'presentation_rect', 0, 0, width, height);
  if (ready) refresh();
  else if (!loadTask) {
    loadTask = new Task(() => {
      loadTask.freepeer();
      loadTask = null;
      if (opened) loadPanel(width, height);
    });
    loadTask.schedule(70);
  }
}

function loadPanel(width, height) {
  if (!browser?.valid) {
    browser = patch.newdefault(410, 250, 'jweb');
    browser.varname = 'generatorView';
    browser.message('rendermode', 0);
    patch.hiddenconnect(patch.getnamed('generatorToWeb'), 0, browser, 0);
    patch.hiddenconnect(browser, 0, patch.getnamed('generatorFromWeb'), 0);
    outlet(1, 'script', 'sendbox', 'generatorView', 'presentation', 1);
  }
  outlet(1, 'script', 'sendbox', 'generatorView', 'presentation_rect', 0, 0, width, height);
  const file = new File(page, 'read');
  const url = file.isopen ? file.foldername.replace(/[\\/]$/, '') + '/' + page : page;
  if (file.isopen) file.close();
  outlet(0, 'readfile', url);
}

function panelClosed() {
  opened = false;
  cancelScan();
}

function pageReady() {
  ready = true;
  refresh();
}

function cancelScan() {
  if (scanTask) { scanTask.freepeer(); scanTask = null; }
  scanning = false;
}

function label(api, property) {
  const value = api.get(property);
  return Array.isArray(value) ? value.join(' ') : String(value);
}

function enclosingTrack(path) {
  for (let depth = 0; depth < 32; depth++) {
    const node = new LiveAPI(path);
    if (!node.id) break;
    if (node.type === 'Track') return node;
    path = node.unquotedpath + ' canonical_parent';
  }
  return null;
}

function ownGroup() {
  const track = enclosingTrack('this_device canonical_parent');
  if (track && Number(track.get('is_foldable')) === 1) return track;
  throw Error('Coloque o painel na faixa de grupo LIVE.');
}

function readScale() {
  const song = new LiveAPI('live_set');
  const root = pitchNames[Number(song.get('root_note'))];
  const name = label(song, 'scale_name');
  return root && name ? root + ' ' + name : '';
}

function publish(message = '') {
  outlet(0, 'generatorState', JSON.stringify({
    group: groupName, groupId, scale, scanning, message, generators: [...generators.values()],
  }));
}

function refresh() {
  if (!opened || !ready) return;
  cancelScan();
  generators.clear();
  parameterLists.clear();
  try {
    const group = ownGroup();
    panelId = Number(new LiveAPI('this_device').id);
    groupId = Number(group.id);
    groupName = label(group, 'name');
    scale = readScale();
    scanning = true;
    scanId++;
    publish();
    outlet(2, 'scanGenerators', groupId, panelId, scanId);
    scanTask = new Task(() => {
      cancelScan();
      publish(generators.size ? '' : 'Nenhum gerador compatível ativo. Recarregue os geradores atualizados no grupo.');
    });
    scanTask.schedule(260);
  } catch (error) {
    groupId = 0;
    groupName = '';
    scale = '';
    cancelScan();
    publish(String(error.message || error));
  }
}

function generatorFound(targetPanel, scan, data) {
  if (!opened || targetPanel !== panelId || scan !== scanId) return;
  const generator = JSON.parse(data);
  generators.set(generator.id, generator);
  if (!scanning) publish();
}

function dispatch(targets) {
  if (!opened || scanning || !targets.length) return;
  try {
    if (Number(ownGroup().id) !== groupId) { refresh(); return; }
    scale = readScale();
    for (const generator of targets) outlet(2, 'generateFor', groupId, generator.id);
    outlet(0, 'generatorFeedback', scale, targets.length === 1
      ? 'Comando enviado a ' + targets[0].trackName + '.'
      : 'Comando enviado a ' + targets.length + ' geradores.');
  } catch (error) {
    outlet(0, 'generatorFeedback', scale, String(error.message || error));
  }
}

function generateDevice(id) {
  const generator = generators.get(Number(id));
  if (generator) dispatch([generator]);
}

function generateGroup(id) {
  dispatch([...generators.values()].filter(generator => !Number(id) || generator.group === Number(id)));
}

function parameterDevice(id) {
  if (!opened || scanning || !generators.has(id)) throw Error('Atualize a lista de geradores.');
  const device = new LiveAPI(null, 'id ' + id);
  if (!device.id || Number(device.get('is_active')) !== 1) throw Error('O gerador ficou indisponível.');
  const currentGroup = Number(ownGroup().id);
  let track = enclosingTrack(device.unquotedpath + ' canonical_parent');
  for (let depth = 0; track?.id && depth < 32; depth++) {
    if (Number(track.id) === currentGroup && currentGroup === groupId) return device;
    track = new LiveAPI(track.unquotedpath + ' group_track');
  }
  throw Error('O gerador saiu deste grupo. Atualize a lista.');
}

function optionLabels(parameter, min, max) {
  if (Number(parameter.get('is_quantized')) !== 1 || max - min > 127) return [];
  const count = Math.round(max - min) + 1;
  try {
    const items = parameter.get('value_items');
    if (Array.isArray(items) && items.length === count && items.every(item => typeof item === 'string')) return items;
  } catch {
    // Some Live versions expose enum labels only through str_for_value.
  }
  return Array.from({ length: count }, (_, index) => displayValue(parameter, min + index));
}

function displayValue(parameter, value) {
  try {
    const result = parameter.call('str_for_value', value);
    return (Array.isArray(result) ? result.join(' ') : String(result || '')) || String(value);
  } catch {
    return String(Number(value.toFixed(3)));
  }
}

function parameterState(parameter) {
  const value = Number(parameter.get('value'));
  return { value, display: displayValue(parameter, value), enabled: Number(parameter.get('is_enabled')) === 1 };
}

function readParameters(deviceId) {
  const id = Number(deviceId);
  try {
    const device = parameterDevice(id);
    const parameters = [];
    for (let index = 0, count = device.getcount('parameters'); index < count; index++) {
      const parameter = new LiveAPI(device.unquotedpath + ' parameters ' + index);
      if (!parameter.id) continue;
      const name = label(parameter, 'name');
      if (/^(device on|new|gerar\b.*|generate\b.*)$/i.test(name)) continue;
      const min = Number(parameter.get('min'));
      const max = Number(parameter.get('max'));
      if (!(Number.isFinite(min) && Number.isFinite(max) && max > min)) continue;
      const options = optionLabels(parameter, min, max);
      if (options.length === 2 && options[0] === 'val1' && options[1] === 'val2') continue;
      parameters.push({ id: Number(parameter.id), index, name, min, max, options, ...parameterState(parameter) });
    }
    parameterLists.set(id, parameters);
    outlet(0, 'parameterList', id, JSON.stringify(parameters));
  } catch (error) {
    outlet(0, 'parameterList', id, '[]');
    outlet(0, 'generatorFeedback', scale, String(error.message || error));
  }
}

function setParameter(deviceId, parameterId, value) {
  const id = Number(deviceId);
  try {
    const metadata = parameterLists.get(id)?.find(entry => entry.id === Number(parameterId));
    if (!metadata || !Number.isFinite(value)) return;
    const device = parameterDevice(id);
    const parameter = new LiveAPI(device.unquotedpath + ' parameters ' + metadata.index);
    if (Number(parameter.id) !== metadata.id) { readParameters(id); return; }
    if (Number(parameter.get('is_enabled')) !== 1) throw Error('Este controle está bloqueado no Live.');
    const min = Number(parameter.get('min'));
    const max = Number(parameter.get('max'));
    const requested = metadata.options.length ? min + Math.round(value - min) : value;
    const next = Math.max(min, Math.min(max, requested));
    if (next !== Number(parameter.get('value'))) parameter.set('value', next);
    outlet(0, 'parameterChanged', metadata.id, JSON.stringify(parameterState(parameter)));
  } catch (error) {
    readParameters(id);
    outlet(0, 'generatorFeedback', scale, String(error.message || error));
  }
}
