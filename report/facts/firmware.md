# Firmware — Exhaustive Factual Extraction

**Scope / method.** This document is a verbatim factual extraction from exactly 16 source files. All were read in full; **none were modified**. Line numbers below are the physical line numbers reported by the file reader (they are the authoritative reference for every `file:line` citation).

Path legend used in citations:

| Alias | Directory |
|---|---|
| `SRC/` | `C:\Users\adity\OneDrive\Desktop\6-dof\firmware\esp32\src\` |
| `MAIN/` | `C:\Users\adity\OneDrive\Desktop\6-dof\software\robotic-arm-controller\firmware\` |
| `STEP/` | `C:\Users\adity\OneDrive\Desktop\6-dof\software\robotic-arm-controller\firmware\stepper_controller_esp32\` |
| `C3/` | `C:\Users\adity\OneDrive\Desktop\6-dof\software\robotic-arm-controller\firmware\ESP32_C3_Remote\` |

Files read: `SRC/main.c` (132 lines), `SRC/config.h` (242), `SRC/servo.c` (248), `SRC/servo.h` (132), `SRC/arm_control.c` (481), `SRC/arm_control.h` (157), `SRC/communication.c` (279), `SRC/communication.h` (113), `SRC/kinematics.c` (95), `SRC/kinematics.h` (103), `SRC/gripper.c` (60), `SRC/gripper.h` (53), `SRC/utils.c` (151), `SRC/utils.h` (140); `MAIN/robotic_arm_esp32.ino` (961), `STEP/stepper_controller_esp32.ino` (563), `C3/ESP32_C3_Remote.ino` (341).

---

## 0. Authoritative source and version map

**Authoritative final stepper source: `STEP/stepper_controller_esp32.ino`, firmware version 2.2.0.** Its header states verbatim (`STEP/:4`):

> `* Firmware version: 2.2.0 (Shared Single Limit Switch on Pin 25 + UART2 Bridge)`

and its changelog (`STEP/:27-32`) states verbatim:

```
 * Changes in 2.2.0:
 *   - Compile fix: getStateString() takes int (Arduino auto-prototype issue)
 *   - Removed single-joint homing (HOME,S / HOME,B): one shared switch homes both
 *   - STOP uses setCurrentPosition() so the motors halt cleanly and CLEAR is safe
 *   - STOP check during homing no longer blocks or swallows PING/STATUS
 *   - Removed default argument on runHomingSequence (prototype issue)
```

The current file reflects all five changes: `const char* getStateString(int st)` (`STEP/:169`), no `HOME,S`/`HOME,B` branch (only `HOME`, `HOME,CW`, `HOME,CCW` at `STEP/:382`), `haltSteppers()` using `setCurrentPosition(currentPosition())` (`STEP/:159-164`), `handleHomingLine()` answering `PING`/`STATUS` (`STEP/:213-220`), and `bool runHomingSequence(bool searchCW)` with no default argument (`STEP/:261`). It is the highest-numbered firmware version in the repository and is the final word on stepper/homing behaviour; older single-switch-per-joint behaviour described in any other document is superseded.

Version strings, exactly as written:

| File | Version string (verbatim) | Line |
|---|---|---|
| `SRC/main.c` | `* @version  1.0.0` | 38 |
| `SRC/config.h` | `* @version  1.0.0` | 14 |
| `SRC/servo.c` | `* @version  1.0.0` | 23 |
| `SRC/servo.h` | `* @version  1.0.0` | 19 |
| `SRC/arm_control.c` | `* @version  1.0.0` | 27 |
| `SRC/arm_control.h` | `* @version  1.0.0` | 26 |
| `SRC/communication.c` | `* @version  1.0.0` | 23 |
| `SRC/communication.h` | `* @version  1.0.0` | 24 |
| `SRC/kinematics.c` | `* @version  1.0.0 (placeholder)` | 34 |
| `SRC/kinematics.h` | `* @version  1.0.0 (placeholder)` | 24 |
| `SRC/gripper.c` | `* @version  1.0.0` | 17 |
| `SRC/gripper.h` | `* @version  1.0.0` | 14 |
| `SRC/utils.c` | `* @version  1.0.0` | 11 |
| `SRC/utils.h` | `* @version  1.0.0` | 11 |
| `MAIN/robotic_arm_esp32.ino` | `* Version: 2.0.0 (Unified Bridge Architecture per PRD)` | 8 |
| `STEP/stepper_controller_esp32.ino` | `* Firmware version: 2.2.0 (Shared Single Limit Switch on Pin 25 + UART2 Bridge)` | 4 |
| `C3/ESP32_C3_Remote.ino` | No firmware version string; only `#define REMOTE_PROTOCOL_VERSION 1` (:62) and banner `" ESP32-C3 Mini Remote Controller Starting "` (:179) | 62, 179 |

Other exact boot/banner strings:

* `SRC/communication.c:100`: `"  Biomedical Waste Segregation Arm v1.0"` (two leading spaces).
* `MAIN/:703`: `"  ROBOTIC ARM UNIFIED CONTROLLER V2.0    "`.
* `MAIN/:795`: `"BOOT,ROBOTIC_ARM_BRIDGE_V2"`; `MAIN/:796`: `"READY"`.
* `STEP/:524-525`: `"EVT,BOOT"`, `"INFO,READY_TO_HOME"`.
* `C3/:237`: `"READY"`; `C3/:236`: `"INFO: Remote Mode is ACTIVE (Open Broadcasting on Channel 1)"`.

Date/author fields in all `SRC/` files are `* @author   [Author Placeholder]` and `* @date     2026-07-28` (e.g. `SRC/main.c:37-39`).

---

## 1. All `#define` constants — `SRC/config.h` (verbatim values)

| Symbol | Exact value | Line |
|---|---|---|
| `CONFIG_H` | (include guard, `#ifndef CONFIG_H` / `#define CONFIG_H`) | 18-19 |
| `I2C_SDA_PIN` | `21` | 26 |
| `I2C_SCL_PIN` | `22` | 29 |
| `I2C_CLOCK_FREQ_HZ` | `400000UL` | 32 |
| `UART_BAUD_RATE` | `115200` | 39 |
| `UART_CMD_BUFFER_SIZE` | `64` | 42 |
| `UART_CMD_TERMINATOR` | `'\n'` | 45 |
| `PCA9685_I2C_ADDRESS` | `0x40` | 52 |
| `PWM_FREQUENCY_HZ` | `50` | 55 |
| `SERVO_CHANNEL_BASE` | `0` | 62 |
| `SERVO_CHANNEL_SHOULDER` | `1` | 65 |
| `SERVO_CHANNEL_ELBOW` | `2` | 68 |
| `SERVO_CHANNEL_WRIST` | `3` | 71 |
| `SERVO_CHANNEL_GRIPPER` | `4` | 74 |
| `SERVO_JOINT_COUNT` | `5` | 77 |
| `SERVO_ANGLE_MIN_DEG` | `0` | 84 |
| `SERVO_ANGLE_MAX_DEG` | `180` | 87 |
| `SERVO_PULSE_MIN_US` | `500` | 90 |
| `SERVO_PULSE_MAX_US` | `2500` | 93 |
| `HOME_ANGLE_BASE` | `90` | 100 |
| `HOME_ANGLE_SHOULDER` | `90` | 103 |
| `HOME_ANGLE_ELBOW` | `90` | 106 |
| `HOME_ANGLE_WRIST` | `90` | 109 |
| `HOME_ANGLE_GRIPPER` | `60` | 112 |
| `GRIPPER_ANGLE_OPEN` | `60` | 119 |
| `GRIPPER_ANGLE_CLOSED` | `120` | 122 |
| `DROP_ZONE_RED_BASE_DEG` | `45` | 129 |
| `DROP_ZONE_YELLOW_BASE_DEG` | `135` | 132 |
| `DROP_ZONE_BLUE_BASE_DEG` | `0` | 135 |
| `PICK_ANGLE_BASE` | `90` | 142 |
| `PICK_ANGLE_SHOULDER` | `60` | 145 |
| `PICK_ANGLE_ELBOW` | `110` | 148 |
| `PICK_ANGLE_WRIST` | `70` | 151 |
| `DROP_ANGLE_SHOULDER` | `80` | 158 |
| `DROP_ANGLE_ELBOW` | `90` | 161 |
| `DROP_ANGLE_WRIST` | `90` | 164 |
| `SMOOTH_MOTION_STEPS` | `50` | 171 |
| `SMOOTH_MOTION_STEP_DELAY_MS` | `15` | 174 |
| `MOTION_SETTLE_DELAY_MS` | `300` | 177 |
| `PCA9685_INIT_DELAY_MS` | `100` | 184 |
| `HOME_SEQUENCE_DELAY_MS` | `200` | 187 |
| `GRIPPER_ACTUATE_DELAY_MS` | `400` | 190 |
| `MAIN_LOOP_DELAY_MS` | `10` | 193 |
| `CMD_HOME` | `"HOME"` | 200 |
| `CMD_PICK` | `"PICK"` | 203 |
| `CMD_DROP_RED` | `"DROP_RED"` | 206 |
| `CMD_DROP_YELLOW` | `"DROP_YELLOW"` | 209 |
| `CMD_DROP_BLUE` | `"DROP_BLUE"` | 212 |
| `CMD_STOP` | `"STOP"` | 215 |
| `CMD_STATUS` | `"STATUS"` | 218 |
| `CMD_DEMO` | `"DEMO"` | 221 |
| `STATUS_MSG_READY` | `"STATUS:READY"` | 228 |
| `STATUS_MSG_BUSY` | `"STATUS:BUSY"` | 231 |
| `STATUS_MSG_UNKNOWN_CMD` | `"STATUS:UNKNOWN_CMD"` | 234 |
| `STATUS_MSG_DONE` | `"STATUS:DONE"` | 237 |
| `STATUS_MSG_STOPPED` | `"STATUS:STOPPED"` | 240 |

