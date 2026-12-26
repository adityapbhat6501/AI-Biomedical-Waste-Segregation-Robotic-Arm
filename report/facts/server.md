# Factual extraction: robotic-arm-controller backend, frontend, configs, tests, docs

Source files read (all under `software/robotic-arm-controller/` unless noted): `server.js`, `package.json`, `public/index.html`, `public/app.js`, `public/style.css`, `config/arm-config.json`, `config/stepper-config.json`, `config/vision-config.json`, `README.md`, `REMOTE_MODE_SETUP.md`, `unit_test_stepper_logic.js`, `test_mode_integration.js`. A few firmware line references were also consulted for the channel-routing facts explicitly requested (`firmware/robotic_arm_esp32.ino`). No source files were modified.

---

## 1. Dependencies and exact versions

`package.json:10-15` declares direct dependencies with caret ranges; `package-lock.json` (lockfileVersion 3) records the exact resolved versions:

| Package | Declared range (`package.json`) | Exact installed version (`package-lock.json`) |
|---|---|---|
| `cors` | `^2.8.5` | `2.8.6` |
| `express` | `^4.18.2` | `4.22.3` |
| `serialport` | `^12.0.0` | `12.0.0` |
| `ws` | `^8.16.0` | `8.21.3` |

Related locked packages: `@serialport/parser-readline` `12.0.0`, `@serialport/stream` `12.0.0`, `@serialport/bindings-cpp` `12.0.1`, `@serialport/binding-mock` `10.2.2`.

Other package facts: name `robotic-arm-controller`, version `1.0.0`, main `server.js`, engines `node >=18.0.0`, license MIT. Scripts: `start: node server.js`, `dev: node --watch server.js` (`package.json:2-19`). There are **no** npm test scripts. Node used in this session: `v24.15.0`.

---

## 2. Server configuration constants

- `SERVER_PORT = config.server?.port ?? 3000` → **3000** (`server.js:47`; `config/arm-config.json:62-65` sets `port: 3000`, `commandThrottleMs: 30`).
- `SERIAL_BAUD = config.serial?.baud ?? 115200` → **115200** (`server.js:48`; `config/arm-config.json:59-61`).
- `CMD_THROTTLE_MS = config.server?.commandThrottleMs ?? 30` is declared at `server.js:49` but is **never used elsewhere in server.js** (grep confirms only the declaration).
- `SERVOS` = `Object.values(config.servos).sort((a,b) => a.channel - b.channel)`, `SERVO_COUNT = SERVOS.length` with inline comment `// 5` (`server.js:51-53`).
- Express middleware: `cors()`, `express.json()`, `express.static(path.join(__dirname,'public'))` (`server.js:60-62`). HTTP server and WebSocket server share the same `http.Server` (`server.js:56-58`), so WS upgrades use the same host/port with no explicit path.

---

## 3. HTTP endpoints and message formats

All paths are on `http://localhost:3000`. Bodies are JSON (`express.json()`).

### 3.1 Arm / system endpoints

| Method | Path | Body / behavior | Source |
|---|---|---|---|
| GET | `/api/arm/ports` | → `{ ports: [{ path, manufacturer }] }`; labels Bluetooth entries `Incoming Bluetooth - DO NOT USE` / `Outgoing Bluetooth - ESP32` | `server.js:466-484` |
| POST | `/api/arm/connect` | `{ "port": "COM3" }` → `{ ok: true, port }`; 400 if no port | `server.js:486-496` |
| POST | `/api/arm/disconnect` | → `{ ok: true }` | `server.js:498-506` |
| GET | `/api/arm/status` | Sends `STATUS`, waits up to 2000 ms → `{ raw: "STATUS,...", angles: { LABEL: angle, ... } }`; 503 if not connected, 500 on timeout | `server.js:508-526` |
| POST | `/api/arm/move` | `{ joint: 0-4, angle: int }` → `{ ok: true, channel, angle }` or `{ ok:true, skipped:true, channel, angle }` on dedup; sends `SET,<ch>,<ang>` | `server.js:528-560` |
| POST | `/api/arm/move/smooth` | Same body; sends `SET,<ch>,<ang>` (no dedup); used internally by home/position | `server.js:562-588` |
| POST | `/api/arm/position` | `{ angles: [a0,a1,a2,a3,a4] }` → `{ ok: true, angles }`; sends one `SETBLK,<i>,<ang>` per channel | `server.js:590-622` |
| POST | `/api/arm/home` | Sends `SETBLK,<i>,<homeAngle>` for all 5 channels → `{ ok: true, angles: [homeAngles] }` | `server.js:624-643` |
| POST | `/api/arm/home/set` | `{ angles: [5] }`; validates each against per-servo limits; updates in-memory `SERVOS` and persists to `config/arm-config.json` → `{ ok: true, angles }` | `server.js:645-673` |
| POST | `/api/arm/stop` | Sends `STOP` to main ESP and `STOP` to stepper ESP; → `{ ok: true, isStopped, stepperState }` | `server.js:675-701` |
| POST | `/api/arm/resume` | Sends `RESUME` → `{ ok: true }` | `server.js:703-713` |
| GET | `/api/arm/config` | → full `arm-config.json` object | `server.js:715-718` |
| GET | `/api/arm/ping` | Sends `PING` → `{ ok: true, sent: "PING" }` | `server.js:720-729` |
| GET | `/api/arm/mode` | → `{ mode, remoteStatus }` | `server.js:1077-1080` |
| POST | `/api/arm/mode` | `{ mode: "MANUAL"\|"AUTONOMOUS"\|"REMOTE" }` (uppercased); sends `MODE,<MODE>` → `{ ok:true, mode, remoteStatus }`; 400 invalid, 503 not connected, 403 STOP_ACTIVE for AUTONOMOUS while stopped, 400 if camera not running for AUTONOMOUS | `server.js:1082-1115` |
| POST | `/api/arm/pick` | `{ targetBase?, dist? }` (falls back to last vision data / autoAngles) → `{ ok:true, message:"Pick sequence started" }` | `server.js:1151-1162` |

