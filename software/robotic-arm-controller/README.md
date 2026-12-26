# 6-DOF Robotic Arm Controller

Local web-based control system for a 5-servo robotic arm.

**Hardware**: 4× MG996R + 1× MG90S → PCA9685 → ESP32 → USB → Node.js → Browser

---

## Table of Contents

1. [Hardware Overview](#1-hardware-overview)
2. [Wiring Guide](#2-wiring-guide)
3. [Servo Channel Mapping](#3-servo-channel-mapping)
4. [Software Prerequisites](#4-software-prerequisites)
5. [Installing Dependencies](#5-installing-dependencies)
6. [Uploading Firmware](#6-uploading-firmware)
7. [Finding the COM Port](#7-finding-the-com-port)
8. [Starting the Server](#8-starting-the-server)
9. [Opening the Web Interface](#9-opening-the-web-interface)
10. [Calibrating Each Servo](#10-calibrating-each-servo)
11. [Setting Joint Limits](#11-setting-joint-limits)
12. [Using HOME](#12-using-home)
13. [Using STOP / RESUME](#13-using-stop--resume)
14. [Saving Positions](#14-saving-positions)
15. [Creating Sequences](#15-creating-sequences)
16. [REST API Reference](#16-rest-api-reference)
17. [Serial Protocol Reference](#17-serial-protocol-reference)
18. [Troubleshooting](#18-troubleshooting)

---

## 1. Hardware Overview

```
LAPTOP
  │
  │  USB (Serial 115200 baud)
  │
ESP32
  │
  │  I²C  (SDA=GPIO21, SCL=GPIO22)
  │
PCA9685 (16-Ch PWM, 0x40)
  │
  ├─ CH0 ─ MG996R (Base)
  ├─ CH1 ─ MG996R (Shoulder)
  ├─ CH2 ─ MG996R (Elbow)
  ├─ CH3 ─ MG996R (Wrist)
  └─ CH4 ─ MG90S  (Gripper)
```

**Power**:
- ESP32 → powered via USB from laptop
- Servos → powered from ATX PSU +5V rail (do NOT use ESP32 5V)
- Common GND between ESP32, PCA9685, and servo PSU is required

---

## 2. Wiring Guide

### ESP32 → PCA9685 (I²C)

| ESP32 Pin | PCA9685 Pin |
|-----------|-------------|
| GPIO 21   | SDA         |
| GPIO 22   | SCL         |
| GND       | GND         |
| (do not connect 3.3V/5V — PCA9685 Vcc powered separately) |

### PCA9685 Power

| PCA9685 Pin | ATX PSU Pin       |
|-------------|-------------------|
| VCC         | +5V (red)         |
| GND         | GND (black)       |
| V+          | +5V (servo power) |

> ⚠️ **V+** and **VCC** on the PCA9685 are separate. VCC powers the logic (connect to +3.3V or +5V). V+ powers the servo motors (connect to your ATX PSU +5V).

### ATX PSU → Servos

Each servo signal wire connects to a PCA9685 channel header (signal, power, ground). The +5V and GND for servo power come from the ATX PSU, not the ESP32.

**ATX PSU turn-on**: Jumper PS_ON (green) to GND (black) on the 24-pin connector to allow the PSU to run without a motherboard.

### Common Ground

Connect the GND of the ATX PSU to the GND of the ESP32 (and PCA9685). This shared reference is mandatory for reliable communication.

---

## 3. Servo Channel Mapping

| Channel | Joint    | Servo  | Default Range | Home |
|---------|----------|--------|---------------|------|
| CH 0    | BASE     | MG996R | 10° – 170°    | 90°  |
| CH 1    | SHOULDER | MG996R | 20° – 150°    | 70°  |
| CH 2    | ELBOW    | MG996R | 10° – 160°    | 90°  |
| CH 3    | WRIST    | MG996R | 10° – 170°    | 90°  |
| CH 4    | GRIPPER  | MG90S  | 20° – 100°    | 20°  |

To remap channels, edit `config/arm-config.json` **and** the `servos[]` array in `firmware/robotic_arm_esp32.ino`. Both must match.

---

## 4. Software Prerequisites

| Tool             | Version  | Link |
|------------------|----------|------|
| Node.js          | ≥ 18.0   | https://nodejs.org |
| Arduino IDE      | ≥ 2.0    | https://arduino.cc |
| ESP32 board pkg  | ≥ 2.0.14 | via Arduino Board Manager |
| Adafruit PWMServoDriver lib | latest | Arduino Library Manager |

### Install ESP32 Board Package (Arduino IDE)

1. Open Arduino IDE → **File → Preferences**
2. Add to *Additional Boards Manager URLs*:
   ```
   https://raw.githubusercontent.com/espressif/arduino-esp32/gh-pages/package_esp32_index.json
   ```
3. **Tools → Board → Boards Manager** → search `esp32` → install **esp32 by Espressif Systems**

### Install Adafruit Library

**Tools → Manage Libraries** → search `Adafruit PWM Servo Driver` → Install (also install dependencies when prompted).

---

## 5. Installing Dependencies

```powershell
cd robotic-arm-controller
npm install
```

This installs: `express`, `serialport`, `ws`, `cors`.

---

## 6. Uploading Firmware

1. Open `firmware/robotic_arm_esp32.ino` in Arduino IDE.
2. **Tools → Board** → select your ESP32 variant (e.g. *ESP32 Dev Module*).
3. **Tools → Port** → select the ESP32 COM port.
4. Click **Upload** (▶).
5. Open **Serial Monitor** at **115200 baud**.
6. You should see:
   ```
   BOOT,ROBOTIC_ARM_CONTROLLER_V1
   READY
   ```
7. Test manually in Serial Monitor:
   ```
   PING
   ```
   Expected response: `PONG`

---

## 7. Finding the COM Port

**Windows**: Device Manager → Ports (COM & LPT) → look for *Silicon Labs CP210x* or *USB Serial Device*.

Alternatively, in the web dashboard, click **⟳ Refresh** next to the port selector — all available ports are listed automatically.

---

## 8. Starting the Server

```powershell
cd robotic-arm-controller
npm start
```

Expected output:
```
┌─────────────────────────────────────────────┐
│  Robotic Arm Controller                     │
│  Server running at http://localhost:3000    │
│  Open the URL above in your browser         │
└─────────────────────────────────────────────┘
```

---

## 9. Opening the Web Interface

Navigate to: **http://localhost:3000**

1. Click **⟳ Refresh** to list serial ports.
2. Select your ESP32 COM port from the dropdown.
3. Click **Connect**.
4. The badge in the top-right should show **● CONNECTED**.

---

## 10. Calibrating Each Servo

Servo pulse widths vary between manufacturers. The defaults in `config/arm-config.json` are starting points.

### Calibration procedure (per servo)

1. Send `SET,<ch>,<minAngle>` and observe physical position.
2. If the servo reaches mechanical minimum before the configured angle, increase `minPulse`.
3. Send `SET,<ch>,<maxAngle>` and observe physical position.
4. If the servo reaches mechanical maximum before the configured angle, decrease `maxPulse`.
5. Update `config/arm-config.json` **and** the matching entry in `firmware/robotic_arm_esp32.ino`.

### MG996R typical values
- `minPulse`: 500 µs
- `maxPulse`: 2500 µs

### MG90S typical values (may differ)
- `minPulse`: 600 µs
- `maxPulse`: 2400 µs

> Always calibrate against your specific units — there is manufacturing variation.

---

## 11. Setting Joint Limits

Edit `config/arm-config.json`:

```json
"base": {
  "channel": 0,
  "type": "MG996R",
  "minAngle": 10,
  "maxAngle": 170,
  "homeAngle": 90,
  "minPulse": 500,
  "maxPulse": 2500
}
```

**Also update** the matching entry in `firmware/robotic_arm_esp32.ino` → `servos[]` array. The firmware enforces limits independently — it will reject out-of-range commands even if the web UI sends them.

After editing the firmware, re-upload to the ESP32. After editing `arm-config.json`, restart `npm start`.

---

## 12. Using HOME

Click **⌂ HOME** in the dashboard.

The ESP32 receives `HOME` and smoothly moves all five servos to their configured `homeAngle` values simultaneously (sequentially in firmware).

Default home position:

| Joint    | Angle |
|----------|-------|
| BASE     | 90°   |
| SHOULDER | 70°   |
| ELBOW    | 90°   |
| WRIST    | 90°   |
| GRIPPER  | 20°   |

---

## 13. Using STOP / RESUME

**STOP** (`⛔ EMERGENCY STOP` button):
- Sends `STOP` to ESP32.
- Firmware halts any in-progress smooth movement.
- All subsequent `SET` and `HOME` commands return `ERROR,STOP_ACTIVE`.
- The UI shows a red blinking **⛔ EMERGENCY STOP** badge.

**RESUME** (`▶ RESUME` button, visible after STOP):
- Sends `RESUME` to ESP32.
- Normal motion commands are accepted again.

> STOP does **not** cut servo power — the servos remain energized and hold their last position.

---

## 14. Saving Positions

1. Move all sliders to the desired configuration.
2. Type a name (e.g. `PICK`) in the **Position name** field.
3. Click **Save**.

The position is stored in browser `localStorage` as:
```json
{ "name": "PICK", "angles": [80, 55, 100, 60, 30] }
```

**Load** — applies angles to the sliders (does not move the arm).  
**Run** — sends the position directly to the arm.  
**✕** — deletes the position.

---

## 15. Creating Sequences

1. Save at least two positions (e.g. `HOME`, `PICK`, `GRIP`, `RELEASE`).
2. In the **Motion Sequence** panel, select a position from the dropdown and click **+ Add**.
3. Repeat to add all steps in order.
4. Set a **delay** (ms) for each step — the arm waits this long after reaching each position before moving to the next.
5. Click **▶ Run Sequence**.

Click **Abort** to stop the sequence mid-run.

---

## 16. REST API Reference

All endpoints are on `http://localhost:3000`.

| Method | Endpoint            | Body / Notes |
|--------|---------------------|--------------|
| GET    | `/api/arm/ports`    | List serial ports |
| POST   | `/api/arm/connect`  | `{ "port": "COM3" }` |
| POST   | `/api/arm/disconnect` | — |
| GET    | `/api/arm/status`   | Returns current angles |
| GET    | `/api/arm/ping`     | Sends PING to ESP32 |
| GET    | `/api/arm/config`   | Returns `arm-config.json` |
| POST   | `/api/arm/move`     | `{ "joint": 0, "angle": 90 }` |
| POST   | `/api/arm/position` | `{ "angles": [90,70,90,90,20] }` |
| POST   | `/api/arm/home`     | Move all to home |
| POST   | `/api/arm/stop`     | Emergency stop |
| POST   | `/api/arm/resume`   | Resume after stop |

---

## 17. Serial Protocol Reference

| Command           | Response              | Notes |
|-------------------|-----------------------|-------|
| `PING`            | `PONG`                | Health check |
| `STATUS`          | `STATUS,90,70,90,90,20` | Current angles for CH0–CH4 |
| `SET,<ch>,<ang>`  | `OK,<ch>,<ang>`       | Move single channel |
| `HOME`            | `OK,HOME`             | All servos to home |
| `STOP`            | `OK,STOP`             | Halt motion |
| `RESUME`          | `OK,RESUME`           | Resume motion |
| (bad command)     | `ERROR,INVALID_COMMAND` | |
| (bad channel)     | `ERROR,INVALID_CHANNEL` | ch must be 0–4 |
| (out of range)    | `ERROR,ANGLE_LIMIT`   | |
| (while stopped)   | `ERROR,STOP_ACTIVE`   | |

All commands are newline-terminated (`\n`). Baud rate: **115200**.

---

## 18. Troubleshooting

### Dashboard shows DISCONNECTED immediately after clicking Connect
- Ensure the ESP32 is plugged in and powered.
- Check that the correct COM port is selected.
- Close Arduino IDE Serial Monitor — only one application can hold the port at a time.
- Try a different USB cable (data cable, not charge-only).

### Servos twitch or jitter
- Verify the ATX PSU GND is shared with the ESP32 GND.
- Do not power MG996R servos from the ESP32's 5V pin — current draw will crash the ESP32.
- Add a 100–470 µF capacitor across the V+ rail near the PCA9685.

### Servos don't reach full range
- Calibrate `minPulse` / `maxPulse` in `arm-config.json` and the firmware.
- Different servo batches have different pulse ranges.

### `ERROR,ANGLE_LIMIT` in console
- The requested angle is outside the configured `minAngle`/`maxAngle` for that channel.
- The firmware enforces limits — check both `arm-config.json` and the `servos[]` array in the `.ino` file.

### `npm start` fails with `Error: Cannot find module 'serialport'`
- Run `npm install` in the `robotic-arm-controller/` directory.

### PCA9685 not detected (I²C error)
- Verify SDA (GPIO21) and SCL (GPIO22) connections.
- Confirm PCA9685 VCC is connected to 3.3V or 5V.
- Default I²C address is `0x40` — if you have pulled address pins high, update `Adafruit_PWMServoDriver pwm = Adafruit_PWMServoDriver(0x41);` in the firmware.

### Node.js can't find COM port
- Run `npm start` once, refresh ports in the dashboard. If no ports appear, check Device Manager.
- On Windows, the ESP32 driver (CP210x or CH340) must be installed.

---

## 19. Vision & Live Red-Object Tracking

A dedicated, isolated vision tracking pipeline is integrated into the web dashboard.

### Architecture

```
Laptop Camera
     │
     ▼
Python / OpenCV (tracker.py)
  • Dual HSV Hue filter: [0–10] & [170–180]
  • Morphological noise reduction (Open / Close)
  • Contour area thresholding & bounding box
  • Real-time center marker & coordinates overlay
     │  (stdout JSON / base64 JPEG)
     ▼
Node.js Backend (server.js)
  • Process lifecycle management (start / stop / error recovery)
  • WebSocket broadcast (`vision` & `visionStatus` events)
     │  (WebSocket)
     ▼
Website Dashboard (index.html + app.js)
  • Vision & Object Tracking Panel
  • Live video stream, bounding box, center coordinates, status badges
```

> 🛡️ **Safety Guarantee**: The vision pipeline operates in total isolation from the serial communication port and robotic arm controller. No automatic arm movement or joint commands are issued from camera tracking.

### Prerequisites

Python 3.8+ with OpenCV and NumPy:
```bash
pip install opencv-python numpy
```

### Usage

1. Start the controller server:
   ```bash
   npm start
   ```
2. Open `http://localhost:3000` in your browser.
3. In the **Vision & Object Tracking** panel, click **▶ Start Tracking**.
4. The laptop camera initializes and streams the workspace live.
5. Present a red object to the camera:
   - A bounding box and `"RED OBJECT"` banner appear around the object.
   - The center crosshair and pixel coordinates update in real time.
   - The status changes to **RED OBJECT DETECTED**.
   - Removing the object resets the status to **NO RED OBJECT** and clears coordinates.
6. Click **⏹ Stop Tracking** to release the camera.

### Configuration

Tunable thresholds are located in [`config/vision-config.json`](config/vision-config.json):
- `camera`: Camera index (default: `0`)
- `width` / `height`: Stream resolution (default: `480` × `360`)
- `fps`: Target frame rate (default: `20`)
- `minArea`: Minimum pixel area to consider a detection valid (default: `400`)
- `hsv`: Dual-range HSV hue, saturation, and value thresholds

---

## Project Structure

```
robotic-arm-controller/
├── server.js              ← Node.js backend (Express + SerialPort + WebSocket + Vision)
├── package.json
├── README.md
├── config/
│   ├── arm-config.json    ← Per-servo calibration, limits, home angles
│   └── vision-config.json ← Camera index, HSV thresholds, resolution
├── firmware/
│   └── robotic_arm_esp32.ino
├── vision/
│   └── tracker.py         ← OpenCV red-object tracker & streamer
└── public/
    ├── index.html          ← Dashboard UI (Joints + Vision Panel)
    ├── style.css           ← Dark premium design system
    └── app.js              ← Frontend logic (Servos + Vision stream)
```

---

*Manual control & vision tracking system — v1.1. Automatic pick-and-place & inverse kinematics to be developed in a future phase.*