`config.h` contains **no** ESP-NOW, Wi-Fi channel, peer MAC, Bluetooth, stepper, homing, limit-switch or link-length (`L1_MM` …) definitions. Those live only in the `.ino` files.

Private `static const` values elsewhere in `SRC/`:

* `SRC/servo.c:40`: `static const uint16_t PCA9685_TICK_RESOLUTION = 4096;`
* `SRC/servo.c:43`: `static const uint16_t PWM_PULSE_START_TICK = 0;`
* `SRC/utils.c:26`: `static const float UTILS_PI = 3.14159265358979323846f;`
* `SRC/servo.c:50-51`: `static Adafruit_PWMServoDriver s_pwm_driver = Adafruit_PWMServoDriver(PCA9685_I2C_ADDRESS);`

---

## 2. Modular ESP32 C firmware (`SRC/`) — factual behaviour

### 2.1 `SRC/main.c` — startup and main bridge (legacy modular build)

Startup order is documented at `SRC/main.c:11-18` as: Serial → I2C (Wire) → PCA9685 via `servo_init()` → `arm_control_init()` → communication init → Home → loop; actual code order is `communication_init()` (`:69`), `Wire.begin(I2C_SDA_PIN, I2C_SCL_PIN)` (`:75`), `servo_init()` with fatal halt loop on `false` (`:81-89`), `arm_control_init()` (`:95`), `arm_home()` (`:102`). Header comment lists required libraries `Adafruit PWM Servo Driver Library (Adafruit PCA9685)` and `Wire` (`:29-31`) and board `ESP32 Dev Module`, upload speed `115200 or 921600` (`:33-35`).

Exact loop (`SRC/main.c:122-132`):

```c
void loop(void)
{
    /* Check for a complete incoming UART command (non-blocking) */
    if (communication_available()) {
        CommandId_t received_command = communication_read();
        arm_control_dispatch(received_command);
    }

    /* Short yield delay between UART polls */
    utils_delay_ms(MAIN_LOOP_DELAY_MS);
}
```

`SRC/main.c` contains **no** motion logic, PWM, ESP-NOW, Bluetooth, stepper or I2C probing code; it does not include `kinematics.h`.

### 2.2 `SRC/communication.c` / `.h` — UART protocol grammar

* `CommandId_t` (`SRC/communication.h:45-55`) exact enumerator values: `CMD_ID_HOME = 0`, `CMD_ID_PICK = 1`, `CMD_ID_DROP_RED = 2`, `CMD_ID_DROP_YELLOW = 3`, `CMD_ID_DROP_BLUE = 4`, `CMD_ID_STOP = 5`, `CMD_ID_STATUS = 6`, `CMD_ID_DEMO = 7`, `CMD_ID_UNKNOWN = 8`.
* `communication_init()` (`SRC/communication.c:87-104`): `Serial.begin(UART_BAUD_RATE)`, `utils_delay_ms(500)`, clears `s_rx_buffer`, `s_rx_index`, `s_cmd_ready`, prints four banner lines and `STATUS_MSG_READY`.
* Reception (`SRC/communication.c:218-245`): reads `Serial` bytes; `'\n'` terminates and sets `s_cmd_ready`; `'\r'` is ignored; buffer is `UART_CMD_BUFFER_SIZE` (64) with overflow message `"[comm] WARNING: Command buffer overflow — flushing."`.
* `communication_read()` (`SRC/communication.c:126-198`) trims trailing whitespace, converts to uppercase, echoes `"[comm] Received: \""` + value + `"\""`, then handles special grammars before `comm_parse_command()`:
  * `"PING"` → prints `"PONG"`, returns `CMD_ID_UNKNOWN` (`:142-147`).
  * `"SET,<channel>,<angle>"` and `"SETBLK,<channel>,<angle>"` (prefix test `strncmp(..., "SET,", 4)` / `strncmp(..., "SETBLK,", 7)`) (`:150-171`). If `ch == SERVO_CHANNEL_GRIPPER` then `angle < 45` → `gripper_close()` else `gripper_open()`; otherwise `0 <= ch < SERVO_JOINT_COUNT` → `servo_move_smooth(ch, angle)`. Replies `OK,<ch>,<angle>`. Returns `CMD_ID_UNKNOWN`. **`"SETIMM,"` is not recognised here.**
  * `"PICK,<base>,<shoulder>,<elbow>,<wrist>"` (`:174-184`) with defaults `int b = 90, s = 60, e = 110, w = 70;` and `sscanf(s_rx_buffer + 5, "%d,%d,%d,%d", ...) >= 4`; on success sends `STATUS_MSG_BUSY`, calls `arm_pick_object_at(...)`, sends `STATUS_MSG_DONE`; returns `CMD_ID_UNKNOWN`.
  * Standard exact-match commands via `comm_parse_command()` (`:263-279`): `CMD_HOME`, `CMD_PICK`, `CMD_DROP_RED`, `CMD_DROP_YELLOW`, `CMD_DROP_BLUE`, `CMD_STOP`, `CMD_STATUS`, `CMD_DEMO`; anything else → `CMD_ID_UNKNOWN` → `STATUS_MSG_UNKNOWN_CMD` (`:193-195`).
* `communication_send_status()` (`SRC/communication.c:203-209`) simply `Serial.println(message)`.
* Documented design decisions `:10-14`: static accumulator buffer, non-blocking `communication_available()`, case-insensitive comparison via uppercase, unknown commands rejected with `STATUS:UNKNOWN_CMD`.

### 2.3 `SRC/arm_control.c` / `.h` — states, dispatcher, sequences

Internal state (`SRC/arm_control.c:44-48`): `static bool s_arm_busy = false;`, `static bool s_stop_requested = false;`. `arm_control_init()` resets both to `false` (`:90-95`).

Dispatcher (`SRC/arm_control.c:104-164`) exact mapping:

| `CommandId_t` | Action | Status emitted |
|---|---|---|
| `CMD_ID_HOME` | `arm_home()` | `STATUS:BUSY` then `STATUS:DONE` |
| `CMD_ID_PICK` | `arm_pick_object()` | `STATUS:BUSY` then `STATUS:DONE` |
| `CMD_ID_DROP_RED` | `arm_drop_red()` | `STATUS:BUSY` then `STATUS:DONE` |
| `CMD_ID_DROP_YELLOW` | `arm_drop_yellow()` | `STATUS:BUSY` then `STATUS:DONE` |
| `CMD_ID_DROP_BLUE` | `arm_drop_blue()` | `STATUS:BUSY` then `STATUS:DONE` |
| `CMD_ID_STOP` | `arm_request_stop()` | `STATUS:STOPPED` |
| `CMD_ID_STATUS` | query `s_arm_busy` | `STATUS:BUSY` if busy, else `STATUS:READY` |
| `CMD_ID_DEMO` | `arm_demo_sequence()` | `STATUS:BUSY` then `STATUS:DONE` |
| `CMD_ID_UNKNOWN` | no action (comment: already handled in `communication_read()`) | none |
| `default` | prints `"[arm_control] Unhandled command ID."` | none |

Motion sequences (all use `servo_move_smooth()` / `gripper_*()` only — no direct PWM):

* `arm_home()` (`:173-184`): `servo_set_home()`, `gripper_open()`, `utils_delay_ms(MOTION_SETTLE_DELAY_MS)`.
* `arm_pick_object()` (`:189-228`): open gripper → base `PICK_ANGLE_BASE` → shoulder `PICK_ANGLE_SHOULDER` → elbow `PICK_ANGLE_ELBOW` → wrist `PICK_ANGLE_WRIST` → settle → close gripper → settle → `arm_lift_to_carry_height()`.
* `arm_pick_object_at(b,s,e,w)` (`:233-276`): open gripper → base `b` → hover `hover_shoulder = (shoulder_deg + 14 > 150) ? 150 : (shoulder_deg + 14)`, `hover_elbow = (elbow_deg + 12 > 160) ? 160 : (elbow_deg + 12)` → wrist `w` → lower shoulder/elbow to targets → settle → close → settle → carry height. Reachable only from the UART `PICK,...` grammar, **not** from `arm_control_dispatch()`.
* `arm_drop_red()` / `_yellow()` / `_blue()` (`:281-369`): base `DROP_ZONE_RED_BASE_DEG` / `_YELLOW_` / `_BLUE_`, then `arm_lower_to_drop_pose()`, settle, `gripper_open()`, settle, `arm_home()`.
* `arm_demo_sequence()` (`:374-421`): home → pick pose → gripper close/open → red base + drop pose → yellow base → blue base → home, with `MOTION_SETTLE_DELAY_MS` pauses.
* Helpers: `arm_lift_to_carry_height()` → shoulder/elbow/wrist to `HOME_ANGLE_*` (`:451-456`); `arm_lower_to_drop_pose()` → `DROP_ANGLE_SHOULDER` / `DROP_ANGLE_ELBOW` / `DROP_ANGLE_WRIST` (`:461-466`).
* `arm_check_stop_requested()` (`:471-481`): if `s_stop_requested`, prints `"[arm_control] Stop flag detected — aborting sequence."`, clears flag, clears `s_arm_busy`, calls `arm_home()`, returns `true`.
* `arm_request_stop()` (`:438-442`) only sets the flag; `arm_control.h:152-153` documents "Full preemption is not implemented — motion will halt at the next safe checkpoint."

