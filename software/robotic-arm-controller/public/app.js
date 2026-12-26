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
let isAutonomous = false;  // Autonomous visual servoing mode
let currentMode  = 'MANUAL';       // 'MANUAL' | 'AUTONOMOUS' | 'REMOTE'
let remoteLinkStatus = 'DISCONNECTED'; // 'DISCONNECTED' | 'CONNECTED'
let ws           = null;

// Slider throttle timers
const sliderTimers = {};

// Saved positions (persisted in localStorage)
let savedPositions = JSON.parse(localStorage.getItem('arm_positions') || '[]');

// Sequence steps [{ name, angles, delay }]
let sequenceSteps = [];
let sequenceRunning = false;
let sequenceAborted = false;
let sequenceMode = localStorage.getItem('arm_seq_mode') || 'sequential'; // 'sequential' | 'timed'
let sequenceAbortCtrl = null;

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
const btnSeqModeSeq = $('btn-seq-mode-sequential');
const btnSeqModeTim = $('btn-seq-mode-timed');
const seqModeHint   = $('seq-mode-hint');
const consoleLog    = $('console-log');
const btnClearLog   = $('btn-clear-log');
const connBadge     = $('conn-badge');
const connText      = $('conn-text');
const servoGrid     = $('servo-grid');

// Vision DOM references
const visionStatusBadge   = $('vision-status-badge');
const visionPlaceholder   = $('vision-placeholder');
const visionFeed          = $('vision-feed');
const visionPillOverlay   = $('vision-pill-overlay');
const visionPillText      = $('vision-pill-text');
const visionStatDetection = $('vision-stat-detection');
const visionStatCoords    = $('vision-stat-coords');
const visionStatCamera    = $('vision-stat-camera');
const visionStatTracking  = $('vision-stat-tracking');
const btnVisionStart      = $('btn-vision-start');
const btnVisionStop       = $('btn-vision-stop');

// Autonomous mode DOM references
const btnAutonomousToggle = $('btn-autonomous-toggle');
const autoModeBanner      = $('auto-mode-banner');
const autoModeRow         = btnAutonomousToggle?.closest('.auto-mode-row') ?? null;

// Mode selector DOM references
const btnModeManual     = $('btn-mode-manual');
const btnModeAutonomous = $('btn-mode-autonomous');
const btnModeRemote     = $('btn-mode-remote');
const remoteStatusBadge = $('remote-status-badge');
const remoteStatusText  = $('remote-status-text');
const remoteModeBanner  = $('remote-mode-banner');

// Stepper Joints DOM references
const stepperPortSelect       = $('stepper-port-select');
const btnStepperConnect       = $('btn-stepper-connect');
const btnStepperDisconnect    = $('btn-stepper-disconnect');
const stepperConnBadge        = $('stepper-conn-badge');
const stepperConnText         = $('stepper-conn-text');
const stepperStateBadge       = $('stepper-state-badge');
const stepperLockBanner       = $('stepper-lock-banner');
const stepperLockText         = $('stepper-lock-text');
const stepperSliderBase       = $('stepper-slider-base');
const stepperSliderShoulder   = $('stepper-slider-shoulder');
const stepperBaseTarget       = $('stepper-base-target');
const stepperBaseActual       = $('stepper-base-actual');
const stepperShoulderTarget   = $('stepper-shoulder-target');
const stepperShoulderActual   = $('stepper-shoulder-actual');
const cardStepperBase         = $('card-stepper-base');
const cardStepperShoulder     = $('card-stepper-shoulder');
const btnStepperHomeCW        = $('btn-stepper-home-cw');
const btnStepperHomeCCW       = $('btn-stepper-home-ccw');
const stepperHomeSpinnerCW    = $('stepper-home-spinner-cw');
const stepperHomeSpinnerCCW   = $('stepper-home-spinner-ccw');
const btnStepperStop          = $('btn-stepper-stop');
const btnStepperClear         = $('btn-stepper-clear');

// USB Remote DOM references
const remotePortSelect        = $('remote-port-select');
const btnRemoteConnect        = $('btn-remote-connect');
const btnRemoteDisconnect     = $('btn-remote-disconnect');
const remoteConnBadge         = $('remote-conn-badge');
const remoteConnText          = $('remote-conn-text');

// FK Canvas DOM references
const fkCanvas = $('fk-canvas');
const fkR      = $('fk-r');
const fkZ      = $('fk-z');
const fkX      = $('fk-x');
const fkY      = $('fk-y');

let stepperConfig = null;
let stepperState = {
  connected: false,
  port: null,
  state: 'UNHOMED',
  homingPhase: null,
  faultCode: null,
  base: 90.0,
  shoulder: 90.0,
  targetBase: 90.0,
  targetShoulder: 90.0
};
let isDraggingStepperBase = false;
let isDraggingStepperShoulder = false;
let stepperMoveThrottleTimer = null;

// ─── Init ───────────────────────────────────────────────────
async function init() {
  await loadConfig();
  await loadStepperConfig();
  buildServoCards();
  buildHomeConfigPanel();
  await refreshPorts();
  connectWebSocket();
  renderPositions();
  renderSequence();
  wireEvents();
  wireHomeConfigEvents();
  wireVisionEvents();
  wireAutonomousEvents();
  wireModeEvents();
  wireStepperEvents();
  renderFKCanvas();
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
        case 'stepper_state':    applyStepperState(msg.data); break;
        case 'angles':          applyAngles(msg.data); break;
        case 'stopped':         applyStopState(msg.data); break;
        case 'vision':          applyVisionFrame(msg.data); break;
        case 'visionStatus':    applyVisionStatus(msg.data); break;
        case 'autonomousStatus': applyAutonomousStatus(msg.data); break;
        case 'modeStatus':      applyModeStatus(msg.data); break;
        case 'remoteStatus':    applyRemoteStatus(msg.data); break;
        case 'remote_device_state': applyRemoteDeviceState(msg.data); break;
      }
      if (window.handlePickupWsMessage) {
        window.handlePickupWsMessage(msg);
      }
    } catch (_) {}
  };
}

function applyRemoteDeviceState(data) {
  if (!remoteConnBadge || !remoteConnText) return;
  if (data && data.connected) {
    remoteConnBadge.className = 'conn-badge connected';
    remoteConnText.textContent = `CONNECTED · ${data.port || ''}`;
    if (btnRemoteConnect) btnRemoteConnect.disabled = true;
    if (btnRemoteDisconnect) btnRemoteDisconnect.disabled = false;
    if (remoteStatusBadge) remoteStatusBadge.className = 'remote-badge connected';
    if (remoteStatusText) remoteStatusText.textContent = `REMOTE: CONNECTED (${data.port || 'USB'})`;
  } else {
    remoteConnBadge.className = 'conn-badge';
    remoteConnText.textContent = 'DISCONNECTED';
    if (btnRemoteConnect) btnRemoteConnect.disabled = false;
    if (btnRemoteDisconnect) btnRemoteDisconnect.disabled = true;
    if (remoteStatusBadge) remoteStatusBadge.className = 'remote-badge disconnected';
    if (remoteStatusText) remoteStatusText.textContent = 'REMOTE: DISCONNECTED';
  }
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
  btnConnect.textContent = 'Connect';

  if (isConnected) {
    appendLog(`Connected to ${data.port}`, 'info');
    requestStatus();
  } else {
    appendLog(data.error ? `Serial error: ${data.error}` : 'Serial port disconnected', data.error ? 'error' : 'warn');
    if (data.error) notify(data.error, 'error');
  }
}