Error bodies use `{ error: "CODE" }` with codes: `INVALID_CHANNEL`, `ANGLE_LIMIT`, `STEPPER_NOT_HOMED` (+ `state`), `STOP_ACTIVE`, `REMOTE_ACTIVE — Arm is currently in Remote Mode`, `NOT_HOMED`, `INVALID_BASE_ANGLE`, `INVALID_SHOULDER_ANGLE`, `INVALID_STEPS`, `ANGLE_LIMIT on channel N`, `angles must be array of 5`, `STATUS timeout`, `Not connected`, `Stepper controller not connected`.

### 3.2 Vision / autonomous endpoints

| Method | Path | Body / behavior | Source |
|---|---|---|---|
| GET | `/api/vision/status` | → `visionStatus` = `{ running, detected, cameraStatus, trackingStatus, error }`; statuses OFFLINE/STARTING/ACTIVE/ERROR and IDLE/TRACKING | `server.js:731-739, 1035-1037` |
| POST | `/api/vision/start` | `{ source?: string }`; spawns `python -u vision/tracker.py --config config/vision-config.json [--source <source>]` | `server.js:907-936, 1039-1043` |
| POST | `/api/vision/stop` | Writes `QUIT\n` to child stdin, kills after 1000 ms; also disables autonomous mode | `server.js:1003-1025, 1045-1054` |
| GET / POST | `/api/vision/config` | GET reads config; POST shallow-merges `req.body` and writes `vision-config.json` → `{ ok:true, config }` | `server.js:1056-1074` |
| POST | `/api/autonomous/enable` | Requires connected, not stopped, camera running; sends `MODE,AUTONOMOUS` → `{ ok:true, autonomous:true, mode }` | `server.js:1118-1135` |
| POST | `/api/autonomous/disable` | Sends `MODE,MANUAL` → `{ ok:true, autonomous:false, mode:"MANUAL" }` | `server.js:1137-1145` |
| GET | `/api/autonomous/status` | → `{ autonomous, autoPick, isPicking }` | `server.js:1147-1149` |
| POST | `/api/vision/arm-ref` | `{ x, y }`; persists `armBase` (rounded) and writes `ARM,<x>,<y>\n` to tracker stdin | `server.js:1164-1183` |
| POST | `/api/vision/base-invert` | `{ invert }`; persists `baseInvert`, writes `INVERT,<true\|false>\n` | `server.js:1185-1202` |
| POST | `/api/vision/autopick` | `{ enabled }`; persists `autoPick`, broadcasts autonomousStatus | `server.js:1204-1216` |

### 3.3 Stepper endpoints

| Method | Path | Body / behavior | Source |
|---|---|---|---|
| GET | `/api/stepper/config` | → `stepperConfig` | `server.js:1220-1223` |
| GET | `/api/stepper/status` | → `stepperState` | `server.js:1225-1228` |
| POST | `/api/stepper/home`, `/home/cw`, `/home/ccw` | Sends `HOME,CW` (default and `/cw`) or `HOME,CCW`; sets state `HOMING`, phase `CW`/`CCW` | `server.js:1230-1251` |
| POST | `/api/stepper/move` | `{ base, shoulder }` angles (float); sends `M,<b.toFixed(2)>,<s.toFixed(2)>`; 50 ms rate limit, latest wins, `rateLimited:true` on queued requests | `server.js:1253-1310` |
| POST | `/api/stepper/steps` | `{ base, shoulder }` integer steps from home; sends `STEPS,<b>,<s>`; same 50 ms rate limiting | `server.js:1312-1361` |
| POST | `/api/stepper/stop` | Sends `STOP`; state → `STOPPED` | `server.js:1363-1376` |
| POST | `/api/stepper/clear` | Sends `CLEAR`; state → `READY` | `server.js:1378-1391` |
| POST | `/api/stepper/connect` | `{ port }`; persists `stepperConfig.port` to `config/stepper-config.json`, connects | `server.js:1393-1405` |
| POST | `/api/stepper/disconnect` | → `{ ok:true }` | `server.js:1407-1415` |

