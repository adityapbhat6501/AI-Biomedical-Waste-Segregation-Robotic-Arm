/**
 * app.js — Robotic Arm Control Dashboard
 *
 * Responsibilities:
 *  - Load arm config from server and build servo card UI
 *  - Manage WebSocket connection for real-time logs and status
 *  - Throttle slider movements (30 ms) before sending REST commands
 *  - Handle HOME / STOP / RESUME button states
 *  - Saved positions: save, load, delete, execute (localStorage)
 *  - Motion sequences: build, run step-by-step with per-step delay, abort
 *  - Debug console with timestamps
 *  - Toast notifications
 */

'use strict';

// ─── State ─────────────────────────────────────────────────
let armConfig    = null;   // Fetched from /api/arm/config
let servos       = [];     // Ordered servo objects
let isConnected  = false;
let isStopped    = false;
let ws           = null;

// Slider throttle timers
const sliderTimers = {};

// Saved positions (persisted in localStorage)
let savedPositions = JSON.parse(localStorage.getItem('arm_positions') || '[]');

// Sequence steps [{ name, angles, delay }]
let sequenceSteps = [];
let sequenceRunning = false;
let sequenceAborted = false;

// ─── DOM references ─────────────────────────────────────────
const $ = id => document.getElementById(id);

const portSelect    = $('port-select');
const btnConnect    = $('btn-connect');
const btnDisconnect = $('btn-disconnect');
const btnPing       = $('btn-ping');
const btnRefresh    = $('btn-refresh-ports');
const btnHome       = $('btn-home');
const btnStop       = $('btn-stop');
const btnResume     = $('btn-resume');
const btnSavePos    = $('btn-save-pos');
const posNameInput  = $('pos-name-input');
const positionsList = $('positions-list');
const seqPosSelect  = $('seq-pos-select');
const seqStepsList  = $('sequence-steps');
const seqEmpty      = $('seq-empty');
const btnSeqAdd     = $('btn-seq-add');
const btnSeqRun     = $('btn-seq-run');
const btnSeqClear   = $('btn-seq-clear');
const btnSeqAbort   = $('btn-seq-abort');
const seqProgress   = $('seq-progress');
const seqProgressTx = $('seq-progress-text');
const consoleLog    = $('console-log');
const btnClearLog   = $('btn-clear-log');
const connBadge     = $('conn-badge');
const connText      = $('conn-text');
const servoGrid     = $('servo-grid');

// ─── Init ───────────────────────────────────────────────────
async function init() {
  await loadConfig();
  buildServoCards();
  buildHomeConfigPanel();
  await refreshPorts();
  connectWebSocket();
  renderPositions();
  renderSequence();
  wireEvents();
  wireHomeConfigEvents();
}

// ─── Config ─────────────────────────────────────────────────
async function loadConfig() {
  try {
    const res = await fetch('/api/arm/config');
    armConfig  = await res.json();
    servos     = Object.values(armConfig.servos).sort((a, b) => a.channel - b.channel);
  } catch (e) {
    notify('Failed to load arm config from server', 'error');
    // Fallback minimal config
    servos = [
      { channel: 0, label: 'BASE',     type: 'MG996R', minAngle: 10,  maxAngle: 170, homeAngle: 90  },
      { channel: 1, label: 'SHOULDER', type: 'MG996R', minAngle: 20,  maxAngle: 150, homeAngle: 70  },
      { channel: 2, label: 'ELBOW',    type: 'MG996R', minAngle: 10,  maxAngle: 160, homeAngle: 90  },
      { channel: 3, label: 'WRIST',    type: 'MG996R', minAngle: 10,  maxAngle: 170, homeAngle: 90  },
      { channel: 4, label: 'GRIPPER',  type: 'MG90S',  minAngle: 20,  maxAngle: 100, homeAngle: 20  },
    ];
  }
}

