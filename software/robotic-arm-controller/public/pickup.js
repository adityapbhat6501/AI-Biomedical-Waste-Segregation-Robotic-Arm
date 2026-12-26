/**
 * public/pickup.js
 * Pickup Sensor Automation UI Controller
 */

'use strict';

(function () {
  // DOM Elements
  const btnSrcCamera = document.getElementById('btn-src-camera');
  const btnSrcPickup = document.getElementById('btn-src-pickup');
  const panelVision = document.getElementById('panel-vision');
  const panelPickup = document.getElementById('panel-pickup');
  const autoModeSourceLabel = document.getElementById('auto-mode-source-label');
  const autoModeSourceHint = document.getElementById('auto-mode-source-hint');

  const pickupSensorBadge = document.getElementById('pickup-sensor-badge');
  const pickupCycleBadge = document.getElementById('pickup-cycle-badge');
  const pickupStatType = document.getElementById('pickup-stat-type');
  const pickupStatRaw = document.getElementById('pickup-stat-raw');
  const pickupStatBaseTh = document.getElementById('pickup-stat-base-th');
  const pickupStatError = document.getElementById('pickup-stat-error');

  const btnSensorToggle = document.getElementById('btn-pickup-sensor-toggle');
  const btnCalibrate = document.getElementById('btn-pickup-calibrate');
  const btnClearFault = document.getElementById('btn-pickup-clear-fault');
  const cfgThreshold = document.getElementById('pickup-cfg-threshold');
  const cfgDebounce = document.getElementById('pickup-cfg-debounce');
  const btnSaveCfg = document.getElementById('btn-pickup-save-cfg');

  const posesList = document.getElementById('pickup-poses-list');
  const btnStart = document.getElementById('btn-pickup-start');
  const btnStop = document.getElementById('btn-pickup-stop');
  const btnRunOnce = document.getElementById('btn-pickup-run-once');
  const statsText = document.getElementById('pickup-stats-text');

  let currentSource = 'camera';
  let pickupConfig = null;
  let sensorState = { type: 'none', rawMm: -1, state: 'NOCAL', baselineMm: -1, enabled: false };
  let pickupState = { state: 'IDLE', cycleId: 0, step: '', retries: 0, lastError: null };

  const POSE_NAMES = ['HOME', 'PICK_ABOVE', 'PICK', 'BIN_ABOVE', 'BIN'];

  async function fetchStatus() {
    try {
      const res = await fetch('/api/pickup/status');
      const data = await res.json();
      if (data.autonomousSource) setSource(data.autonomousSource, false);
      if (data.config) updateConfig(data.config);
      if (data.sensorState) updateSensorState(data.sensorState);
      if (data.pickup_state) updatePickupState(data.pickup_state);
      if (data.stats) updateStats(data.stats);
    } catch (_) {}
  }

  function setSource(source, notifyServer = true) {
    currentSource = source;
    if (btnSrcCamera) btnSrcCamera.classList.toggle('active', source === 'camera');
    if (btnSrcPickup) btnSrcPickup.classList.toggle('active', source === 'pickup');

    if (panelPickup) panelPickup.style.display = (source === 'pickup') ? 'block' : 'none';

    if (source === 'pickup') {
      if (autoModeSourceLabel) autoModeSourceLabel.textContent = '📦 PICKUP AUTOMATION';
      if (autoModeSourceHint) autoModeSourceHint.textContent = 'Arm waits at home and picks objects detected in square';
    } else {
      if (autoModeSourceLabel) autoModeSourceLabel.textContent = '⚡ CAMERA AUTONOMOUS';
      if (autoModeSourceHint) autoModeSourceHint.textContent = 'Arm tracks red object automatically';
    }

    if (notifyServer) {
      fetch('/api/pickup/source', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source })
      }).catch(() => {});
    }
  }

  function updateSensorState(state) {
    sensorState = { ...sensorState, ...state };
    if (pickupStatType) pickupStatType.textContent = sensorState.type || 'none';

    if (pickupStatRaw) {
      pickupStatRaw.textContent = (sensorState.rawMm >= 0) ? `${sensorState.rawMm} mm` : '-- mm';
    }

    if (pickupStatBaseTh && pickupConfig) {
      const th = pickupConfig.sensor?.thresholdMm ?? 30;
      const baseStr = (sensorState.baselineMm >= 0) ? `${sensorState.baselineMm} mm` : '--';
      pickupStatBaseTh.textContent = `Base: ${baseStr} / ${th}mm`;
    }

    if (pickupSensorBadge) {
      const st = sensorState.state || 'NOCAL';
      pickupSensorBadge.textContent = st;
      pickupSensorBadge.className = 'stepper-badge ' +
        (st === 'PRESENT' ? 'moving' : (st === 'EMPTY' ? 'ready' : (st === 'ERROR' ? 'fault' : 'unhomed')));
    }

    if (btnSensorToggle) {
      btnSensorToggle.textContent = sensorState.enabled ? 'Sensor: ON' : 'Sensor: OFF';
      btnSensorToggle.className = sensorState.enabled ? 'btn btn-sm btn-primary' : 'btn btn-sm btn-secondary';
    }
  }

  function updatePickupState(state) {
    pickupState = { ...pickupState, ...state };
    if (pickupCycleBadge) {
      pickupCycleBadge.textContent = pickupState.state + (pickupState.step ? `: ${pickupState.step}` : '');
      const st = pickupState.state;
      pickupCycleBadge.className = 'stepper-badge ' +
        (st === 'FAULT' ? 'fault' : (st.includes('TO_') || st.includes('LOWER') || st.includes('LIFT') || st.includes('RAISE') ? 'moving' : 'ready'));
    }

    if (pickupStatError) {
      pickupStatError.textContent = pickupState.lastError || 'None';
      pickupStatError.style.color = pickupState.lastError ? 'var(--danger,#ff4444)' : 'var(--text-dim)';
    }

    if (btnStart && btnStop) {
      const isRunning = (pickupState.state !== 'IDLE' && pickupState.state !== 'FAULT' && pickupState.state !== 'ABORTED');
      btnStop.disabled = !isRunning;
      updateStartButtonState();
    }
  }

  function updateStats(stats) {
    if (!statsText) return;
    statsText.textContent = `Cycles: ${stats.cycles} | Success: ${stats.successes} | Failed: ${stats.failures} | Avg: ${stats.averageCycleTimeMs}ms | Latency: ${stats.averageDetectionLatencyMs}ms`;
  }

  function updateConfig(cfg) {
    pickupConfig = cfg;
    if (cfgThreshold && cfg.sensor?.thresholdMm) cfgThreshold.value = cfg.sensor.thresholdMm;
    if (cfgDebounce && cfg.sensor?.debounceMs) cfgDebounce.value = cfg.sensor.debounceMs;
    renderPoses();
    updateStartButtonState();
  }

  function renderPoses() {
    if (!posesList || !pickupConfig) return;
    posesList.innerHTML = '';

    POSE_NAMES.forEach(pName => {
      const poseAngles = pickupConfig.poses[pName];
      const isDerived = !poseAngles && (pName === 'PICK_ABOVE' || pName === 'BIN_ABOVE');
      const isTaught = !!poseAngles;

      const row = document.createElement('div');
      row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;padding:5px 8px;background:rgba(0,0,0,0.25);border-radius:4px;border:1px solid var(--border);font-size:11px;';

      const labelText = isTaught
        ? `<strong>${pName}</strong>: [${poseAngles.join(', ')}]°`
        : (isDerived
          ? `<strong>${pName}</strong>: <em>(Derived from ${pName.split('_')[0]})</em>`
          : `<strong>${pName}</strong>: <span style="color:var(--danger,#ff4444);">Not taught</span>`);

      row.innerHTML = `
        <div style="flex:1;">${labelText}</div>
        <div style="display:flex;gap:4px;">
          <button class="btn btn-sm btn-secondary" style="font-size:10px;padding:2px 6px;" onclick="window.pickupTeachPose('${pName}')">Teach Here</button>
          <button class="btn btn-sm btn-secondary" style="font-size:10px;padding:2px 6px;" onclick="window.pickupGotoPose('${pName}')" ${(!isTaught && !isDerived) ? 'disabled' : ''}>Go to</button>
        </div>
      `;
      posesList.appendChild(row);
    });
  }

  function updateStartButtonState() {
    if (!btnStart) return;
    const hasRequired = !!(pickupConfig?.poses?.HOME && pickupConfig?.poses?.PICK && pickupConfig?.poses?.BIN);
    const hasCal = (sensorState.baselineMm > 0) || (pickupConfig?.sensor?.type === 'none');

    if (!hasRequired) {
      btnStart.disabled = true;
      btnStart.textContent = '⚠️ Teach HOME, PICK & BIN First';
    } else if (!hasCal && pickupConfig?.sensor?.type !== 'none') {
      btnStart.disabled = true;
      btnStart.textContent = '⚠️ Calibrate Sensor First';
    } else {
      btnStart.disabled = false;
      btnStart.textContent = '▶ Start Auto Pickup';
    }
  }

  // Window bridge for inline button onclicks
  window.pickupTeachPose = async function (pose) {
    try {
      const res = await fetch('/api/pickup/teach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pose })
      });
      const data = await res.json();
      if (data.error) {
        if (window.notify) window.notify(`Teach failed: ${data.error}`, 'error');
      } else {
        if (window.notify) window.notify(`Pose ${pose} saved successfully!`, 'success');
        fetchStatus();
      }
    } catch (e) {
      if (window.notify) window.notify(e.message, 'error');
    }
  };

  window.pickupGotoPose = async function (pose) {
    try {
      const res = await fetch('/api/pickup/goto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pose })
      });
      const data = await res.json();
      if (data.error) {
        if (window.notify) window.notify(`Go to failed: ${data.error}`, 'error');
      }
    } catch (e) {
      if (window.notify) window.notify(e.message, 'error');
    }
  };

  // Wire UI Events
  if (btnSrcCamera) btnSrcCamera.addEventListener('click', () => setSource('camera'));
  if (btnSrcPickup) btnSrcPickup.addEventListener('click', () => setSource('pickup'));

  if (btnSensorToggle) {
    btnSensorToggle.addEventListener('click', async () => {
      const next = !sensorState.enabled;
      await fetch('/api/pickup/sensor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ on: next })
      });
    });
  }

  if (btnCalibrate) {
    btnCalibrate.addEventListener('click', async () => {
      const res = await fetch('/api/pickup/calibrate', { method: 'POST' });
      const data = await res.json();
      if (data.error) {
        if (window.notify) window.notify(data.message || data.error, 'error');
      } else {
        if (window.notify) window.notify('Calibration triggered...', 'info');
      }
    });
  }

  if (btnClearFault) {
    btnClearFault.addEventListener('click', async () => {
      await fetch('/api/pickup/clear-fault', { method: 'POST' });
      fetchStatus();
    });
  }

  if (btnSaveCfg) {
    btnSaveCfg.addEventListener('click', async () => {
      const th = parseInt(cfgThreshold.value, 10);
      const db = parseInt(cfgDebounce.value, 10);
      if (isNaN(th) || isNaN(db)) return;
      const res = await fetch('/api/pickup/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sensor: { ...pickupConfig.sensor, thresholdMm: th, debounceMs: db }
        })
      });
      const data = await res.json();
      if (data.ok && window.notify) window.notify('Sensor config saved!', 'success');
    });
  }

  if (btnStart) {
    btnStart.addEventListener('click', async () => {
      const res = await fetch('/api/pickup/start', { method: 'POST' });
      const data = await res.json();
      if (data.error && window.notify) window.notify(data.message || data.error, 'error');
    });
  }

  if (btnStop) {
    btnStop.addEventListener('click', async () => {
      await fetch('/api/pickup/stop', { method: 'POST' });
    });
  }

  if (btnRunOnce) {
    btnRunOnce.addEventListener('click', async () => {
      const res = await fetch('/api/pickup/run-once', { method: 'POST' });
      const data = await res.json();
      if (data.error && window.notify) window.notify(data.message || data.error, 'error');
    });
  }

  // Hook into WebSocket listener if present
  window.handlePickupWsMessage = function (msg) {
    if (!msg || !msg.type) return;
    switch (msg.type) {
      case 'autonomous_source':
        setSource(msg.data.source, false);
        break;
      case 'sensor_state':
        updateSensorState(msg.data);
        break;
      case 'pickup_state':
        updatePickupState(msg.data);
        break;
      case 'pickup_config':
        updateConfig(msg.data);
        break;
    }
  };

  // Initial fetch
  fetchStatus();
})();