### 3.4 WebSocket message formats

Envelope built by `broadcast()` (`server.js:105-111`):

```js
// server.js:105-111
function broadcast(type, data) {
  const msg = JSON.stringify({ type, data, ts: new Date().toISOString() });
  wss.clients.forEach(client => {
    if (client.readyState === 1 /* OPEN */) client.send(msg);
  });
}
```

Broadcast `type` values: `log` (string), `connectionStatus` (`{connected, port}` / `{connected:false, port:null, error}`), `angles` (array of 5 numbers), `stepper_state` (whole `stepperState` object), `modeStatus` (`{mode, remoteStatus}`), `remoteStatus` (`{status}`), `vision` (JSON line from tracker), `visionStatus` (object), `autonomousStatus` (`{enabled, autoPick, isPicking}`). A `stopped` type is sent **only once per new WS connection**, not on later STOP/RESUME (`server.js:1431-1435`). On connection the server immediately sends `connectionStatus`, `stepper_state`, `stopped`, `visionStatus`, `autonomousStatus` (`{enabled:isAutonomous}` — note: no autoPick/isPicking here), and `modeStatus` (`server.js:1418-1451`). Client switch handles: `log`, `connectionStatus`, `stepper_state`, `angles`, `stopped`, `vision`, `visionStatus`, `autonomousStatus`, `modeStatus`, `remoteStatus` (`app.js:305-321`). Client reconnects after 2000 ms on close (`app.js:300-303`).

---

## 4. Serial port settings and wire protocol

### 4.1 Main ESP32 serial (`server.js:129-231`)
- `new SerialPort({ path: portPath, baudRate: SERIAL_BAUD })` with `SERIAL_BAUD = 115200`; `ReadlineParser({ delimiter: '\n' })` (`server.js:194-195`).
- `writeSerial(cmd)` appends `\n` and logs `→ ${cmd}` (`server.js:130-141`). All received lines are trimmed and logged as `← ${line}` (`server.js:143-147`).
- On `open`: after 1200 ms broadcasts `connectionStatus` and writes tunnelled `STP,STATUS` (`server.js:197-205`). On `close`: broadcasts disconnected and additionally sets `stepperState.connected=false`, `stepperState.state='OFFLINE'` (`server.js:207-214`).
- Recognised inbound lines (`handleSerialLine`, `server.js:149-186`):
  - `STP,<msg>` → `handleStepperSerialLine(<msg>)`
  - `STATUS,<a0>,<a1>,<a2>,<a3>,<a4>` → numbers mapped to servo labels, resolves pending `/api/arm/status`, broadcasts `angles`
  - `OK,STOP` → `isStopped=true`; `OK,RESUME` → `isStopped=false`
  - `OK,MODE,<MODE>` → `currentArmMode` updated, broadcasts `modeStatus`
  - `INFO,REMOTE_LINK,<STATUS>` → `remoteLinkStatus` updated, broadcasts `remoteStatus` + `modeStatus`
- Outbound main commands: `PING`, `STATUS`, `SET,<ch>,<ang>`, `SETBLK,<ch>,<ang>`, `STOP`, `RESUME`, `MODE,<MODE>`, `STP,STATUS`.

### 4.2 Stepper serial / bridge (`server.js:233-452`)
- Direct port: `new SerialPort({ path, baudRate: stepperConfig.baud || 115200 })` → **115200**; `ReadlineParser({ delimiter: '\n' })` (`server.js:367-369`). Config also has `pingMs: 1000`, `maxSpeed: 800`, `accel: 1200`, port `COM3` (`config/stepper-config.json:1-22`). Server fallback default if config unreadable uses `port: "COM5"` (`server.js:33-41`).
- `writeStepperSerial` prefers the main-ESP bridge; only falls back to a directly opened stepper port (`server.js:234-255`):

```js
// server.js:234-241
function writeStepperSerial(cmd) {
  return new Promise((resolve, reject) => {
    // 1. Prefer bridge link through Main ESP32 if connected
    if (serialPort && serialPort.isOpen) {
      serialPort.write(`STP,${cmd}\n`, err => {
        if (err) return reject(err);
        broadcastLog(`[STEPPER via BRIDGE] → STP,${cmd}`);
        resolve();
```

  Bridge log prefix `[STEPPER via BRIDGE] → STP,<cmd>`; direct-prefix `[STEPPER] → <cmd>`; inbound `[STEPPER] ← <line>` (`server.js:240-249, 262`).