// ─── Build servo cards ──────────────────────────────────────
function buildServoCards() {
  servoGrid.innerHTML = '';
  servos.forEach(s => {
    const home = s.homeAngle;
    const pct  = angleToPct(s, home);

    const card = document.createElement('div');
    card.className   = 'servo-card';
    card.id          = `servo-card-${s.channel}`;
    card.innerHTML   = `
      <div class="servo-card-header">
        <div class="servo-name">
          <span class="servo-label">${s.label}</span>
          <span class="servo-type-badge">${s.type}</span>
        </div>
        <span class="servo-angle-display" id="angle-display-${s.channel}">${home}°</span>
      </div>
      <div class="servo-slider-row">
        <span class="servo-limit">${s.minAngle}°</span>
        <input type="range"
               id="slider-${s.channel}"
               min="${s.minAngle}"
               max="${s.maxAngle}"
               value="${home}"
               step="1"
               style="--pct:${pct}%"
               disabled />
        <span class="servo-limit max">${s.maxAngle}°</span>
      </div>
      <div class="servo-steppers">
        <button class="btn-stepper" id="btn-minus-${s.channel}" data-ch="${s.channel}" data-dir="-1" disabled>−</button>
        <span class="text-dim text-sm">±1°</span>
        <button class="btn-stepper" id="btn-plus-${s.channel}"  data-ch="${s.channel}" data-dir="1"  disabled>+</button>
      </div>`;

    servoGrid.appendChild(card);

    // Slider event — throttled during drag, immediate on release
    const slider = $(`slider-${s.channel}`);
    slider.addEventListener('input', () => {
      const angle = parseInt(slider.value, 10);
      updateAngleDisplay(s.channel, angle);
      scheduleServoCommand(s.channel, angle);
    });
    // Guarantee the final resting angle is always sent on mouse/touch release
    slider.addEventListener('change', () => {
      if (sliderTimers[s.channel]) {
        clearTimeout(sliderTimers[s.channel]);
        sliderTimers[s.channel] = null;
      }
      sendMove(s.channel, parseInt(slider.value, 10));
    });

    // Stepper buttons
    card.querySelectorAll('.btn-stepper').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!isConnected || isStopped) return;
        const ch  = parseInt(btn.dataset.ch, 10);
        const dir = parseInt(btn.dataset.dir, 10);
        stepServo(ch, dir);
      });
    });
  });
}

function angleToPct(s, angle) {
  return Math.round(((angle - s.minAngle) / (s.maxAngle - s.minAngle)) * 100);
}

function updateAngleDisplay(ch, angle) {
  const disp   = $(`angle-display-${ch}`);
  const slider = $(`slider-${ch}`);
  if (disp)   disp.textContent = angle + '°';
  if (slider) {
    slider.value = angle;
    const s   = servos[ch];
    slider.style.setProperty('--pct', angleToPct(s, angle) + '%');
  }
}

// ─── Servo commands ─────────────────────────────────────────

// Throttle slider input: send while dragging at most every 80ms,
// and always send immediately on release (change event).
const SLIDER_THROTTLE_MS = 50;

function scheduleServoCommand(ch, angle) {
  if (sliderTimers[ch]) clearTimeout(sliderTimers[ch]);
  sliderTimers[ch] = setTimeout(() => {
    sendMove(ch, angle);
  }, SLIDER_THROTTLE_MS);
}

function stepServo(ch, dir) {
  const slider = $(`slider-${ch}`);
  const s      = servos[ch];
  const cur    = parseInt(slider.value, 10);
  const next   = Math.max(s.minAngle, Math.min(s.maxAngle, cur + dir));
  updateAngleDisplay(ch, next);
  sendMove(ch, next);
}

async function sendMove(ch, angle) {
  if (!isConnected || isStopped) return;
  try {
    await fetch('/api/arm/move', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ joint: ch, angle })
    });
  } catch (e) {
    notify(`Send failed: ${e.message}`, 'error');
  }
}