function applyAngles(angles) {
  // angles is array [a0,a1,a2,a3,a4]
  if (Array.isArray(angles)) {
    angles.forEach((a, i) => updateAngleDisplay(i, a));
    renderFKCanvas();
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
  // Lock controls when autonomous or remote mode is active (only enabled in MANUAL mode)
  const actualEnabled = enabled && !isAutonomous && (currentMode === 'MANUAL');
  servos.forEach(s => {
    const slider = $(`slider-${s.channel}`);
    if (slider) slider.disabled = !actualEnabled;
    const minus = $(`btn-minus-${s.channel}`);
    const plus  = $(`btn-plus-${s.channel}`);
    if (minus) minus.disabled = !actualEnabled;
    if (plus)  plus.disabled  = !actualEnabled;
  });

  // Enable Save Position and Sequence Run if either servo controller or stepper controller is connected
  const canSaveOrRun = (actualEnabled || (stepperState && stepperState.connected)) && !isStopped && (currentMode === 'MANUAL');
  btnSeqRun.disabled = !canSaveOrRun || sequenceSteps.length === 0;
  btnHome.disabled   = !actualEnabled;
  btnSavePos.disabled = !canSaveOrRun;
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
    if (stepperPortSelect) stepperPortSelect.innerHTML = '';
    if (remotePortSelect) remotePortSelect.innerHTML = '';

    if (ports.length === 0) {
      portSelect.innerHTML = '<option value="">No ports found</option>';
      if (stepperPortSelect) stepperPortSelect.innerHTML = '<option value="">No ports found</option>';
      if (remotePortSelect) remotePortSelect.innerHTML = '<option value="">No ports found</option>';
    } else {
      ports.forEach(p => {
        const opt  = document.createElement('option');
        opt.value  = p.path;
        opt.textContent = p.path + (p.manufacturer ? ` (${p.manufacturer})` : '');
        portSelect.appendChild(opt);

        if (stepperPortSelect) {
          const sOpt = document.createElement('option');
          sOpt.value = p.path;
          sOpt.textContent = p.path + (p.manufacturer ? ` (${p.manufacturer})` : '');
          if (stepperConfig && stepperConfig.port === p.path) {
            sOpt.selected = true;
          }
          stepperPortSelect.appendChild(sOpt);
        }

        if (remotePortSelect) {
          const rOpt = document.createElement('option');
          rOpt.value = p.path;
          rOpt.textContent = p.path + (p.manufacturer ? ` (${p.manufacturer})` : '');
          remotePortSelect.appendChild(rOpt);
        }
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
    btnConnect.textContent = 'Connecting…';
    try {
      const res  = await fetch('/api/arm/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ port })
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        notify(data.error || `HTTP ${res.status}`, 'error');
        btnConnect.disabled = false;
        btnConnect.textContent = 'Connect';
      }
    } catch (e) {
      notify(e.message, 'error');
      btnConnect.disabled = false;
      btnConnect.textContent = 'Connect';
    }
  });

  btnDisconnect.addEventListener('click', async () => {
    await fetch('/api/arm/disconnect', { method: 'POST' });
  });

  if (btnRemoteConnect) {
    btnRemoteConnect.addEventListener('click', async () => {
      const port = remotePortSelect ? remotePortSelect.value : '';
      if (!port) { notify('Select a Remote port first', 'warn'); return; }
      btnRemoteConnect.disabled = true;
      try {
        const res = await fetch('/api/remote/connect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ port })
        });
        const data = await res.json();
        if (data.error) {
          notify(data.error, 'error');
          btnRemoteConnect.disabled = false;
        } else {
          notify(`Connected to Remote on ${port}`, 'success');
        }
      } catch (e) {
        notify(e.message, 'error');
        btnRemoteConnect.disabled = false;
      }
    });
  }

  if (btnRemoteDisconnect) {
    btnRemoteDisconnect.addEventListener('click', async () => {
      try {
        await fetch('/api/remote/disconnect', { method: 'POST' });
        notify('Remote disconnected', 'info');
      } catch (e) {
        notify(e.message, 'error');
      }
    });
  }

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
      // Emergency stop always kills autonomous mode too
      if (isAutonomous) {
        await fetch('/api/autonomous/disable', { method: 'POST' }).catch(() => {});
      }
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
  if (btnSeqModeSeq) btnSeqModeSeq.addEventListener('click', () => setSequenceMode('sequential'));
  if (btnSeqModeTim) btnSeqModeTim.addEventListener('click', () => setSequenceMode('timed'));
  applySequenceModeUI();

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

function getCurrentStepperAngles() {
  if (!stepperSliderBase || !stepperSliderShoulder) return null;
  return {
    base: parseFloat(stepperSliderBase.value),
    shoulder: parseFloat(stepperSliderShoulder.value)
  };
}

function saveCurrentPosition() {
  const name = posNameInput.value.trim().toUpperCase();
  if (!name) { notify('Enter a position name', 'warn'); return; }

  // Overwrite if same name
  const idx = savedPositions.findIndex(p => p.name === name);
  const pos = {
    name,
    angles: getCurrentAngles(),
    stepperAngles: getCurrentStepperAngles()
  };
  if (idx >= 0) { savedPositions[idx] = pos; }
  else          { savedPositions.push(pos); }

  persistPositions();
  renderPositions();
  posNameInput.value = '';
  notify(`Saved position "${name}" (Servos + Steppers)`, 'success');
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
      const stepperDesc = pos.stepperAngles
        ? `<span style="color:var(--accent);font-weight:600;">[Base: ${pos.stepperAngles.base} stp, Shldr: ${pos.stepperAngles.shoulder} stp]</span> · `
        : '';
      item.innerHTML = `
        <div style="flex:1;">
          <div class="position-name">${pos.name}</div>
          <div class="position-angles">${stepperDesc}Servos: [${pos.angles.join(', ')}]°</div>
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
  if (pos.angles) {
    pos.angles.forEach((a, i) => updateAngleDisplay(i, a));
  }
  if (pos.stepperAngles) {
    if (stepperSliderBase) {
      stepperSliderBase.value = pos.stepperAngles.base;
      if (stepperBaseTarget) stepperBaseTarget.textContent = pos.stepperAngles.base + ' stp';
      const min = parseFloat(stepperSliderBase.min);
      const max = parseFloat(stepperSliderBase.max);
      const fill = $('stepper-fill-base');
      if (fill) fill.style.width = Math.max(0, Math.min(100, ((pos.stepperAngles.base - min) / (max - min)) * 100)) + '%';
    }
    if (stepperSliderShoulder) {
      stepperSliderShoulder.value = pos.stepperAngles.shoulder;
      if (stepperShoulderTarget) stepperShoulderTarget.textContent = pos.stepperAngles.shoulder + ' stp';
      const min = parseFloat(stepperSliderShoulder.min);
      const max = parseFloat(stepperSliderShoulder.max);
      const fill = $('stepper-fill-shoulder');
      if (fill) fill.style.width = Math.max(0, Math.min(100, ((pos.stepperAngles.shoulder - min) / (max - min)) * 100)) + '%';
    }
    renderFKCanvas();
  }
  notify(`Loaded "${name}" to sliders`, 'info');
};

window.executePosition = async function(name) {
  if (isStopped) { notify('Not connected or arm stopped', 'warn'); return; }
  const pos = savedPositions.find(p => p.name === name);
  if (!pos) return;

  // Disable the Run button while moving
  const runBtns = document.querySelectorAll(`[onclick="executePosition('${name}')"]`);
  runBtns.forEach(b => { b.disabled = true; b.textContent = '⌛'; });

  try {
    const promises = [];

    // 1. Move servos if connected
    if (isConnected && pos.angles) {
      promises.push(fetch('/api/arm/position', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ angles: pos.angles })
      }).then(r => r.json()));
    }

    // 2. Move steppers if connected and homed — send raw steps
    if (pos.stepperAngles && stepperState.connected && (stepperState.state === 'READY' || stepperState.state === 'MOVING')) {
      promises.push(fetch('/api/stepper/steps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ base: Math.round(pos.stepperAngles.base), shoulder: Math.round(pos.stepperAngles.shoulder) })
      }).then(r => r.json()));
    }

    notify(`Moving to "${name}"…`, 'info');
    await Promise.all(promises);

    // Update displays & FK canvas
    if (pos.angles) pos.angles.forEach((a, i) => updateAngleDisplay(i, a));
    if (pos.stepperAngles) {
      if (stepperSliderBase) {
        stepperSliderBase.value = pos.stepperAngles.base;
        if (stepperBaseTarget) stepperBaseTarget.textContent = pos.stepperAngles.base + ' stp';
      }
      if (stepperSliderShoulder) {
        stepperSliderShoulder.value = pos.stepperAngles.shoulder;
        if (stepperShoulderTarget) stepperShoulderTarget.textContent = pos.stepperAngles.shoulder + ' stp';
      }
      renderFKCanvas();
    }

    notify(`"${name}" reached ✓`, 'success');
  } catch (e) {
    notify(`Execute error: ${e.message}`, 'error');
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
  sequenceSteps.push({
    name: pos.name,
    angles: [...pos.angles],
    stepperAngles: pos.stepperAngles ? { ...pos.stepperAngles } : null,
    delay: 1000
  });
  renderSequence();
}

function clearSequence() {
  sequenceSteps = [];
  renderSequence();
}

function applySequenceModeUI() {
  const isSeq = sequenceMode === 'sequential';
  if (btnSeqModeSeq) {
    btnSeqModeSeq.classList.toggle('active', isSeq);
    btnSeqModeSeq.disabled = sequenceRunning;
  }
  if (btnSeqModeTim) {
    btnSeqModeTim.classList.toggle('active', !isSeq);
    btnSeqModeTim.disabled = sequenceRunning;
  }
  if (seqModeHint) {
    seqModeHint.textContent = isSeq
      ? 'Sequential: waits until each motion finishes completely before starting the next (+ optional pause).'
      : 'Timed (Fast): fires next step strictly after the step delay timer (may overlap longer moves).';
  }
}

function setSequenceMode(mode) {
  if (sequenceRunning) return;
  sequenceMode = (mode === 'timed') ? 'timed' : 'sequential';
  localStorage.setItem('arm_seq_mode', sequenceMode);
  applySequenceModeUI();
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

  const minDelay = sequenceMode === 'sequential' ? 0 : 200;
  const delayLabel = sequenceMode === 'sequential' ? 'pause' : 'delay';

  sequenceSteps.forEach((step, idx) => {
    const el = document.createElement('div');
    el.className = 'sequence-step';
    el.id = `seq-step-${idx}`;
    const stepperTag = step.stepperAngles
      ? `<span style="color:var(--accent);font-size:0.78em;font-weight:600;margin-left:4px;">[B:${step.stepperAngles.base} stp S:${step.stepperAngles.shoulder} stp]</span>`
      : '';
    const displayDelay = Math.max(minDelay, step.delay);
    el.innerHTML = `
      <div class="step-number">${idx + 1}</div>
      <div class="step-name">${step.name}${stepperTag}</div>
      <div class="step-delay">
        <span>${delayLabel}</span>
        <input type="number" min="${minDelay}" max="10000" step="100" value="${displayDelay}"
               id="step-delay-${idx}"
               onchange="updateStepDelay(${idx}, this.value)" />
        <span>ms</span>
      </div>
      <button class="btn btn-sm btn-secondary" onclick="removeSeqStep(${idx})" data-tip="Remove">✕</button>`;
    seqStepsList.appendChild(el);
  });

  const anyConnectedForSeq = isConnected || (stepperState && stepperState.connected);
  btnSeqRun.disabled = !anyConnectedForSeq || isStopped;
}

window.updateStepDelay = function(idx, val) {
  const minDelay = sequenceMode === 'sequential' ? 0 : 200;
  const parsed = parseInt(val, 10);
  sequenceSteps[idx].delay = Number.isNaN(parsed) ? 1000 : Math.max(minDelay, parsed);
};

window.removeSeqStep = function(idx) {
  sequenceSteps.splice(idx, 1);
  renderSequence();
};

async function runSequence() {
  const anyConnected = isConnected || (stepperState && stepperState.connected);
  if (!anyConnected || isStopped || sequenceSteps.length === 0) return;

  // PRD Gate: Sequencer playback must refuse to start unless stepper state is READY (if steppers are connected)
  if (stepperState && stepperState.connected && stepperState.state !== 'READY') {
    notify('Cannot run sequence: Stepper motors must be homed and READY', 'warn');
    return;
  }

  const loopInput  = document.getElementById('seq-loop-count');
  const totalLoops = Math.max(1, parseInt(loopInput ? loopInput.value : '1', 10) || 1);
  const isSequentialMode = (sequenceMode === 'sequential');

  sequenceRunning = true;
  sequenceAborted = false;
  seqProgress.classList.add('active');
  btnSeqRun.disabled = true;
  applySequenceModeUI();

  for (let loop = 1; loop <= totalLoops; loop++) {
    if (sequenceAborted) break;

    for (let i = 0; i < sequenceSteps.length; i++) {
      if (sequenceAborted) break;

      const step = sequenceSteps[i];
      const loopLabel = totalLoops > 1 ? ` (loop ${loop}/${totalLoops})` : '';
      seqProgressTx.textContent = isSequentialMode
        ? `Step ${i + 1}/${sequenceSteps.length}: ${step.name}${loopLabel} — moving…`
        : `Step ${i + 1}/${sequenceSteps.length}: ${step.name}${loopLabel}`;

      // Highlight active step
      document.querySelectorAll('.sequence-step').forEach(el => el.style.borderColor = '');
      const activeEl = $(`seq-step-${i}`);
      if (activeEl) activeEl.style.borderColor = 'var(--accent)';

      try {
        if (isSequentialMode) {
          // Wait until both steppers and servos finish this step completely before moving on
          sequenceAbortCtrl = new AbortController();
          const hasStepperTarget = !!(step.stepperAngles && stepperState.connected && (stepperState.state === 'READY' || stepperState.state === 'MOVING'));
          const resp = await fetch('/api/arm/sequence/execute-step', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: sequenceAbortCtrl.signal,
            body: JSON.stringify({
              angles: (isConnected && step.angles) ? step.angles : null,
              stepperSteps: hasStepperTarget
                ? { base: Math.round(step.stepperAngles.base), shoulder: Math.round(step.stepperAngles.shoulder) }
                : null
            })
          });
          const data = await resp.json();
          if (!resp.ok || data.error) {
            throw new Error(data.error || `HTTP ${resp.status}`);
          }
        } else {
          // Timed (Fast) mode: fire commands and rely strictly on step.delay
          const stepPromises = [];

          if (isConnected && step.angles) {
            stepPromises.push(fetch('/api/arm/position', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ angles: step.angles })
            }).then(r => r.json()));
          }

          if (step.stepperAngles && stepperState.connected && (stepperState.state === 'READY' || stepperState.state === 'MOVING')) {
            stepPromises.push(fetch('/api/stepper/steps', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ base: Math.round(step.stepperAngles.base), shoulder: Math.round(step.stepperAngles.shoulder) })
            }).then(r => r.json()));
          }

          await Promise.all(stepPromises);
        }

        // Update displays & FK Canvas
        if (step.angles) step.angles.forEach((a, ch) => updateAngleDisplay(ch, a));
        if (step.stepperAngles) {
          if (stepperSliderBase) {
            stepperSliderBase.value = step.stepperAngles.base;
            if (stepperBaseTarget) stepperBaseTarget.textContent = step.stepperAngles.base + ' stp';
          }
          if (stepperSliderShoulder) {
            stepperSliderShoulder.value = step.stepperAngles.shoulder;
            if (stepperShoulderTarget) stepperShoulderTarget.textContent = step.stepperAngles.shoulder + ' stp';
          }
          renderFKCanvas();
        }
      } catch (e) {
        if (e.name === 'AbortError' || sequenceAborted) {
          sequenceAborted = true;
          break;
        }
        notify(`Step ${i + 1} failed: ${e.message}`, 'error');
        sequenceAborted = true;
        break;
      } finally {
        sequenceAbortCtrl = null;
      }

      if (sequenceAborted) break;

      // Wait for configured pause/delay (interruptible by Abort)
      const pauseMs = isSequentialMode ? Math.max(0, step.delay) : Math.max(200, step.delay);
      if (pauseMs > 0) {
        if (isSequentialMode) {
          seqProgressTx.textContent = `Step ${i + 1}/${sequenceSteps.length}: ${step.name}${loopLabel} — pause ${pauseMs}ms…`;
        }
        await sleepInterruptible(pauseMs);
      }
    }
  }

  // Cleanup
  sequenceRunning = false;
  sequenceAbortCtrl = null;
  seqProgress.classList.remove('active');
  document.querySelectorAll('.sequence-step').forEach(el => el.style.borderColor = '');
  btnSeqRun.disabled = (!isConnected && !(stepperState && stepperState.connected)) || isStopped;
  applySequenceModeUI();

  if (!sequenceAborted) notify(`Sequence complete (${totalLoops} loop${totalLoops > 1 ? 's' : ''}) ✓`, 'success');
}

function abortSequence() {
  sequenceAborted = true;
  if (sequenceAbortCtrl) {
    try { sequenceAbortCtrl.abort(); } catch (_) { }
  }
  fetch('/api/arm/sequence/abort', { method: 'POST' }).catch(() => {});
  notify('Sequence aborted', 'warn');
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function sleepInterruptible(ms) {
  const stepMs = 50;
  let elapsed = 0;
  while (elapsed < ms && !sequenceAborted) {
    const chunk = Math.min(stepMs, ms - elapsed);
    await sleep(chunk);
    elapsed += chunk;
  }
}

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

// ─── Vision & Object Tracking ──────────────────────────────
let visionRunning = false;

function wireVisionEvents() {
  if (!btnVisionStart || !btnVisionStop) return;

  const sourceInput = $('vision-source-input');
  const sourceTag   = $('vision-source-tag');

  function updateSourceTag() {
    if (!sourceInput || !sourceTag) return;
    const val = sourceInput.value.trim();
    if (val.startsWith('http://') || val.startsWith('https://') || val.includes(':')) {
      sourceTag.textContent = 'PHONE IP';
      sourceTag.style.background = 'rgba(0, 180, 255, 0.15)';
      sourceTag.style.color = 'var(--accent)';
    } else {
      sourceTag.textContent = 'LOCAL CAM';
      sourceTag.style.background = 'rgba(34, 197, 94, 0.15)';
      sourceTag.style.color = 'var(--accent-green)';
    }
  }

  if (sourceInput) {
    sourceInput.addEventListener('input', updateSourceTag);
    // Load configured default source and calibration
    fetch('/api/vision/config')
      .then(r => r.json())
      .then(cfg => {
        if (cfg.source) {
          sourceInput.value = cfg.source;
        } else if (cfg.camera !== undefined) {
          sourceInput.value = String(cfg.camera);
        }
        updateSourceTag();

        const badge = $('arm-base-coord-badge');
        if (badge && cfg.armBase) {
          badge.textContent = `X: ${cfg.armBase.x}, Y: ${cfg.armBase.y}`;
        }
        const chkInvert = $('chk-base-invert');
        if (chkInvert && cfg.baseInvert !== undefined) {
          chkInvert.checked = !!cfg.baseInvert;
        }
        const chkAutoPick = $('chk-auto-pick');
        if (chkAutoPick && cfg.autoPick !== undefined) {
          chkAutoPick.checked = !!cfg.autoPick;
        }
      })
      .catch(() => {});
  }

  // Click on video feed to calibrate ARM BASE position
  if (visionFeed) {
    visionFeed.style.cursor = 'crosshair';
    visionFeed.addEventListener('click', async (e) => {
      const rect = visionFeed.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      const clickY = e.clientY - rect.top;
      const scaleX = (visionFeed.naturalWidth || 480) / Math.max(1, rect.width);
      const scaleY = (visionFeed.naturalHeight || 360) / Math.max(1, rect.height);
      const armX = Math.round(clickX * scaleX);
      const armY = Math.round(clickY * scaleY);

      try {
        const res = await fetch('/api/vision/arm-ref', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ x: armX, y: armY })
        });
        const data = await res.json();
        if (data.ok) {
          const badge = $('arm-base-coord-badge');
          if (badge) badge.textContent = `X: ${armX}, Y: ${armY}`;
          notify(`📍 Arm Base reference set to (${armX}, ${armY})`, 'success');
        }
      } catch (err) {
        notify(`Failed to set Arm Base: ${err.message}`, 'error');
      }
    });
  }

  const btnCenterArm = $('btn-center-arm-base');
  if (btnCenterArm) {
    btnCenterArm.addEventListener('click', async () => {
      const fw = visionFeed?.naturalWidth || 480;
      const fh = visionFeed?.naturalHeight || 360;
      const armX = Math.round(fw / 2);
      const armY = Math.round(fh * 0.92);
      try {
        await fetch('/api/vision/arm-ref', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ x: armX, y: armY })
        });
        const badge = $('arm-base-coord-badge');
        if (badge) badge.textContent = `X: ${armX}, Y: ${armY}`;
        notify(`Arm Base centered to (${armX}, ${armY})`, 'info');
      } catch (err) {
        notify(`Failed to center Arm Base: ${err.message}`, 'error');
      }
    });
  }

  const chkInvert = $('chk-base-invert');
  if (chkInvert) {
    chkInvert.addEventListener('change', async () => {
      try {
        await fetch('/api/vision/base-invert', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ invert: chkInvert.checked })
        });
        notify(`Base Invert: ${chkInvert.checked ? 'ON' : 'OFF'}`, 'info');
      } catch (err) {
        notify(`Failed to update Base Invert: ${err.message}`, 'error');
      }
    });
  }

  const chkAutoPick = $('chk-auto-pick');
  if (chkAutoPick) {
    chkAutoPick.addEventListener('change', async () => {
      try {
        await fetch('/api/vision/autopick', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled: chkAutoPick.checked })
        });
        notify(`Auto-Pick on Align: ${chkAutoPick.checked ? 'ENABLED' : 'DISABLED'}`, 'info');
      } catch (err) {
        notify(`Failed to update Auto-Pick: ${err.message}`, 'error');
      }
    });
  }

  btnVisionStart.addEventListener('click', async () => {
    btnVisionStart.disabled = true;
    if (visionStatCamera) visionStatCamera.textContent = 'STARTING…';
    if (visionStatusBadge) {
      visionStatusBadge.className = 'vision-badge starting';
      visionStatusBadge.textContent = 'STARTING…';
    }

    const sourceVal = sourceInput ? sourceInput.value.trim() : undefined;

    try {
      const res = await fetch('/api/vision/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: sourceVal })
      });
      const data = await res.json();
      if (data.error) {
        notify(`Vision error: ${data.error}`, 'error');
        btnVisionStart.disabled = false;
        return;
      }
      applyVisionStatus(data.status);
    } catch (e) {
      notify(`Failed to start camera: ${e.message}`, 'error');
      btnVisionStart.disabled = false;
    }
  });

  btnVisionStop.addEventListener('click', async () => {
    btnVisionStop.disabled = true;
    if (visionStatCamera) visionStatCamera.textContent = 'STOPPING…';

    try {
      const res = await fetch('/api/vision/stop', { method: 'POST' });
      const data = await res.json();
      if (data.error) {
        notify(`Vision error: ${data.error}`, 'error');
      }
      applyVisionStatus(data.status);
    } catch (e) {
      notify(`Failed to stop camera: ${e.message}`, 'error');
    }
  });
}

function applyVisionStatus(status) {
  if (!status) return;
  visionRunning = !!status.running;

  // Camera & Tracking buttons
  if (btnVisionStart) btnVisionStart.disabled = visionRunning;
  if (btnVisionStop)  btnVisionStop.disabled  = !visionRunning;

  // Status badges & text
  const camStatus = status.cameraStatus || (visionRunning ? 'ACTIVE' : 'OFFLINE');
  const trkStatus = status.trackingStatus || (visionRunning ? 'TRACKING' : 'IDLE');

  if (visionStatCamera) {
    visionStatCamera.textContent = camStatus;
    visionStatCamera.className = 'vision-stat-value mono ' + (camStatus === 'ACTIVE' ? 'active' : 'text-dim');
  }

  if (visionStatTracking) {
    visionStatTracking.textContent = trkStatus;
    visionStatTracking.className = 'vision-stat-value mono ' + (trkStatus === 'TRACKING' ? 'active' : 'text-dim');
  }

  if (status.error) {
    if (visionStatusBadge) {
      visionStatusBadge.className = 'vision-badge error';
      visionStatusBadge.textContent = 'ERROR';
    }
    notify(`Camera error: ${status.error}`, 'error');
  } else if (visionRunning) {
    if (camStatus === 'STARTING') {
      if (visionStatusBadge) {
        visionStatusBadge.className = 'vision-badge starting';
        visionStatusBadge.textContent = 'STARTING…';
      }
    } else {
      if (visionStatusBadge && !status.detected) {
        visionStatusBadge.className = 'vision-badge active';
        visionStatusBadge.textContent = 'TRACKING';
      }
    }
  } else {
    // Camera stopped / offline
    if (visionStatusBadge) {
      visionStatusBadge.className = 'vision-badge idle';
      visionStatusBadge.textContent = 'OFFLINE';
    }
    if (visionFeed) visionFeed.style.display = 'none';
    if (visionPlaceholder) visionPlaceholder.style.display = 'flex';
    if (visionPillOverlay) visionPillOverlay.style.display = 'none';
    if (visionStatDetection) {
      visionStatDetection.className = 'vision-stat-value text-dim';
      visionStatDetection.textContent = 'NO RED OBJECT';
    }
    if (visionStatCoords) {
      visionStatCoords.className = 'vision-stat-value mono text-dim';
      visionStatCoords.textContent = '—';
    }
    // Camera is offline — autonomous can't run, clear any leftover state locally
    if (isAutonomous) {
      isAutonomous = false;
      if (btnAutonomousToggle) {
        btnAutonomousToggle.dataset.enabled = 'false';
        btnAutonomousToggle.textContent = 'ENABLE';
        btnAutonomousToggle.className = 'btn btn-autonomous';
      }
      if (autoModeRow)    autoModeRow.className = 'auto-mode-row';
      if (autoModeBanner) autoModeBanner.style.display = 'none';
      const armed = isConnected && !isStopped;
      setServoControlsEnabled(armed);
    }
  }

  // Keep the autonomous toggle button in sync with prerequisites
  if (btnAutonomousToggle) {
    const canEnable = visionRunning && isConnected && !isStopped;
    // Only disable when not already in autonomous (DISABLE is always allowed)
    if (!isAutonomous) btnAutonomousToggle.disabled = !canEnable;
  }
}

function applyVisionFrame(data) {
  if (!data || !visionRunning) return;

  if (data.frame && visionFeed) {
    visionFeed.src = data.frame;
    visionFeed.style.display = 'block';
    if (visionPlaceholder) visionPlaceholder.style.display = 'none';
    if (visionPillOverlay) visionPillOverlay.style.display = 'flex';
  }

  if (data.detected) {
    if (visionPillOverlay) visionPillOverlay.className = 'vision-pill-overlay detected';
    if (visionPillText)    visionPillText.textContent = 'RED OBJECT DETECTED';
    if (visionStatDetection) {
      visionStatDetection.className = 'vision-stat-value detected';
      visionStatDetection.textContent = 'RED OBJECT DETECTED';
    }
    if (visionStatCoords) {
      visionStatCoords.className = 'vision-stat-value mono active';
      visionStatCoords.textContent = `X: ${data.x} | Y: ${data.y}`;
    }
    if (visionStatusBadge) {
      visionStatusBadge.className = 'vision-badge detected';
      visionStatusBadge.textContent = 'RED OBJECT';
    }
  } else {
    if (visionPillOverlay) visionPillOverlay.className = 'vision-pill-overlay';
    if (visionPillText)    visionPillText.textContent = 'NO RED OBJECT';
    if (visionStatDetection) {
      visionStatDetection.className = 'vision-stat-value text-dim';
      visionStatDetection.textContent = 'NO RED OBJECT';
    }
    if (visionStatCoords) {
      visionStatCoords.className = 'vision-stat-value mono text-dim';
      visionStatCoords.textContent = '—';
    }
    if (visionStatusBadge) {
      visionStatusBadge.className = 'vision-badge active';
      visionStatusBadge.textContent = 'TRACKING';
    }
  }
}

// ─── Autonomous Mode ─────────────────────────────────────────
function wireAutonomousEvents() {
  if (!btnAutonomousToggle) return;

  btnAutonomousToggle.addEventListener('click', async () => {
    const enabling = btnAutonomousToggle.dataset.enabled !== 'true';
    const url = enabling ? '/api/autonomous/enable' : '/api/autonomous/disable';

    btnAutonomousToggle.disabled = true;
    try {
      const res  = await fetch(url, { method: 'POST' });
      const data = await res.json();
      if (data.error) {
        notify(data.error, 'error');
        return;
      }
      applyAutonomousStatus({ enabled: !!data.autonomous });
    } catch (e) {
      notify(`Autonomous toggle failed: ${e.message}`, 'error');
    } finally {
      btnAutonomousToggle.disabled = false;
    }
  });
}

function applyAutonomousStatus(data) {
  if (!data) return;
  isAutonomous = !!data.enabled;

  if (!btnAutonomousToggle) return;

  btnAutonomousToggle.dataset.enabled = isAutonomous ? 'true' : 'false';
  btnAutonomousToggle.textContent = isAutonomous ? 'DISABLE' : 'ENABLE';
  btnAutonomousToggle.className = isAutonomous
    ? 'btn btn-autonomous enabled'
    : 'btn btn-autonomous';

  if (autoModeRow) {
    autoModeRow.className = isAutonomous ? 'auto-mode-row active' : 'auto-mode-row';
  }

  if (autoModeBanner) {
    autoModeBanner.style.display = isAutonomous ? 'flex' : 'none';
  }

  // Autonomous toggle only available when camera is running + arm connected + not stopped
  const canEnable = visionRunning && isConnected && !isStopped;
  btnAutonomousToggle.disabled = !canEnable && !isAutonomous;

  // Re-evaluate manual controls (setServoControlsEnabled checks isAutonomous internally)
  const armed = isConnected && !isStopped;
  setServoControlsEnabled(armed);

  // Sync mode bar
  currentMode = isAutonomous ? 'AUTONOMOUS' : 'MANUAL';
  if (btnModeManual)     btnModeManual.classList.toggle('active', currentMode === 'MANUAL');
  if (btnModeAutonomous) btnModeAutonomous.classList.toggle('active', currentMode === 'AUTONOMOUS');
  if (btnModeRemote)     btnModeRemote.classList.toggle('active', currentMode === 'REMOTE');

  if (isAutonomous) {
    notify('⚡ Autonomous mode ON — arm will track red object', 'warn');
  } else if (data.enabled === false && isConnected) {
    notify('Manual control restored', 'success');
  }
}

// ─── Mode Selector Events & Helpers ─────────────────────────
function wireModeEvents() {
  if (btnModeManual) {
    btnModeManual.addEventListener('click', () => switchMode('MANUAL'));
  }
  if (btnModeAutonomous) {
    btnModeAutonomous.addEventListener('click', () => switchMode('AUTONOMOUS'));
  }
  if (btnModeRemote) {
    btnModeRemote.addEventListener('click', () => switchMode('REMOTE'));
  }
}

async function switchMode(targetMode) {
  if (!isConnected) {
    notify('Arm is not connected. Connect via Serial/Bluetooth first.', 'warn');
    return;
  }
  if (targetMode === currentMode) return;

  if (targetMode === 'AUTONOMOUS' && !visionRunning) {
    notify('Start the camera tracking first before switching to Autonomous Mode', 'warn');
    return;
  }

  // Prevent repeated clicks during transition
  if (btnModeManual) btnModeManual.disabled = true;
  if (btnModeAutonomous) btnModeAutonomous.disabled = true;
  if (btnModeRemote) btnModeRemote.disabled = true;

  try {
    const res = await fetch('/api/arm/mode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: targetMode })
    });
    const data = await res.json();
    if (data.error) {
      notify(`Mode switch failed: ${data.error}`, 'error');
      return;
    }
    applyModeStatus(data);
    notify(`Switched to ${targetMode} Mode`, 'info');
  } catch (err) {
    notify(`Mode switch network error: ${err.message}`, 'error');
  } finally {
    if (btnModeManual) btnModeManual.disabled = false;
    if (btnModeAutonomous) btnModeAutonomous.disabled = false;
    if (btnModeRemote) btnModeRemote.disabled = false;
  }
}

function applyRemoteStatus(data) {
  if (!data) return;
  remoteLinkStatus = data.status || 'DISCONNECTED';
  if (remoteStatusBadge) {
    remoteStatusBadge.className = 'remote-badge ' + (remoteLinkStatus === 'CONNECTED' ? 'connected' : 'disconnected');
    if (currentMode === 'REMOTE') remoteStatusBadge.classList.add('active-mode');
  }
  if (remoteStatusText) {
    remoteStatusText.textContent = `REMOTE: ${remoteLinkStatus}`;
  }
}

function applyModeStatus(data) {
  if (!data || !data.mode) return;
  currentMode = data.mode.toUpperCase();
  if (data.remoteStatus) remoteLinkStatus = data.remoteStatus;

  // Update mode pills
  if (btnModeManual)     btnModeManual.classList.toggle('active', currentMode === 'MANUAL');
  if (btnModeAutonomous) btnModeAutonomous.classList.toggle('active', currentMode === 'AUTONOMOUS');
  if (btnModeRemote)     btnModeRemote.classList.toggle('active', currentMode === 'REMOTE');

  // Update remote status badge
  applyRemoteStatus({ status: remoteLinkStatus });

  // Update remote mode banner
  if (remoteModeBanner) {
    remoteModeBanner.style.display = (currentMode === 'REMOTE') ? 'flex' : 'none';
  }

  // Update autonomous toggle UI
  const isAuto = (currentMode === 'AUTONOMOUS');
  if (isAutonomous !== isAuto) {
    isAutonomous = isAuto;
    if (btnAutonomousToggle) {
      btnAutonomousToggle.dataset.enabled = isAuto ? 'true' : 'false';
      btnAutonomousToggle.textContent = isAuto ? 'DISABLE' : 'ENABLE';
      btnAutonomousToggle.className = isAuto ? 'btn btn-autonomous enabled' : 'btn btn-autonomous';
    }
    if (autoModeRow)    autoModeRow.className = isAuto ? 'auto-mode-row active' : 'auto-mode-row';
    if (autoModeBanner) autoModeBanner.style.display = isAuto ? 'flex' : 'none';
  }

  // Lock or unlock manual controls based on active mode
  const armed = isConnected && !isStopped;
  setServoControlsEnabled(armed);
}

// ═══════════════════════════════════════════════════════════════
// STEPPER CONTROLLER & FORWARD KINEMATICS (FK)
// ═══════════════════════════════════════════════════════════════

async function loadStepperConfig() {
  try {
    const res = await fetch('/api/stepper/config');
    stepperConfig = await res.json();

    // ── Step mode: sliders use raw steps from home (home = 0) ──
    const baseMax  = stepperConfig.base?.maxSteps     ?? 1600;
    const shMax    = stepperConfig.shoulder?.maxSteps  ?? 1600;

    if (stepperSliderBase) {
      stepperSliderBase.min   = -baseMax;
      stepperSliderBase.max   = baseMax;
      stepperSliderBase.step  = 1;
      stepperSliderBase.value = 0;
    }
    if (stepperSliderShoulder) {
      stepperSliderShoulder.min   = -shMax;
      stepperSliderShoulder.max   = shMax;
      stepperSliderShoulder.step  = 1;
      stepperSliderShoulder.value = 0;
    }

    const bMin = $('stepper-base-min');
    const bMax = $('stepper-base-max');
    if (bMin) bMin.textContent = `-${baseMax} stp`;
    if (bMax) bMax.textContent = `+${baseMax} stp`;

    const sMin = $('stepper-shoulder-min');
    const sMax = $('stepper-shoulder-max');
    if (sMin) sMin.textContent = `-${shMax} stp`;
    if (sMax) sMax.textContent = `+${shMax} stp`;

    if (stepperBaseTarget)    stepperBaseTarget.textContent    = '0 stp';
    if (stepperShoulderTarget) stepperShoulderTarget.textContent = '0 stp';
  } catch (_) {}
}

function applyStepperState(data) {
  if (!data) return;
  stepperState = { ...stepperState, ...data };

  // 1. Connection badge
  if (stepperConnBadge && stepperConnText) {
    if (data.connected) {
      stepperConnBadge.className = 'conn-badge connected';
      stepperConnText.textContent = `CONNECTED (${data.port || 'UART'})`;
      if (btnStepperConnect) btnStepperConnect.disabled = true;
      if (btnStepperDisconnect) btnStepperDisconnect.disabled = false;
    } else {
      stepperConnBadge.className = 'conn-badge';
      stepperConnText.textContent = 'DISCONNECTED';
      if (btnStepperConnect) btnStepperConnect.disabled = false;
      if (btnStepperDisconnect) btnStepperDisconnect.disabled = true;
    }
  }

  // 2. State badge
  if (stepperStateBadge) {
    const st = data.state || 'UNHOMED';
    let badgeCls = 'stepper-badge ' + st.toLowerCase();
    let badgeLabel = st;

    if (st === 'HOMING') {
      badgeLabel = `HOMING: ${data.homingPhase || '...'}`;
      if (stepperHomeSpinnerCW)  stepperHomeSpinnerCW.style.display  = 'inline-block';
      if (stepperHomeSpinnerCCW) stepperHomeSpinnerCCW.style.display = 'inline-block';
    } else {
      if (stepperHomeSpinnerCW)  stepperHomeSpinnerCW.style.display  = 'none';
      if (stepperHomeSpinnerCCW) stepperHomeSpinnerCCW.style.display = 'none';
    }

    if (st === 'FAULT') {
      badgeLabel = `FAULT: ${data.faultCode || 'ERR'}`;
    }

    stepperStateBadge.className = badgeCls;
    stepperStateBadge.textContent = badgeLabel;
  }

  // 3. Lock / Unlock Sliders and Actions (Motors must not move until homing is complete)
  const isReady = (data.state === 'READY' || data.state === 'MOVING');
  if (stepperSliderBase) stepperSliderBase.disabled = !isReady;
  if (stepperSliderShoulder) stepperSliderShoulder.disabled = !isReady;

  if (cardStepperBase) cardStepperBase.classList.toggle('locked', !isReady);
  if (cardStepperShoulder) cardStepperShoulder.classList.toggle('locked', !isReady);

  if (stepperLockBanner && stepperLockText) {
    if (isReady) {
      stepperLockBanner.classList.add('unlocked');
      stepperLockText.innerHTML = '✓ Motors homed and ready. Sliders active.';
    } else {
      stepperLockBanner.classList.remove('unlocked');
      if (data.state === 'UNHOMED') {
        stepperLockText.innerHTML = '🔒 Motors are locked until homing completes. Click <strong>↻ HOME CW</strong> or <strong>↺ HOME CCW</strong>.';
      } else if (data.state === 'HOMING') {
        stepperLockText.innerHTML = `⚙️ Homing sequence in progress (Phase: ${data.homingPhase || 'CW'})... Please wait.`;
      } else if (data.state === 'STOPPED') {
        stepperLockText.innerHTML = '⛔ Stepper motion HALTED (holding torque active). Click <strong>✓ CLEAR STOP</strong> to resume.';
      } else if (data.state === 'FAULT') {
        stepperLockText.innerHTML = `⚠️ FAULT (${data.faultCode || 'TIMEOUT'}). Re-homing required.`;
      } else {
        stepperLockText.innerHTML = '🔒 Home the arm first. Motors are locked until homing completes.';
      }
    }
  }

  // 4. Action buttons
  const isHoming = data.state === 'HOMING';
  if (btnStepperHomeCW)  btnStepperHomeCW.disabled  = !data.connected || isHoming;
  if (btnStepperHomeCCW) btnStepperHomeCCW.disabled = !data.connected || isHoming;
  if (btnStepperStop) {
    btnStepperStop.disabled = !data.connected;
  }
  if (btnStepperClear) {
    btnStepperClear.style.display = (data.state === 'STOPPED') ? 'inline-flex' : 'none';
  }

  // 5. Readouts and Sliders — Step mode: convert firmware angle → steps from home
  //    stepsPerDeg = (3200 × gearRatio) / 360
  const bSpd = ((3200 * (stepperConfig?.base?.gearRatio     || 1)) / 360);
  const sSpd = ((3200 * (stepperConfig?.shoulder?.gearRatio || 1)) / 360);
  const bHomeAngle = stepperConfig?.base?.homeAngle     ?? 90;
  const sHomeAngle = stepperConfig?.shoulder?.homeAngle ?? 90;

  if (data.base !== undefined) {
    const bActualSteps = Math.round((data.base - bHomeAngle) * bSpd);
    if (stepperBaseActual) stepperBaseActual.textContent = `Act: ${bActualSteps} stp`;

    // Reset slider to 0 when homing just completed (previous state was HOMING, now READY)
    if (!isDraggingStepperBase && stepperSliderBase) {
      // After homing completes, motor is at 0 steps. Sync slider.
      const wasHoming = stepperState._prevState === 'HOMING' && data.state === 'READY';
      const sliderSteps = wasHoming ? 0 : (data.targetBase !== undefined ? data.targetBase : bActualSteps);
      stepperSliderBase.value = sliderSteps;
      if (stepperBaseTarget) stepperBaseTarget.textContent = `${sliderSteps} stp`;
      const slMin = parseFloat(stepperSliderBase.min);
      const slMax = parseFloat(stepperSliderBase.max);
      const fill = $('stepper-fill-base');
      if (fill) fill.style.width = Math.max(0, Math.min(100, ((sliderSteps - slMin) / (slMax - slMin)) * 100)) + '%';
    }
  }

  if (data.shoulder !== undefined) {
    const sActualSteps = Math.round((data.shoulder - sHomeAngle) * sSpd);
    if (stepperShoulderActual) stepperShoulderActual.textContent = `Act: ${sActualSteps} stp`;

    if (!isDraggingStepperShoulder && stepperSliderShoulder) {
      const wasHoming = stepperState._prevState === 'HOMING' && data.state === 'READY';
      const sliderSteps = wasHoming ? 0 : (data.targetShoulder !== undefined ? data.targetShoulder : sActualSteps);
      stepperSliderShoulder.value = sliderSteps;
      if (stepperShoulderTarget) stepperShoulderTarget.textContent = `${sliderSteps} stp`;
      const slMin = parseFloat(stepperSliderShoulder.min);
      const slMax = parseFloat(stepperSliderShoulder.max);
      const fill = $('stepper-fill-shoulder');
      if (fill) fill.style.width = Math.max(0, Math.min(100, ((sliderSteps - slMin) / (slMax - slMin)) * 100)) + '%';
    }
  }

  // Track previous state for transition detection
  stepperState._prevState = data.state;

  // 6. Redraw FK View
  renderFKCanvas();
}

async function sendStepperMove(base, shoulder) {
  if (!stepperState.connected) return;
  if (stepperState.state !== 'READY' && stepperState.state !== 'MOVING') {
    notify('Cannot move: Home the steppers first', 'warn');
    return;
  }

  // Step mode: send integer steps from home directly
  const bSteps = Math.round(Number(base));
  const sSteps = Math.round(Number(shoulder));

  try {
    const res = await fetch('/api/stepper/steps', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ base: bSteps, shoulder: sSteps })
    });
    const result = await res.json();
    if (!res.ok) {
      if (result.error === 'NOT_HOMED') {
        notify('Stepper motors are locked until homing completes', 'warn');
      } else {
        notify(`Move error: ${result.error}`, 'error');
      }
    }
  } catch (err) {
    notify(`Stepper move failed: ${err.message}`, 'error');
  }
}

function wireStepperEvents() {
  if (stepperSliderBase) {
    stepperSliderBase.addEventListener('input', e => {
      isDraggingStepperBase = true;
      const val = Math.round(parseFloat(e.target.value));
      if (stepperBaseTarget) stepperBaseTarget.textContent = val + ' stp';
      const min = parseFloat(stepperSliderBase.min);
      const max = parseFloat(stepperSliderBase.max);
      const pct = Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100));
      const fill = $('stepper-fill-base');
      if (fill) fill.style.width = pct + '%';

      if (stepperMoveThrottleTimer) clearTimeout(stepperMoveThrottleTimer);
      stepperMoveThrottleTimer = setTimeout(() => {
        sendStepperMove(val, Math.round(parseFloat(stepperSliderShoulder.value)));
      }, 50);
    });

    stepperSliderBase.addEventListener('change', () => {
      isDraggingStepperBase = false;
      sendStepperMove(Math.round(parseFloat(stepperSliderBase.value)), Math.round(parseFloat(stepperSliderShoulder.value)));
    });
  }

  if (stepperSliderShoulder) {
    stepperSliderShoulder.addEventListener('input', e => {
      isDraggingStepperShoulder = true;
      const val = Math.round(parseFloat(e.target.value));
      if (stepperShoulderTarget) stepperShoulderTarget.textContent = val + ' stp';
      const min = parseFloat(stepperSliderShoulder.min);
      const max = parseFloat(stepperSliderShoulder.max);
      const pct = Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100));
      const fill = $('stepper-fill-shoulder');
      if (fill) fill.style.width = pct + '%';

      if (stepperMoveThrottleTimer) clearTimeout(stepperMoveThrottleTimer);
      stepperMoveThrottleTimer = setTimeout(() => {
        sendStepperMove(Math.round(parseFloat(stepperSliderBase.value)), val);
      }, 50);
    });

    stepperSliderShoulder.addEventListener('change', () => {
      isDraggingStepperShoulder = false;
      sendStepperMove(Math.round(parseFloat(stepperSliderBase.value)), Math.round(parseFloat(stepperSliderShoulder.value)));
    });
  }

  // Helper: fires a homing request to the given endpoint
  async function doHome(endpoint, label) {
    if (!stepperState.connected) {
      notify('Stepper controller is not connected', 'warn');
      return;
    }
    try {
      notify(`Initiating ${label} homing sequence...`, 'info');
      const res  = await fetch(endpoint, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) notify(`Homing error: ${data.error}`, 'error');
    } catch (err) {
      notify(`Home request failed: ${err.message}`, 'error');
    }
  }

  if (btnStepperHomeCW) {
    btnStepperHomeCW.addEventListener('click', () => doHome('/api/stepper/home/cw', 'CW'));
  }
  if (btnStepperHomeCCW) {
    btnStepperHomeCCW.addEventListener('click', () => doHome('/api/stepper/home/ccw', 'CCW'));
  }

  if (btnStepperStop) {
    btnStepperStop.addEventListener('click', async () => {
      try {
        await fetch('/api/stepper/stop', { method: 'POST' });
        notify('Stepper motion stopped', 'warn');
      } catch (err) {
        notify(`Stop request failed: ${err.message}`, 'error');
      }
    });
  }

  if (btnStepperClear) {
    btnStepperClear.addEventListener('click', async () => {
      try {
        await fetch('/api/stepper/clear', { method: 'POST' });
        notify('Stop state cleared. Steppers ready.', 'success');
      } catch (err) {
        notify(`Clear request failed: ${err.message}`, 'error');
      }
    });
  }

  if (btnStepperConnect) {
    btnStepperConnect.addEventListener('click', async () => {
      const port = stepperPortSelect.value;
      if (!port) {
        notify('Please select a COM port for the stepper controller', 'warn');
        return;
      }
      btnStepperConnect.disabled = true;
      btnStepperConnect.textContent = 'Connecting…';
      try {
        notify(`Connecting to stepper controller on ${port}...`, 'info');
        const res = await fetch('/api/stepper/connect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ port })
        });
        const data = await res.json();
        if (res.ok) notify(`Connected to stepper on ${port}`, 'success');
        else notify(`Connection error: ${data.error}`, 'error');
      } catch (err) {
        notify(`Connect failed: ${err.message}`, 'error');
      } finally {
        btnStepperConnect.textContent = 'Connect';
        if (!stepperState.connected) btnStepperConnect.disabled = false;
      }
    });
  }

  if (btnStepperDisconnect) {
    btnStepperDisconnect.addEventListener('click', async () => {
      try {
        await fetch('/api/stepper/disconnect', { method: 'POST' });
        notify('Disconnected from stepper controller', 'info');
      } catch (err) {
        notify(`Disconnect failed: ${err.message}`, 'error');
      }
    });
  }
}

// ─── Forward Kinematics (FK) Canvas Renderer ──────────────────
function renderFKCanvas() {
  if (!fkCanvas) return;
  const ctx = fkCanvas.getContext('2d');
  if (!ctx) return;

  const w = fkCanvas.width;
  const h = fkCanvas.height;

  // Clear canvas
  ctx.fillStyle = '#080c14';
  ctx.fillRect(0, 0, w, h);

  // Arm link lengths (in mm)
  const L1 = 150.0; // Shoulder to Elbow
  const L2 = 140.0; // Elbow to Wrist/Tool

  // Joint Angles (confirmed actual angles)
  const theta1_deg = (stepperState && stepperState.base !== undefined) ? stepperState.base : 90.0;
  const theta2_deg = (stepperState && stepperState.shoulder !== undefined) ? stepperState.shoulder : 90.0;

  // Elbow pitch from servo channel 2 if available, else fallback 90
  let theta3_deg = 90.0;
  const elbowSlider = $('slider-2');
  if (elbowSlider) {
    theta3_deg = parseFloat(elbowSlider.value) || 90.0;
  }

  // Radians
  const rad1 = (theta1_deg * Math.PI) / 180.0;
  const rad2 = (theta2_deg * Math.PI) / 180.0;
  const rad3 = ((theta3_deg - 90.0) * Math.PI) / 180.0; // Relative elbow deflection

  // Forward Kinematics equations:
  // r = L1*cos(theta2) + L2*cos(theta2 + theta3)
  // z = L1*sin(theta2) + L2*sin(theta2 + theta3)
  // x = r*cos(theta1), y = r*sin(theta1)
  const r = L1 * Math.cos(rad2) + L2 * Math.cos(rad2 + rad3);
  const z = L1 * Math.sin(rad2) + L2 * Math.sin(rad2 + rad3);
  const x = r * Math.cos(rad1);
  const y = r * Math.sin(rad1);

  // Update coordinate readouts in DOM
  if (fkR) fkR.textContent = Math.round(r);
  if (fkZ) fkZ.textContent = Math.round(z);
  if (fkX) fkX.textContent = Math.round(x);
  if (fkY) fkY.textContent = Math.round(y);

  // ── LEFT PANE: Planar Elevation (r vs z) ─────────────────────
  const leftW = w * 0.52;
  const origX = 48;
  const origY = h - 38;
  const scale = 0.44; // px per mm

  // Divider line
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(leftW, 8);
  ctx.lineTo(leftW, h - 8);
  ctx.stroke();

  // Subtle grid
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
  for (let gy = origY; gy >= 20; gy -= 35) {
    ctx.beginPath(); ctx.moveTo(12, gy); ctx.lineTo(leftW - 12, gy); ctx.stroke();
  }
  for (let gx = origX; gx <= leftW - 12; gx += 40) {
    ctx.beginPath(); ctx.moveTo(gx, 20); ctx.lineTo(gx, origY); ctx.stroke();
  }

  // Ground / Pedestal
  ctx.strokeStyle = 'rgba(136, 146, 164, 0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(15, origY);
  ctx.lineTo(leftW - 15, origY);
  ctx.stroke();

  // Base Pedestal
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.rect(origX - 16, origY - 4, 32, 8);
  ctx.fill();
  ctx.stroke();

  // Joint positions in Elevation
  const j1x = origX;
  const j1y = origY;
  const j2x = origX + L1 * Math.cos(rad2) * scale;
  const j2y = origY - L1 * Math.sin(rad2) * scale;
  const toolX = origX + r * scale;
  const toolY = origY - z * scale;

  // Link 1 (Shoulder -> Elbow)
  ctx.strokeStyle = '#00b4ff';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(j1x, j1y);
  ctx.lineTo(j2x, j2y);
  ctx.stroke();

  // Link 2 (Elbow -> Tool)
  ctx.strokeStyle = '#a855f7';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(j2x, j2y);
  ctx.lineTo(toolX, toolY);
  ctx.stroke();

  // Joints
  // Shoulder pivot
  ctx.fillStyle = '#0284c7';
  ctx.beginPath(); ctx.arc(j1x, j1y, 5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#e0f2fe'; ctx.lineWidth = 1.5; ctx.stroke();

  // Elbow pivot
  ctx.fillStyle = '#9333ea';
  ctx.beginPath(); ctx.arc(j2x, j2y, 4.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#f3e8ff'; ctx.lineWidth = 1.5; ctx.stroke();

  // Tool End-Effector
  ctx.fillStyle = '#22c55e';
  ctx.beginPath(); ctx.arc(toolX, toolY, 5, 0, Math.PI * 2); ctx.fill();
  ctx.shadowColor = '#22c55e';
  ctx.shadowBlur = 8;
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.shadowBlur = 0; // reset

  // Title: Elevation
  ctx.fillStyle = '#94a3b8';
  ctx.font = '10px Inter, sans-serif';
  ctx.fillText('ELEVATION (r vs z)', 14, 18);
  ctx.fillStyle = '#64748b';
  ctx.font = '9px JetBrains Mono, monospace';
  ctx.fillText(`θ2: ${theta2_deg.toFixed(1)}° · θ3: ${theta3_deg.toFixed(1)}°`, 14, 30);

  // ── RIGHT PANE: Top-Down Yaw (x vs y) ────────────────────────
  const rightCenterX = leftW + (w - leftW) / 2;
  const rightCenterY = h / 2 + 6;
  const topRadius = 65;

  // Title: Top-Down
  ctx.fillStyle = '#94a3b8';
  ctx.font = '10px Inter, sans-serif';
  ctx.fillText('TOP-DOWN YAW (x vs y)', leftW + 14, 18);
  ctx.fillStyle = '#64748b';
  ctx.font = '9px JetBrains Mono, monospace';
  ctx.fillText(`θ1: ${theta1_deg.toFixed(1)}°`, leftW + 14, 30);

  // Radial compass circles
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(rightCenterX, rightCenterY, 25, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(rightCenterX, rightCenterY, 50, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(rightCenterX, rightCenterY, topRadius, 0, Math.PI * 2); ctx.stroke();

  // Crosshairs
  ctx.beginPath();
  ctx.moveTo(rightCenterX - topRadius - 8, rightCenterY);
  ctx.lineTo(rightCenterX + topRadius + 8, rightCenterY);
  ctx.moveTo(rightCenterX, rightCenterY - topRadius - 8);
  ctx.lineTo(rightCenterX, rightCenterY + topRadius + 8);
  ctx.stroke();

  // Yaw Vector
  const yawLength = Math.min(topRadius, Math.max(15, Math.abs(r) * (topRadius / (L1 + L2))));
  const tipX = rightCenterX + yawLength * Math.cos(rad1);
  const tipY = rightCenterY - yawLength * Math.sin(rad1);

  ctx.strokeStyle = '#00b4ff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(rightCenterX, rightCenterY);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();

  // Center Base Pivot
  ctx.fillStyle = '#0284c7';
  ctx.beginPath(); ctx.arc(rightCenterX, rightCenterY, 4, 0, Math.PI * 2); ctx.fill();

  // Tip Marker
  ctx.fillStyle = '#22c55e';
  ctx.beginPath(); ctx.arc(tipX, tipY, 4.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.stroke();
}

// ─── Start ────────────────────────────────────────────────────
init();