- On direct-port open: sets `state='UNHOMED'`, starts PING interval at `stepperConfig.pingMs || 1000` ms, sends `STATUS` after 500 ms (`server.js:371-389`). On close: clears ping timer, sets `UNHOMED`, calls `scheduleStepperReconnect()` with exponential backoff `min(1000 * 1.5^attempts, 15000)` ms, checking `SerialPort.list()` for `stepperConfig.port` (`server.js:391-400, 432-452`). Startup auto-connect attempts the configured port after 1500 ms (`server.js:1461-1474`).
- Recognised stepper inbound lines (`handleStepperSerialLine`, `server.js:258-360`): `PONG`; `EVT,ONLINE`; `EVT,OFFLINE`; `EVT,BOOT`; `ST,<STATE>,<baseAngle>,<shoulderAngle>`; `EVT,HOMING,<phase>` or `EVT,HOMING,<joint>,<phase>` (joins with `:` as `joint:phase` when 4 parts); `EVT,HOMED,<baseHomeAngle>,<shoulderHomeAngle>` → `READY`, targets synced; `EVT,ARRIVED,<baseAngle>,<shoulderAngle>` → `READY`; `EVT,FAULT,<CODE>` → `FAULT`.
- Stepper outbound commands: `PING`, `STATUS`, `HOME,CW`, `HOME,CCW`, `M,<base>,<shoulder>` (2-decimal), `STEPS,<base>,<shoulder>` (integers), `STOP`, `CLEAR`.
- Tracker child-process stdin commands: `QUIT\n`, `ARM,<x>,<y>\n`, `INVERT,<bool>\n` (`server.js:1014, 1175, 1194`).

---

## 5. Command routing by channel

- `config/arm-config.json:3-54` defines 5 channels: **0 BASE** (`type: NEMA17`, min −180, max 180, home 90), **1 SHOULDER** (`type: NEMA17`, min −180, max 180, home 90), **2 ELBOW** (MG996R, 10–160, home 155), **3 WRIST** (MG996R, 10–170, home 165), **4 GRIPPER** (MG90S, 20–100, home 58, pulses 600–2400 vs 500–2500 for others).
- Firmware routing point `setJointAngle(int idx, float angle)` in `firmware/robotic_arm_esp32.ino:207-263`:

```cpp
// firmware/robotic_arm_esp32.ino:213-216
  // Route Base (ch0) and Shoulder (ch1) to Stepper ESP
  if (idx == 0 || idx == 1) {
    if (stepperState == STEPPER_OFFLINE) {
      sendToHosts("ERROR,STEPPER_OFFLINE");
```

  For ch0 it sends `B,%.2f\n` to `Serial2`; for ch1 `S,%.2f\n` (`firmware/robotic_arm_esp32.ino:242-254`). `setServoAngle()` explicitly returns for `idx < 2` — "Never drive channels 0 or 1 on PCA9685" (`firmware/robotic_arm_esp32.ino:182-187`). Channels 2/3/4 go to PCA9685 PWM (`firmware/robotic_arm_esp32.ino:258-263`). Stepper ESP events are tunnelled back to host prefixed `STP,` (e.g. `STP,EVT,ONLINE`, `STP,EVT,OFFLINE`) (`firmware/robotic_arm_esp32.ino:345-408`).
- Server-side, however, all `SET`/`SETBLK` commands are still written to the **main** serial link; the main ESP performs the routing above. The stepper-specific REST endpoints write `STP,...` commands that the main ESP forwards transparently (`firmware/robotic_arm_esp32.ino:455-456`).

---

## 6. Stepper state gating and safety gates

- `stepperState` object fields: `connected`, `port`, `state` (`UNHOMED|HOMING|READY|MOVING|STOPPED|FAULT`, plus `OFFLINE` assigned on main-port close), `homingPhase`, `faultCode`, `base`, `shoulder`, `targetBase`, `targetShoulder`, `lastPingMs` (`server.js:80-91, 211-213`).
- `/api/arm/move` and `/api/arm/move/smooth` reject ch 0 or 1 unless `stepperState.state` is `READY` or `MOVING` (`server.js:543-546, 577-580`):

```js
// server.js:543-546
  // PRD Section 10.1: Reject SET on channels 0 and 1 unless stepper is READY or MOVING
  if ((ch === 0 || ch === 1) && stepperState.state !== 'READY' && stepperState.state !== 'MOVING') {
    return res.status(409).json({ error: 'STEPPER_NOT_HOMED', state: stepperState.state });
  }
```

- `/api/stepper/move` and `/api/stepper/steps` return **409 `NOT_HOMED`** under the same state condition (`server.js:1259-1262, 1322-1324`). Homing endpoints require at least one of the direct stepper port or main serial port open (`server.js:1234-1236`).
- UI: stepper sliders enabled only for `READY`/`MOVING` (`app.js:1562-1568`); lock banner text per state (`app.js:1570-1588`); Home CW/CCW disabled while `HOMING` or disconnected and STOP/CLEAR handling (`app.js:1590-1599`); sequencer refuses to start unless steppers are `READY` when connected (`app.js:800-804`); per-step stepper moves also require `READY|MOVING` (`app.js:842-848`); saved-position stepper execution has the same condition (`app.js:691-697`).
- Motion gates in server: `isStopped` → 403 `STOP_ACTIVE` on move/move-smooth/position/home/mode(AUTONOMOUS)/autonomous-enable/pick; `currentArmMode === 'REMOTE'` → 403 on move/move-smooth/position/home (`server.js:533-535, 567-569, 597-599, 629-631`). UI manual controls enabled only when connected, not stopped, not autonomous, and `currentMode === 'MANUAL'` (`app.js:392-409`). Emergency stop in UI also calls `/api/autonomous/disable` (`app.js:530-541`). Firmware gates ch0/1 with `ERROR,STEPPER_OFFLINE`, `ERROR,STEPPER_NOT_HOMED`, `ERROR,STEPPER_BUSY`, `ERROR,STOP_ACTIVE`, `ERROR,STEPPER_FAULT`, `ERROR,ANGLE_LIMIT` (`firmware/robotic_arm_esp32.ino:214-240`).

