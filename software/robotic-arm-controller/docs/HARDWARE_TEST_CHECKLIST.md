# Hardware Test Checklist — Pickup Sensor Feature

Work through each section **in order**. Keep the 12 V switch within easy reach at all times.

---

## Pre-Flight (do first)

- [ ] Main ESP32 re-flashed with `PICKUP_SENSOR_TYPE 1` (ultrasonic) or `2` (IR)
- [ ] Sensor wired: voltage divider on HC-SR04 ECHO, or IR module on 3.3 V VCC
- [ ] `npm start` running, dashboard open at `http://localhost:3000`
- [ ] Serial console shows `OK,BOOT` from Main ESP and `STP,EVT,ONLINE` from Stepper ESP

---

## 1. Stepper Homing

- [ ] **Stepper panel → "Home CW"** (or CCW depending on your setup)
- [ ] State badge changes: UNHOMED → HOMING → READY
- [ ] Base and Shoulder angles reset to 0 in the FK canvas

---

## 2. Pose Teaching (MANUAL mode)

Switch to **MANUAL** mode.

For each pose, jog the arm with the sliders, then press **"Teach Pose"**:

- [ ] **HOME** — arm parked above and clear of the pickup square; gripper open
- [ ] **PICK_ABOVE** — directly above the object, gripper open, safe height
- [ ] **PICK** — gripper at object level (closed fits around object)
- [ ] **BIN_ABOVE** — above the bin, same height as PICK_ABOVE
- [ ] **BIN** — gripper at drop level

After teaching each pose, press **"Go To"** to verify the arm moves exactly there.

- [ ] HOME → Go To: arm reaches HOME accurately (± 2°)
- [ ] PICK_ABOVE → Go To: arm reaches PICK_ABOVE
- [ ] PICK → Go To: arm reaches PICK and gripper closes on the object cleanly
- [ ] BIN_ABOVE → Go To: arm reaches BIN_ABOVE
- [ ] BIN → Go To: arm reaches BIN and gripper opens to drop cleanly

---

## 3. Sensor Calibration & Detection

- [ ] Press **"Sensor ON"** — sensor badge shows EMPTY or NOCAL
- [ ] Ensure pickup square is **empty**
- [ ] Press **"Calibrate"** — badge changes to EMPTY, baseline stored
- [ ] Place a test object in the pickup square — badge turns **PRESENT** within 1 s
- [ ] Remove the object — badge returns to **EMPTY** within `debounceMs` (default 500 ms)
- [ ] (Repeat with different objects to confirm consistent detection)

---

## 4. Single Cycle (Run-Once) Test

- [ ] Switch to **AUTONOMOUS** mode, source = **"Pickup Sensor"**
- [ ] Confirm pickup panel is visible
- [ ] Place object in pickup square
- [ ] Press **"Run One Cycle"**
- [ ] Watch the cycle state badges: WAIT_OBJECT → GRIP_OPEN → TO_PICK_ABOVE → LOWER_PICK → GRIP_CLOSE → LIFT → TO_BIN_ABOVE → LOWER_BIN → RELEASE → RAISE → TO_HOME → COOLDOWN → IDLE
- [ ] Object ends up in the bin ✓
- [ ] Arm returns to HOME ✓
- [ ] State returns to IDLE after cooldown ✓

---

## 5. Continuous Auto Test (3+ cycles)

- [ ] Place object in pickup square
- [ ] Press **"Start"**
- [ ] Arm completes 3 consecutive cycles without fault
- [ ] After each cycle, arm returns to HOME and waits for next object
- [ ] Re-place object each time (or use a chute/feeder)

---

## 6. Emergency STOP Mid-Cycle

- [ ] With cycle running (arm in motion), press **STOP** on the dashboard (or hardware E-stop)
- [ ] Arm halts immediately
- [ ] State badge shows **ABORTED**
- [ ] 12 V servos de-energise (or hold last position) depending on your hardware
- [ ] Steppers stop (stepper badge shows STOPPED or READY)
- [ ] Press **"Clear Fault"** — state returns to IDLE
- [ ] Restart a cycle; arm completes normally ✓

---

## 7. Pick Failure / Retry Test

- [ ] Teach a PICK pose that is slightly too high (gripper misses object)
- [ ] Run a cycle (not run-once — CHECK_PICKED only fires when `isRunOnce` is false)
- [ ] After arm reaches BIN_ABOVE, sensor should still read PRESENT (pick missed)
- [ ] Dashboard shows retry count increment
- [ ] After `maxRetries` exhausted (default 1), state changes to **FAULT: PICK_FAILED**
- [ ] Restore correct PICK pose, press **"Clear Fault"**, verify cycle succeeds next time ✓

---

## 8. Regression Tests (nothing existing broken)

- [ ] **Camera mode**: Switch source to **"Camera"**, start vision tracking — camera visual servoing works as before, FK canvas updates live
- [ ] **Remote mode**: Switch to REMOTE mode on dashboard — joystick/buttons still control the arm, pickup panel is hidden
- [ ] **Sequencer**: In MANUAL mode, run a saved sequence — executes normally
- [ ] **Stepper direct move**: POST `/api/stepper/move` with a small step — stepper moves correctly
- [ ] **48 unit tests**: `node unit_test_stepper_logic.js` → 48 passed, 0 failed
- [ ] **45 pickup tests**: `node unit_test_pickup.js` → 45 passed, 0 failed

---

## Sign-Off

| Test | Pass | Notes |
|------|------|-------|
| Stepper homing | | |
| All 5 poses taught & verified | | |
| Sensor detection (present/empty) | | |
| Run-once cycle completes | | |
| 3+ continuous cycles | | |
| E-stop and resume | | |
| Retry and FAULT on miss | | |
| Camera mode unchanged | | |
| Remote mode unchanged | | |
| Both unit test suites pass | | |

**Tested by:** _________________  **Date:** _________________  **Firmware:** `PICKUP_SENSOR_TYPE` _____