// ─── WebSocket ──────────────────────────────────────────────
function connectWebSocket() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${proto}//${location.host}`);

  ws.onopen  = () => appendLog('WebSocket connected', 'info');
  ws.onclose = () => {
    appendLog('WebSocket disconnected — reconnecting…', 'warn');
    setTimeout(connectWebSocket, 2000);
  };

  ws.onmessage = event => {
    try {
      const msg = JSON.parse(event.data);
      switch (msg.type) {
        case 'log':             handleLogMessage(msg.data); break;
        case 'connectionStatus': applyConnectionStatus(msg.data); break;
        case 'angles':          applyAngles(msg.data); break;
        case 'stopped':         applyStopState(msg.data); break;
      }
    } catch (_) {}
  };
}

function handleLogMessage(text) {
  // Classify TX / RX / error
  let cls = 'log-info';
  if (text.startsWith('→')) cls = 'log-tx';
  else if (text.startsWith('←')) {
    if (text.includes('ERROR')) cls = 'log-err';
    else cls = 'log-rx';
  }
  appendLog(text, cls.replace('log-', ''));
}

function applyConnectionStatus(data) {
  isConnected = data.connected;

  connBadge.className = 'conn-badge' + (isConnected ? ' connected' : '');
  connText.textContent = isConnected ? `CONNECTED · ${data.port}` : 'DISCONNECTED';

  // Enable / disable controls
  const armed = isConnected && !isStopped;
  setServoControlsEnabled(armed);
  btnHome.disabled       = !armed;
  btnStop.disabled       = !isConnected;
  btnPing.disabled       = !isConnected;
  btnSavePos.disabled    = !isConnected;
  btnDisconnect.disabled = !isConnected;
  btnConnect.disabled    = isConnected;

  if (isConnected) {
    appendLog(`Connected to ${data.port}`, 'info');
    requestStatus();
  } else {
    appendLog('Serial port disconnected', 'warn');
  }
}

function applyAngles(angles) {
  // angles is array [a0,a1,a2,a3,a4]
  if (Array.isArray(angles)) {
    angles.forEach((a, i) => updateAngleDisplay(i, a));
  }
}

function applyStopState(stopped) {
  isStopped = stopped;
  updateStopUI();
}

function updateStopUI() {
  const armed = isConnected && !isStopped;
  if (isStopped) {
    connBadge.className = 'conn-badge stopped';
    connText.textContent = '⛔ EMERGENCY STOP';
    btnStop.style.display   = 'none';
    btnResume.style.display = '';
    btnResume.disabled      = false;
  } else {
    connBadge.className = isConnected ? 'conn-badge connected' : 'conn-badge';
    connText.textContent = isConnected ? `CONNECTED · ${portSelect.value}` : 'DISCONNECTED';
    btnStop.style.display   = '';
    btnResume.style.display = 'none';
    btnResume.disabled      = true;
  }
  setServoControlsEnabled(armed);
  btnHome.disabled = !armed;
  btnStop.disabled = !isConnected;
}

function setServoControlsEnabled(enabled) {
  servos.forEach(s => {
    const slider = $(`slider-${s.channel}`);
    if (slider) slider.disabled = !enabled;
    const minus = $(`btn-minus-${s.channel}`);
    const plus  = $(`btn-plus-${s.channel}`);
    if (minus) minus.disabled = !enabled;
    if (plus)  plus.disabled  = !enabled;
  });
  btnSeqRun.disabled = !enabled || sequenceSteps.length === 0;
}

// ─── Status request ─────────────────────────────────────────
async function requestStatus() {
  try {
    const res  = await fetch('/api/arm/status');
    const data = await res.json();
    if (data.angles) {
      const vals = Object.values(data.angles);
      applyAngles(vals);
    }
  } catch (_) {}
}

// ─── Serial port list ────────────────────────────────────────
async function refreshPorts() {
  try {
    const res   = await fetch('/api/arm/ports');
    const data  = await res.json();
    const ports = data.ports || [];

    portSelect.innerHTML = '';
    if (ports.length === 0) {
      portSelect.innerHTML = '<option value="">No ports found</option>';
    } else {
      ports.forEach(p => {
        const opt  = document.createElement('option');
        opt.value  = p.path;
        opt.textContent = p.path + (p.manufacturer ? ` (${p.manufacturer})` : '');
        portSelect.appendChild(opt);
      });
    }
  } catch (e) {
    notify('Could not list serial ports', 'error');
  }
}