---

## 7. FK / IK model as implemented

### 7.1 Forward kinematics (`public/app.js:1806-1992`, `unit_test_stepper_logic.js:113-127`)

Link lengths and theta inputs (`app.js:1819-1832`):

```js
// app.js:1819-1832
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
```

- **L1 = 150.0 mm** (Shoulder→Elbow), **L2 = 140.0 mm** (Elbow→Wrist/Tool).
- **theta1** = base yaw from `stepperState.base` (firmware angle, not slider steps), fallback 90°. **theta2** = shoulder pitch from `stepperState.shoulder`, fallback 90°. **theta3** = elbow servo channel-2 slider angle, fallback 90°.
- Conventions: `rad1 = theta1*π/180`, `rad2 = theta2*π/180`, `rad3 = (theta3 − 90)*π/180` (relative elbow deflection). Note the code comment names `theta2 + theta3`, but the implemented sum is `rad2 + rad3` (i.e. `theta2 + (theta3−90)`) (`app.js:1834-1846`):

```js
// app.js:1834-1846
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
```

- Readouts `r`, `z`, `x`, `y` are `Math.round(...)` into `#fk-r`, `#fk-z`, `#fk-x`, `#fk-y` (`app.js:1848-1852`). Canvas is 480×220 (`index.html:191`).
- Elevation pane (left, width `0.52*w`, origin `(48, h−38)`, scale 0.44 px/mm): joint2 at `origX + L1*cos(rad2)*scale`, `origY − L1*sin(rad2)*scale`; tool at `origX + r*scale`, `origY − z*scale` (`app.js:1854-1898`). Top-down yaw pane: `topRadius = 65`, yaw vector length `min(topRadius, max(15, |r| * topRadius/(L1+L2)))`; tip at `(rightCenterX + yawLength*cos(rad1), rightCenterY − yawLength*sin(rad1))` (`app.js:1944-1982`).
- FK is redrawn on `applyAngles` (STATUS/angles WS messages), on `applyStepperState`, and when loading positions/sequence steps (`app.js:359-365, 1645-1647, 664, 713, 863`).
- Unit-test FK check uses the same L1/L2 and formulas with `t1=t2=t3=90`, `rel3=0`, and asserts `|r|<0.001`, `|z−(L1+L2)|<0.001` (290 mm), `|x|<0.001` (`unit_test_stepper_logic.js:113-127`).

### 7.2 Step conversion used with the FK/stepper UI
- `stepsPerDeg = (3200 * gearRatio) / 360` for base/shoulder; actual-step readouts are `Math.round((data.base − bHomeAngle) * bSpd)` and equivalent for shoulder (`app.js:1601-1628`). `gearRatio = 1` for both in `config/stepper-config.json:4-19`.
- Sliders are in **raw steps from home** (home = 0), not degrees (`app.js:1488-1503`, `1649-1658`).

### 7.3 Inverse kinematics
- **No inverse-kinematics solver exists in any of the requested files.** `README.md:466` states: "Automatic pick-and-place & inverse kinematics to be developed in a future phase." The only IK-like computations found elsewhere in the repo are `yolo/camera.py` (function `compute_arm_kinematics`, outside the requested file set and outside this extraction). `software/robotic-arm-controller/server.js` does not implement IK; it uses vision-supplied `targetBase` and pixel `dist` directly for servoing/pick heuristics (`server.js:782-897`), e.g. `targetShoulder = Math.round(85 - reachNorm * 18)` with `reachNorm = clamp((dist-80)/240, 0, 1)` (`server.js:874-879`).

---

## 8. Slider ranges, UI panels and features

### 8.1 Slider ranges (as actually applied at runtime)
- Servo sliders are generated from `/api/arm/config` (`app.js:179-242`), `step="1"`: CH0 −180…180 (home 90), CH1 −180…180 (home 90), CH2 10…160 (home 155), CH3 10…170 (home 165), CH4 20…100 (home 58) — from `config/arm-config.json:3-54`. Home-config sliders use the same min/max/step (`app.js:925-956`).
- Stepper sliders in static HTML: `min="-180" max="180" value="90" step="0.5"` and disabled (`index.html:132, 155`). `loadStepperConfig()` overrides them at runtime to `±maxSteps` → **−1600…+1600**, `step=1`, `value=0`, with labels `±1600 stp` (`app.js:1488-1517`; `config/stepper-config.json:10,18`).
- Sequence per-step delay input: `min="200" max="10000" step="100"`, default 1000 ms (`app.js:774`); loop count input `min="1" max="9999" value="1" step="1"` (`index.html:382-385`).
- Servo slider throttling: constant `SLIDER_THROTTLE_MS = 50` (`app.js:263`), with immediate resend on `change` (`app.js:216-230`); stepper slider throttling 50 ms (`app.js:1691-1695, 1714-1718`). Emergency stop key handler not present. Debug console keeps last 500 lines (`app.js:900-902`).

