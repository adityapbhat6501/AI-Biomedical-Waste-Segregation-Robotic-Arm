/**
 * server.js — Robotic Arm Controller Backend
 *
 * Provides:
 *   - Static file serving (public/)
 *   - REST API  (/api/arm/*)
 *   - WebSocket server for real-time log streaming to browser
 *   - SerialPort management (list, connect, disconnect, reconnect)
 *   - Command validation before forwarding to ESP32
 *   - Stop-gate: rejects motion commands while STOP is active
 */

'use strict';

const express = require('express');
const cors = require('cors');
const http = require('http');
const path = require('path');
const fs = require('fs');
const { WebSocketServer } = require('ws');
const { SerialPort } = require('serialport');
const { ReadlineParser } = require('@serialport/parser-readline');
const { spawn } = require('child_process');
const readline = require('readline');

const CONFIG_PATH = path.join(__dirname, 'config', 'arm-config.json');
const config = require(CONFIG_PATH);
const STEPPER_CONFIG_PATH = path.join(__dirname, 'config', 'stepper-config.json');
let stepperConfig = {};
try {
  stepperConfig = JSON.parse(fs.readFileSync(STEPPER_CONFIG_PATH, 'utf8'));
} catch (_) {
  stepperConfig = {
    port: "COM5",
    baud: 115200,
    base: { min: 0, max: 180, homeAngle: 90, gearRatio: 1.0, sign: 1 },
    shoulder: { min: 0, max: 180, homeAngle: 90, gearRatio: 1.0, sign: 1 },
    maxSpeed: 800,
    accel: 1200,
    pingMs: 1000
  };
}
const VISION_SCRIPT_PATH = path.join(__dirname, 'vision', 'tracker.py');
const VISION_CONFIG_PATH = path.join(__dirname, 'config', 'vision-config.json');
const PickupCycleManager = require('./pickup/pickupCycle');
const pickupValidationLog = require('./pickup/pickupValidationLog');
const SequenceStepRunner = require('./sequence/sequenceStep');

// ─── Constants ─────────────────────────────────────────────
const SERVER_PORT = config.server?.port ?? 3000;
const SERIAL_BAUD = config.serial?.baud ?? 115200;
const CMD_THROTTLE_MS = config.server?.commandThrottleMs ?? 30;

// Build ordered servo array from config (sorted by channel)
const SERVOS = Object.values(config.servos).sort((a, b) => a.channel - b.channel);
const SERVO_COUNT = SERVOS.length; // 5

// ─── App / HTTP / WebSocket ────────────────────────────────
const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ─── Serial port state ─────────────────────────────────────
let serialPort = null;
let parser = null;
let connectedCom = null;
let isStopped = false;   // Mirror of ESP32 stop flag
let currentArmMode = 'MANUAL';       // 'MANUAL' | 'AUTONOMOUS' | 'REMOTE'
let remoteLinkStatus = 'DISCONNECTED'; // 'DISCONNECTED' | 'CONNECTED'
let autonomousSource = 'camera';       // 'camera' | 'pickup' (default 'camera' on start)

// ─── USB Remote Serial Port State (ESP32-C3 Remote) ────────
let remoteSerialPort = null;
let remoteParser = null;
let connectedRemoteCom = null;
let remoteState = {
  connected: false,
  port: null,
  lastHeartbeat: 0
};

// Current arm tracking angles for remote velocity integration
const armCurrentAngles = {
  0: stepperConfig.base?.homeAngle ?? 90,
  1: stepperConfig.shoulder?.homeAngle ?? 90,
  2: SERVOS[2]?.homeAngle ?? 155,
  3: SERVOS[3]?.homeAngle ?? 165,
  4: SERVOS[4]?.homeAngle ?? 58
};

// ─── Stepper Serial Port State (Base + Shoulder Steppers) ──
let stepperSerialPort = null;
let stepperParser = null;
let connectedStepperCom = null;
let stepperPingInterval = null;
let stepperReconnectTimeout = null;
let stepperReconnectAttempts = 0;

let stepperState = {
  connected: false,
  port: null,
  state: 'UNHOMED',   // UNHOMED | HOMING | READY | MOVING | STOPPED | FAULT
  homingPhase: null, // CW | PAUSE | CCW
  faultCode: null,
  base: stepperConfig.base?.homeAngle ?? 90,
  shoulder: stepperConfig.shoulder?.homeAngle ?? 90,
  targetBase: stepperConfig.base?.homeAngle ?? 90,
  targetShoulder: stepperConfig.shoulder?.homeAngle ?? 90,
  lastPingMs: 0
};

// Rate-limiting for /api/stepper/move (max 20 req/sec = 50ms min interval)
let lastStepperMoveTime = 0;
let pendingStepperMoveTimer = null;
let latestPendingStepperMove = null;

// Per-channel in-flight request tracking (drop stale slider commands)
const channelLastAngle = {};  // ch -> last angle sent, for dedup

// Track pending STATUS callbacks
let statusResolve = null;
let statusTimer = null;

// ─── WebSocket broadcast helpers ───────────────────────────
function broadcast(type, data) {
  const msg = JSON.stringify({ type, data, ts: new Date().toISOString() });
  wss.clients.forEach(client => {
    if (client.readyState === 1 /* OPEN */) client.send(msg);
  });
}

function broadcastLog(text) {
  broadcast('log', text);
}

function broadcastStatus(status) {
  broadcast('connectionStatus', status);
}

function broadcastAngles(angles) {
  broadcast('angles', angles);
}

function broadcastStepperState() {
  broadcast('stepper_state', stepperState);
}

// ─── Pickup Automation Manager ─────────────────────────────
const pickupCycle = new PickupCycleManager({
  writeSerial: (cmd) => writeSerial(cmd),
  getStatus: () => {
    return new Promise((resolve, reject) => {
      if (!serialPort?.isOpen) return reject(new Error('Not connected'));
      statusResolve = resolve;
      statusTimer = setTimeout(() => {
        statusResolve = null;
        reject(new Error('STATUS timeout'));
      }, 2000);
      writeSerial('STATUS').catch(reject);
    });
  },
  getArmCurrentAngles: () => armCurrentAngles,
  getStepperState: () => stepperState,
  getIsStopped: () => isStopped,
  getCurrentMode: () => currentArmMode,
  getAutonomousSource: () => autonomousSource,
  broadcast: (type, data) => broadcast(type, data),
  broadcastLog: (text) => broadcastLog(text)
});

// ─── Sequential Motion Sequence Runner ─────────────────────
const sequenceStepRunner = new SequenceStepRunner({
  writeSerial: (cmd) => writeSerial(cmd),
  writeStepperSerial: (cmd) => writeStepperSerial(cmd),
  isMainConnected: () => !!(serialPort && serialPort.isOpen),
  isStepperConnected: () => !!(stepperSerialPort?.isOpen || (serialPort?.isOpen && stepperState.connected)),
  getStepperState: () => stepperState,
  getStepperConfig: () => stepperConfig,
  getArmCurrentAngles: () => armCurrentAngles,
  updateArmAngle: (ch, ang) => {
    armCurrentAngles[ch] = ang;
    channelLastAngle[ch] = ang;
    broadcastAngles(Object.values(armCurrentAngles));
  },
  setStepperTarget: (baseSteps, shoulderSteps) => {
    stepperState.targetBase = baseSteps;
    stepperState.targetShoulder = shoulderSteps;
  },
  getIsStopped: () => isStopped,
  getCurrentMode: () => currentArmMode,
  validateAngle: (ch, ang) => validateAngle(ch, ang)
});

// ─── SerialPort helpers ────────────────────────────────────
function writeSerial(cmd) {
  return new Promise((resolve, reject) => {
    if (!serialPort || !serialPort.isOpen) {
      return reject(new Error('Serial port not connected'));
    }
    serialPort.write(cmd + '\n', err => {
      if (err) return reject(err);
      broadcastLog(`→ ${cmd}`);
      resolve();
    });
  });
}

function handleSerialLine(line) {
  line = line.trim();
  if (!line) return;

  broadcastLog(`← ${line}`);

  // Tunnelled Stepper ESP traffic (STP,<msg>)
  if (line.startsWith('STP,')) {
    handleStepperSerialLine(line.substring(4));
    return;
  }

  // Pickup Sensor traffic (SENS,*, OK,SENSOR,*)
  if (line.startsWith('SENS,') || line.startsWith('OK,SENSOR,')) {
    try {
      pickupCycle.handleSensorLine(line);
    } catch (_) { }
  }

  // Sequential Motion Sequence servo completion notifications
  try {
    sequenceStepRunner.handleMainLine(line);
  } catch (_) { }

  // STATUS response — resolve pending promise if any
  if (line.startsWith('STATUS,') && statusResolve) {
    const parts = line.split(',');
    const angles = parts.slice(1).map(Number);
    const result = {};
    SERVOS.forEach((s, i) => { result[s.label] = angles[i]; });
    clearTimeout(statusTimer);
    statusResolve({ raw: line, angles: result });
    statusResolve = null;
    statusTimer = null;
    angles.forEach((a, i) => { if (!isNaN(a)) armCurrentAngles[i] = a; });
    broadcastAngles(angles);
  }

  // Mirror stop state
  if (line === 'OK,STOP') {
    isStopped = true;
    pickupCycle.abortCycle('STOP_ACTIVE');
  }
  if (line === 'OK,RESUME') isStopped = false;

  // Mirror mode state from ESP32
  if (line.startsWith('OK,MODE,')) {
    const confirmedMode = line.split(',')[2];
    if (confirmedMode) {
      currentArmMode = confirmedMode;
      if (currentArmMode !== 'AUTONOMOUS' || currentArmMode === 'REMOTE') {
        pickupCycle.abortCycle('MODE_CHANGED');
      }
      broadcast('modeStatus', { mode: currentArmMode, remoteStatus: remoteLinkStatus });
    }
  }

  // Mirror remote link state from ESP32
  if (line.startsWith('INFO,REMOTE_LINK,')) {
    remoteLinkStatus = line.split(',')[2] || 'DISCONNECTED';
    broadcast('remoteStatus', { status: remoteLinkStatus });
    broadcast('modeStatus', { mode: currentArmMode, remoteStatus: remoteLinkStatus });
  }
}