// ─── Wire events ─────────────────────────────────────────────
function wireEvents() {
  btnRefresh.addEventListener('click', refreshPorts);

  btnConnect.addEventListener('click', async () => {
    const port = portSelect.value;
    if (!port) { notify('Select a port first', 'warn'); return; }
    btnConnect.disabled = true;
    try {
      const res  = await fetch('/api/arm/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ port })
      });
      const data = await res.json();
      if (data.error) { notify(data.error, 'error'); btnConnect.disabled = false; }
    } catch (e) {
      notify(e.message, 'error');
      btnConnect.disabled = false;
    }
  });

  btnDisconnect.addEventListener('click', async () => {
    await fetch('/api/arm/disconnect', { method: 'POST' });
  });

  btnPing.addEventListener('click', async () => {
    await fetch('/api/arm/ping');
  });

  btnHome.addEventListener('click', async () => {
    if (!isConnected || isStopped) return;
    btnHome.disabled = true;
    btnHome.textContent = '⌛ Moving…';
    try {
      const res  = await fetch('/api/arm/home', { method: 'POST' });
      const data = await res.json();
      if (data.error) { notify(data.error, 'error'); return; }

      // Immediately update sliders to the home angles that were sent —
      // this prevents stale positions causing the first slider drag to jump.
      if (Array.isArray(data.angles)) {
        data.angles.forEach((a, i) => updateAngleDisplay(i, a));
      }
      notify('Moving to HOME position…', 'info');

      // Calculate wait time based on the largest angle distance any servo needs
      // to travel: distance × 10ms/step, plus a 500ms buffer, times 5 servos sequential.
      let maxDist = 0;
      if (Array.isArray(data.angles)) {
        data.angles.forEach((homeAngle, i) => {
          const slider = document.getElementById(`slider-${i}`);
          const cur = slider ? parseInt(slider.value, 10) : homeAngle;
          maxDist = Math.max(maxDist, Math.abs(homeAngle - cur));
        });
      }
      const waitMs = Math.max(500, maxDist * 10 * 5 + 800);
      await new Promise(r => setTimeout(r, waitMs));

      // Resync sliders to actual firmware positions
      await requestStatus();
      notify('HOME reached ✓', 'success');
    } catch (e) {
      notify(e.message, 'error');
    } finally {
      btnHome.disabled  = !isConnected || isStopped;
      btnHome.textContent = '⌂ HOME';
    }
  });


  btnStop.addEventListener('click', async () => {
    try {
      await fetch('/api/arm/stop', { method: 'POST' });
      isStopped = true;
      updateStopUI();
      notify('EMERGENCY STOP — all motion halted', 'error');
    } catch (e) { notify(e.message, 'error'); }
  });

  btnResume.addEventListener('click', async () => {
    try {
      await fetch('/api/arm/resume', { method: 'POST' });
      isStopped = false;
      updateStopUI();
      notify('Resumed — motion commands accepted', 'success');
    } catch (e) { notify(e.message, 'error'); }
  });

  // Saved positions
  btnSavePos.addEventListener('click', saveCurrentPosition);
  posNameInput.addEventListener('keydown', e => { if (e.key === 'Enter') saveCurrentPosition(); });

  // Sequence
  btnSeqAdd.addEventListener('click', addSequenceStep);
  btnSeqRun.addEventListener('click', runSequence);
  btnSeqClear.addEventListener('click', clearSequence);
  btnSeqAbort.addEventListener('click', abortSequence);

  // Console
  btnClearLog.addEventListener('click', () => { consoleLog.innerHTML = ''; });
}

// ─── Saved Positions ─────────────────────────────────────────
function getCurrentAngles() {
  return servos.map(s => {
    const slider = $(`slider-${s.channel}`);
    return slider ? parseInt(slider.value, 10) : s.homeAngle;
  });
}