### 2.4 `SRC/servo.c` / `.h` — PCA9685 mapping

* `servo_init()` (`:87-106`): `s_pwm_driver.begin()`, `utils_delay_ms(PCA9685_INIT_DELAY_MS)`, `s_pwm_driver.setPWMFreq(PWM_FREQUENCY_HZ)`, prints `"[servo] PCA9685 initialised at "` and address in HEX, sets all 16 cached channels to `HOME_ANGLE_BASE`, returns `true` unconditionally (comment: "Adafruit library does not return an error code"). Header `servo.h:55-56` promises `false` if device not found — contradiction (see §8).
* `servo_write_angle()` (`:115-130`): clamps `[0,180]` via `utils_clamp_int`, converts to ticks, `setPWM(channel, 0, ticks)`, updates cache.
* `servo_read_angle()` (`:135-141`): returns cache only, `0` for `channel >= 16`.
* `servo_move_smooth()` (`:150-162`) and `servo_move_pose_smooth()` (`:167-192`): `for (uint8_t step = 0; step <= SMOOTH_MOTION_STEPS; step++)`, `t = step / SMOOTH_MOTION_STEPS`, `utils_lerp_int`, `utils_delay_ms(SMOOTH_MOTION_STEP_DELAY_MS)`.
* `servo_set_home()` (`:201-221`): channels 0→4 written `HOME_ANGLE_BASE/SHOULDER/ELBOW/WRIST/GRIPPER` with `HOME_SEQUENCE_DELAY_MS` (200 ms) between each.
* Tick conversion (`:230-248`): `period_us = 1000000.0f / PWM_FREQUENCY_HZ` (20000 µs at 50 Hz); pulse mapped 0..180 → 500..2500 µs; `ticks_f = (pulse_us / period_us) * PCA9685_TICK_RESOLUTION`; clamped `[0, 4095]`.
* `ServoPose_t` (`SRC/servo.h:40-42`): `uint8_t angles[16]`, "Array indices correspond to PCA9685 channel numbers."

### 2.5 `SRC/gripper.c` / `.h`

* `gripper_open()` (`:35-41`): `servo_move_smooth(SERVO_CHANNEL_GRIPPER, GRIPPER_ANGLE_OPEN)` (60) + `utils_delay_ms(400)`.
* `gripper_close()` (`:46-52`): `servo_move_smooth(..., GRIPPER_ANGLE_CLOSED)` (120) + 400 ms.
* `gripper_is_closed()` (`:57-60`): cached angle `== GRIPPER_ANGLE_CLOSED`.

### 2.6 `SRC/kinematics.c` / `.h` — FK link lengths and conventions

**No numeric link lengths are present anywhere in the source.** `config.h` has no `L1_MM`/`L2_MM`/`L3_MM`/`L4_MM`; these names appear only as future-work comments in `SRC/kinematics.c:31` ("config.h link length constants (L1_MM, L2_MM, L3_MM, L4_MM)") and `:18` ("Define link lengths (L1, L2, L3, L4) in config.h"). The module is explicitly a stub:

* `SRC/kinematics.c:5-6`: `"PLACEHOLDER IMPLEMENTATION — see kinematics.h for full future-work notes."`
* `kinematics_forward()` (`:48-66`): null check, then `result->x_mm = 0.0f; result->y_mm = 0.0f; result->z_mm = 200.0f; /* Approximate home-position height in mm */`; returns `true`.
* `kinematics_inverse()` (`:75-95`): null check, then `base_deg=HOME_ANGLE_BASE`, `shoulder_deg=HOME_ANGLE_SHOULDER`, `elbow_deg=HOME_ANGLE_ELBOW`, `wrist_deg=HOME_ANGLE_WRIST`, `gripper_deg=HOME_ANGLE_GRIPPER` (90, 90, 90, 90, 60); returns `true`.
* Coordinate convention (`SRC/kinematics.h:41-45`): `x_mm` "horizontal, perpendicular to base"; `y_mm` "horizontal, along base rotation axis"; `z_mm` "vertical / height". Units: millimetres.
* Documented future method (`SRC/kinematics.c:16-27`): DH transforms `T = T01 * T12 * T23 * T34 * T45`; IK `theta0 = atan2(y, x)`, law of cosines for shoulder/elbow, elbow-up/down, clamp to joint limits. `SRC/kinematics.h:17-21`: DH FK, FABRIK or closed-form geometric IK, workspace boundary checking, link-length integration.
* Module is described as **5-DOF** (`SRC/kinematics.c:3`, `SRC/kinematics.h:6`), and is not included by any other firmware file.

### 2.7 `SRC/utils.c` / `.h`

`utils_clamp_int` (`:35-40`), `utils_clamp_float` (`:45-50`), `utils_lerp_int` (`:59-63`, clamps `t` to `[0,1]`), `utils_lerp_float` (`:68-72`), `utils_deg_to_rad` (`:81-84`, `degrees * (UTILS_PI / 180.0f)`), `utils_rad_to_deg` (`:89-92`), `utils_map_float` (`:101-110`, returns `out_min` for degenerate input range, **not clamped** per `utils.h:101`), `utils_delay_ms` (`:119-122`, wraps `delay(ms)`), `utils_trim_trailing` (`:131-151`, strips space, tab, `\r`, `\n`).

---

## 3. Main bridge — `MAIN/robotic_arm_esp32.ino` v2.0.0

Header verbatim (`MAIN/:1-9`): "Robotic Arm Main ESP32 Controller Firmware / Hardware: ESP32 DevKit V1 / - Bluetooth Serial (SPP) for Web Dashboard / - ESP-NOW for physical C3 Remote (joysticks) / - I2C (Wire.begin(22, 21): SDA=22, SCL=21) -> PCA9685 -> Servos (Elbow ch2, Wrist ch3, Gripper ch4) / - UART2 (GPIO 16 RX2, GPIO 17 TX2) -> Stepper ESP32 (Base & Shoulder NEMA17) / Version: 2.0.0 (Unified Bridge Architecture per PRD)".

### 3.1 All `#define`s (with exact values)

| Symbol | Exact value | Line |
|---|---|---|
| `ENABLE_BLUETOOTH` | `true` | 19 |
| `BT_DEVICE_NAME` | `"ESP32_RoboticArm"` | 41 |
| `REMOTE_PROTOCOL_VERSION` | `1` | 55 |
| `WIFI_CHANNEL` | `1` // `Matches ESP32-C3 Remote` | 56 |
| `REMOTE_TIMEOUT_MS` | `3000` | 57 |
| `REMOTE_MAX_DEG_PER_TICK` | `0.7f` | 58 |
| `PIN_STEPPER_RX2` | `16` | 98 |
| `PIN_STEPPER_TX2` | `17` | 99 |
| `STEPPER_BAUD` | `115200` | 100 |
| `PWM_FREQUENCY` | `50` | 123 |
| `SERVO_COUNT` | `5` | 124 |
| `MOVE_STEP_DEG` | `1` | 126 |
| `MOVE_DELAY_MS` | `20` | 127 |
| `CONFIG_BT_ENABLED` / `CONFIG_BLUEDROID_ENABLED` | compile guard: `#error Bluetooth is not enabled! Please ensure Bluetooth is enabled in ESP32 board config` | 23-25 |
| `ESP_ARDUINO_VERSION_MAJOR` | `>= 3` selects `esp_now_recv_info_t` callback signature | 685 |

`NullBT` fallback struct exists for `ENABLE_BLUETOOTH false` (`MAIN/:28-38`) with `begin(const char*)`, `available()`, `read()`, `print`, `println`.

### 3.2 System modes and bridge states (verbatim names)

`enum SystemMode` (`MAIN/:78-83`): `MODE_MANUAL = 0`, `MODE_AUTONOMOUS = 1`, `MODE_REMOTE = 2`; `SystemMode currentMode = MODE_MANUAL;` (`:83`). Reply strings at `:503-509`: `"MANUAL"`, `"AUTONOMOUS"`, `"REMOTE"`.

`enum BridgeStepperState` (`MAIN/:102-110`), exact order: `STEPPER_OFFLINE`, `STEPPER_UNHOMED`, `STEPPER_HOMING`, `STEPPER_READY`, `STEPPER_MOVING`, `STEPPER_STOPPED`, `STEPPER_FAULT`; initial `stepperState = STEPPER_OFFLINE` (`:112`). `getStepperStateStr()` (`:194-205`) maps to `"OFFLINE"`, `"UNHOMED"`, `"HOMING"`, `"READY"`, `"MOVING"`, `"STOPPED"`, `"FAULT"`, default `"UNKNOWN"`. `isStepperReady()` (`:190-192`) is true for `STEPPER_READY || STEPPER_MOVING`.

