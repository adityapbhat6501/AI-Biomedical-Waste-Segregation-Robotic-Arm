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

const express    = require('express');
const cors       = require('cors');
const http       = require('http');
const path       = require('path');
const fs         = require('fs');
const { WebSocketServer } = require('ws');
const { SerialPort }      = require('serialport');
const { ReadlineParser }  = require('@serialport/parser-readline');

const CONFIG_PATH = path.join(__dirname, 'config', 'arm-config.json');
const config      = require(CONFIG_PATH);

// ─── Constants ─────────────────────────────────────────────
const SERVER_PORT       = config.server?.port        ?? 3000;
const SERIAL_BAUD       = config.serial?.baud        ?? 115200;
const CMD_THROTTLE_MS   = config.server?.commandThrottleMs ?? 30;

// Build ordered servo array from config (sorted by channel)
const SERVOS = Object.values(config.servos).sort((a, b) => a.channel - b.channel);
const SERVO_COUNT = SERVOS.length; // 5

// ─── App / HTTP / WebSocket ────────────────────────────────
const app    = express();
const server = http.createServer(app);
const wss    = new WebSocketServer({ server });

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ─── Serial port state ─────────────────────────────────────
let serialPort   = null;
let parser       = null;
let connectedCom = null;
let isStopped    = false;   // Mirror of ESP32 stop flag

// Per-channel in-flight request tracking (drop stale slider commands)
const channelLastAngle = {};  // ch -> last angle sent, for dedup

// Track pending STATUS callbacks
let statusResolve = null;
let statusTimer   = null;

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

  // STATUS response — resolve pending promise if any
  if (line.startsWith('STATUS,') && statusResolve) {
    const parts  = line.split(',');
    const angles = parts.slice(1).map(Number);
    const result = {};
    SERVOS.forEach((s, i) => { result[s.label] = angles[i]; });
    clearTimeout(statusTimer);
    statusResolve({ raw: line, angles: result });
    statusResolve = null;
    statusTimer   = null;
    broadcastAngles(angles);
  }

  // Mirror stop state
  if (line === 'OK,STOP')   isStopped = true;
  if (line === 'OK,RESUME') isStopped = false;
}

async function connectSerial(portPath) {
  if (serialPort && serialPort.isOpen) {
    await new Promise(r => serialPort.close(r));
  }

  serialPort = new SerialPort({ path: portPath, baudRate: SERIAL_BAUD });
  parser     = serialPort.pipe(new ReadlineParser({ delimiter: '\n' }));

  serialPort.on('open', () => {
    connectedCom = portPath;
    broadcastLog(`Connected to ${portPath} @ ${SERIAL_BAUD} baud`);
    broadcastStatus({ connected: true, port: portPath });
  });

  serialPort.on('close', () => {
    connectedCom = null;
    broadcastLog(`Disconnected from ${portPath}`);
    broadcastStatus({ connected: false, port: null });
  });

  serialPort.on('error', err => {
    broadcastLog(`Serial error: ${err.message}`);
    broadcastStatus({ connected: false, port: null, error: err.message });
  });

  parser.on('data', handleSerialLine);
}

async function disconnectSerial() {
  if (serialPort && serialPort.isOpen) {
    await new Promise(r => serialPort.close(r));
  }
  serialPort = null;
  parser     = null;
  connectedCom = null;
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
    res.json({ ports: ports.map(p => ({ path: p.path, manufacturer: p.manufacturer || '' })) });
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
      statusTimer   = setTimeout(() => {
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
// Uses SETIMM — instant, non-blocking. Safe for rapid slider input.
app.post('/api/arm/move', async (req, res) => {
  const { joint, angle } = req.body;

  if (!serialPort?.isOpen) return res.status(503).json({ error: 'Not connected' });
  if (isStopped)           return res.status(403).json({ error: 'STOP_ACTIVE' });

  const ch  = parseInt(joint, 10);
  const ang = parseInt(angle, 10);

  if (!validateChannel(ch))       return res.status(400).json({ error: 'INVALID_CHANNEL' });
  if (!validateAngle(ch, ang))    return res.status(400).json({ error: 'ANGLE_LIMIT' });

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
  if (isStopped)           return res.status(403).json({ error: 'STOP_ACTIVE' });

  const ch  = parseInt(joint, 10);
  const ang = parseInt(angle, 10);

  if (!validateChannel(ch))       return res.status(400).json({ error: 'INVALID_CHANNEL' });
  if (!validateAngle(ch, ang))    return res.status(400).json({ error: 'ANGLE_LIMIT' });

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
  const { angles } = req.body;

  if (!serialPort?.isOpen) return res.status(503).json({ error: 'Not connected' });
  if (isStopped)           return res.status(403).json({ error: 'STOP_ACTIVE' });
  if (!Array.isArray(angles) || angles.length !== SERVO_COUNT) {
    return res.status(400).json({ error: `angles must be array of ${SERVO_COUNT}` });
  }

  // Validate all angles first (fail-fast before sending any)
  for (let i = 0; i < SERVO_COUNT; i++) {
    const ang = parseInt(angles[i], 10);
    if (!validateAngle(i, ang)) {
      return res.status(400).json({ error: `ANGLE_LIMIT on channel ${i}` });
    }
  }

  try {
    // Send all SETBLK commands upfront — they queue in the ESP32's UART
    // buffer and are processed sequentially, each with a full blocking smooth move.
    for (let i = 0; i < SERVO_COUNT; i++) {
      await writeSerial(`SETBLK,${i},${parseInt(angles[i], 10)}`);
    }
    res.json({ ok: true, angles });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/arm/home — sends SETBLK for each servo using arm-config.json
// home angles (what the user configured in the UI).
// SETBLK queues in the UART buffer and each executes a full blocking smooth
// move — one clean sweep per servo, no interruptions between steps.
app.post('/api/arm/home', async (req, res) => {
  if (!serialPort?.isOpen) return res.status(503).json({ error: 'Not connected' });
  if (isStopped)           return res.status(403).json({ error: 'STOP_ACTIVE' });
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

// POST /api/arm/stop
app.post('/api/arm/stop', async (req, res) => {
  if (!serialPort?.isOpen) return res.status(503).json({ error: 'Not connected' });
  try {
    await writeSerial('STOP');
    isStopped = true;
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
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
    type: 'stopped',
    data: isStopped,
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
});