function saveCurrentPosition() {
  const name = posNameInput.value.trim().toUpperCase();
  if (!name) { notify('Enter a position name', 'warn'); return; }

  // Overwrite if same name
  const idx = savedPositions.findIndex(p => p.name === name);
  const pos = { name, angles: getCurrentAngles() };
  if (idx >= 0) { savedPositions[idx] = pos; }
  else          { savedPositions.push(pos); }

  persistPositions();
  renderPositions();
  posNameInput.value = '';
  notify(`Saved position "${name}"`, 'success');
}

function persistPositions() {
  localStorage.setItem('arm_positions', JSON.stringify(savedPositions));
}

function renderPositions() {
  positionsList.innerHTML = '';
  if (savedPositions.length === 0) {
    positionsList.innerHTML = `<div class="empty-state"><div class="empty-icon">📍</div>No saved positions yet.<br/>Move to a configuration and click Save.</div>`;
  } else {
    savedPositions.forEach(pos => {
      const item = document.createElement('div');
      item.className = 'position-item';
      item.innerHTML = `
        <div style="flex:1;">
          <div class="position-name">${pos.name}</div>
          <div class="position-angles">[${pos.angles.join(', ')}]°</div>
        </div>
        <div class="position-actions">
          <button class="btn btn-sm btn-secondary" data-tip="Load to sliders" onclick="loadPosition('${pos.name}')">Load</button>
          <button class="btn btn-sm btn-primary"   data-tip="Execute on arm"  onclick="executePosition('${pos.name}')">Run</button>
          <button class="btn btn-sm btn-secondary" data-tip="Delete"          onclick="deletePosition('${pos.name}')">✕</button>
        </div>`;
      positionsList.appendChild(item);
    });
  }

  // Sync sequence dropdown
  seqPosSelect.innerHTML = '<option value="">Select position…</option>';
  savedPositions.forEach(pos => {
    const opt = document.createElement('option');
    opt.value = pos.name;
    opt.textContent = pos.name;
    seqPosSelect.appendChild(opt);
  });
}

window.loadPosition = function(name) {
  const pos = savedPositions.find(p => p.name === name);
  if (!pos) return;
  pos.angles.forEach((a, i) => updateAngleDisplay(i, a));
  notify(`Loaded "${name}" to sliders`, 'info');
};

window.executePosition = async function(name) {
  if (!isConnected || isStopped) { notify('Not connected or arm stopped', 'warn'); return; }
  const pos = savedPositions.find(p => p.name === name);
  if (!pos) return;

  // Disable the Run button while moving
  const runBtns = document.querySelectorAll(`[onclick="executePosition('${name}')"]`);
  runBtns.forEach(b => { b.disabled = true; b.textContent = '⌛'; });

  try {
    const res  = await fetch('/api/arm/position', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ angles: pos.angles })
    });
    const data = await res.json();
    if (data.error) { notify(data.error, 'error'); return; }

    // Immediately update sliders to target angles
    pos.angles.forEach((a, i) => updateAngleDisplay(i, a));
    notify(`Moving to "${name}"…`, 'info');

    // Calculate wait: max angle distance × 10ms/step × 5 servos sequential + buffer
    let maxDist = 0;
    pos.angles.forEach((targetAngle, i) => {
      const slider = document.getElementById(`slider-${i}`);
      const cur = slider ? parseInt(slider.value, 10) : targetAngle;
      maxDist = Math.max(maxDist, Math.abs(targetAngle - cur));
    });
    const waitMs = Math.max(500, maxDist * 10 * 5 + 800);
    await new Promise(r => setTimeout(r, waitMs));

    // Resync to actual firmware positions
    await requestStatus();
    notify(`"${name}" reached ✓`, 'success');
  } catch (e) {
    notify(e.message, 'error');
  } finally {
    runBtns.forEach(b => { b.disabled = false; b.textContent = 'Run'; });
  }
};

window.deletePosition = function(name) {
  savedPositions = savedPositions.filter(p => p.name !== name);
  persistPositions();
  renderPositions();
  renderSequence();
  notify(`Deleted "${name}"`, 'info');
};