Bridge state transitions in `linkService()` (`MAIN/:328-431`):

* Any non-empty line while `STEPPER_OFFLINE` → `STEPPER_UNHOMED` + `"STP,EVT,ONLINE"` (`:343-346`).
* `"EVT,BOOT"` → `STEPPER_UNHOMED`, emits `"STP,EVT,BOOT"` and `"STP,EVT,ONLINE"` (`:369-372`).
* `"ST,<STATE>,<baseAngle>,<shoulderAngle>"` → maps `UNHOMED`/`HOMING`/`READY`/`MOVING`/`STOPPED`/`FAULT` to bridge states; updates cached angles and `servos[0..1].currentAngle`; forwards as `"STP," + line` (`:349-368`).
* `"EVT,HOMING,"` → `STEPPER_HOMING` (`:398-400`).
* `"EVT,HOMED,"` → `STEPPER_READY`, parses two angles (`:373-384`).
* `"EVT,ARRIVED,"` → `stepperArrived = true`, `STEPPER_READY`, parses two angles (`:385-397`).
* `"EVT,FAULT,"` → `STEPPER_FAULT`, `stepperFaultCode = line.substring(10)` (`:401-404`).
* `"PONG"` → heartbeat only, no forward (`:405-406`); all other lines forwarded with `"STP,"` prefix (`:407-409`).
* Ping every 1000 ms: `Serial2.println("PING")` (`:421-424`).
* Link-loss watchdog: if `stepperState != STEPPER_OFFLINE && (now - lastStepperRxMs > 3000)` → `STEPPER_OFFLINE` + `"STP,EVT,OFFLINE"` (`:426-430`). `lastStepperRxMs` is refreshed for every non-empty line (`:340`).

### 3.3 Servo channel mapping and limits (exact table, `MAIN/:140-149`)

`ServoConfig` fields: `channel`, `minAngle`, `maxAngle`, `homeAngle`, `minPulse`, `maxPulse`, `currentAngle`, `name` (`:129-138`). Table verbatim:

```
ServoConfig servos[SERVO_COUNT] = {
  // ch  minA  maxA  home  minPulse  maxPulse  current  name
  // Base & Shoulder are routed to Stepper ESP via UART2
  {  0,  -180,  180,   90,    500,     2500,     90,    "BASE"     },
  {  1,  -180,  180,   90,    500,     2500,     90,    "SHOULDER" },
  // Elbow, Wrist, Gripper driven directly by PCA9685
  {  2,    10,  160,  155,    500,     2500,    155,    "ELBOW"    },
  {  3,    10,  170,  165,    500,     2500,    165,    "WRIST"    },
  {  4,    20,  100,   58,    600,     2400,     58,    "GRIPPER"  },
};
```

`volatile int targetServoAngle[SERVO_COUNT] = {90, 90, 155, 165, 58};` (`:151`); `cachedBaseAngle = 90.0f`, `cachedShoulderAngle = 90.0f` (`:113-114`).

Routing rules:

* `setServoAngle(int idx, int angle)` returns immediately for `idx < 2`: comment `"// Never drive channels 0 or 1 on PCA9685"` (`:182-187`). `angleToPulse()` uses Arduino `map(angle, min, max, minPulse, maxPulse)` and `ticksPerUs = (PWM_FREQUENCY * 4096.0f) / 1000000.0f` (`:175-180`).
* `setJointAngle()` (`:207-268`): rejects `ERROR,INVALID_CHANNEL`; for idx 0/1 rejects `ERROR,STEPPER_OFFLINE`, `ERROR,STEPPER_NOT_HOMED`, `ERROR,STEPPER_BUSY`, `ERROR,STOP_ACTIVE`, `ERROR,STEPPER_FAULT`, `ERROR,ANGLE_LIMIT`; sends `"B,%.2f\n"` on UART2 for base (`:244-248`) or `"S,%.2f\n"` for shoulder (`:249-254`). For channels 2/3/4 checks limits, sets `targetServoAngle[idx]` and calls `setServoAngle()`.
* `moveJointSmooth()` (`:271-285`): for stepper axes delegates directly to `setJointAngle()` ("Stepper ESP's AccelStepper handles acceleration ramp internally!"); for servos only updates target. `moveJointSmoothBlocking()` (`:288-322`): stepper waits up to `10000` ms for `stepperArrived` with 20 ms `safeDelay()`; servos step `MOVE_STEP_DEG` (1°) every `MOVE_DELAY_MS` (20 ms).
* `safeDelay(ms)` (`:159-165`) calls `linkService()` every 2 ms while waiting.

### 3.4 Bluetooth SPP and host command grammar (`MAIN/:433-664`)

Bluetooth SPP setup: `SerialBT.begin(BT_DEVICE_NAME)` (`:714`), `Serial.print("INFO,BLUETOOTH_NAME,")` then name (`:715-716`). `setup()` also: `Serial.begin(115200)` + `delay(500)` (`:699-700`), `Serial2.begin(STEPPER_BAUD, SERIAL_8N1, PIN_STEPPER_RX2, PIN_STEPPER_TX2)` (`:707`), `stepperState = STEPPER_OFFLINE` (`:708`), Wi-Fi/ESP-NOW (`:719-736`), I2C probing (`:738-773`), `pwm.begin()`, `pwm.setOscillatorFrequency(25000000)`, `pwm.setPWMFreq(PWM_FREQUENCY)` (`:775-778`).

Dual-output helper `sendToHosts()` (`:44-52`) prints to **both** `SerialBT` and `Serial`. Loop readers: `inputBufferBt` from `SerialBT` (`:831-841`) and `inputBufferUsb` from `Serial` (`:844-854`), both terminate on `'\n'` or `'\r'` and call the same `handleCommand()`.

`handleCommand()` (`MAIN/:434-664`) exact accepted grammar and replies:

| Input (trimmed) | Behaviour / reply |
|---|---|
| `PING` | `PONG` (`:438-441`) |
| `STATUS` | `STATUS,<rounded cachedBase>,<rounded cachedShoulder>,<cur2>,<cur3>,<cur4>` (`:445-453`) |
| `STP,<sub>` | forwards `<sub>` via `Serial2.println()` (`:456-463`) |
| `HOME` | if `stopped` → `ERROR,STOP_ACTIVE`; if `isStepperReady()` blocking-home ch0/1 else `WARN,STEPPERS_NOT_HOMED_SKIPPED`; then blocking-home ch2..4; `OK,HOME` (`:466-484`) |
| `STOP` | `stopped=true`, `stopRequested=true`, freeze ch2..4 targets; `OK,STOP` (`:486-494`) |
| `RESUME` | clears `stopped`, `Serial2.println("CLEAR")`, `OK,RESUME` (`:496-501`) |
| `MODE` / `MODE,GET` | `MODE,MANUAL` / `MODE,AUTONOMOUS` / `MODE,REMOTE` (`:503-510`) |
| `MODE,MANUAL` / `MODE,AUTONOMOUS` / `MODE,REMOTE` | set mode; remote mode seeds `remoteTargets[]` from cached/current angles; `OK,MODE,<...>` (`:512-533`) |
| `SET,<ch>,<angle>`, `SETIMM,<ch>,<angle>`, `SETBLK,<ch>,<angle>` | `stopped` → `ERROR,STOP_ACTIVE`; bad commas → `ERROR,INVALID_COMMAND`; out of range → `ERROR,INVALID_CHANNEL`; `SETIMM` → `setJointAngle()`, `SETBLK` → `moveJointSmoothBlocking()`, `SET` → `moveJointSmooth()`; reply `OK,<channel>,<rounded angle>` (`:544-580`) |
| `PICK` / `PICK,<base>,<shoulder>,<elbow>,<wrist>` | default `90,60,110,70`; gripper 85 open / 25 close; hover clamps 150/160; ends ch1=90, ch2=150, ch3=165; `OK,PICK` + `STATUS:DONE` (`:582-637`) |
| `DROP_RED` / `DROP_YELLOW` / `DROP_BLUE` | `dropBase = (cmd == "DROP_RED") ? 45 : ((cmd == "DROP_YELLOW") ? 135 : 15)`; gripper 85; `OK,<cmd>` + `STATUS:DONE` (`:639-661`) |
| anything else | `ERROR,INVALID_COMMAND` (`:663`) |

Remote-mode lockout (`MAIN/:535-542`): in `MODE_REMOTE`, commands starting `SET,`, `SETIMM,`, `SETBLK,`, `PICK`, `DROP_` or exactly `HOME` are answered `ERROR,REMOTE_ACTIVE` — **but this check appears after the `HOME` handler at `:466`, so `HOME` is executed before the lockout is reached** (see §8).

Stepper error strings emitted by `setJointAngle()` (`:209-238`): `ERROR,INVALID_CHANNEL`, `ERROR,STEPPER_OFFLINE`, `ERROR,STEPPER_NOT_HOMED`, `ERROR,STEPPER_BUSY`, `ERROR,STOP_ACTIVE`, `ERROR,STEPPER_FAULT`, `ERROR,ANGLE_LIMIT`.

### 3.5 ESP-NOW / radio details (Main)

