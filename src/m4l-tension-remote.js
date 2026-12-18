inlets = 1;
outlets = 2;

const patch = this.patcher;
const values = {};
const subscribers = new Set();
let configuration;
let controls;
let deviceId = 0;
let activeMode = 0;
let currentProgress = 0;
let completed = false;
let hold = null;
let timeout = null;

function loadConfiguration() {
  if (configuration) return configuration;
  const file = new File('tension-engine-controls.json', 'read');
  if (!file.isopen) throw Error('tension-engine-controls.json indisponível.');
  try {
    configuration = JSON.parse(file.readstring(file.eof));
  } finally { file.close(); }
  controls = new Map([...configuration.globals, ...configuration.modes.flatMap(mode => mode[3])]
    .map(control => [control[1], control]));
  return configuration;
}

function targeted(id) {
  if (!deviceId) deviceId = Number(new LiveAPI('this_device').id);
  return deviceId > 0 && deviceId === Number(id);
}

function notifyPanels(selector, ...args) {
  for (const panel of subscribers) messnamed('m4l-tension-feedback-v1', selector, panel, deviceId, ...args);
}

function tensionQuery(panel, id) {
  if (!targeted(id)) return;
  try {
    const layout = loadConfiguration();
    const parameters = {};
    for (const [key, control] of controls) parameters[key] = values[key] ?? control[2];
    subscribers.add(panel);
    messnamed('m4l-tension-feedback-v1', 'tensionState', panel, deviceId,
      JSON.stringify({ layout, values: parameters, mode: activeMode, progress: currentProgress, automaticSupported: true }));
  } catch (error) {
    post('[Tension Engine] ' + error + '\n');
  }
}

function setting(key, value) {
  if (!Number.isFinite(value)) return;
  values[key] = value;
  notifyPanels('tensionValue', key, value);
}

function tensionSet(panel, id, key, value) {
  if (!targeted(id) || !subscribers.has(panel) || !Number.isFinite(value)) return;
  const config = controls.get(key);
  if (!config) return;
  const range = config[3];
  const min = typeof range[0] === 'string' ? 0 : range[0];
  const max = typeof range[0] === 'string' ? range.length - 1 : range[1];
  const control = patch.getnamed('tension_' + key);
  if (!control?.valid) return;
  control.message('int', Math.round(Math.max(min, Math.min(max, value))));
  control.message('outputvalue');
}

function cancelTimeout() {
  if (timeout) {
    timeout.cancel();
    timeout.freepeer();
    timeout = null;
  }
}

function clearHold(release) {
  if (!hold) return;
  const mode = hold.mode;
  hold = null;
  cancelTimeout();
  if (release) outlet(1, mode);
}

function armTimeout() {
  if (timeout) timeout.cancel();
  else timeout = new Task(() => clearHold(true));
  timeout.schedule(850);
}

function tensionPress(panel, id, mode, token, automatic = 0) {
  if (!targeted(id) || !subscribers.has(panel) || !Number.isInteger(mode) || mode < 1 || mode > 5) return;
  if (Number(new LiveAPI('this_device').get('is_active')) !== 1) return;
  const auto = Number(automatic) === 1;
  if (auto && hold?.automatic && hold.panel === panel && hold.mode === mode) {
    clearHold(true);
    return;
  }
  hold = { panel, mode, token, automatic: auto, seenProgress: activeMode === mode };
  completed = false;
  if (auto) cancelTimeout();
  else armTimeout();
  outlet(0, mode);
}

function tensionKeep(panel, id, token) {
  if (targeted(id) && hold?.panel === panel && hold.token === token && !hold.automatic) armTimeout();
}

function tensionRelease(panel, id, token) {
  if (targeted(id) && hold?.panel === panel && hold.token === token && !hold.automatic) clearHold(true);
}

function tensionDetach(panel, id) {
  if (!targeted(id)) return;
  if (hold?.panel === panel && !hold.automatic) clearHold(true);
  subscribers.delete(panel);
}

function localMode(mode) {
  if (mode !== 0 && activeMode !== mode) currentProgress = 0;
  activeMode = mode;
  if (hold && hold.mode !== mode) clearHold(false);
  if (mode) completed = false;
  else currentProgress = completed ? 100 : 0;
  notifyPanels('tensionMotion', activeMode, currentProgress);
}

function progress(value) {
  if (!activeMode || !Number.isFinite(value)) return;
  if (hold?.automatic) {
    if (value < 100) hold.seenProgress = true;
    else {
      if (!hold.seenProgress) return;
      completed = true;
      currentProgress = 100;
      clearHold(true);
      return;
    }
  }
  const rounded = Math.max(0, Math.min(100, Math.floor(value)));
  if (rounded === currentProgress) return;
  currentProgress = rounded;
  notifyPanels('tensionMotion', activeMode, currentProgress);
}