async function connectSerial(portPath) {
  if (serialPort && serialPort.isOpen) {
    await new Promise(r => serialPort.close(r));
  }

  // Ensure Stepper fallback serial port is not holding this COM port
  if (connectedStepperCom === portPath || (stepperSerialPort && stepperSerialPort.isOpen && stepperSerialPort.path === portPath)) {
    await disconnectStepperSerial();
  }

  const sp = new SerialPort({ path: portPath, baudRate: SERIAL_BAUD, autoOpen: false });
  const p = sp.pipe(new ReadlineParser({ delimiter: '\n' }));

  serialPort = sp;
  parser = p;

  await new Promise((resolve, reject) => {
    let settled = false;
    const openTimeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      sp.removeAllListeners();
      try { if (sp.isOpen) sp.close(() => {}); } catch (_) {}
      if (serialPort === sp) { serialPort = null; parser = null; connectedCom = null; }
      const errMsg = `Connection timeout opening ${portPath} (check ESP32 power & Bluetooth pairing)`;
      broadcastLog(`Serial error: ${errMsg}`);
      broadcastStatus({ connected: false, port: null, error: errMsg });
      reject(new Error(errMsg));
    }, 12000);

    sp.on('open', () => {
      if (settled) return;
      settled = true;
      clearTimeout(openTimeout);
      connectedCom = portPath;
      broadcastLog(`Connected to ${portPath} @ ${SERIAL_BAUD} baud`);
      // Allow RFCOMM/Bluetooth serial handshake a moment to settle before querying status
      setTimeout(() => {
        if (serialPort === sp && sp.isOpen) {
          broadcastStatus({ connected: true, port: portPath });
          writeSerial('STP,STATUS').catch(() => { });
        }
      }, 1200);
      resolve();
    });

    sp.on('error', err => {
      broadcastLog(`Serial error: ${err.message}`);
      broadcastStatus({ connected: false, port: null, error: err.message });
      if (!settled) {
        settled = true;
        clearTimeout(openTimeout);
        if (serialPort === sp) { serialPort = null; parser = null; connectedCom = null; }
        reject(err);
      }
    });

    sp.on('close', () => {
      if (serialPort === sp) {
        connectedCom = null;
        broadcastLog(`Disconnected from ${portPath}`);
        broadcastStatus({ connected: false, port: null });
        stepperState.connected = false;
        stepperState.state = 'OFFLINE';
        pickupCycle.abortCycle('LINK_LOST');
        sequenceStepRunner.abort('LINK_LOST');
        broadcastStepperState();
      }
    });

    p.on('data', handleSerialLine);

    sp.open(err => {
      if (err && !settled) {
        settled = true;
        clearTimeout(openTimeout);
        broadcastLog(`Serial error: ${err.message}`);
        broadcastStatus({ connected: false, port: null, error: err.message });
        if (serialPort === sp) { serialPort = null; parser = null; connectedCom = null; }
        reject(err);
      }
    });
  });
}

async function disconnectSerial() {
  if (serialPort && serialPort.isOpen) {
    await new Promise(r => serialPort.close(r));
  }
  serialPort = null;
  parser = null;
  connectedCom = null;
}

// ─── Stepper SerialPort Helpers (DRV8825 / NEMA17 ESP32) ──
function writeStepperSerial(cmd) {
  return new Promise((resolve, reject) => {
    // 1. Prefer bridge link through Main ESP32 if connected
    if (serialPort && serialPort.isOpen) {
      serialPort.write(`STP,${cmd}\n`, err => {
        if (err) return reject(err);
        broadcastLog(`[STEPPER via BRIDGE] → STP,${cmd}`);
        resolve();
      });
      return;
    }
    // 2. Direct Stepper USB port fallback if opened directly
    if (stepperSerialPort && stepperSerialPort.isOpen) {
      stepperSerialPort.write(cmd + '\n', err => {
        if (err) return reject(err);
        broadcastLog(`[STEPPER] → ${cmd}`);
        resolve();
      });
      return;
    }
    return reject(new Error('Neither Main ESP bridge nor Stepper port is connected'));
  });
}

function handleStepperSerialLine(line) {
  line = line.trim();
  if (!line) return;

  broadcastLog(`[STEPPER] ← ${line}`);

  if (line === 'PONG') {
    stepperState.lastPingMs = Date.now();
    return;
  }

  // Bridge-local and reboot events
  if (line === 'EVT,ONLINE') {
    stepperState.connected = true;
    if (stepperState.state === 'OFFLINE') stepperState.state = 'UNHOMED';
    broadcastStepperState();
    return;
  }

  if (line === 'EVT,OFFLINE') {
    stepperState.connected = false;
    stepperState.state = 'OFFLINE';
    sequenceStepRunner.handleStepperLine(line);
    broadcastStepperState();
    return;
  }

  if (line === 'EVT,BOOT') {
    stepperState.connected = true;
    stepperState.state = 'UNHOMED';
    stepperState.homingPhase = null;
    broadcastStepperState();
    broadcastLog('⚠️ Stepper controller rebooted. Homing required.');
    return;
  }

  // ST,<STATE>,<baseAngle>,<shoulderAngle>
  if (line.startsWith('ST,')) {
    const parts = line.split(',');
    if (parts.length >= 4) {
      stepperState.connected = true;
      stepperState.state = parts[1];
      stepperState.base = parseFloat(parts[2]);
      stepperState.shoulder = parseFloat(parts[3]);
      armCurrentAngles[0] = stepperState.base;
      armCurrentAngles[1] = stepperState.shoulder;
      if (stepperState.state !== 'HOMING') {
        stepperState.homingPhase = null;
      }
      sequenceStepRunner.handleStepperLine(line);
      broadcastStepperState();
    }
    return;
  }

  // EVT,HOMING,<phase> or EVT,HOMING,<joint>,<phase>
  if (line.startsWith('EVT,HOMING,')) {
    const parts = line.split(',');
    stepperState.connected = true;
    stepperState.state = 'HOMING';
    stepperState.homingPhase = parts.length > 3 ? `${parts[2]}:${parts[3]}` : (parts[2] || 'ACTIVE');
    broadcastStepperState();
    return;
  }

  // EVT,HOMED,<baseHomeAngle>,<shoulderHomeAngle>
  if (line.startsWith('EVT,HOMED,')) {
    const parts = line.split(',');
    stepperState.connected = true;
    stepperState.state = 'READY';
    stepperState.homingPhase = null;
    stepperState.faultCode = null;
    if (parts.length >= 4) {
      stepperState.base = parseFloat(parts[2]);
      stepperState.shoulder = parseFloat(parts[3]);
      stepperState.targetBase = stepperState.base;
      stepperState.targetShoulder = stepperState.shoulder;
      armCurrentAngles[0] = stepperState.base;
      armCurrentAngles[1] = stepperState.shoulder;
    }
    broadcastStepperState();
    broadcastLog('✓ Stepper joints homed successfully! Ready for motion.');
    return;
  }

  // EVT,ARRIVED,<baseAngle>,<shoulderAngle>
  if (line.startsWith('EVT,ARRIVED,')) {
    const parts = line.split(',');
    stepperState.connected = true;
    stepperState.state = 'READY';
    if (parts.length >= 4) {
      stepperState.base = parseFloat(parts[2]);
      stepperState.shoulder = parseFloat(parts[3]);
      armCurrentAngles[0] = stepperState.base;
      armCurrentAngles[1] = stepperState.shoulder;
    }
    sequenceStepRunner.handleStepperLine(line);
    broadcastStepperState();
    return;
  }

  // EVT,FAULT,<CODE>
  if (line.startsWith('EVT,FAULT,')) {
    const code = line.split(',')[2] || 'UNKNOWN';
    stepperState.connected = true;
    stepperState.state = 'FAULT';
    stepperState.faultCode = code;
    pickupCycle.abortCycle('STEPPER_FAULT');
    sequenceStepRunner.handleStepperLine(line);
    broadcastStepperState();
    broadcastLog(`⚠️ Stepper fault: ${code}`);
    return;
  }

  // Forward remaining stepper acks/errors (e.g. OK, ERR,...)
  sequenceStepRunner.handleStepperLine(line);
}