### 8.2 UI panels (index.html + app.js)
- Header with title `6-DOF ROBOTIC ARM CONTROL`, subtitle `4× MG996R · 1× MG90S · PCA9685 · ESP32`, connection badge (`index.html:14-26`).
- Mode bar: three pills `MANUAL`, `AUTONOMOUS`, `REMOTE (C3 MINI)`; remote link badge `REMOTE: WAITING / DISCONNECTED`; hidden-by-default remote-mode banner stating web sliders locked and E-stop active (`index.html:28-56`).
- Serial Connection (Main ESP32): port selector, Refresh, Connect, Disconnect, PING (`index.html:64-82`).
- Stepper Joints (Base + Shoulder): own port selector/Connect/Disconnect, connection + state badges, lock banner, cards for JOINT 0 BASE (YAW) and JOINT 1 SHOULDER (PITCH) tagged DRV8825 with target/actual readouts and sliders, buttons `↻ HOME CW`, `↺ HOME CCW`, `⛔ STOP`, hidden `✓ CLEAR STOP`, plus FK Live Pose section with r/z/x/y readouts and canvas (`index.html:84-195`).
- Joint Control: five servo cards injected by `buildServoCards()` with slider and ±1° buttons (`index.html:197-207`, `app.js:178-242`).
- Commands: HOME, EMERGENCY STOP, RESUME (hidden until stopped) (`index.html:209-221`).
- Vision & Object Tracking: camera preview image + placeholder + detection pill, stats (DETECTION, CENTER (X,Y), CAMERA, TRACKING), camera source text field default `http://192.168.29.88:8080/video` (hint `0` for laptop webcam), Start/Stop Tracking, top-view arm-base reference with click-to-calibrate on the feed, Center Base, Invert Base Direction, Auto-Pick on Align, autonomous toggle and banner (`index.html:228-321`, `app.js:1011-1188`).
- Saved Positions: name field (maxlength 20), Save, list with Load/Run/Delete, `localStorage` key `arm_positions`; positions now include both servo `angles` and stepper `stepperAngles` (`index.html:324-345`, `app.js:566-730`).
- Motion Sequence: step list with per-step delay, add from saved positions, clear, loop count, Run, Abort, progress indicator; rejects start if connected steppers aren't READY (`index.html:347-395`, `app.js:732-888`).
- Home Position: collapsible panel with per-servo home sliders, Use Current, Save Home (POST `/api/arm/home/set`) (`index.html:397-417`, `app.js:923-1006`).
- Debug Console with Clear, timestamped TX (`→`, blue), RX (`←`, green), errors (red), info lines; toast notification stack (`index.html:419-438`, `app.js:892-921`, `style.css:769-773`).
- CSS: dark theme/glassmorphism, grid `1fr 360px` collapsing to single column at 960px, versioned state-badge styles for stepper states `.unhomed/.homing/.ready/.moving/.stopped/.fault` (`style.css:1329-1379`), FK pane styles (`style.css:1518-1562`).

---

## 9. Remote mode details

Server (`server.js:68-70, 172-186, 1077-1115`):
- State variables `currentArmMode` initialized `'MANUAL'` (values `'MANUAL'|'AUTONOMOUS'|'REMOTE'`) and `remoteLinkStatus` initialized `'DISCONNECTED'` (`'DISCONNECTED'|'CONNECTED'`).
- POST `/api/arm/mode` sends `MODE,REMOTE` to the main ESP; server then sets `currentArmMode` locally and broadcasts `modeStatus`. It mirrors `OK,MODE,<MODE>` and `INFO,REMOTE_LINK,<STATUS>` responses from the ESP and broadcasts `modeStatus`/`remoteStatus`. Motion endpoints refuse commands while `currentArmMode === 'REMOTE'` with 403 `REMOTE_ACTIVE — Arm is currently in Remote Mode`. `/api/arm/stop` remains available (`server.js:675-701`).

Frontend (`app.js:392-409, 1431-1477`):
- Manual sliders/buttons are enabled only when `currentMode === 'MANUAL'`; remote-mode banner shown when mode is REMOTE; remote badge reflects CONNECTED/DISCONNECTED; mode pills sync from `modeStatus`.