* `RemotePacket` (`MAIN/:60-75`, `#pragma pack(push, 1)`): `uint8_t version; uint8_t msgType; uint32_t seq; uint8_t remoteEnabled; int16_t axisBase, axisShoulder, axisElbow, axisWrist; uint8_t btnGripperOpen, btnGripperClose, btnHome, btnStop;` — 19 packed bytes.
* `lockChannel()` (`:168-172`): `esp_wifi_set_promiscuous(true); esp_wifi_set_channel(WIFI_CHANNEL, WIFI_SECOND_CHAN_NONE); esp_wifi_set_promiscuous(false);`.
* Setup (`:719-736`): `WiFi.mode(WIFI_STA)`, `delay(100)`, `lockChannel()`, reads its own STA MAC with `esp_wifi_get_mac(WIFI_IF_STA, staMac)`, prints `">>> MAIN ESP32 MAC ADDRESS: "` + formatted MAC, `esp_now_init() == ESP_OK` → registers `esp_now_register_recv_cb(onDataRecv)` and prints `INFO,ESPNOW_INIT_DONE`, else `ERROR,ESPNOW_INIT_FAILED`. **No peer is added on the Main side** and no peer MAC is configured there.
* Callback signature is version-gated (`:685-695`): Arduino core ≥3 → `onDataRecv(const esp_now_recv_info_t *info, const uint8_t *incomingData, int len)`, else `onDataRecv(const uint8_t *mac, ...)`. `storeRemotePacket()` (`:667-683`) drops packets whose `len != sizeof(RemotePacket)` or `version != REMOTE_PROTOCOL_VERSION`; `btnStop` sets `stopped`/`stopRequested`; copies packet under `portENTER_CRITICAL(&packetMux)`, sets `newPacketAvailable`, `lastHeartbeatMs = millis()`, increments `rxCount`.
* Loop (`:856-869`): link loss after `REMOTE_TIMEOUT_MS` (3000) → `remoteConnected=false` + `INFO,REMOTE_LINK,DISCONNECTED`; every 1000 ms `esp_wifi_get_channel(&ch,&sc)` and re-`lockChannel()` if `ch != WIFI_CHANNEL`.
* Remote motion (`:871-959`): `INFO,REMOTE_LINK,CONNECTED` on first packet; `pkt.btnStop` stops and freezes ch2..4, `OK,STOP`; `btnHome` with `stopped` and no `btnStop`, not `MODE_AUTONOMOUS`, `remoteEnabled` → clears stop, `Serial2.println("CLEAR")`, `OK,RESUME`; `btnGripperOpen` → `setJointAngle(4,85)` and `remoteTargets[4]=85`; `btnGripperClose` → 25; `btnHome` → home ch0..4 if stepper ready (steppers silently skipped if not), `OK,HOME`. Zero axis re-syncs `remoteTargets[]` to cached actual angles (`:904-907`).
* Joystick rate limits (`:931-958`): `axes[4] = { pkt.axisBase, pkt.axisShoulder, pkt.axisElbow, pkt.axisWrist }`; `float delta = (axes[i] / 100.0f) * REMOTE_MAX_DEG_PER_TICK;` → max ±0.7° per packet; `remoteTargets[i] = constrain(..., servos[i].minAngle, servos[i].maxAngle)`. Stepper axes 0/1 require `fabs(remoteTargets[i] - cachedAngle) >= 0.5f`, `nowMs - lastRemoteStepperSendMs[i] >= 40` ms, and `isStepperReady()` before sending; servo axes send rounded target if changed.

### 3.6 I2C probing at boot (Main) — exact sequence

`MAIN/:738-773`:

```
  bool pcaFound = false;
  int sdaPin = 22, sclPin = 21;

  // Try SDA=22, SCL=21 first
  Wire.begin(22, 21);
  delay(10);
  Wire.beginTransmission(0x40);
  ...
    // Try SDA=21, SCL=22 (Standard ESP32 I2C pins)
    Wire.begin(21, 22);
```

Full exact behaviour: attempt 1 `Wire.begin(22, 21)` → SDA=22, SCL=21, wait 10 ms, `Wire.beginTransmission(0x40)`; if `endTransmission() == 0` → `pcaFound = true; sdaPin = 22; sclPin = 21;`. Else attempt 2 `Wire.begin(21, 22)` → SDA=21, SCL=22, wait 10 ms, probe 0x40; on success `pcaFound = true; sdaPin = 21; sclPin = 22;`. Success prints `INFO,PCA9685_FOUND_ON_SDA_%d_SCL_%d` and `INFO,PCA9685_FOUND,SDA=<sda>,SCL=<scl>`. Failure prints `WARN,PCA9685_NOT_RESPONDING_AT_0x40` / `WARN,PCA9685_NOT_FOUND` and scans `addr = 1; addr < 127; addr++` printing `INFO,I2C_DEVICE_AT_0x%02X`. Regardless of `pcaFound`, `pwm.begin()` is still executed (`:775`).

---

## 4. Stepper controller v2.2.0 — `STEP/stepper_controller_esp32.ino`

Header (`STEP/:1-33`) verbatim key facts: `Hardware: ESP32 + 2x DRV8825 (1/16 microstepping) + 2x NEMA17 + 1x Shared Limit Switch`; pin mapping `BASE: STEP = 21, DIR = 18`, `SHOULDER: STEP = 26, DIR = 27`, `EN: 23 (shared, active LOW: LOW = enabled, HIGH = disabled)`, `LIMIT SWITCH: 25 (INPUT_PULLUP, pressed = LOW, released = HIGH) - SHARED for both joints`, `UART2: RX2 = 16 (from Main ESP TX2 17), TX2 = 17 (to Main ESP RX2 16)`; `Serial (USB): 115200 baud, 8N1`, `Serial2 (UART): 115200 baud, 8N1 (GPIO16/17 to Main ESP)`.

### 4.1 All `#define`s and configuration constants

| Symbol | Exact value | Kind / line |
|---|---|---|
| `PIN_BASE_STEP` | `21` | `#define` :39 |
| `PIN_BASE_DIR` | `18` | `#define` :40 |
| `PIN_SHOULDER_STEP` | `26` | `#define` :41 |
| `PIN_SHOULDER_DIR` | `27` | `#define` :42 |
| `PIN_ENABLE` | `23` | `#define` :43 |
| `PIN_LIMIT_SWITCH` | `25` // `Single shared limit switch for both Base & Shoulder` | `#define` :44 |
| `STEPS_PER_REV` | `3200.0f` // `200 full steps * 16 microsteps` | `#define` :51 |
| `BASE_MIN_ANGLE` | `-180.0f` | `const float` :54 |
| `BASE_MAX_ANGLE` | `270.0f` | `const float` :55 |
| `BASE_HOME_ANGLE` | `90.0f` | `const float` :56 |
| `BASE_GEAR_RATIO` | `1.0f` | `const float` :57 |
| `BASE_SIGN` | `1` | `const int` :58 |
| `BASE_ACCEL` | `500.0f` // `400-600 steps/s^2 for direct mount` | `const float` :59 |
| `SHOULDER_MIN_ANGLE` | `-180.0f` | `const float` :62 |
| `SHOULDER_MAX_ANGLE` | `270.0f` | `const float` :63 |
| `SHOULDER_HOME_ANGLE` | `90.0f` | `const float` :64 |
| `SHOULDER_GEAR_RATIO` | `1.0f` | `const float` :65 |
| `SHOULDER_SIGN` | `1` | `const int` :66 |
| `SHOULDER_ACCEL` | `1200.0f` // `steps/s^2` | `const float` :67 |
| `DEFAULT_MAX_SPEED` | `800.0f` // `steps/sec` | `const float` :70 |
| `MIN_SPEED_CLAMP` | `100.0f` | `const float` :71 |
| `MAX_SPEED_CLAMP` | `3000.0f` | `const float` :72 |
| `HOMING_STEP_DELAY_US` | `3000` // `3000 us step delay` | `const unsigned long` :75 |
| `HOMING_PULSE_US` | `5` // `5 us pulse width` | `const unsigned int` :76 |
| `HOMING_MAX_STEPS_CW` | `3200` // `Timeout while searching for the switch` | `const long` :77 |
| `HOMING_MAX_STEPS_CCW` | `2000` // `Timeout while backing off the switch` | `const long` :78 |
| `WATCHDOG_TIMEOUT_MS` | `3000` | `const unsigned long` :81 |
| `TELEMETRY_MOVING_MS` | `100` | `const unsigned long` :82 |
| `TELEMETRY_IDLE_MS` | `1000` | `const unsigned long` :83 |
| `DEBOUNCE_DELAY_MS` (C3) | `45` | `const unsigned long`, C3 :106 |

`isLimitSwitchPressed()` (`:46-48`) is `digitalRead(PIN_LIMIT_SWITCH) == LOW`. `enableDrivers(bool enable)` (`:153-156`) writes `enable ? LOW : HIGH` to pin 23. Conversion helpers (`:126-150`): `getBaseStepsPerDeg() = STEPS_PER_REV * BASE_GEAR_RATIO / 360.0f` (8.888… steps/°), same for shoulder; `angleToSteps(angle, home, spd, sign) = round((angle - home) * spd * sign)`; `stepsToAngle(steps, home, spd, sign) = steps / (spd*sign) + home`.

