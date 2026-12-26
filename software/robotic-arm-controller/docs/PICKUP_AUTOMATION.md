# Pickup Sensor Autonomous Mode

Autonomous pick-and-place using a fixed sensor (ultrasonic or IR) and a set of **taught poses**.
Detection is the only intelligent part — the arm always moves through the same fixed path.

---

## Table of Contents

1. [How It Works](#how-it-works)
2. [Sensor Hardware & Wiring](#sensor-hardware--wiring)
3. [Firmware Configuration](#firmware-configuration)
4. [Teach Procedure](#teach-procedure)
5. [Cycle State Machine](#cycle-state-machine)
6. [Configuration Reference](#configuration-reference)
7. [CSV Log Column Reference](#csv-log-column-reference)
8. [REST API Reference](#rest-api-reference)
9. [WebSocket Events](#websocket-events)
10. [Troubleshooting](#troubleshooting)

---

## How It Works

```
Sensor detects object  →  Arm picks up  →  Carries to bin  →  Drops  →  Returns home  →  Waits
```

1. The arm parks at **HOME** pose and waits.
2. When the sensor sees an object present for `presentConfirmMs` milliseconds, a cycle starts.
3. The arm moves through **PICK_ABOVE → PICK → PICK_ABOVE → BIN_ABOVE → BIN → BIN_ABOVE → HOME**.
4. After dropping, the arm cools down (`cooldownMs`) and waits for the next object.
5. If the sensor still reads PRESENT after the arm reaches BIN_ABOVE (meaning the pick failed), it retries up to `maxRetries` times before entering **FAULT**.

> **Nothing existing changes.** When `autonomousSource` is `'camera'` (the default), behaviour is byte-for-byte identical to before. The sensor is disabled at boot.

---

## Sensor Hardware & Wiring

### Option A — HC-SR04 Ultrasonic (5 V module)

```
ESP32 GPIO 32  ──────────────────────────  TRIG
ESP32 GPIO 33  ──┤ 1 kΩ ├──┤ 2 kΩ GND ├── ECHO   ← 5V signal! Must use divider.
GND            ──────────────────────────  GND
5V (external)  ──────────────────────────  VCC
```

> **⚠ WARNING — Level Shifter Required:**
> The HC-SR04 ECHO pin outputs **5 V logic**. The ESP32 GPIO is **3.3 V tolerant only**.
> Use a resistor voltage divider (1 kΩ + 2 kΩ to GND) or a proper level-shifter board.
> Do NOT connect the ECHO pin directly to the ESP32.

**Wiring summary:**

| ESP32 Pin | HC-SR04 Pin | Note |
|-----------|------------|------|
| GPIO 32   | TRIG       | Direct, 3.3 V output is fine |
| GPIO 33   | ECHO (via divider) | 1 kΩ series + 2 kΩ to GND |
| GND       | GND        | Common ground |
| 5 V rail  | VCC        | Use USB 5 V or separate supply |

**Alternative: HC-SR04P (3.3 V version)**
Runs directly from 3.3 V. ECHO is 3.3 V logic — no divider needed. Connect VCC to ESP32 3V3.

---

### Option B — IR Digital Module

```
ESP32 GPIO 32  ──────────────────────────  OUT (active-LOW or active-HIGH, see config)
ESP32 3.3 V   ──────────────────────────  VCC   ← MUST be 3.3 V, not 5 V
GND           ──────────────────────────  GND
```

> **⚠ WARNING — Power from 3.3 V only:**
> Many IR obstacle modules have onboard regulators and can run from 3.3 V.
> Verify your specific module's datasheet. Never power from 5 V rail if the OUT pin
> connects directly to an ESP32 GPIO.

GPIO 33 (PICKUP_PIN_B) is not used for IR — only GPIO 32 (PICKUP_PIN_A) is read.

---

### Prohibited GPIO Pins

The following pins must **never** be used for the sensor:

| Pins | Reason |
|------|--------|
| 16, 17 | UART2 bridge to Stepper ESP32 |
| 21, 22 | I²C (SDA/SCL) |
| 0, 2, 12, 15 | Boot-strap / strapping pins |

---

## Firmware Configuration

Edit the top of `firmware/robotic_arm_esp32.ino` **before compiling**:

```cpp
// ─── Pickup Sensor Type ───────────────────────────────────
// 0 = none (default, compiles out all sensor code)
// 1 = HC-SR04 ultrasonic (TRIG = PICKUP_PIN_A, ECHO = PICKUP_PIN_B via divider)
// 2 = IR digital input  (signal = PICKUP_PIN_A, active level set at runtime)
#define PICKUP_SENSOR_TYPE 0

#define PICKUP_PIN_A 32   // TRIG (ultrasonic) or signal (IR)
#define PICKUP_PIN_B 33   // ECHO (ultrasonic only)
```

After changing, re-flash the Main ESP32 with the new firmware.

### Runtime Commands (sent via serial / server)

| Command | Reply | Description |
|---------|-------|-------------|
| `SENSOR,ON` | `OK,SENSOR,ON` | Enable sensor sampling |
| `SENSOR,OFF` | `OK,SENSOR,OFF` | Disable sensor sampling |
| `SENSOR,CAL` | `OK,SENSOR,CAL,<baselineMm>` | Calibrate empty-square baseline (ultrasonic) |
| `SENSOR,SET,<threshMm>,<debMs>` | `OK,SENSOR,SET,...` | Update threshold and debounce at runtime |
| `SENSOR,STATUS` | `OK,SENSOR,STATUS,...` | Query current sensor status |

> When `PICKUP_SENSOR_TYPE` is 0, all commands return `ERROR,SENSOR_DISABLED`.

---

## Teach Procedure

> Perform this in **MANUAL** mode with the 12 V supply on and steppers homed.

1. **Home the steppers** — Stepper panel → "Home CW" (or "Home CCW"). Wait for READY.
2. **Switch to MANUAL** mode.
3. Use the joint sliders to position the arm at each pose, then press **"Teach Pose"** next to the pose name:

   | Pose | Description |
   |------|-------------|
   | **HOME** | Safe resting position, arm above and clear of the pickup square |
   | **PICK_ABOVE** | Directly above the pickup square, gripper open, safe approach height |
   | **PICK** | Gripper at object level, ready to close |
   | **BIN_ABOVE** | Directly above the drop bin, gripper still closed |
   | **BIN** | Gripper at drop level, ready to open |

   > **PICK_ABOVE** and **BIN_ABOVE** are optional. If left `null`, they are automatically
   > derived from PICK / BIN by adding `offsets.aboveShoulderDeg` and `offsets.aboveElbowDeg`.

4. After teaching each pose, press **"Go To"** to verify the arm moves to exactly that pose.
5. With the sensor wired and firmware compiled with `PICKUP_SENSOR_TYPE 1` or `2`:
   - Press **"Sensor ON"**
   - Remove all objects from the pickup square
   - Press **"Calibrate"** to store the empty baseline
   - Place a test object — the sensor badge should turn **PRESENT**
   - Remove it — badge should turn **EMPTY**

---

## Cycle State Machine

```
      ┌─────────────────────────────────────────────────────────┐
      │  Trigger conditions (all must be true):                 │
      │  • stepperState = READY                                 │
      │  • mode = AUTONOMOUS, source = pickup                   │
      │  • sensor ON + calibrated + PRESENT for presentConfirmMs│
      │  • arm within poseToleranceDeg of HOME                  │
      └───────────────────────┬─────────────────────────────────┘
                              ▼
  ┌──────┐    object     ┌────────────┐
  │ IDLE │──────────────▶│ WAIT_OBJECT│
  └──────┘               └─────┬──────┘
                                │ object detected
                                ▼
                         ┌────────────┐
                         │ GRIP_OPEN  │  SET,4,openDeg
                         └─────┬──────┘
                                ▼
                         ┌──────────────┐
                         │ TO_PICK_ABOVE│  move to PICK_ABOVE
                         └─────┬────────┘
                                ▼
                         ┌────────────┐
                         │ LOWER_PICK │  move to PICK
                         └─────┬──────┘
                                ▼
                         ┌────────────┐
                         │ GRIP_CLOSE │  SET,4,closeDeg + dwellMs
                         └─────┬──────┘
                                ▼
                         ┌──────┐
                         │ LIFT │  move to PICK_ABOVE
                         └──┬───┘
                             ▼
                         ┌────────────┐
                         │ TO_BIN_ABOVE│  move to BIN_ABOVE
                         └─────┬───────┘
                                ▼
                         ┌─────────────┐  sensor must read EMPTY
                         │ CHECK_PICKED│  (object left the square?)
                         └──┬──────────┘
                 fail (retry│)         │ ok
              ┌─────────────┘          ▼
              │ retries < max   ┌────────────┐
              └──▶ LOWER_PICK   │ LOWER_BIN  │  move to BIN
              retries ≥ max ──▶ └─────┬──────┘
              FAULT:PICK_FAILED        ▼
                                ┌─────────┐
                                │ RELEASE │  SET,4,openDeg + dwellMs
                                └────┬────┘
                                     ▼
                                ┌──────┐
                                │ RAISE│  move to BIN_ABOVE
                                └──┬───┘
                                   ▼
                                ┌─────────┐
                                │ TO_HOME │  move to HOME
                                └────┬────┘
                                     ▼
                                ┌──────────┐
                                │ COOLDOWN │  wait cooldownMs
                                └────┬─────┘
                                     ▼
                                WAIT_OBJECT  (loop)

  Any state ──▶  ABORTED  (STOP pressed, mode changed, link lost, stepper fault)
  Any state ──▶  FAULT    (step timeout, pick failed after maxRetries, sensor stuck)
```

---

## Configuration Reference

File: `config/pickup-config.json`

| Key | Default | Unit | Description |
|-----|---------|------|-------------|
| `sensor.type` | `"none"` | — | `"none"` / `"ultrasonic"` / `"ir"` |
| `sensor.thresholdMm` | `30` | mm | Distance delta below baseline to trigger PRESENT |
| `sensor.debounceMs` | `500` | ms | Debounce time for PRESENT/EMPTY transitions |
| `sensor.pollingMs` | `100` | ms | Sensor sample interval (server-side hint) |
| `poses.HOME` | `[90,90,155,165,85]` | deg | Safe resting pose (5 joint angles) |
| `poses.PICK_ABOVE` | `null` | deg | Approach height above pickup; `null` = derived |
| `poses.PICK` | `null` | deg | Pick pose |
| `poses.BIN_ABOVE` | `null` | deg | Approach height above bin; `null` = derived |
| `poses.BIN` | `null` | deg | Drop pose |
| `offsets.aboveShoulderDeg` | `20` | deg | Shoulder offset for derived ABOVE poses |
| `offsets.aboveElbowDeg` | `20` | deg | Elbow offset for derived ABOVE poses |
| `gripper.openDeg` | `85` | deg | Gripper open angle |
| `gripper.closeDeg` | `30` | deg | Gripper closed angle |
| `gripper.dwellMs` | `500` | ms | Wait after gripper command |
| `timing.presentConfirmMs` | `500` | ms | Sensor must stay PRESENT this long before triggering |
| `timing.cooldownMs` | `2000` | ms | Delay between cycles |
| `timing.stepTimeoutMs` | `20000` | ms | Per-step movement timeout before FAULT |
| `timing.stuckSensorMs` | `30000` | ms | Sensor PRESENT without a cycle → FAULT SENSOR_STUCK |
| `timing.maxRetries` | `1` | count | Max retries on PICK_FAILED before FAULT |
| `timing.poseToleranceDeg` | `2` | deg | Angular tolerance for pose-arrival check |

Poses are validated against `config/arm-config.json` joint limits on every save. Invalid poses are rejected with a clear error.

---

## CSV Log Column Reference

Log file: `GET /api/pickup/log.csv`

| Column | Type | Description |
|--------|------|-------------|
| `timestamp_iso` | ISO 8601 | UTC timestamp of the event |
| `event` | string | `CYCLE_START`, `CYCLE_END`, `EVT_PRESENT`, `EVT_EMPTY`, `CALIBRATE`, `FAULT`, `EVT_ERROR` |
| `sensor_type` | string | `none` / `ultrasonic` / `ir` |
| `raw_mm` | number | Raw sensor reading in mm (`-1` if not applicable) |
| `baseline_mm` | number | Calibrated empty baseline (`-1` if not calibrated) |
| `sensor_state` | string | `PRESENT` / `EMPTY` / `NOCAL` / `ERROR` |
| `cycle_id` | number | Monotonically incrementing cycle counter |
| `step` | string | State machine step at time of event |
| `outcome` | string | `SUCCESS` / `FAULT:...` / `ABORTED` / empty |
| `duration_ms` | number | Cycle duration (CYCLE_END only) |
| `retries` | number | Retry count for the cycle |

---

## REST API Reference

All endpoints are on the same port as the existing server.

### Source

| Method | Path | Body | Description |
|--------|------|------|-------------|
| `POST` | `/api/pickup/source` | `{ "source": "camera"\|"pickup" }` | Switch autonomous source |

### Sensor

| Method | Path | Body | Description |
|--------|------|------|-------------|
| `POST` | `/api/pickup/sensor` | `{ "enabled": true\|false }` | Enable / disable sensor |
| `POST` | `/api/pickup/calibrate` | — | Trigger SENSOR,CAL (ultrasonic baseline) |
| `GET`  | `/api/pickup/status` | — | Returns `{ autonomousSource, sensorState, pickupState }` |

### Poses

| Method | Path | Body | Description |
|--------|------|------|-------------|
| `POST` | `/api/pickup/teach` | `{ "pose": "HOME"\|"PICK"\|… }` | Teach current arm position as named pose |
| `POST` | `/api/pickup/goto` | `{ "pose": "HOME"\|"PICK"\|… }` | Move arm to saved pose |

### Cycle Control

| Method | Path | Body | Description |
|--------|------|------|-------------|
| `POST` | `/api/pickup/start` | — | Start continuous auto cycle |
| `POST` | `/api/pickup/stop` | — | Stop auto cycle |
| `POST` | `/api/pickup/run-once` | — | Execute exactly one cycle then stop |
| `POST` | `/api/pickup/clear-fault` | — | Clear FAULT or ABORTED state |

### Config & Log

| Method | Path | Body | Description |
|--------|------|------|-------------|
| `GET`  | `/api/pickup/config` | — | Retrieve full pickup-config.json |
| `POST` | `/api/pickup/config` | `{ ...config }` | Save and validate pickup-config.json |
| `GET`  | `/api/pickup/log.csv` | — | Download validation log as CSV |

---

## WebSocket Events

The server broadcasts these message types over the existing WebSocket connection:

| Type | Payload | Description |
|------|---------|-------------|
| `autonomous_source` | `{ source: 'camera'\|'pickup' }` | Source changed |
| `sensor_state` | `{ type, rawMm, state, baselineMm, enabled, lastChangeTs, error }` | Sensor reading update |
| `pickup_state` | `{ state, cycleId, step, retries, lastError }` | Cycle state machine update |
| `pickup_config` | Full config object | Config changed or on connect |

---

## Troubleshooting

| Symptom | Likely Cause | Fix |
|---------|-------------|-----|
| Sensor badge always NOCAL | Calibration not done | Press **Calibrate** with square empty |
| Sensor stuck on PRESENT | Object left in square, or sensor wiring fault | Remove object; check wiring |
| FAULT: SENSOR_STUCK | PRESENT for > `stuckSensorMs` with no cycle | Remove object or increase threshold |
| Cycle starts but arm doesn't reach PICK | stepTimeoutMs too short, or servo too slow | Increase `stepTimeoutMs` in config |
| FAULT: PICK_FAILED every time | Object not being gripped | Adjust PICK pose lower; check gripper close angle |
| Arm skips BIN_ABOVE | Derived BIN_ABOVE outside joint limits | Set explicit BIN_ABOVE pose or reduce offsets |
| Camera tracking broken | autonomousSource set to pickup accidentally | Switch source back to Camera in dashboard |
| `ERROR,SENSOR_DISABLED` in serial | Firmware compiled with `PICKUP_SENSOR_TYPE 0` | Re-compile with type 1 or 2 |
| Echo readings always 0 | No level-shifter on HC-SR04 ECHO | Add 1kΩ + 2kΩ divider; ensure solid GND |
| IR always PRESENT | Active level wrong | Invert active level in SENSOR,SET command |