async function connectStepperSerial(portPath) {
  if (stepperSerialPort && stepperSerialPort.isOpen) {
    await new Promise(r => stepperSerialPort.close(r));
  }

  const baud = stepperConfig.baud || 115200;
  const sp = new SerialPort({ path: portPath, baudRate: baud, autoOpen: false });
  const p = sp.pipe(new ReadlineParser({ delimiter: '\n' }));

  stepperSerialPort = sp;
  stepperParser = p;

  await new Promise((resolve, reject) => {
    let settled = false;
    const openTimeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      sp.removeAllListeners();
      try { if (sp.isOpen) sp.close(() => {}); } catch (_) {}
      if (stepperSerialPort === sp) { stepperSerialPort = null; stepperParser = null; connectedStepperCom = null; }
      const errMsg = `Timeout opening stepper port ${portPath}`;
      broadcastLog(`[STEPPER] Serial error: ${errMsg}`);
      stepperState.connected = false;
      broadcastStepperState();
      reject(new Error(errMsg));
    }, 10000);

    sp.on('open', () => {
      if (settled) return;
      settled = true;
      clearTimeout(openTimeout);
      connectedStepperCom = portPath;
      stepperState.connected = true;
      stepperState.port = portPath;
      stepperState.state = 'UNHOMED';
      broadcastLog(`[STEPPER] Connected to ${portPath} @ ${baud} baud`);
      broadcastStepperState();

      if (stepperPingInterval) clearInterval(stepperPingInterval);
      stepperPingInterval = setInterval(() => {
        if (stepperSerialPort && stepperSerialPort.isOpen) {
          writeStepperSerial('PING').catch(() => { });
        }
      }, stepperConfig.pingMs || 1000);

      setTimeout(() => {
        writeStepperSerial('STATUS').catch(() => { });
      }, 500);
      resolve();
    });

    sp.on('close', () => {
      if (stepperSerialPort === sp) {
        connectedStepperCom = null;
        stepperState.connected = false;
        stepperState.port = null;
        stepperState.state = 'UNHOMED';
        if (stepperPingInterval) { clearInterval(stepperPingInterval); stepperPingInterval = null; }
        broadcastLog(`[STEPPER] Disconnected from ${portPath}`);
        broadcastStepperState();
        scheduleStepperReconnect();
      }
    });

    sp.on('error', err => {
      broadcastLog(`[STEPPER] Serial error: ${err.message}`);
      stepperState.connected = false;
      broadcastStepperState();
      if (!settled) {
        settled = true;
        clearTimeout(openTimeout);
        if (stepperSerialPort === sp) { stepperSerialPort = null; stepperParser = null; connectedStepperCom = null; }
        reject(err);
      }
    });

    p.on('data', handleStepperSerialLine);

    sp.open(err => {
      if (err && !settled) {
        settled = true;
        clearTimeout(openTimeout);
        broadcastLog(`[STEPPER] Serial error: ${err.message}`);
        stepperState.connected = false;
        broadcastStepperState();
        if (stepperSerialPort === sp) { stepperSerialPort = null; stepperParser = null; connectedStepperCom = null; }
        reject(err);
      }
    });
  });
}

async function disconnectStepperSerial() {
  if (stepperReconnectTimeout) {
    clearTimeout(stepperReconnectTimeout);
    stepperReconnectTimeout = null;
  }
  if (stepperPingInterval) {
    clearInterval(stepperPingInterval);
    stepperPingInterval = null;
  }
  if (stepperSerialPort && stepperSerialPort.isOpen) {
    await new Promise(r => stepperSerialPort.close(r));
  }
  stepperSerialPort = null;
  stepperParser = null;
  connectedStepperCom = null;
  stepperState.connected = false;
  stepperState.port = null;
  stepperState.state = 'UNHOMED';
  broadcastStepperState();
}

function scheduleStepperReconnect() {
  if (stepperReconnectTimeout) clearTimeout(stepperReconnectTimeout);
  if (!stepperConfig.port) return;
  const delay = Math.min(1000 * Math.pow(1.5, stepperReconnectAttempts), 15000);
  stepperReconnectAttempts++;
  stepperReconnectTimeout = setTimeout(async () => {
    try {
      // Skip if Main ESP32 is already using this port or if it is a Bluetooth SPP port
      if (serialPort && serialPort.isOpen && connectedCom === stepperConfig.port) return;
      const ports = await SerialPort.list();
      const targetPort = ports.find(p => p.path === stepperConfig.port);
      if (targetPort && targetPort.pnpId && targetPort.pnpId.includes('BTHENUM')) return;
      if (targetPort && (!stepperSerialPort || !stepperSerialPort.isOpen)) {
        broadcastLog(`[STEPPER] Auto-reconnecting to ${stepperConfig.port}...`);
        await connectStepperSerial(stepperConfig.port);
        stepperReconnectAttempts = 0;
      } else {
        scheduleStepperReconnect();
      }
    } catch (_) {
      scheduleStepperReconnect();
    }
  }, delay);
}

// ─── Remote SerialPort Helpers (ESP32-C3 USB Remote) ──────
let remoteJoyThrottleTime = 0;

function broadcastRemoteState() {
  broadcast('remote_device_state', {
    connected: remoteState.connected,
    port: remoteState.port,
    linkStatus: remoteLinkStatus
  });
}

async function handleRemoteJoyDeflections(bDefl, sDefl, eDefl, wDefl) {
  if (isStopped) return;

  const now = Date.now();
  if (now - remoteJoyThrottleTime < 40) return; // 25 Hz rate limit (40ms ticks)
  remoteJoyThrottleTime = now;

  let moved = false;

  // 1. Base Stepper (Joint 0) - decent speed: up to 3.5 deg per 40ms (~87.5 deg/s max)
  if (Math.abs(bDefl) > 0) {
    if (stepperState.state === 'READY' || stepperState.state === 'MOVING') {
      const step = (bDefl / 100.0) * 3.5;
      const next = Math.max(-180, Math.min(180, parseFloat((armCurrentAngles[0] + step).toFixed(2))));
      if (next !== armCurrentAngles[0]) {
        armCurrentAngles[0] = next;
        stepperState.targetBase = next;
        stepperState.base = next;
        moved = true;
        writeStepperSerial(`M,${next.toFixed(2)},${stepperState.targetShoulder.toFixed(2)}`).catch(() => { });
      }
    }
  }

  // 2. Shoulder Stepper (Joint 1) - decent speed: up to 3.5 deg per 40ms (~87.5 deg/s max)
  if (Math.abs(sDefl) > 0) {
    if (stepperState.state === 'READY' || stepperState.state === 'MOVING') {
      const step = (sDefl / 100.0) * 3.5;
      const next = Math.max(-180, Math.min(180, parseFloat((armCurrentAngles[1] + step).toFixed(2))));
      if (next !== armCurrentAngles[1]) {
        armCurrentAngles[1] = next;
        stepperState.targetShoulder = next;
        stepperState.shoulder = next;
        moved = true;
        writeStepperSerial(`M,${stepperState.targetBase.toFixed(2)},${next.toFixed(2)}`).catch(() => { });
      }
    }
  }

  // 3. Elbow Servo (Joint 2) - up to 3.0 deg per 40ms (~75 deg/s max)
  if (Math.abs(eDefl) > 0) {
    const s = SERVOS[2];
    const step = (eDefl / 100.0) * 3.0;
    const next = Math.max(s.minAngle, Math.min(s.maxAngle, Math.round(armCurrentAngles[2] + step)));
    if (next !== armCurrentAngles[2]) {
      armCurrentAngles[2] = next;
      moved = true;
      writeSerial(`SET,2,${next}`).catch(() => { });
    }
  }

  // 4. Wrist Servo (Joint 3) - up to 3.0 deg per 40ms (~75 deg/s max)
  if (Math.abs(wDefl) > 0) {
    const s = SERVOS[3];
    const step = (wDefl / 100.0) * 3.0;
    const next = Math.max(s.minAngle, Math.min(s.maxAngle, Math.round(armCurrentAngles[3] + step)));
    if (next !== armCurrentAngles[3]) {
      armCurrentAngles[3] = next;
      moved = true;
      writeSerial(`SET,3,${next}`).catch(() => { });
    }
  }

  if (moved) {
    broadcastAngles([
      armCurrentAngles[0],
      armCurrentAngles[1],
      armCurrentAngles[2],
      armCurrentAngles[3],
      armCurrentAngles[4]
    ]);
    broadcastStepperState();
  }
}

function handleRemoteSerialLine(line) {
  line = line.trim();
  if (!line) return;

  remoteState.lastHeartbeat = Date.now();

  // JOY,<base>,<shoulder>,<elbow>,<wrist>
  if (line.startsWith('JOY,')) {
    const parts = line.split(',');
    if (parts.length >= 5) {
      const b = parseInt(parts[1], 10) || 0;
      const s = parseInt(parts[2], 10) || 0;
      const e = parseInt(parts[3], 10) || 0;
      const w = parseInt(parts[4], 10) || 0;
      handleRemoteJoyDeflections(b, s, e, w);
    }
    return;
  }

  // POT,<raw>,<deg>
  if (line.startsWith('POT,')) {
    const parts = line.split(',');
    if (parts.length >= 3) {
      const deg = parseInt(parts[2], 10);
      const s = SERVOS[4]; // gripper
      if (!isNaN(deg) && s) {
        const target = Math.max(s.minAngle, Math.min(s.maxAngle, deg));
        // Deadband filter: require at least 2 degrees difference to eliminate ADC micro-jitter
        if (Math.abs(target - armCurrentAngles[4]) >= 2 && !isStopped) {
          armCurrentAngles[4] = target;
          writeSerial(`SET,4,${target}`).catch(() => { });
          broadcastAngles([
            armCurrentAngles[0],
            armCurrentAngles[1],
            armCurrentAngles[2],
            armCurrentAngles[3],
            armCurrentAngles[4]
          ]);
        }
      }
    }
    return;
  }

  // BTN,STOP
  if (line === 'BTN,STOP') {
    broadcastLog('⛔ REMOTE: STOP button pressed');
    isStopped = true;
    pickupCycle.abortCycle('STOP_ACTIVE');
    writeSerial('STOP').catch(() => { });
    writeStepperSerial('STOP').catch(() => { });
    stepperState.state = 'STOPPED';
    broadcastStatus({ connected: !!connectedCom, port: connectedCom, isStopped: true });
    broadcastStepperState();
    return;
  }

  // BTN,HOME
  if (line === 'BTN,HOME') {
    broadcastLog('🏠 REMOTE: HOME button pressed');
    if (!isStopped) {
      writeSerial('HOME').catch(() => { });
      writeStepperSerial('HOME,CW').catch(() => { });
    }
    return;
  }

  if (line === 'EVT,ONLINE' || line === 'HEARTBEAT') {
    remoteState.connected = true;
    remoteLinkStatus = 'CONNECTED';
    broadcastRemoteState();
    return;
  }
}