### 4.2 State machine (verbatim names)

`enum StepperState` (`STEP/:86-93`): `STATE_UNHOMED`, `STATE_HOMING`, `STATE_READY`, `STATE_MOVING`, `STATE_STOPPED`, `STATE_FAULT`; initial `currentState = STATE_UNHOMED` (`:95`). `getStateString(int st)` (`:169-179`) returns exactly `"UNHOMED"`, `"HOMING"`, `"READY"`, `"MOVING"`, `"STOPPED"`, `"FAULT"`, default `"UNKNOWN"`.

Transitions:

| Trigger | Transition | Emitted |
|---|---|---|
| `setup()` | → `STATE_UNHOMED` | `"EVT,BOOT"`, `"INFO,READY_TO_HOME"` (`:521-525`) |
| `HOME` / `HOME,CW` / `HOME,CCW` | → `STATE_HOMING` via `runHomingSequence(searchCW)`; failure timeout → `STATE_FAULT`, STOP during homing → `STATE_UNHOMED`, success → `STATE_READY` | `"OK"` then homing events (`:382-391`) |
| `M,` / `B,` / `S,` / `STEPS,` | → `STATE_MOVING` if `distanceToGo() != 0`, else `STATE_READY` | `"OK"` (`:410-492`) |
| `STOP` (any state) | `haltSteppers()`, → `STATE_STOPPED`, `enableDrivers(true)` | `"OK"` (`:361-368`) |
| `CLEAR` only from `STATE_STOPPED` | → `STATE_READY` (position kept); other states → `ERR,BAD_CMD` | `"OK"` (`:370-379`) |
| Arrival while `STATE_MOVING` | → `STATE_READY` | `"EVT,ARRIVED,<base>,<shoulder>"` (`:538-543`) |
| Watchdog `millis()-lastRxTimeMs > WATCHDOG_TIMEOUT_MS` while `STATE_MOVING` | `haltSteppers()`, → `STATE_FAULT`, `currentFaultCode = "LINK_LOST"` | `"EVT,FAULT,LINK_LOST"` (`:545-551`) |

### 4.3 Homing — shared switch, both motors together (authoritative)

`stepBothMotors(bool dirBaseCW, bool dirShoulderCW)` (`:189-200`) writes **both** DIR pins, then **both** STEP pins HIGH for `HOMING_PULSE_US` µs and LOW for `HOMING_STEP_DELAY_US - HOMING_PULSE_US` µs.

`runHomingSequence(bool searchCW)` (`:261-337`) phases, verbatim facts:

1. `currentState = STATE_HOMING; enableDrivers(true);` (`:262-263`); `bool alreadyPressed = isLimitSwitchPressed();` (`:265`).
2. Phase 1, skipped if already pressed: emit `searchCW ? "EVT,HOMING,CW" : "EVT,HOMING,CCW"`; loop `while (!isLimitSwitchPressed())`, each iteration `checkStopDuringHoming()` (STOP → `STATE_UNHOMED` + `"OK,STOP"` + `false`), then `stepBothMotors(searchCW, searchCW)`; timeout `stepsTakenCW >= HOMING_MAX_STEPS_CW` (3200) → `STATE_FAULT`, fault code `searchCW ? "HOME_TIMEOUT_CW" : "HOME_TIMEOUT_CCW"`, emit `"EVT,FAULT,<code>"` (`:267-289`).
3. Phase 2: emit `"EVT,HOMING,PAUSE"`; wait `while (millis() - pauseStart < 3000)` with `checkStopDuringHoming()` each 10 ms `delay(10)` (`:291-301`).
4. Phase 3: `bool backOffCW = !searchCW;` emit `"EVT,HOMING,BACKOFF_CW"` or `"EVT,HOMING,BACKOFF_CCW"`; loop `while (isLimitSwitchPressed())`, `stepBothMotors(backOffCW, backOffCW)`; timeout `stepsTakenCCW >= HOMING_MAX_STEPS_CCW` (2000) → `STATE_FAULT` with `backOffCW ? "HOME_TIMEOUT_CW" : "HOME_TIMEOUT_CCW"` (`:303-324`).
5. Completion: `baseStepper.setCurrentPosition(0); shoulderStepper.setCurrentPosition(0);` (`:326-328`); `currentState = STATE_READY; currentFaultCode = ""; lastRxTimeMs = millis();` (`:330-332`); emit `"EVT,HOMED,90.00,90.00"` built from `BASE_HOME_ANGLE`/`SHOULDER_HOME_ANGLE` with `String(..., 2)` (`:334-335`); return `true`.

During homing, `handleHomingLine()` (`:202-222`) trims+uppercases, refreshes `lastRxTimeMs`, acts on `STOP` (returns `true`), answers `PING`→`PONG` and `STATUS`→`sendStatus()`, everything else → `"ERR,BUSY_HOMING"`. `checkStopDuringHoming()` (`:248-253`) services both `Serial` (`rxBufUsb`, 64) and `Serial2` (`rxBufUart2`, 64).

### 4.4 Command grammar and wire protocol (exact)

Documented at `STEP/:17-25`: `HOME | HOME,CW | HOME,CCW`, `M,<base>,<shoulder>`, `B,<angle> | S,<angle>`, `STOP`, `CLEAR`, `STATUS | PING`, `SPEED,<stepsPerSec>`, `STEPS,<baseSteps>,<shSteps>` — "one per line, case-insensitive".

`handleCommand()` (`:340-495`) behaviour: `PING`→`PONG`; `STATUS`→`ST,<STATE>,<base>,<shoulder>`; `STOP`→halt+`"OK"`; `CLEAR`→`"OK"`/`"ERR,BAD_CMD"`; `HOME*`→`"OK"` then homing; `SPEED,<v>` allowed only in `READY`/`UNHOMED`, clamps 100..3000 else `"ERR,BAD_ARG"`, sets both `setMaxSpeed`, `"OK"`; motion commands reject with `"ERR,NOT_HOMED"`, `"ERR,STOPPED"`, `"ERR,BUSY_HOMING"`, `"ERR,FAULT"`; validate `-180..270` on both axes else `"ERR,BAD_ARG"`; `moveTo()` computed steps, state, `"OK"`; `STEPS,` debug bypasses angle limits; unknown → `"ERR,BAD_CMD"`.

`sendStatus()` (`:182-187`) uses `String st = "ST," + String(getStateString(currentState)) + "," + String(getCurrentBaseAngle(), 2) + "," + String(getCurrentShoulderAngle(), 2);` and `emitLine(st)`. `emitLine()` (`:116-124`) prints to **both** `Serial` and `Serial2`. Telemetry interval is `TELEMETRY_MOVING_MS` (100) when `STATE_MOVING`, else `TELEMETRY_IDLE_MS` (1000) (`:555-562`).

---

## 5. ESP32-C3 remote — `C3/ESP32_C3_Remote.ino`

Header (`:1-8`): "ESP32-C3 Mini — Robotic Arm Physical Remote Controller / Hardware: ESP32-C3 Mini + 2x Analog Joysticks / Communication: ESP-NOW Open Broadcast (FF:FF:FF:FF:FF:FF) / Target: Main ESP32 DevKit V1 (running robotic_arm_esp32.ino)".

### 5.1 All `#define`s and exact constants

| Symbol | Exact value | Line |
|---|---|---|
| `WIFI_CHANNEL` | `1` | 23 |
| `PIN_JOY1_X` | `0` // `ADC1_CH0 — Base` | 26 |
| `PIN_JOY1_Y` | `1` // `ADC1_CH1 — Shoulder` | 27 |
| `PIN_JOY2_X` | `2` // `ADC1_CH2 — Wrist` | 28 |
| `PIN_JOY2_Y` | `3` // `ADC1_CH3 — Elbow` | 29 |
| `PIN_BTN_OPEN` | `21` // `Gripper Open (Active LOW)` | 31 |
| `PIN_BTN_CLOSE` | `20` // `Gripper Close (Active LOW)` | 32 |
| `PIN_BTN_HOME` | `10` // `Home (Active LOW)` | 33 |
| `PIN_BTN_STOP` | `9` // `Emergency Stop (Active LOW)` | 34 |
| `PIN_BTN_MODE` | `4` // `Mode Toggle (Active LOW)` | 35 |
| `ENABLE_PHYSICAL_BUTTONS` | `false` | 39 |
| `JOY_DEADZONE` | `120` | 47 |
| `INVERT_JOY1_X` | `false` // Base | 49 |
| `INVERT_JOY1_Y` | `false` // Shoulder | 50 |
| `INVERT_JOY2_X` | `false` // Wrist | 51 |
| `INVERT_JOY2_Y` | `false` // Elbow | 52 |
| `SEND_INTERVAL_MS` | `40` // `25 Hz update rate (controlled, smooth)` | 55 |
| `HEARTBEAT_INTERVAL_MS` | `400` // `Periodic heartbeat rate when idle` | 56 |
| `REMOTE_PROTOCOL_VERSION` | `1` | 62 |

