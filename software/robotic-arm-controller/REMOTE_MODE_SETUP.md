# 6-DOF Robotic Arm — Remote Mode Setup & Integration Guide
## ESP32-C3 Mini Physical Remote + ESP-NOW + Main ESP32 + Web Dashboard

---

## 1. Overview & Architecture

This integration adds a physical joystick-and-button remote controller using an **ESP32-C3 Mini** directly communicating with the **Main ESP32 DevKit V1** over **ESP-NOW** (a fast, connectionless 2.4 GHz radio protocol).

The existing architecture and safety invariants are fully preserved:

```
[ ESP32-C3 Mini Remote ]
  ├── 2x Analog Joysticks (Base, Shoulder, Elbow, Wrist)
  ├── 5x Buttons (Gripper Open, Close, Home, Emergency Stop, Mode Toggle)
         │
         │  (ESP-NOW 2.4GHz Point-to-Point, ~25 Hz, slow & smooth control)
         ▼
[ Main ESP32 DevKit V1 ] ── Bluetooth SPP ── [ Laptop Node.js Server ] ── [ Web Dashboard ]
         │                                                                 (Manual / Auto / Remote Mode)
         ├── PCA9685 I2C (0x40)
         └── 5x Servos (Base, Shoulder, Elbow, Wrist, Gripper)
```

### Key Safety Invariants:
1. **Main ESP32 is the Sole Hardware Authority**: The C3 Mini does NOT connect to or drive the PCA9685. All movements go through the Main ESP32's existing angle limits and stop protections.
2. **Mutual Handshake**: Remote movements are only executed when **both** the website has selected `REMOTE` mode **and** the C3 Mini physical MODE toggle is enabled.
3. **Emergency STOP Priority**: Pressing the STOP button on the remote triggers an immediate stop regardless of which mode is active.
4. **Link-Loss Safety**: If the ESP-NOW heartbeat is lost for more than 1000 ms, remote motion is immediately disabled, preventing runaway motion.
5. **Slow and Smooth Motion**: Target angles are adjusted using rate-limited sub-degree increments (~0.6° per 40ms tick), ensuring gentle, smooth movement without sudden jumps.

---

## 2. Hardware Wiring (ESP32-C3 Mini)

### 2.1 Analog Joysticks

Both joysticks are powered from the ESP32-C3 Mini's **3V3** rail and share common **GND**.

| Joystick Axis | ESP32-C3 Pin | ADC Channel | Controls Joint | PCA9685 Channel | Allowed Angle |
| :--- | :--- | :--- | :--- | :---: | :---: |
| **Joystick 1 X** | **GPIO0** | ADC1_CH0 | **BASE** | Channel 0 | 10° – 170° |
| **Joystick 1 Y** | **GPIO1** | ADC1_CH1 | **SHOULDER** | Channel 1 | 20° – 150° |
| **Joystick 2 Y** | **GPIO3** | ADC1_CH3 | **ELBOW** | Channel 2 | 10° – 160° |
| **Joystick 2 X** | **GPIO2** | ADC1_CH2 | **WRIST** | Channel 3 | 10° – 170° |
| **VCC (both)** | **3V3** | Power | — | — | — |
| **GND (both)** | **GND** | Ground | — | — | — |

> **Note**: All 4 joystick axes utilize **ADC1** pins on the ESP32-C3. This ensures analog readings are completely free from Wi-Fi / ESP-NOW radio interference.

### 2.2 Physical Buttons

All buttons are wired with one terminal connected to the specified GPIO and the other terminal connected to **common GND** (`INPUT_PULLUP` mode, active LOW).

| Button | ESP32-C3 GPIO | Electrical Behavior | Function |
| :--- | :---: | :--- | :--- |
| **Gripper OPEN** | **GPIO21** | Active LOW (`INPUT_PULLUP`) | Moves Gripper (Ch 4) to **85°** |
| **Gripper CLOSE** | **GPIO20** | Active LOW (`INPUT_PULLUP`) | Moves Gripper (Ch 4) to **25°** |
| **HOME** | **GPIO10** | Active LOW (`INPUT_PULLUP`) | Runs smooth blocking **HOME** sequence |
| **STOP** | **GPIO9** | Active LOW (`INPUT_PULLUP`) | **EMERGENCY STOP** (Immediate, universal) |
| **MODE Toggle** | **GPIO4** | Active LOW (`INPUT_PULLUP`) | Toggles remote transmission ON / OFF |

> ⚠️ **IMPORTANT NOTE ON GPIO9 (BOOT STRAPPING PIN)**:  
> On ESP32-C3 chips, **GPIO9** is a boot strapping pin. During power-on or board reset, holding GPIO9 LOW forces the chip into ROM serial bootloader mode instead of executing flash firmware.  
> Under normal operation with `INPUT_PULLUP`, the pin stays HIGH and works properly. However, ensure that the STOP button is **not physically held down while plugging in or resetting** the ESP32-C3.  
> *Alternative*: If your board or enclosure makes accidental presses during boot possible, re-assign the STOP button to **GPIO5** by editing `#define PIN_BTN_STOP 5` in `ESP32_C3_Remote.ino` and wiring the button to GPIO5.