async function connectRemoteSerial(portPath) {
  if (remoteSerialPort && remoteSerialPort.isOpen) {
    await new Promise(r => remoteSerialPort.close(r));
  }

  remoteSerialPort = new SerialPort({ path: portPath, baudRate: 115200 });
  remoteParser = remoteSerialPort.pipe(new ReadlineParser({ delimiter: '\n' }));

  remoteSerialPort.on('open', () => {
    connectedRemoteCom = portPath;
    remoteState.connected = true;
    remoteState.port = portPath;
    remoteLinkStatus = 'CONNECTED';
    broadcastLog(`[REMOTE] Connected to ${portPath} @ 115200 baud`);
    broadcastRemoteState();
  });

  remoteSerialPort.on('close', () => {
    connectedRemoteCom = null;
    remoteState.connected = false;
    remoteState.port = null;
    remoteLinkStatus = 'DISCONNECTED';
    broadcastLog(`[REMOTE] Disconnected from ${portPath}`);
    broadcastRemoteState();
  });

  remoteSerialPort.on('error', err => {
    broadcastLog(`[REMOTE] Serial error: ${err.message}`);
    remoteState.connected = false;
    broadcastRemoteState();
  });

  remoteParser.on('data', handleRemoteSerialLine);
}

async function disconnectRemoteSerial() {
  if (remoteSerialPort && remoteSerialPort.isOpen) {
    await new Promise(r => remoteSerialPort.close(r));
  }
  remoteSerialPort = null;
  remoteParser = null;
  connectedRemoteCom = null;
  remoteState.connected = false;
  remoteState.port = null;
  remoteLinkStatus = 'DISCONNECTED';
  broadcastRemoteState();
}

// ─── Validation helpers ────────────────────────────────────
function validateChannel(ch) {
  return Number.isInteger(ch) && ch >= 0 && ch < SERVO_COUNT;
}

function validateAngle(ch, angle) {
  const s = SERVOS[ch];
  return Number.isInteger(angle) && angle >= s.minAngle && angle <= s.maxAngle;
}

// ─── REST API ──────────────────────────────────────────────