Non-macro constants: `uint8_t BROADCAST_MAC[6] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};` (`:20`); `int joy1_center_x = 2224; joy1_center_y = 2270; joy2_center_x = 2715; joy2_center_y = 2216;` (`:42-45`); `const unsigned long DEBOUNCE_DELAY_MS = 45;` (`:106`); `bool remoteEnabled = true;` (`:87`); `uint32_t packetSequence = 0;` (`:88`). `enum RemoteMsgType : uint8_t { MSG_HEARTBEAT = 0, MSG_CONTROL = 1 };` (`:64`).

`RemotePacket` (`:66-81`, `#pragma pack(push, 1)`) has the identical field order/types as Main's struct; axes are documented as "Normalized deflection: -100 to +100" and buttons as "1 = press event".

### 5.2 Radio setup and peer

`WiFi.mode(WIFI_STA)` (`:212`); channel set with the same promiscuous trick (`:214-216`): `esp_wifi_set_promiscuous(true); esp_wifi_set_channel(WIFI_CHANNEL, WIFI_SECOND_CHAN_NONE); esp_wifi_set_promiscuous(false);`. `esp_now_init()` failure prints `"ERROR: ESP-NOW Init Failed!"` and returns (`:218-221`). Peer (`:224-233`): `memset(&peerInfo, 0, sizeof(peerInfo)); memcpy(peerInfo.peer_addr, BROADCAST_MAC, 6); peerInfo.channel = WIFI_CHANNEL; peerInfo.encrypt = false;` then `esp_now_add_peer(&peerInfo)`, success prints `"INFO: Open Broadcast Peer Added (FF:FF:FF:FF:FF:FF)"`. `sendPacket()` (`:164-168`) uses `esp_now_send(BROADCAST_MAC, (const uint8_t *)&packet, sizeof(RemotePacket))`.

### 5.3 Joystick processing and timing

`analogReadResolution(12)` (`:182`); boot calibration averages 20 samples with 15 ms gaps and overwrites each center only if `sum/20 > 200` (`:192-210`). `processJoystickAxis()` (`:132-162`): `diff = rawValue - center`; `abs(diff) <= JOY_DEADZONE` → 0; positive divisor `4095 - center - JOY_DEADZONE`, negative divisor `center - JOY_DEADZONE`; clamp to `[-100, 100]`; optional sign inversion. Loop mapping (`:282-289`): J1X→base, J1Y→shoulder, J2X→wrist, J2Y→elbow.

Send scheduling (`:296-306`): with motion or button event, send when `timeSinceLastSend >= SEND_INTERVAL_MS` (40 ms); otherwise heartbeat when `>= HEARTBEAT_INTERVAL_MS` (400 ms). Packet construction (`:311-325`): `version=1`, `msgType = (hasMotion || hasButtonEvent) ? MSG_CONTROL : MSG_HEARTBEAT`, incrementing `seq`, `remoteEnabled ? 1 : 0`, four axes, button event flags, `btnStop = 0`. Debug line every >400 ms (`:329-337`). `delay(5)` at end of loop (`:340`). Debounced buttons via `updateButton()` (`:112-130`) only compiled when `ENABLE_PHYSICAL_BUTTONS` is `true` (`:184-190`, `:245-275`); `PIN_BTN_MODE` is declared but never read in `updateButton()` calls; physical STOP path is inside the `#if` block (`:251-262`).

---

## 6. Explicit resolutions of the three requested conflicts

### 6.1 Homing sequence — shared switch, both motors together

**Resolution:** The authoritative final behaviour (`STEP/` v2.2.0) is a **single shared limit switch on GPIO 25 that homes Base and Shoulder simultaneously**. There is no per-joint homing: the v2.2.0 changelog explicitly says "Removed single-joint homing (HOME,S / HOME,B): one shared switch homes both" (`STEP/:29`), and `handleCommand()` only accepts `HOME`, `HOME,CW`, `HOME,CCW` (`STEP/:382`). Direction default is CW (`bool searchCW = (upperCmd != "HOME,CCW");` at `:388`). Every step pulses both STEP pins in the same direction via `stepBothMotors(searchCW, searchCW)` (`:279`) and `stepBothMotors(backOffCW, backOffCW)` (`:315`). Sequence: seek until pressed (max 3200 steps; skipped if already pressed) → pause exactly 3000 ms → back off until released (max 2000 steps) → zero **both** step counters → `STATE_READY` + `EVT,HOMED,90.00,90.00`. STOP during any phase aborts to `STATE_UNHOMED` with `OK,STOP`; PING/STATUS keep working during homing. Earlier descriptions of independent `HOME,S` / `HOME,B` homing are obsolete.

### 6.2 ESP-NOW Wi-Fi channel — Main and C3

**Resolution:** Both active sketches use **`WIFI_CHANNEL 1`** (`MAIN/:56`, `C3/:23`), so there is no channel mismatch. Main calls `lockChannel()` in `setup()` (`MAIN/:721`) and re-verifies/re-locks with `esp_wifi_get_channel()` once per second (`MAIN/:862-869`); C3 calls the same promiscuous-mode `esp_wifi_set_channel(WIFI_CHANNEL, WIFI_SECOND_CHAN_NONE)` once in `setup()` (`C3/:214-216`) and sets `peerInfo.channel = WIFI_CHANNEL` (`:226`). Peer addressing is **open broadcast `FF:FF:FF:FF:FF:FF`** (`C3/:20`, `:225`, `:232`) with `peerInfo.encrypt = false` (`:227`); Main registers only a receive callback and prints its own STA MAC (`MAIN/:723-729`) — it does not pair to that MAC. Packet struct is byte-identical and packed in both sketches, protocol version 1, 19 bytes.

### 6.3 I2C SDA/SCL probing at boot

**Resolution:** The legacy modular C firmware does **no probing**: `SRC/main.c:75` calls `Wire.begin(I2C_SDA_PIN, I2C_SCL_PIN)` = **SDA 21, SCL 22** from `SRC/config.h:26,29`. The active Main bridge sketch v2.0.0 does **two-stage probing at address 0x40**: first `Wire.begin(22, 21)` → **SDA 22, SCL 21** (`MAIN/:743`), then fallback `Wire.begin(21, 22)` → **SDA 21, SCL 22** (`MAIN/:751`), each with 10 ms delay; results are reported as `INFO,PCA9685_FOUND_ON_SDA_<sda>_SCL_<scl>` / `INFO,PCA9685_FOUND,SDA=<sda>,SCL=<scl>`, else a bus scan 1..126 (`MAIN/:760-773`). Its header comment also names `Wire.begin(22, 21): SDA=22, SCL=21` (`MAIN/:6`). Therefore: **22/21 is the first choice in the authoritative Main sketch, 21/22 is its fallback and the only value in `config.h`**; both configurations target PCA9685 I2C address `0x40`. `pwm.begin()` is executed even if no device responded.

---

## 7. Compile issues, TODOs and known conflicts (observed in source, no guessing)