`REMOTE_MODE_SETUP.md` (factual highlights):
- ESP32-C3 Mini with 2 joysticks + 5 buttons communicates with Main ESP32 DevKit V1 over ESP-NOW 2.4 GHz at ~25 Hz; main ESP remains sole hardware authority (C3 does not drive PCA9685) (`REMOTE_MODE_SETUP.md:6-30`).
- Joystick axes: J1X GPIO0→BASE ch0 (10–170°), J1Y GPIO1→SHOULDER ch1 (20–150°), J2Y GPIO3→ELBOW ch2 (10–160°), J2X GPIO2→WRIST ch3 (10–170°), all ADC1, VCC 3V3; buttons Gripper OPEN GPIO21→85°, CLOSE GPIO20→25°, HOME GPIO10, STOP GPIO9, MODE toggle GPIO4, all `INPUT_PULLUP` active LOW (`:34-66`). GPIO9 boot-strap warning with alternative GPIO5 (`:63-66`).
- Open broadcast MAC `FF:FF:FF:FF:FF:FF`, `WIFI_CHANNEL 1`; joystick centers `2224, 2270, 2715, 2216`, `JOY_DEADZONE 180`; invert flags for all four axes (`:78-102`).
- Safety invariants: mutual handshake (web REMOTE mode + physical MODE toggle), universal STOP, link-loss >1000 ms disables remote motion, rate limit ~0.6° per 40 ms tick (`:25-30`, `:151-157`). Expected serial-monitor boot lines: `ESP32-C3 Mini Remote Controller Starting`, `REMOTE_C3_STA_MAC: ...`, `INFO: ESP-NOW Initialized successfully`, `INFO: Main ESP32 Peer added successfully`, `READY` (`:110-117`).
- Web usage: connect to outgoing Bluetooth SPP port `ESP32_RoboticArm`, click `🎮 REMOTE (C3 MINI)`, sliders lock, badge shows `REMOTE: CONNECTED` when packets arrive, press physical MODE to enable (`:121-141`). Verification checklist includes 16-byte `RemotePacket` and ISR-safe buffer (`:145-157`).

---

## 10. Test suites, counts, how to run, logged outputs

### 10.1 `unit_test_stepper_logic.js` — in-memory unified PRD test
- Run: `cd software/robotic-arm-controller && node unit_test_stepper_logic.js` (no package.json script).
- Categories (8, per file comments/structure): (1) Stepper Config; (2) Stepper ESP Firmware; (3) Main ESP Firmware Bridge Architecture; (4) C3 Remote Firmware; (5) arm-config.json; (6) server.js implementation; (7) Forward Kinematics math; (8) Frontend UI (index.html, style.css, app.js).
- **48 `assert(...)` calls** (grep count), i.e. 48 test cases.
- Observed run in this session: banner `RUNNING UNIFIED STEPPER & MAIN ESP BRIDGE PRD TESTS`, 48 `✓` lines, final `Results: 48 passed, 0 failed.` then `🎉 ALL INTEGRATION AND BRIDGE ARCHITECTURE CRITERIA VERIFIED SUCCESSFULLY!` (exit 0). Sample exact lines: `✓ Port is set to COM3`, `✓ At 90 deg vertical pitch, height z equals full reach (290 mm)`, `✓ Server gates move requests with 409 NOT_HOMED if unhomed`.
- Failure behavior: `console.error('✗ FAILED: ...')`, increments `failed`, `process.exit(1)` at end if any failure (`unit_test_stepper_logic.js:18-26, 144-149`).

### 10.2 `test_mode_integration.js` — live HTTP mode-integration test
- Run: `cd software/robotic-arm-controller && node test_mode_integration.js` (no package.json script). It spawns `node server.js` in-process-child, waits a fixed **1500 ms**, issues HTTP requests, and kills the child with SIGINT (`test_mode_integration.js:9-29, 110-113`).
- **5 test cases** (`:60-104`): (1) `GET /api/arm/mode` initial mode `MANUAL`; (2) `POST /api/arm/mode {mode:'NOT_A_MODE'}` → 400; (3) `POST /api/arm/mode {mode:'REMOTE'}` while disconnected → 503; (4) `POST /api/arm/move {joint:0,angle:90}` while disconnected → 503; (5) `GET /api/arm/config` → 200 with `servos`.
- Observed successful run in this session (second attempt): `Testing Mode Integration & Backend Routing...`, five `[PASS]` lines (including `[PASS] GET /api/arm/mode status 200: { mode: 'MANUAL', remoteStatus: 'DISCONNECTED' }`), final `All Automated Integration Tests Passed with 0 error(s)!` (exit 0).
- Observed earlier run in this session (first attempt, immediately after other work): `Testing Mode Integration & Backend Routing...` then `Test run error: ` (empty message) and exit code 1 — consistent with the fixed 1500 ms startup wait being insufficient / connection refused; a rerun passed with 5/5. Reported factually without asserting root cause.
- Code conflict: test sets `process.env.PORT = '3999'` and passes `PORT: '3999'` to the child (`test_mode_integration.js:12-17`), but `server.js:47` reads `config.server.port` (3000) and the test's `request()` hardcodes `port: 3000` with comment `// server defaults to 3000 from config` (`test_mode_integration.js:32-40`). The `PORT` env var has no effect.