// GET /api/arm/ports — list available serial ports
app.get('/api/arm/ports', async (req, res) => {
  try {
    const ports = await SerialPort.list();
    // Filter out unused COM12 and Windows Incoming Bluetooth SPP ports
    const visiblePorts = ports.filter(p => {
      if (p.path === 'COM12') return false;
      if (p.pnpId && p.pnpId.includes('000000000000')) return false;
      return true;
    });
    res.json({
      ports: visiblePorts.map(p => {
        let label = p.manufacturer || '';
        if (p.pnpId && p.pnpId.includes('BTHENUM')) {
          label = 'Outgoing Bluetooth - ESP32';
        }
        return { path: p.path, manufacturer: label };
      })
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/arm/connect
app.post('/api/arm/connect', async (req, res) => {
  const { port } = req.body;
  if (!port) return res.status(400).json({ error: 'port is required' });
  try {
    await connectSerial(port);
    res.json({ ok: true, port });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/arm/disconnect
app.post('/api/arm/disconnect', async (req, res) => {
  try {
    await disconnectSerial();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/arm/status
app.get('/api/arm/status', async (req, res) => {
  if (!serialPort?.isOpen) {
    return res.status(503).json({ error: 'Not connected' });
  }
  try {
    const result = await new Promise((resolve, reject) => {
      statusResolve = resolve;
      statusTimer = setTimeout(() => {
        statusResolve = null;
        reject(new Error('STATUS timeout'));
      }, 2000);
      writeSerial('STATUS').catch(reject);
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/arm/move  { joint: 0-4, angle: int }
// Uses SET — smooth interpolation at controlled speed for natural, fluid arm motion.
app.post('/api/arm/move', async (req, res) => {
  const { joint, angle } = req.body;

  if (!serialPort?.isOpen) return res.status(503).json({ error: 'Not connected' });
  if (isStopped) return res.status(403).json({ error: 'STOP_ACTIVE' });
  if (currentArmMode === 'REMOTE') return res.status(403).json({ error: 'REMOTE_ACTIVE — Arm is currently in Remote Mode' });

  const ch = parseInt(joint, 10);
  const ang = parseInt(angle, 10);

  if (!validateChannel(ch)) return res.status(400).json({ error: 'INVALID_CHANNEL' });
  if (!validateAngle(ch, ang)) return res.status(400).json({ error: 'ANGLE_LIMIT' });

  // PRD Section 10.1: Reject SET on channels 0 and 1 unless stepper is READY or MOVING
  if ((ch === 0 || ch === 1) && stepperState.state !== 'READY' && stepperState.state !== 'MOVING') {
    return res.status(409).json({ error: 'STEPPER_NOT_HOMED', state: stepperState.state });
  }

  // Skip if the last sent angle is identical (avoids redundant writes)
  if (channelLastAngle[ch] === ang) {
    return res.json({ ok: true, skipped: true, channel: ch, angle: ang });
  }
  channelLastAngle[ch] = ang;

  try {
    await writeSerial(`SET,${ch},${ang}`);
    res.json({ ok: true, channel: ch, angle: ang });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/arm/move/smooth  { joint: 0-4, angle: int }
// Uses SET — smooth interpolation. Used internally by /home and /position.
app.post('/api/arm/move/smooth', async (req, res) => {
  const { joint, angle } = req.body;

  if (!serialPort?.isOpen) return res.status(503).json({ error: 'Not connected' });
  if (isStopped) return res.status(403).json({ error: 'STOP_ACTIVE' });
  if (currentArmMode === 'REMOTE') return res.status(403).json({ error: 'REMOTE_ACTIVE — Arm is currently in Remote Mode' });

  const ch = parseInt(joint, 10);
  const ang = parseInt(angle, 10);

  if (!validateChannel(ch)) return res.status(400).json({ error: 'INVALID_CHANNEL' });
  if (!validateAngle(ch, ang)) return res.status(400).json({ error: 'ANGLE_LIMIT' });

  // PRD Section 10.1: Reject SET on channels 0 and 1 unless stepper is READY or MOVING
  if ((ch === 0 || ch === 1) && stepperState.state !== 'READY' && stepperState.state !== 'MOVING') {
    return res.status(409).json({ error: 'STEPPER_NOT_HOMED', state: stepperState.state });
  }

  try {
    await writeSerial(`SET,${ch},${ang}`);
    res.json({ ok: true, channel: ch, angle: ang });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/arm/position  { angles: [a0,a1,a2,a3,a4] }
// Uses SETBLK — blocking smooth move per channel. Commands queue in the
// ESP32's UART buffer and execute sequentially with full smooth moves,
// giving the same "one clean sweep" feel as HOME. No multiple clicks needed.
app.post('/api/arm/position', async (req, res) => {
  const { angles, channels } = req.body;

  if (!serialPort?.isOpen) return res.status(503).json({ error: 'Not connected' });
  if (isStopped) return res.status(403).json({ error: 'STOP_ACTIVE' });
  if (currentArmMode === 'REMOTE') return res.status(403).json({ error: 'REMOTE_ACTIVE — Arm is currently in Remote Mode' });
  if (!Array.isArray(angles) || angles.length !== SERVO_COUNT) {
    return res.status(400).json({ error: `angles must be array of ${SERVO_COUNT}` });
  }

  const targetChannels = Array.isArray(channels)
    ? channels.filter(c => Number.isInteger(c) && c >= 0 && c < SERVO_COUNT)
    : Array.from({ length: SERVO_COUNT }, (_, i) => i);

  // Validate selected channels first (fail-fast before sending any)
  for (const i of targetChannels) {
    const ang = parseInt(angles[i], 10);
    if (!validateAngle(i, ang)) {
      return res.status(400).json({ error: `ANGLE_LIMIT on channel ${i}` });
    }
  }

  try {
    // Send SETBLK commands — they queue in the ESP32's UART
    // buffer and are processed sequentially, each with a full blocking smooth move.
    for (const i of targetChannels) {
      await writeSerial(`SETBLK,${i},${parseInt(angles[i], 10)}`);
    }
    res.json({ ok: true, angles });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/arm/sequence/execute-step — Sequential step execution with completion wait
app.post('/api/arm/sequence/execute-step', async (req, res) => {
  try {
    const { angles, stepperSteps, timeoutMs } = req.body || {};
    const result = await sequenceStepRunner.executeStep({ angles, stepperSteps, timeoutMs });
    res.json(result);
  } catch (err) {
    const status = err.status || (err.message === 'SEQUENCE_ABORTED' ? 409 : 500);
    res.status(status).json({ error: err.message });
  }
});

// POST /api/arm/sequence/abort — Cancel active sequential step wait cleanly
app.post('/api/arm/sequence/abort', (req, res) => {
  sequenceStepRunner.abort('SEQUENCE_ABORTED');
  res.json({ ok: true });
});

// POST /api/arm/home — sends SETBLK for each servo using arm-config.json
// home angles (what the user configured in the UI).
// SETBLK queues in the UART buffer and each executes a full blocking smooth
// move — one clean sweep per servo, no interruptions between steps.
app.post('/api/arm/home', async (req, res) => {
  if (!serialPort?.isOpen) return res.status(503).json({ error: 'Not connected' });
  if (isStopped) return res.status(403).json({ error: 'STOP_ACTIVE' });
  if (currentArmMode === 'REMOTE') return res.status(403).json({ error: 'REMOTE_ACTIVE — Arm is currently in Remote Mode' });
  try {
    // Send all SETBLK commands upfront — they queue in the ESP32's UART
    // buffer (256 bytes) and are processed sequentially with full smooth moves.
    for (let i = 0; i < SERVO_COUNT; i++) {
      const angle = SERVOS[i].homeAngle;
      await writeSerial(`SETBLK,${i},${angle}`);
    }
    res.json({ ok: true, angles: SERVOS.map(s => s.homeAngle) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/arm/home/set — save custom home angles to config file
app.post('/api/arm/home/set', async (req, res) => {
  const { angles } = req.body;
  if (!Array.isArray(angles) || angles.length !== SERVO_COUNT) {
    return res.status(400).json({ error: `angles must be array of ${SERVO_COUNT}` });
  }
  // Validate all angles against per-servo limits
  for (let i = 0; i < SERVO_COUNT; i++) {
    const ang = parseInt(angles[i], 10);
    if (!validateAngle(i, ang)) {
      return res.status(400).json({ error: `ANGLE_LIMIT on channel ${i} (${SERVOS[i].label})` });
    }
  }
  try {
    // Update in-memory config
    SERVOS.forEach((s, i) => { s.homeAngle = parseInt(angles[i], 10); });
    // Persist to file — update each servo's homeAngle in the JSON
    const fileConfig = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    Object.values(fileConfig.servos).forEach(srv => {
      const idx = SERVOS.findIndex(s => s.channel === srv.channel);
      if (idx !== -1) srv.homeAngle = parseInt(angles[idx], 10);
    });
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(fileConfig, null, 2), 'utf8');
    broadcastLog(`Home position updated: [${angles.join(', ')}]`);
    res.json({ ok: true, angles: SERVOS.map(s => s.homeAngle) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/arm/stop — Universal Emergency Stop for both Main ESP32 and Stepper ESP
app.post('/api/arm/stop', async (req, res) => {
  pickupCycle.abortCycle('STOP_ACTIVE');
  sequenceStepRunner.abort('STOP_ACTIVE');
  let mainErr = null;
  if (serialPort?.isOpen) {
    try {
      await writeSerial('STOP');
      isStopped = true;
    } catch (err) {
      mainErr = err;
    }
  }

  // Also stop Stepper ESP immediately
  if (stepperSerialPort?.isOpen) {
    try {
      await writeStepperSerial('STOP');
      stepperState.state = 'STOPPED';
      broadcastStepperState();
    } catch (_) { }
  }

  if (mainErr && !stepperSerialPort?.isOpen) {
    return res.status(500).json({ error: mainErr.message });
  }

  res.json({ ok: true, isStopped, stepperState: stepperState.state });
});

// POST /api/arm/resume
app.post('/api/arm/resume', async (req, res) => {
  if (!serialPort?.isOpen) return res.status(503).json({ error: 'Not connected' });
  try {
    await writeSerial('RESUME');
    isStopped = false;
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/arm/config — serve the arm config to the frontend
app.get('/api/arm/config', (req, res) => {
  res.json(config);
});

// GET /api/arm/ping — ping ESP32
app.get('/api/arm/ping', async (req, res) => {
  if (!serialPort?.isOpen) return res.status(503).json({ error: 'Not connected' });
  try {
    await writeSerial('PING');
    res.json({ ok: true, sent: 'PING' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Vision (Red Object Tracker) State & Lifecycle ─────────
let visionProcess = null;
let visionStatus = {
  running: false,
  detected: false,
  cameraStatus: 'OFFLINE',  // OFFLINE | STARTING | ACTIVE | ERROR
  trackingStatus: 'IDLE',   // IDLE | TRACKING
  error: null
};

// ─── Autonomous Visual Servoing State ──────────────────────
// When enabled the arm steers towards the detected red object.
// Only BASE (ch 0) and SHOULDER (ch 1) are driven.
// The STOP gate is always respected first.
let isAutonomous = false;

// Last angles sent by the autonomous loop (initialised to home angles)
const autoAngles = {
  base: SERVOS[0]?.homeAngle ?? 90,
  shoulder: SERVOS[1]?.homeAngle ?? 90,
};

// Rate-limit: minimum ms between successive autonomous commands
const AUTO_RATE_MS = 100;
let autoLastSent = 0;

// Max step per tick (degrees) — limits how fast the arm can slew
const AUTO_STEP_BASE = 3;   // degrees per control tick for BASE yaw
const AUTO_STEP_SHOULDER = 2;   // degrees per control tick for SHOULDER pitch

// Frame dimensions come from vision config; these are updated at runtime.
let autoFrameW = 480;
let autoFrameH = 360;

// State for Picking routine & Auto-Pick
let isPicking = false;
let autoPickEnabled = false;
let lastVisionData = null;

try {
  const initVCfg = JSON.parse(fs.readFileSync(VISION_CONFIG_PATH, 'utf8'));
  autoPickEnabled = !!initVCfg.autoPick;
} catch (_) { }

function broadcastAutonomous() {
  broadcast('autonomousStatus', { enabled: isAutonomous, autoPick: autoPickEnabled, isPicking });
}

/**
 * Execute a safe, sequential pick-and-lift routine for the red object.
 */
async function executePickSequence(targetBase, dist) {
  if (isPicking || !serialPort?.isOpen || isStopped) {
    return { ok: false, error: 'BUSY_OR_NOT_CONNECTED' };
  }

  isPicking = true;
  broadcastAutonomous();
  broadcastLog('🦾 Initiating Pick Routine for Red Object…');

  try {
    // 1. Open gripper wide
    broadcastLog('→ Step 1/5: Opening gripper');
    await writeSerial('SET,4,85');
    await new Promise(r => setTimeout(r, 400));

    // 2. Align base to the target angle
    const finalBase = Math.max(SERVOS[0].minAngle, Math.min(SERVOS[0].maxAngle, targetBase ?? autoAngles.base));
    broadcastLog(`→ Step 2/5: Aligning Base to ${finalBase}°`);
    await writeSerial(`SETBLK,0,${finalBase}`);
    autoAngles.base = finalBase;
    await new Promise(r => setTimeout(r, 600));

    // 3. Lower Shoulder and extend Elbow towards the object distance
    const d = dist ?? 180;
    const reachNorm = Math.max(0, Math.min(1, (d - 80) / 240));
    const pShoulder = Math.round(75 - reachNorm * 22);  // 75° -> 53°
    const pElbow = Math.round(140 - reachNorm * 35);  // 140° -> 105°
    const pWrist = Math.round(155 - reachNorm * 20);  // 155° -> 135°

    broadcastLog(`→ Step 3/5: Lowering onto object (reach: ${Math.round(d)}px)`);
    await writeSerial(`SETBLK,1,${pShoulder}`);
    await writeSerial(`SETBLK,2,${pElbow}`);
    await writeSerial(`SETBLK,3,${pWrist}`);
    autoAngles.shoulder = pShoulder;
    await new Promise(r => setTimeout(r, 1200));

    // 4. Firmly clamp the gripper onto the object
    broadcastLog('→ Step 4/5: Clamping gripper');
    await writeSerial('SET,4,30'); // Pinch closed
    await new Promise(r => setTimeout(r, 600));

    // 5. Lift arm safely up with the grasped object
    broadcastLog('→ Step 5/5: Lifting object');
    await writeSerial('SETBLK,1,90'); // Shoulder upright
    await writeSerial('SETBLK,2,150'); // Retract elbow
    await writeSerial('SETBLK,3,165'); // Wrist home
    autoAngles.shoulder = 90;
    await new Promise(r => setTimeout(r, 1200));

    broadcastLog('✓ Red object successfully picked and lifted! 🦾');
    return { ok: true };
  } catch (err) {
    broadcastLog(`Pick sequence error: ${err.message}`);
    return { ok: false, error: err.message };
  } finally {
    isPicking = false;
    broadcastAutonomous();
  }
}

/**
 * Visual servoing tick — called every time a vision frame arrives.
 * Directly utilizes BOTH the Arm Base reference and the Red Object reference.
 * Drives the base yaw directly towards targetBase, eliminating random roaming!
 */
async function autonomousServoing(data) {
  lastVisionData = data;
  if (!isAutonomous || isStopped || !serialPort?.isOpen || isPicking) return;
  // Guard: when autonomousSource is 'pickup', camera visual servoing MUST NOT command joints 0 or 1!
  if (autonomousSource === 'pickup') return;
  if (!data.detected) return;

  const now = Date.now();
  if (now - autoLastSent < AUTO_RATE_MS) return;

  const targetBase = data.targetBase ?? 90;
  const currentBase = autoAngles.base;
  const diffBase = targetBase - currentBase;

  let moved = false;

  // ── BASE yaw (channel 0) ─────────────────────────────────
  // Drive base towards targetBase angle calculated from Arm -> Object vector
  if (Math.abs(diffBase) > 1) {
    const step = Math.sign(diffBase) * Math.min(Math.abs(diffBase), AUTO_STEP_BASE);
    const servo = SERVOS[0];
    const next = Math.max(servo.minAngle, Math.min(servo.maxAngle, currentBase + step));
    if (next !== currentBase) {
      autoAngles.base = next;
      try { await writeSerial(`SET,0,${next}`); moved = true; } catch (_) { }
    }
  }

  // ── SHOULDER reach (channel 1) ───────────────────────────
  // Map pixel distance (dist) to target shoulder pitch
  const dist = data.dist ?? 180;
  const reachNorm = Math.max(0, Math.min(1, (dist - 80) / 240));
  const targetShoulder = Math.round(85 - reachNorm * 18); // 85° down to 67°
  const currentShoulder = autoAngles.shoulder;
  const diffShoulder = targetShoulder - currentShoulder;

  if (Math.abs(diffShoulder) > 1) {
    const step = Math.sign(diffShoulder) * Math.min(Math.abs(diffShoulder), AUTO_STEP_SHOULDER);
    const servo = SERVOS[1];
    const next = Math.max(servo.minAngle, Math.min(servo.maxAngle, currentShoulder + step));
    if (next !== currentShoulder) {
      autoAngles.shoulder = next;
      try { await writeSerial(`SET,1,${next}`); moved = true; } catch (_) { }
    }
  }

  if (moved) autoLastSent = Date.now();

  // If autoPick is enabled and the arm is aligned, trigger the pick routine!
  if (autoPickEnabled && Math.abs(diffBase) <= 2 && Math.abs(diffShoulder) <= 2) {
    executePickSequence(targetBase, dist).catch(() => { });
  }
}

function broadcastVision(payload) {
  broadcast('vision', payload);
}

function broadcastVisionStatus() {
  broadcast('visionStatus', visionStatus);
}

function startVisionTracker(customSource) {
  if (visionProcess) {
    return { ok: true, message: 'Vision process already running', status: visionStatus };
  }

  visionStatus = {
    running: true,
    detected: false,
    cameraStatus: 'STARTING',
    trackingStatus: 'TRACKING',
    error: null
  };
  broadcastVisionStatus();
  broadcastLog(`Starting vision tracker process${customSource ? ` (source: ${customSource})` : ''}…`);

  try {
    const pythonArgs = ['-u', VISION_SCRIPT_PATH, '--config', VISION_CONFIG_PATH];
    if (customSource && typeof customSource === 'string' && customSource.trim() !== '') {
      pythonArgs.push('--source', customSource.trim());
    }
    visionProcess = spawn('python', pythonArgs);
  } catch (err) {
    visionStatus.running = false;
    visionStatus.cameraStatus = 'ERROR';
    visionStatus.trackingStatus = 'IDLE';
    visionStatus.error = err.message;
    broadcastVisionStatus();
    broadcastLog(`Failed to spawn vision tracker: ${err.message}`);
    return { ok: false, error: err.message, status: visionStatus };
  }

  const rl = readline.createInterface({ input: visionProcess.stdout });

  rl.on('line', line => {
    line = line.trim();
    if (!line) return;
    try {
      const data = JSON.parse(line);
      if (data.error) {
        visionStatus.cameraStatus = 'ERROR';
        visionStatus.error = data.error;
        broadcastVisionStatus();
        broadcastLog(`Vision error: ${data.error}`);
        return;
      }
      if (data.event === 'ready') {
        visionStatus.cameraStatus = 'ACTIVE';
        visionStatus.error = null;
        broadcastVisionStatus();
        broadcastLog('Vision camera active and tracking');
        return;
      }
      if (data.frame) {
        // Capture frame dimensions for servoing coordinate maths
        if (data.fw) autoFrameW = data.fw;
        if (data.fh) autoFrameH = data.fh;
        visionStatus.detected = !!data.detected;
        broadcastVision(data);
        // Fire autonomous servoing (async, non-blocking)
        autonomousServoing(data).catch(() => { });
      }
    } catch (_) {
      // Ignore non-JSON stdout
    }
  });

  visionProcess.stderr.on('data', chunk => {
    const errText = chunk.toString().trim();
    if (errText) {
      console.error(`[Vision stderr] ${errText}`);
    }
  });

  visionProcess.on('error', err => {
    broadcastLog(`Vision process error: ${err.message}`);
    visionStatus.running = false;
    visionStatus.cameraStatus = 'ERROR';
    visionStatus.trackingStatus = 'IDLE';
    visionStatus.error = err.message;
    visionProcess = null;
    broadcastVisionStatus();
  });

  visionProcess.on('exit', (code) => {
    broadcastLog(`Vision process stopped (code: ${code})`);
    visionStatus.running = false;
    visionStatus.detected = false;
    visionStatus.cameraStatus = 'OFFLINE';
    visionStatus.trackingStatus = 'IDLE';
    visionProcess = null;
    broadcastVisionStatus();
  });

  return { ok: true, status: visionStatus };
}

function stopVisionTracker() {
  if (!visionProcess) {
    visionStatus.running = false;
    visionStatus.cameraStatus = 'OFFLINE';
    visionStatus.trackingStatus = 'IDLE';
    broadcastVisionStatus();
    return { ok: true, status: visionStatus };
  }

  broadcastLog('Stopping vision tracker…');
  try {
    visionProcess.stdin.write('QUIT\n');
  } catch (_) { }

  const procToKill = visionProcess;
  setTimeout(() => {
    if (procToKill && !procToKill.killed) {
      try { procToKill.kill(); } catch (_) { }
    }
  }, 1000);

  return { ok: true, status: visionStatus };
}

// Clean process exit handler
process.on('exit', () => {
  if (visionProcess) {
    try { visionProcess.kill(); } catch (_) { }
  }
});

// ─── Vision REST Endpoints ─────────────────────────────────
app.get('/api/vision/status', (req, res) => {
  res.json(visionStatus);
});

app.post('/api/vision/start', (req, res) => {
  const { source } = req.body || {};
  const result = startVisionTracker(source);
  res.json(result);
});

app.post('/api/vision/stop', (req, res) => {
  // Stopping camera disables autonomous mode too
  if (isAutonomous) {
    isAutonomous = false;
    broadcastAutonomous();
    broadcastLog('Autonomous mode disabled (camera stopped)');
  }
  const result = stopVisionTracker();
  res.json(result);
});

app.get('/api/vision/config', (req, res) => {
  try {
    const vConfig = JSON.parse(fs.readFileSync(VISION_CONFIG_PATH, 'utf8'));
    res.json(vConfig);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/vision/config', (req, res) => {
  try {
    const vConfig = JSON.parse(fs.readFileSync(VISION_CONFIG_PATH, 'utf8'));
    const updated = { ...vConfig, ...req.body };
    fs.writeFileSync(VISION_CONFIG_PATH, JSON.stringify(updated, null, 2), 'utf8');
    res.json({ ok: true, config: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Mode Management Endpoints ────────────────────────────
// GET /api/arm/mode
app.get('/api/arm/mode', (req, res) => {
  res.json({ mode: currentArmMode, remoteStatus: remoteLinkStatus });
});

// POST /api/arm/mode  { mode: 'MANUAL' | 'AUTONOMOUS' | 'REMOTE' }
app.post('/api/arm/mode', async (req, res) => {
  const { mode } = req.body || {};
  const targetMode = (mode || '').toUpperCase();
  if (!['MANUAL', 'AUTONOMOUS', 'REMOTE'].includes(targetMode)) {
    return res.status(400).json({ error: 'Invalid mode. Must be MANUAL, AUTONOMOUS, or REMOTE' });
  }

  if (!serialPort?.isOpen) {
    return res.status(503).json({ error: 'Arm not connected' });
  }

  if (targetMode === 'AUTONOMOUS') {
    if (isStopped) return res.status(403).json({ error: 'STOP_ACTIVE — resume first' });
    if (!visionStatus.running) return res.status(400).json({ error: 'Camera must be running first' });
    isAutonomous = true;
    autoAngles.base = SERVOS[0] ? (channelLastAngle[0] ?? SERVOS[0].homeAngle) : 90;
    autoAngles.shoulder = SERVOS[1] ? (channelLastAngle[1] ?? SERVOS[1].homeAngle) : 90;
    autoLastSent = 0;
  } else {
    isAutonomous = false;
  }

  try {
    await writeSerial(`MODE,${targetMode}`);
    currentArmMode = targetMode;
    broadcast('modeStatus', { mode: currentArmMode, remoteStatus: remoteLinkStatus });
    broadcastAutonomous();
    broadcastLog(`System mode switched to: ${currentArmMode}`);
    res.json({ ok: true, mode: currentArmMode, remoteStatus: remoteLinkStatus });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Autonomous Mode Endpoints ─────────────────────────────
app.post('/api/autonomous/enable', async (req, res) => {
  if (!serialPort?.isOpen) return res.status(503).json({ error: 'Arm not connected' });
  if (isStopped) return res.status(403).json({ error: 'STOP_ACTIVE — resume first' });
  if (!visionStatus.running) return res.status(400).json({ error: 'Camera must be running first' });

  isAutonomous = true;
  currentArmMode = 'AUTONOMOUS';
  // Snapshot current slider-reported angles as starting point
  autoAngles.base = SERVOS[0] ? (channelLastAngle[0] ?? SERVOS[0].homeAngle) : 90;
  autoAngles.shoulder = SERVOS[1] ? (channelLastAngle[1] ?? SERVOS[1].homeAngle) : 90;
  autoLastSent = 0;

  try { await writeSerial('MODE,AUTONOMOUS'); } catch (_) { }
  broadcastAutonomous();
  broadcast('modeStatus', { mode: currentArmMode, remoteStatus: remoteLinkStatus });
  broadcastLog('⚡ Autonomous mode ENABLED — arm will track red object');
  res.json({ ok: true, autonomous: true, mode: currentArmMode });
});

app.post('/api/autonomous/disable', async (req, res) => {
  isAutonomous = false;
  currentArmMode = 'MANUAL';
  try { await writeSerial('MODE,MANUAL'); } catch (_) { }
  broadcastAutonomous();
  broadcast('modeStatus', { mode: currentArmMode, remoteStatus: remoteLinkStatus });
  broadcastLog('Autonomous mode disabled — manual control restored');
  res.json({ ok: true, autonomous: false, mode: currentArmMode });
});

app.get('/api/autonomous/status', (req, res) => {
  res.json({ autonomous: isAutonomous, autoPick: autoPickEnabled, isPicking });
});

// POST /api/arm/pick — trigger pick routine manually or programmatically
app.post('/api/arm/pick', async (req, res) => {
  if (!serialPort?.isOpen) return res.status(503).json({ error: 'Arm not connected' });
  if (isStopped) return res.status(403).json({ error: 'STOP_ACTIVE' });
  if (isPicking) return res.status(409).json({ error: 'PICK_IN_PROGRESS' });

  const targetBase = req.body?.targetBase ?? lastVisionData?.targetBase ?? autoAngles.base;
  const dist = req.body?.dist ?? lastVisionData?.dist ?? 180;

  executePickSequence(targetBase, dist).catch(() => { });
  res.json({ ok: true, message: 'Pick sequence started' });
});

// POST /api/vision/arm-ref — calibrate arm base coordinate (e.g. from click on video preview)
app.post('/api/vision/arm-ref', (req, res) => {
  const { x, y } = req.body || {};
  if (x === undefined || y === undefined) return res.status(400).json({ error: 'x and y required' });

  try {
    const vConfig = JSON.parse(fs.readFileSync(VISION_CONFIG_PATH, 'utf8'));
    vConfig.armBase = { x: Math.round(x), y: Math.round(y) };
    fs.writeFileSync(VISION_CONFIG_PATH, JSON.stringify(vConfig, null, 2), 'utf8');

    if (visionProcess && visionProcess.stdin) {
      try { visionProcess.stdin.write(`ARM,${Math.round(x)},${Math.round(y)}\n`); } catch (_) { }
    }

    broadcastLog(`Arm base reference set to: (${Math.round(x)}, ${Math.round(y)})`);
    res.json({ ok: true, armBase: vConfig.armBase });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/vision/base-invert — toggle yaw direction invert
app.post('/api/vision/base-invert', (req, res) => {
  const { invert } = req.body || {};
  try {
    const vConfig = JSON.parse(fs.readFileSync(VISION_CONFIG_PATH, 'utf8'));
    vConfig.baseInvert = !!invert;
    fs.writeFileSync(VISION_CONFIG_PATH, JSON.stringify(vConfig, null, 2), 'utf8');

    if (visionProcess && visionProcess.stdin) {
      try { visionProcess.stdin.write(`INVERT,${vConfig.baseInvert}\n`); } catch (_) { }
    }

    broadcastLog(`Base direction invert: ${vConfig.baseInvert}`);
    res.json({ ok: true, baseInvert: vConfig.baseInvert });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/vision/autopick — toggle automatic pick when aligned
app.post('/api/vision/autopick', (req, res) => {
  const { enabled } = req.body || {};
  autoPickEnabled = !!enabled;
  try {
    const vConfig = JSON.parse(fs.readFileSync(VISION_CONFIG_PATH, 'utf8'));
    vConfig.autoPick = autoPickEnabled;
    fs.writeFileSync(VISION_CONFIG_PATH, JSON.stringify(vConfig, null, 2), 'utf8');
  } catch (_) { }
  broadcastAutonomous();
  broadcastLog(`Auto-pick on alignment: ${autoPickEnabled ? 'ENABLED' : 'DISABLED'}`);
  res.json({ ok: true, autoPick: autoPickEnabled });
});

// ─── Stepper REST Endpoints (Base + Shoulder Steppers) ─────

// GET /api/stepper/config
app.get('/api/stepper/config', (req, res) => {
  res.json(stepperConfig);
});

// GET /api/stepper/status
app.get('/api/stepper/status', (req, res) => {
  res.json(stepperState);
});

// POST /api/stepper/home      — Home CW (default, backward-compatible)
// POST /api/stepper/home/cw   — explicitly search clockwise first
// POST /api/stepper/home/ccw  — search anticlockwise first (reversed setups)
async function handleStepperHome(req, res, searchCW) {
  if (!stepperSerialPort?.isOpen && !serialPort?.isOpen) {
    return res.status(503).json({ error: 'Stepper controller not connected' });
  }
  try {
    const cmd = searchCW ? 'HOME,CW' : 'HOME,CCW';
    await writeStepperSerial(cmd);
    stepperState.state = 'HOMING';
    stepperState.homingPhase = searchCW ? 'CW' : 'CCW';
    broadcastStepperState();
    res.json({ ok: true, state: stepperState.state, direction: searchCW ? 'CW' : 'CCW' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

app.post('/api/stepper/home', (req, res) => handleStepperHome(req, res, true));
app.post('/api/stepper/home/cw', (req, res) => handleStepperHome(req, res, true));
app.post('/api/stepper/home/ccw', (req, res) => handleStepperHome(req, res, false));

// POST /api/stepper/move — { base: float, shoulder: float }
app.post('/api/stepper/move', async (req, res) => {
  if (!stepperSerialPort?.isOpen && !serialPort?.isOpen) {
    return res.status(503).json({ error: 'Stepper controller not connected' });
  }

  // Server-side gate: return 409 with NOT_HOMED unless state is READY or MOVING
  if (stepperState.state !== 'READY' && stepperState.state !== 'MOVING') {
    return res.status(409).json({ error: 'NOT_HOMED', state: stepperState.state });
  }

  const { base, shoulder } = req.body || {};
  const b = (base !== undefined) ? parseFloat(base) : stepperState.targetBase;
  const s = (shoulder !== undefined) ? parseFloat(shoulder) : stepperState.targetShoulder;

  const baseMin = stepperConfig.base?.min ?? 0;
  const baseMax = stepperConfig.base?.max ?? 180;
  const shMin = stepperConfig.shoulder?.min ?? 0;
  const shMax = stepperConfig.shoulder?.max ?? 180;

  if (isNaN(b) || b < baseMin || b > baseMax) {
    return res.status(400).json({ error: 'INVALID_BASE_ANGLE', min: baseMin, max: baseMax });
  }
  if (isNaN(s) || s < shMin || s > shMax) {
    return res.status(400).json({ error: 'INVALID_SHOULDER_ANGLE', min: shMin, max: shMax });
  }

  stepperState.targetBase = b;
  stepperState.targetShoulder = s;

  // Rate-limiting: Max 20 requests per second (50ms interval), latest value wins
  const now = Date.now();
  if (now - lastStepperMoveTime < 50) {
    latestPendingStepperMove = { b, s };
    if (!pendingStepperMoveTimer) {
      pendingStepperMoveTimer = setTimeout(async () => {
        pendingStepperMoveTimer = null;
        if (latestPendingStepperMove) {
          const { b: qb, s: qs } = latestPendingStepperMove;
          latestPendingStepperMove = null;
          lastStepperMoveTime = Date.now();
          try {
            await writeStepperSerial(`M,${qb.toFixed(2)},${qs.toFixed(2)}`);
          } catch (_) { }
        }
      }, 50 - (now - lastStepperMoveTime));
    }
    return res.json({ ok: true, rateLimited: true, base: b, shoulder: s });
  }

  lastStepperMoveTime = now;
  try {
    await writeStepperSerial(`M,${b.toFixed(2)},${s.toFixed(2)}`);
    res.json({ ok: true, base: b, shoulder: s });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/stepper/steps  — { base: int, shoulder: int }  (absolute steps from home, home = 0)
// Bypasses angle conversion; the UI controls range. Same rate-limiting as /api/stepper/move.
let lastStepperStepsTime = 0;
let pendingStepperStepsTimer = null;
let latestPendingStepperSteps = null;

app.post('/api/stepper/steps', async (req, res) => {
  if (!stepperSerialPort?.isOpen && !serialPort?.isOpen) {
    return res.status(503).json({ error: 'Stepper controller not connected' });
  }
  if (stepperState.state !== 'READY' && stepperState.state !== 'MOVING') {
    return res.status(409).json({ error: 'NOT_HOMED', state: stepperState.state });
  }

  const { base, shoulder } = req.body || {};
  const b = Math.round(Number(base));
  const s = Math.round(Number(shoulder));

  if (isNaN(b) || isNaN(s)) {
    return res.status(400).json({ error: 'INVALID_STEPS' });
  }

  stepperState.targetBase = b;
  stepperState.targetShoulder = s;

  const now = Date.now();
  if (now - lastStepperStepsTime < 50) {
    latestPendingStepperSteps = { b, s };
    if (!pendingStepperStepsTimer) {
      pendingStepperStepsTimer = setTimeout(async () => {
        pendingStepperStepsTimer = null;
        if (latestPendingStepperSteps) {
          const { b: qb, s: qs } = latestPendingStepperSteps;
          latestPendingStepperSteps = null;
          lastStepperStepsTime = Date.now();
          try { await writeStepperSerial(`STEPS,${qb},${qs}`); } catch (_) { }
        }
      }, 50 - (now - lastStepperStepsTime));
    }
    return res.json({ ok: true, rateLimited: true, base: b, shoulder: s });
  }

  lastStepperStepsTime = now;
  try {
    await writeStepperSerial(`STEPS,${b},${s}`);
    res.json({ ok: true, base: b, shoulder: s });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/stepper/stop
app.post('/api/stepper/stop', async (req, res) => {
  if (!stepperSerialPort?.isOpen && !serialPort?.isOpen) {
    return res.status(503).json({ error: 'Stepper controller not connected' });
  }
  try {
    await writeStepperSerial('STOP');
    stepperState.state = 'STOPPED';
    broadcastStepperState();
    res.json({ ok: true, state: 'STOPPED' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/stepper/clear
app.post('/api/stepper/clear', async (req, res) => {
  if (!stepperSerialPort?.isOpen && !serialPort?.isOpen) {
    return res.status(503).json({ error: 'Stepper controller not connected' });
  }
  try {
    await writeStepperSerial('CLEAR');
    stepperState.state = 'READY';
    broadcastStepperState();
    res.json({ ok: true, state: 'READY' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/stepper/connect
app.post('/api/stepper/connect', async (req, res) => {
  const { port } = req.body || {};
  if (!port) return res.status(400).json({ error: 'port is required' });

  // Prevent Stepper direct-USB connect from hijacking Main ESP32's Bluetooth/bridge port
  if (serialPort && serialPort.isOpen && connectedCom === port) {
    return res.status(409).json({
      error: `Main ESP32 is already connected on ${port} and bridges the Stepper ESP32 over UART2 automatically.`
    });
  }
  try {
    const ports = await SerialPort.list();
    const target = ports.find(p => p.path === port);
    if (target && target.pnpId && target.pnpId.includes('BTHENUM')) {
      return res.status(409).json({
        error: `${port} is a Bluetooth ESP32 port — connect Main ESP32 to ${port} instead; Stepper ESP32 connects automatically over UART2.`
      });
    }

    stepperConfig.port = port;
    fs.writeFileSync(STEPPER_CONFIG_PATH, JSON.stringify(stepperConfig, null, 2), 'utf8');
    await connectStepperSerial(port);
    res.json({ ok: true, port });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/stepper/disconnect
app.post('/api/stepper/disconnect', async (req, res) => {
  try {
    await disconnectStepperSerial();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Remote Serial REST Endpoints ─────────────────────────
// POST /api/remote/connect
app.post('/api/remote/connect', async (req, res) => {
  const { port } = req.body || {};
  if (!port) return res.status(400).json({ error: 'port is required' });
  try {
    await connectRemoteSerial(port);
    res.json({ ok: true, port });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/remote/disconnect
app.post('/api/remote/disconnect', async (req, res) => {
  try {
    await disconnectRemoteSerial();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/remote/status
app.get('/api/remote/status', (req, res) => {
  res.json({
    connected: remoteState.connected,
    port: remoteState.port,
    linkStatus: remoteLinkStatus
  });
});

// ─── Pickup Automation REST Endpoints ─────────────────────
// GET /api/pickup/status
app.get('/api/pickup/status', (req, res) => {
  res.json({
    autonomousSource,
    config: pickupCycle.config,
    sensorState: pickupCycle.sensorState,
    pickup_state: pickupCycle.pickupState,
    stats: pickupValidationLog.getStats()
  });
});

// POST /api/pickup/source { source: 'camera' | 'pickup' }
app.post('/api/pickup/source', (req, res) => {
  if (pickupCycle.cycleRunning) {
    return res.status(409).json({ error: 'CYCLE_IN_PROGRESS' });
  }
  const { source } = req.body || {};
  if (source !== 'camera' && source !== 'pickup') {
    return res.status(400).json({ error: 'INVALID_SOURCE', allowed: ['camera', 'pickup'] });
  }
  autonomousSource = source;
  broadcast('autonomous_source', { source: autonomousSource });
  broadcastLog(`Autonomous source set to: ${autonomousSource}`);
  res.json({ ok: true, source: autonomousSource });
});

// POST /api/pickup/sensor { on: true | false }
app.post('/api/pickup/sensor', async (req, res) => {
  if (!serialPort?.isOpen) return res.status(503).json({ error: 'Arm not connected' });
  const { on } = req.body || {};
  try {
    await writeSerial(on ? 'SENSOR,ON' : 'SENSOR,OFF');
    res.json({ ok: true, sensorOn: !!on });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/pickup/calibrate
app.post('/api/pickup/calibrate', async (req, res) => {
  if (!serialPort?.isOpen) return res.status(503).json({ error: 'Arm not connected' });
  if (isStopped) return res.status(403).json({ error: 'STOP_ACTIVE' });
  if (!pickupCycle.isArmAtHome(pickupCycle.config.timing.poseToleranceDeg || 2)) {
    return res.status(409).json({ error: 'ARM_NOT_AT_HOME', message: 'Arm must be at HOME before calibrating sensor' });
  }
  try {
    await writeSerial('SENSOR,CAL');
    res.json({ ok: true, message: 'Sensor calibration command sent' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/pickup/teach { pose: 'HOME'|'PICK_ABOVE'|'PICK'|'BIN_ABOVE'|'BIN' }
app.post('/api/pickup/teach', (req, res) => {
  if (currentArmMode !== 'MANUAL') {
    return res.status(403).json({ error: 'MODE_NOT_MANUAL', message: 'Teaching poses is allowed only in MANUAL mode' });
  }
  if (isStopped) return res.status(403).json({ error: 'STOP_ACTIVE' });
  if (stepperState.state !== 'READY') {
    return res.status(409).json({ error: 'STEPPER_NOT_READY', message: 'Steppers must be homed and READY to teach poses' });
  }

  const { pose } = req.body || {};
  const validPoses = ['HOME', 'PICK_ABOVE', 'PICK', 'BIN_ABOVE', 'BIN'];
  if (!validPoses.includes(pose)) {
    return res.status(400).json({ error: 'INVALID_POSE_NAME', valid: validPoses });
  }

  // Use real current angles: stepper reported for 0 & 1, currentAngles for 2, 3, 4
  const taughtAngles = [
    Math.round(stepperState.base),
    Math.round(stepperState.shoulder),
    Math.round(armCurrentAngles[2]),
    Math.round(armCurrentAngles[3]),
    Math.round(armCurrentAngles[4])
  ];

  try {
    const updated = { ...pickupCycle.config };
    updated.poses = { ...updated.poses, [pose]: taughtAngles };
    pickupCycle.saveConfig(updated);
    broadcastLog(`✓ Taught pose [${pose}] -> [${taughtAngles.join(', ')}]°`);
    broadcast('pickup_config', pickupCycle.config);
    res.json({ ok: true, pose, angles: taughtAngles });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// POST /api/pickup/goto { pose: 'HOME'|'PICK_ABOVE'|'PICK'|'BIN_ABOVE'|'BIN' }
app.post('/api/pickup/goto', async (req, res) => {
  if (currentArmMode !== 'MANUAL') {
    return res.status(403).json({ error: 'MODE_NOT_MANUAL', message: 'Go to pose is allowed only in MANUAL mode' });
  }
  if (isStopped) return res.status(403).json({ error: 'STOP_ACTIVE' });
  if (!serialPort?.isOpen) return res.status(503).json({ error: 'Arm not connected' });
  if (stepperState.state !== 'READY' && stepperState.state !== 'MOVING') {
    return res.status(409).json({ error: 'STEPPER_NOT_READY' });
  }

  const { pose } = req.body || {};
  const target = pickupCycle.getEffectivePose(pose);
  if (!target) return res.status(400).json({ error: `Pose ${pose} is not taught or derived` });

  try {
    for (let i = 0; i < 5; i++) {
      await writeSerial(`SET,${i},${target[i]}`);
    }
    res.json({ ok: true, pose, angles: target });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/pickup/start
app.post('/api/pickup/start', (req, res) => {
  if (isStopped) return res.status(403).json({ error: 'STOP_ACTIVE' });
  if (currentArmMode !== 'AUTONOMOUS' || autonomousSource !== 'pickup') {
    return res.status(409).json({ error: 'NOT_IN_PICKUP_MODE', message: 'System must be in AUTONOMOUS mode with Pickup sensor source' });
  }
  const result = pickupCycle.startAuto();
  if (!result.ok) return res.status(400).json(result);
  res.json(result);
});

// POST /api/pickup/stop
app.post('/api/pickup/stop', (req, res) => {
  const result = pickupCycle.stopAuto();
  res.json(result);
});

// POST /api/pickup/run-once
app.post('/api/pickup/run-once', async (req, res) => {
  if (isStopped) return res.status(403).json({ error: 'STOP_ACTIVE' });
  if (!serialPort?.isOpen) return res.status(503).json({ error: 'Arm not connected' });
  const result = await pickupCycle.startCycle(true);
  if (!result.ok) return res.status(400).json(result);
  res.json(result);
});

// POST /api/pickup/clear-fault
app.post('/api/pickup/clear-fault', (req, res) => {
  const result = pickupCycle.clearFault();
  res.json(result);
});

// GET /api/pickup/config
app.get('/api/pickup/config', (req, res) => {
  res.json(pickupCycle.config);
});

// POST /api/pickup/config
app.post('/api/pickup/config', (req, res) => {
  try {
    const updated = { ...pickupCycle.config, ...req.body };
    pickupCycle.saveConfig(updated);
    broadcast('pickup_config', pickupCycle.config);
    res.json({ ok: true, config: pickupCycle.config });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// GET /api/pickup/log.csv
app.get('/api/pickup/log.csv', (req, res) => {
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="pickup_validation.csv"');
  res.send(pickupValidationLog.getCsvContent());
});

// ─── WebSocket connection ──────────────────────────────────
wss.on('connection', ws => {
  broadcastLog('Browser connected');
  // Send current connection status immediately on new WS connection
  ws.send(JSON.stringify({
    type: 'connectionStatus',
    data: { connected: !!connectedCom, port: connectedCom },
    ts: new Date().toISOString()
  }));
  ws.send(JSON.stringify({
    type: 'stepper_state',
    data: stepperState,
    ts: new Date().toISOString()
  }));
  ws.send(JSON.stringify({
    type: 'remote_device_state',
    data: { connected: remoteState.connected, port: remoteState.port, linkStatus: remoteLinkStatus },
    ts: new Date().toISOString()
  }));
  ws.send(JSON.stringify({
    type: 'stopped',
    data: isStopped,
    ts: new Date().toISOString()
  }));
  ws.send(JSON.stringify({
    type: 'visionStatus',
    data: visionStatus,
    ts: new Date().toISOString()
  }));
  ws.send(JSON.stringify({
    type: 'autonomousStatus',
    data: { enabled: isAutonomous },
    ts: new Date().toISOString()
  }));
  ws.send(JSON.stringify({
    type: 'modeStatus',
    data: { mode: currentArmMode, remoteStatus: remoteLinkStatus },
    ts: new Date().toISOString()
  }));
  ws.send(JSON.stringify({
    type: 'autonomous_source',
    data: { source: autonomousSource },
    ts: new Date().toISOString()
  }));
  ws.send(JSON.stringify({
    type: 'sensor_state',
    data: pickupCycle.sensorState,
    ts: new Date().toISOString()
  }));
  ws.send(JSON.stringify({
    type: 'pickup_state',
    data: pickupCycle.pickupState,
    ts: new Date().toISOString()
  }));
  ws.send(JSON.stringify({
    type: 'pickup_config',
    data: pickupCycle.config,
    ts: new Date().toISOString()
  }));
});

// ─── Start server ──────────────────────────────────────────
server.listen(SERVER_PORT, () => {
  console.log(`\n┌─────────────────────────────────────────────┐`);
  console.log(`│  Robotic Arm Controller                     │`);
  console.log(`│  Server running at http://localhost:${SERVER_PORT}    │`);
  console.log(`│  Open the URL above in your browser         │`);
  console.log(`└─────────────────────────────────────────────┘\n`);

  // Attempt initial connect to Stepper ESP if a direct USB (non-Bluetooth) port is found
  if (stepperConfig.port) {
    setTimeout(async () => {
      try {
        const ports = await SerialPort.list();
        const target = ports.find(p => p.path === stepperConfig.port);
        if (target && !(target.pnpId && target.pnpId.includes('BTHENUM'))) {
          broadcastLog(`[STEPPER] Initial auto-connect to ${stepperConfig.port}...`);
          await connectStepperSerial(stepperConfig.port);
        }
      } catch (e) {
        console.log('[STEPPER] Initial connect error:', e.message);
      }
    }, 1500);
  }
});