1. **C vs C++ compile blocker in `SRC/`.** The modular firmware files are `.c` but use C++ constructs: `SRC/servo.c:50-51` constructs a C++ object at file scope (`static Adafruit_PWMServoDriver s_pwm_driver = Adafruit_PWMServoDriver(...)`), `SRC/main.c:76` etc. use the Arduino `F()` macro and `Serial` C++ object, and `SRC/servo.c:33` includes a C++ Arduino library header. Arduino compiles `.c` units with a C compiler; these units would need to be `.cpp` to build. (`bool` availability in `main.c` is satisfied indirectly via `communication.h`/`servo.h` including `<stdbool.h>`.)
2. **`servo_init()` contract contradiction.** `SRC/servo.h:55-56` documents `false` "if the I2C device was not found", but `SRC/servo.c:105` returns `true` unconditionally, so the fatal-halt branch in `SRC/main.c:82-89` is unreachable and there is no PCA9685 detection in the modular build.
3. **Unbounded index in `servo_move_pose_smooth()`.** `SRC/servo.c:174-177` declares `uint8_t start_angles[16]` and indexes it with `ch < joint_count` with no `joint_count <= 16` guard; `joint_count > 16` overruns the array.
4. **Kinematics is an unintegrated stub.** No `#include "kinematics.h"` exists anywhere else in `SRC/`; `L1_MM`/`L2_MM`/`L3_MM`/`L4_MM` are referenced only in comments (`SRC/kinematics.c:18,31`) and are absent from `config.h`. FK returns fixed `(0,0,200)`; IK returns home angles regardless of target. The files call the arm "5-DOF" while the project directory is `6-dof`.
5. **Gripper angle conflict across generations.** `SRC/config.h:119,122` = open `60`, closed `120`; `SRC/communication.c:157-158` instead uses a threshold (`angle < 45` → close, else open); `MAIN/:611,627` uses open `85`, close `25`; `C3` only sends button events. The same physical gripper therefore has three different command conventions.
6. **Blue drop zone conflict.** `SRC/config.h:135` `DROP_ZONE_BLUE_BASE_DEG = 0`; `MAIN/:650` uses `15` for `DROP_BLUE`. Red (45) and yellow (135) agree.
7. **Home pose conflict.** `SRC/config.h:100-112` = base/shoulder/elbow/wrist 90 and gripper 60; `MAIN/:143-148` = base 90, shoulder 90, elbow 155, wrist 165, gripper 58.
8. **Stepper angle-range conflict.** Authoritative stepper allows `-180.0f .. 270.0f` (`STEP/:54-55,62-63`), but Main's routing table clamps base/shoulder to `-180 .. 180` (`MAIN/:143-144`) before sending, so `180..270` is unreachable from the host/remote.
9. **Remote-mode HOME lockout ordering bug.** `MAIN/:535-542` claims remote mode locks out `HOME`, but the `HOME` handler at `MAIN/:466-484` runs first and executes unconditionally of `currentMode`. `PICK`/`SET*`/`DROP_*` are correctly rejected with `ERROR,REMOTE_ACTIVE`.
10. **`MODE,AUTONOMOUS` has no implementation.** It is settable (`MAIN/:518-522`) and only suppresses remote motion (`:894,902`); no autonomous command source or logic exists in any of the three sketches.
11. **C3 physical buttons disabled by default.** `ENABLE_PHYSICAL_BUTTONS false` (`C3/:39`) compiles out all button reads including the documented "Emergency Stop" on GPIO 9 (`C3/:245-275`); normal packets always set `btnStop = 0` (`:325`). `PIN_BTN_MODE` (GPIO 4) is declared but never used even when buttons are enabled.
12. **Stepper "belt driven" shoulder has unity ratio.** Comment at `STEP/:61` says "Shoulder: belt driven", but `SHOULDER_GEAR_RATIO = 1.0f` (`STEP/:65`) — no belt ratio is applied.
13. **Homing timeout naming mismatch.** `HOMING_MAX_STEPS_CCW` (`STEP/:78`) is used for the back-off phase, whose direction is `!searchCW` and can be CW; fault codes are chosen with `backOffCW ? "HOME_TIMEOUT_CW" : "HOME_TIMEOUT_CCW"` (`:320`). The macro name is misleading but the code is self-consistent.
14. **Homing bypasses AccelStepper.** During homing both motors are driven by raw `digitalWrite()` pulses at `HOMING_STEP_DELAY_US = 3000` µs and `BASE_ACCEL`/`SHOULDER_ACCEL` (500/1200 steps/s²) are not applied; acceleration applies only in `STATE_MOVING`/`STATE_READY` via `stepper.run()` (`STEP/:534-536`).
15. **Duplicate telemetry path.** `emitLine()` sends every stepper line to both USB and UART2 (`STEP/:116-124`); Main prefixes unknown lines with `"STP,"` (`MAIN/:407-409`), so hosts see `STP,ST,...` / `STP,EVT,...` while a directly attached PC sees the raw line. `PING`/`PONG` are the deliberate quiet exception on the Main side (`MAIN/:405-406`).
16. **UART2 cross-wiring is consistent** and not a conflict: Main `RX2=16, TX2=17` (`MAIN/:98-99,707`) ↔ stepper `RX2=16, TX2=17` (`STEP/:11,506`), both `115200` 8N1.
17. **No host-side error propagation for `PICK`/`DROP` stepper moves.** Main sends `OK,PICK`/`OK,DROP_*` and `STATUS:DONE` after issuing blocking moves (`MAIN/:634-636,658-660`) without checking stepper `EVT,FAULT`/`STOPPED` beyond `moveJointSmoothBlocking()`'s 10 s timeout/state break (`MAIN/:293-298`).
18. **Remote link state is one-way.** `remoteConnected` is set on first packet and cleared only after `REMOTE_TIMEOUT_MS` (`MAIN/:857-860,879-882`); `MODE,MANUAL` does not change the flag, and the C3 `remoteEnabled` variable is never modified at runtime (no mode-toggle command exists in `C3/`).

---

## 8. Appendix — verbatim short code snippets (each ≤ 15 lines)

### Appendix A — Stepper state machine (`STEP/stepper_controller_esp32.ino:85-96`, 12 lines)

```
85: // ─── State Machine ─────────────────────────────────────────────
86: enum StepperState {
87:   STATE_UNHOMED,
88:   STATE_HOMING,
89:   STATE_READY,
90:   STATE_MOVING,
91:   STATE_STOPPED,
92:   STATE_FAULT
93: };
94:
95: StepperState currentState = STATE_UNHOMED;
96: String currentFaultCode = "";
```

Key transition excerpt (`STEP/stepper_controller_esp32.ino:361-379`, 19 lines total — shown as two ≤15-line quotes):

```
361:   // 3. STOP (allowed in any state): halt at once, keep holding torque
362:   if (upperCmd == "STOP") {
363:     haltSteppers();
364:     currentState = STATE_STOPPED;
365:     enableDrivers(true);
366:     emitLine("OK");
367:     return;
368:   }
369:
370:   // 4. CLEAR (leave STOPPED, return to READY, position is kept)
371:   if (upperCmd == "CLEAR") {
372:     if (currentState == STATE_STOPPED) {
373:       currentState = STATE_READY;
374:       emitLine("OK");
375:     } else {
376:       emitLine("ERR,BAD_CMD");
```

### Appendix B — Homing routine (shared switch, both motors together)

`stepBothMotors()` (`STEP/stepper_controller_esp32.ino:189-200`, 12 lines):

```
189: // ─── Step Generation for Homing (both motors together) ─────────
190: void stepBothMotors(bool dirBaseCW, bool dirShoulderCW) {
191:   digitalWrite(PIN_BASE_DIR, dirBaseCW ? HIGH : LOW);
192:   digitalWrite(PIN_SHOULDER_DIR, dirShoulderCW ? HIGH : LOW);
193:
194:   digitalWrite(PIN_BASE_STEP, HIGH);
195:   digitalWrite(PIN_SHOULDER_STEP, HIGH);
196:   delayMicroseconds(HOMING_PULSE_US);
197:   digitalWrite(PIN_BASE_STEP, LOW);
198:   digitalWrite(PIN_SHOULDER_STEP, LOW);
199:   delayMicroseconds(HOMING_STEP_DELAY_US - HOMING_PULSE_US);
200: }
```

Homing search phase (`STEP/stepper_controller_esp32.ino:261-275`, 15 lines):

```
261: bool runHomingSequence(bool searchCW) {
262:   currentState = STATE_HOMING;
263:   enableDrivers(true);
264:
265:   bool alreadyPressed = isLimitSwitchPressed();
266:
267:   // Phase 1: Toward switch (skipped if it is already pressed)
268:   if (!alreadyPressed) {
269:     emitLine(searchCW ? "EVT,HOMING,CW" : "EVT,HOMING,CCW");
270:     long stepsTakenCW = 0;
271:
272:     while (!isLimitSwitchPressed()) {
273:       if (checkStopDuringHoming()) {
274:         currentState = STATE_UNHOMED;
275:         emitLine("OK,STOP");
```

Homing completion (`STEP/stepper_controller_esp32.ino:326-337`, 12 lines):

```
326:   // Zero both positions at home
327:   baseStepper.setCurrentPosition(0);
328:   shoulderStepper.setCurrentPosition(0);
329:
330:   currentState = STATE_READY;
331:   currentFaultCode = "";
332:   lastRxTimeMs = millis();
333:
334:   String homedEvt = "EVT,HOMED," + String(BASE_HOME_ANGLE, 2) + "," + String(SHOULDER_HOME_ANGLE, 2);
335:   emitLine(homedEvt);
336:   return true;
337: }
```

### Appendix C — Main bridge (`MAIN/robotic_arm_esp32.ino`)

OFFLINE→ONLINE transition (`MAIN/:339-346`, 8 lines):

```
339:         if (line.length() > 0) {
340:           lastStepperRxMs = millis();
341:
342:           // Transition from OFFLINE to ONLINE
343:           if (stepperState == STEPPER_OFFLINE) {
344:             stepperState = STEPPER_UNHOMED;
345:             sendToHosts("STP,EVT,ONLINE");
346:           }
```

`EVT,HOMED` handling (`MAIN/:373-384`, 12 lines):

```
373:           } else if (line.startsWith("EVT,HOMED,")) {
374:             stepperState = STEPPER_READY;
375:             int c1 = line.indexOf(',');
376:             int c2 = line.indexOf(',', c1 + 1);
377:             int c3 = line.indexOf(',', c2 + 1);
378:             if (c2 != -1 && c3 != -1) {
379:               cachedBaseAngle = line.substring(c2 + 1, c3).toFloat();
380:               cachedShoulderAngle = line.substring(c3 + 1).toFloat();
381:               servos[0].currentAngle = (int)round(cachedBaseAngle);
382:               servos[1].currentAngle = (int)round(cachedShoulderAngle);
383:             }
384:             sendToHosts(String("STP,") + line);
```

Main loop start: link service, stop forwarding, servo stepping (`MAIN/:803-811`, 9 lines):

```
803: void loop() {
804:   // 1. Maintain Stepper Subsystem Link & Watchdog
805:   linkService();
806:
807:   // Forward Emergency STOP to Stepper ESP if requested
808:   if (stopRequested) {
809:     stopRequested = false;
810:     Serial2.println("STOP");
811:   }
```

Modular legacy bridge (`SRC/main.c:122-132`, 11 lines):

```
122: void loop(void)
123: {
124:     /* Check for a complete incoming UART command (non-blocking) */
125:     if (communication_available()) {
126:         CommandId_t received_command = communication_read();
127:         arm_control_dispatch(received_command);
128:     }
129:
130:     /* Short yield delay between UART polls */
131:     utils_delay_ms(MAIN_LOOP_DELAY_MS);
132: }
```