---

## 3. Configuration Step-by-Step

### Step 1: Obtain the Main ESP32's Station MAC Address

1. Open `software/robotic-arm-controller/firmware/robotic_arm_esp32.ino` in Arduino IDE.
2. Select your board (**ESP32 Dev Module**) and COM port.
3. Upload the firmware.

### Step 2: Configure the ESP32-C3 Remote Sketch (Zero-Hassle Open Broadcast)

No manual MAC address configuration is needed! The remote uses **Open Broadcasting** (`FF:FF:FF:FF:FF:FF`) on Wi-Fi Channel 1:
```cpp
// Open Broadcast Mode (No MAC address matching needed!)
uint8_t BROADCAST_MAC[6] = { 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF };
#define WIFI_CHANNEL 1
```
4. Check joystick center calibration values:
   The sketch includes pre-calibrated default center values:
   ```cpp
   int joy1_center_x = 2224;
   int joy1_center_y = 2270;
   int joy2_center_x = 2715;
   int joy2_center_y = 2216;
   #define JOY_DEADZONE 180
   ```
   If your joystick axes drift when centered, open the Serial Monitor while running `ESP32_C3_Remote.ino` to observe your actual resting ADC readings and update these numbers.
5. If any physical axis moves in the opposite direction than desired, set the corresponding invert flag:
   ```cpp
   #define INVERT_JOY1_X false  // Set true to invert Base
   #define INVERT_JOY1_Y false  // Set true to invert Shoulder
   #define INVERT_JOY2_X false  // Set true to invert Wrist
   #define INVERT_JOY2_Y false  // Set true to invert Elbow
   ```

### Step 3: Flash the ESP32-C3 Mini

1. In Arduino IDE, select board: **ESP32C3 Dev Module** (or your specific C3 Mini board).
2. Set USB CDC On Boot to **Enabled** (if using native USB) or standard COM port.
3. Flash `ESP32_C3_Remote.ino`.
4. Open the Serial Monitor at **115200 baud**.
5. You should see:
   ```text
   ESP32-C3 Mini Remote Controller Starting
   REMOTE_C3_STA_MAC: ...
   INFO: ESP-NOW Initialized successfully
   INFO: Main ESP32 Peer added successfully
   READY
   ```

---

## 4. Web Dashboard Usage

1. Start the Node.js server:
   ```bash
   cd software/robotic-arm-controller
   npm start
   ```
2. Open your browser at `http://localhost:3000`.
3. In the Serial Connection panel, select the outgoing Bluetooth COM port for `ESP32_RoboticArm` and click **Connect**.
4. The new **System Mode Selector Bar** at the top displays the three operational modes:
   - **🕹️ MANUAL**: Standard local web controls (sliders, degree steppers, saved positions, motion sequences).
   - **⚡ AUTONOMOUS**: Vision-based red object tracking.
   - **🎮 REMOTE (C3 MINI)**: Physical joystick and button control.
5. Click **🎮 REMOTE (C3 MINI)** to enter Remote Mode.
   - The web sliders will lock to prevent conflict.
   - The remote status badge will indicate `REMOTE: CONNECTED` as soon as ESP-NOW packets arrive from the remote.
   - Press the physical **MODE button (GPIO4)** on the C3 remote to toggle physical control ON.
   - Move the joysticks gently to control the arm slowly and smoothly.
   - Press **Gripper OPEN (GPIO21)** or **CLOSE (GPIO20)** to actuate the gripper.
   - Press **HOME (GPIO10)** to return the arm to home smoothly.
   - Press **STOP (GPIO9)** at any time to immediately freeze motion.

---

## 5. Verification Checklist

- [x] Bluetooth device name remains `ESP32_RoboticArm`.
- [x] Web dashboard connects over Bluetooth Serial SPP without modification to baud or protocol.
- [x] Manual sliders, PING, STATUS, and HOME operate normally in MANUAL mode.
- [x] Switching to REMOTE mode in the website sends `MODE,REMOTE` and locks manual web sliders.
- [x] ESP32-C3 transmits debounced, structured 16-byte `RemotePacket` over ESP-NOW.
- [x] Main ESP32 receives ESP-NOW packets non-blockingly via an ISR-safe buffer, processing motion inside `loop()`.
- [x] Remote movement rate is capped to `0.6°` per 40ms tick for slow, silky-smooth motion.
- [x] Physical deadzone prevents servo drift when joysticks rest at center.
- [x] Both buttons pressed simultaneously (OPEN + CLOSE) cleanly ignored.
- [x] EMERGENCY STOP triggers immediately across all modes.
- [x] Disconnecting or disabling remote halts motion instantly without jumping.