### 10.3 Documented / code-emitted logged output
- Server startup banner (`server.js:1454-1459`) uses `http://localhost:${SERVER_PORT}` (3000); README quotes the same banner with `http://localhost:3000` (`README.md:176-183`).
- Expected firmware boot output per README: `BOOT,ROBOTIC_ARM_CONTROLLER_V1` and `READY`; `PING` → `PONG` (`README.md:148-158`).
- Log strings broadcast to browser console: `Connected to <port> @ 115200 baud`, `Disconnected from <port>`, `Serial error: ...`, `→ <cmd>`, `← <line>`, `[STEPPER via BRIDGE] → STP,<cmd>`, `[STEPPER] → <cmd>`, `[STEPPER] ← <line>`, `[STEPPER] Connected to <port> @ <baud> baud`, `[STEPPER] Auto-reconnecting to <port>...`, `⚠️ Stepper controller rebooted. Homing required.`, `✓ Stepper joints homed successfully! Ready for motion.`, `⚠️ Stepper fault: <CODE>`, `Home position updated: [a, b, ...]`, `🦾 Initiating Pick Routine for Red Object…`, `→ Step 1/5: Opening gripper` … `Step 5/5`, `✓ Red object successfully picked and lifted! 🦾`, `Vision camera active and tracking`, `Vision process stopped (code: <code>)`, `[Vision stderr] <text>` (console.error), `System mode switched to: <MODE>`, `⚡ Autonomous mode ENABLED — arm will track red object`, `Autonomous mode disabled (camera stopped)`, `Browser connected` (`server.js` passim).
- Browser console line format: `[HH:MM:SS]` + escaped text, max 500 lines (`app.js:893-907`).

---

## 11. Documentation conflicts and code inconsistencies (all observed, not inferred beyond cited lines)

1. **Servo types / ranges**: `README.md:3-5, 92-100` and `package.json:4` describe 4× MG996R + 1× MG90S with CH0 10–170° (MG996R), CH1 20–150° (MG996R). `config/arm-config.json:3-22` instead defines CH0/CH1 as `NEMA17` with −180…180° and home 90; steppers are managed by a separate ESP32 (`server.js:72-91`, stepper panel). `README.md:226-236` example still shows `"type": "MG996R"` for base.
2. **Home angles**: `README.md:250-258` table lists BASE 90, SHOULDER 70, ELBOW 90, WRIST 90, GRIPPER 20; `config/arm-config.json` has 90, 90, 155, 165, 58. The frontend fallback config in `app.js:168-174` matches the README (90/70/90/90/20) rather than the actual config — it is only used if `/api/arm/config` fails.
3. **Vision safety/roadmap statements**: `README.md:408` says "The vision pipeline operates in total isolation from the serial communication port and robotic arm controller. No automatic arm movement or joint commands are issued from camera tracking." But `server.js:847-897` `autonomousServoing()` issues `SET,0,...` / `SET,1,...` and can call `executePickSequence()` (`:782-840`), and `README.md:466` says automatic pick-and-place & IK are "to be developed in a future phase" although both pick logic and FK are implemented.
4. **Throttle comment/value**: `app.js:261-263` comment says "send while dragging at most every 80ms", but `SLIDER_THROTTLE_MS = 50`.
5. **Unused constant**: `CMD_THROTTLE_MS` from `config/arm-config.json` (`commandThrottleMs: 30`) is declared at `server.js:49` but never used; the actual `/api/stepper/move` throttle is a hard-coded 50 ms (`server.js:1283-1301`).
6. **Stepper port defaults**: actual `config/stepper-config.json:2` is `COM3`; server's catch-all fallback (`server.js:33-41`) uses `COM5`.
7. **Stepper slider markup vs runtime**: `index.html:132,155` hard-codes degree-style ranges −180…180, step 0.5, value 90 and `Act: 90.0°` readouts; `app.js:1488-1517, 1601-1628` replaces them with ±1600 steps, step 1, value 0 and `Act: <n> stp`.
8. **Test PORT mismatch**: see §10.2 — `PORT=3999` is set but server and requests use 3000.
9. **WS `stopped` message**: client handles `stopped` (`app.js:313`), server only emits it at initial WS send (`server.js:1431-1435`), not on actual STOP/RESUME transitions; the frontend compensates locally in `updateStopUI()` (`app.js:367-390`).
10. **README REST reference is partial**: `README.md:311-324` lists 12 endpoints and omits implemented `/api/arm/mode`, `/api/autonomous/*`, `/api/vision/*`, `/api/stepper/*`, `/api/arm/home/set`, `/api/arm/move/smooth`, `/api/arm/pick`. `README.md:334` documents `HOME` → `OK,HOME`; server homing uses `SETBLK,<ch>,<angle>` (`server.js:635-638`) while firmware also supports a separate `HOME` command (`firmware/robotic_arm_esp32.ino:466-482`).