// ─── Sequences ───────────────────────────────────────────────
function addSequenceStep() {
  const name = seqPosSelect.value;
  if (!name) { notify('Select a position to add', 'warn'); return; }
  const pos = savedPositions.find(p => p.name === name);
  if (!pos) return;
  sequenceSteps.push({ name: pos.name, angles: [...pos.angles], delay: 1000 });
  renderSequence();
}

function clearSequence() {
  sequenceSteps = [];
  renderSequence();
}

function renderSequence() {
  // Clear dynamic steps (keep empty state element)
  seqStepsList.innerHTML = '';

  if (sequenceSteps.length === 0) {
    seqStepsList.innerHTML = `<div class="empty-state" id="seq-empty"><div class="empty-icon">⚡</div>No steps. Add saved positions below.</div>`;
    btnSeqRun.disabled = true;
    return;
  }

  sequenceSteps.forEach((step, idx) => {
    const el = document.createElement('div');
    el.className = 'sequence-step';
    el.id = `seq-step-${idx}`;
    el.innerHTML = `
      <div class="step-number">${idx + 1}</div>
      <div class="step-name">${step.name}</div>
      <div class="step-delay">
        <span>delay</span>
        <input type="number" min="200" max="10000" step="100" value="${step.delay}"
               id="step-delay-${idx}"
               onchange="updateStepDelay(${idx}, this.value)" />
        <span>ms</span>
      </div>
      <button class="btn btn-sm btn-secondary" onclick="removeSeqStep(${idx})" data-tip="Remove">✕</button>`;
    seqStepsList.appendChild(el);
  });

  btnSeqRun.disabled = !isConnected || isStopped;
}

window.updateStepDelay = function(idx, val) {
  sequenceSteps[idx].delay = Math.max(200, parseInt(val, 10) || 1000);
};

window.removeSeqStep = function(idx) {
  sequenceSteps.splice(idx, 1);
  renderSequence();
};

async function runSequence() {
  if (!isConnected || isStopped || sequenceSteps.length === 0) return;

  const loopInput  = document.getElementById('seq-loop-count');
  const totalLoops = Math.max(1, parseInt(loopInput ? loopInput.value : '1', 10) || 1);

  sequenceRunning = true;
  sequenceAborted = false;
  seqProgress.classList.add('active');
  btnSeqRun.disabled = true;

  for (let loop = 1; loop <= totalLoops; loop++) {
    if (sequenceAborted) break;

    for (let i = 0; i < sequenceSteps.length; i++) {
      if (sequenceAborted) break;

      const step = sequenceSteps[i];
      const loopLabel = totalLoops > 1 ? ` (loop ${loop}/${totalLoops})` : '';
      seqProgressTx.textContent = `Step ${i + 1}/${sequenceSteps.length}: ${step.name}${loopLabel}`;

      // Highlight active step
      document.querySelectorAll('.sequence-step').forEach(el => el.style.borderColor = '');
      const activeEl = $(`seq-step-${i}`);
      if (activeEl) activeEl.style.borderColor = 'var(--accent)';

      try {
        const res  = await fetch('/api/arm/position', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ angles: step.angles })
        });
        const data = await res.json();
        if (data.error) { notify(`Step ${i + 1} error: ${data.error}`, 'error'); sequenceAborted = true; break; }
        step.angles.forEach((a, ch) => updateAngleDisplay(ch, a));
      } catch (e) {
        notify(`Step ${i + 1} failed: ${e.message}`, 'error');
        sequenceAborted = true;
        break;
      }

      // Wait for step delay
      await sleep(step.delay);
    }
  }

  // Cleanup
  sequenceRunning = false;
  seqProgress.classList.remove('active');
  document.querySelectorAll('.sequence-step').forEach(el => el.style.borderColor = '');
  btnSeqRun.disabled = !isConnected || isStopped;

  if (!sequenceAborted) notify(`Sequence complete (${totalLoops} loop${totalLoops > 1 ? 's' : ''}) ✓`, 'success');
}

function abortSequence() {
  sequenceAborted = true;
  notify('Sequence aborted', 'warn');
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

// ─── Debug Console ────────────────────────────────────────────
function appendLog(text, type = 'info') {
  const ts = new Date().toTimeString().slice(0, 8);
  const line = document.createElement('div');
  line.className = 'log-line';
  line.innerHTML = `<span class="log-ts">[${ts}]</span><span class="log-${type}">${escapeHtml(text)}</span>`;
  consoleLog.appendChild(line);

  // Keep last 500 lines
  while (consoleLog.childElementCount > 500) consoleLog.firstChild.remove();
  consoleLog.scrollTop = consoleLog.scrollHeight;
}

function escapeHtml(str) {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

// ─── Toast Notifications ──────────────────────────────────────
function notify(msg, type = 'info') {
  const stack = $('notif-stack');
  const el    = document.createElement('div');
  el.className = `notif notif-${type}`;
  el.textContent = msg;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.4s ease';
    setTimeout(() => el.remove(), 400);
  }, 3500);
}

// ─── Home Position Customizer ─────────────────────────────────

function buildHomeConfigPanel() {
  const grid = document.getElementById('home-sliders-grid');
  grid.innerHTML = '';
  servos.forEach(s => {
    const row = document.createElement('div');
    row.className = 'home-slider-row';
    const pct = angleToPct(s, s.homeAngle);
    row.innerHTML = `
      <div class="home-slider-label">
        <span class="home-servo-name">${s.label}</span>
        <span class="home-angle-val" id="home-val-${s.channel}">${s.homeAngle}°</span>
      </div>
      <div class="home-slider-track">
        <span class="servo-limit">${s.minAngle}°</span>
        <input type="range"
               id="home-slider-${s.channel}"
               min="${s.minAngle}" max="${s.maxAngle}"
               value="${s.homeAngle}" step="1"
               style="--pct:${pct}%" />
        <span class="servo-limit max">${s.maxAngle}°</span>
      </div>`;
    grid.appendChild(row);

    const slider = document.getElementById(`home-slider-${s.channel}`);
    slider.addEventListener('input', () => {
      const v = parseInt(slider.value, 10);
      document.getElementById(`home-val-${s.channel}`).textContent = v + '°';
      const s_ = servos[s.channel];
      slider.style.setProperty('--pct', angleToPct(s_, v) + '%');
    });
  });
}

function wireHomeConfigEvents() {
  // Toggle collapse
  document.getElementById('home-config-toggle').addEventListener('click', () => {
    const body    = document.getElementById('home-config-body');
    const chevron = document.getElementById('home-config-chevron');
    const open    = body.style.display !== 'none';
    body.style.display    = open ? 'none' : '';
    chevron.textContent   = open ? '▶ expand' : '▼ collapse';
  });

  // Use Current — pull main slider values into home sliders
  document.getElementById('btn-home-use-current').addEventListener('click', () => {
    servos.forEach(s => {
      const mainSlider = document.getElementById(`slider-${s.channel}`);
      if (!mainSlider) return;
      const angle = parseInt(mainSlider.value, 10);
      const homeSlider = document.getElementById(`home-slider-${s.channel}`);
      const homeVal    = document.getElementById(`home-val-${s.channel}`);
      if (homeSlider) {
        homeSlider.value = angle;
        homeSlider.style.setProperty('--pct', angleToPct(s, angle) + '%');
      }
      if (homeVal) homeVal.textContent = angle + '°';
    });
    notify('Loaded current positions into Home editor', 'info');
  });

  // Save Home
  document.getElementById('btn-save-home').addEventListener('click', async () => {
    const angles = servos.map(s => {
      const sl = document.getElementById(`home-slider-${s.channel}`);
      return sl ? parseInt(sl.value, 10) : s.homeAngle;
    });
    try {
      const res  = await fetch('/api/arm/home/set', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ angles })
      });
      const data = await res.json();
      if (data.error) { notify(data.error, 'error'); return; }
      // Update in-memory servos so UI is consistent
      angles.forEach((a, i) => { servos[i].homeAngle = a; });
      notify('Home position saved ✓', 'success');
    } catch (e) {
      notify(`Save failed: ${e.message}`, 'error');
    }
  });
}

// ─── Start ────────────────────────────────────────────────────
init();
