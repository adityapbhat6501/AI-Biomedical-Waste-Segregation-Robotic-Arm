/*
 * Stepper Joint Controller (Base + Shoulder) over UART
 * Hardware: ESP32 + 2x DRV8825 (1/16 microstepping) + 2x NEMA17 + 1x Shared Limit Switch
 * Firmware version: 2.2.0 (Shared Single Limit Switch on Pin 25 + UART2 Bridge)
 *
 * Pin mapping:
 *   BASE:          STEP = 21, DIR = 18
 *   SHOULDER:      STEP = 26, DIR = 27
 *   EN:            23 (shared, active LOW: LOW = enabled, HIGH = disabled)
 *   LIMIT SWITCH:  25 (INPUT_PULLUP, pressed = LOW, released = HIGH) - SHARED for both joints
 *   UART2:         RX2 = 16 (from Main ESP TX2 17), TX2 = 17 (to Main ESP RX2 16)
 *
 * Communication:
 *   Serial (USB)  : 115200 baud, 8N1 (flashing & PC debug)
 *   Serial2 (UART): 115200 baud, 8N1 (GPIO16/17 to Main ESP)
 *
 * Commands (one per line, case-insensitive):
 *   HOME | HOME,CW | HOME,CCW   Both motors to the shared switch (shoulder + base together)
 *   M,<base>,<shoulder>         Move both joints to absolute angles
 *   B,<angle> | S,<angle>       Move one joint
 *   STOP                        Halt immediately, keep holding torque
 *   CLEAR                       Leave STOPPED, return to READY
 *   STATUS | PING               Report state / heartbeat
 *   SPEED,<stepsPerSec>         Set max speed
 *   STEPS,<baseSteps>,<shSteps> Move to absolute step counts (debug)
 *
 * Changes in 2.2.0:
 *   - Compile fix: getStateString() takes int (Arduino auto-prototype issue)
 *   - Removed single-joint homing (HOME,S / HOME,B): one shared switch homes both
 *   - STOP uses setCurrentPosition() so the motors halt cleanly and CLEAR is safe
 *   - STOP check during homing no longer blocks or swallows PING/STATUS
 *   - Removed default argument on runHomingSequence (prototype issue)
 */

#include <Arduino.h>
#include <AccelStepper.h>

// ─── Pin Configuration ─────────────────────────────────────────
#define PIN_BASE_STEP       21
#define PIN_BASE_DIR        18
#define PIN_SHOULDER_STEP   26
#define PIN_SHOULDER_DIR    27
#define PIN_ENABLE          23
#define PIN_LIMIT_SWITCH    25 // Single shared limit switch for both Base & Shoulder

inline bool isLimitSwitchPressed() {
  return digitalRead(PIN_LIMIT_SWITCH) == LOW;
}

// ─── Stepper & Kinematics Configuration ────────────────────────
#define STEPS_PER_REV      3200.0f  // 200 full steps * 16 microsteps

// Base: direct mount, inertia is higher
const float BASE_MIN_ANGLE       = -180.0f;
const float BASE_MAX_ANGLE       = 270.0f;
const float BASE_HOME_ANGLE      = 90.0f;
const float BASE_GEAR_RATIO      = 1.0f;
const int   BASE_SIGN            = 1;
const float BASE_ACCEL           = 500.0f;   // 400-600 steps/s^2 for direct mount

// Shoulder: belt driven
const float SHOULDER_MIN_ANGLE   = -180.0f;
const float SHOULDER_MAX_ANGLE   = 270.0f;
const float SHOULDER_HOME_ANGLE  = 90.0f;
const float SHOULDER_GEAR_RATIO  = 1.0f;
const int   SHOULDER_SIGN        = 1;
const float SHOULDER_ACCEL       = 1200.0f;  // steps/s^2

// Default motion parameters
const float DEFAULT_MAX_SPEED    = 800.0f;   // steps/sec
const float MIN_SPEED_CLAMP      = 100.0f;
const float MAX_SPEED_CLAMP      = 3000.0f;

// Homing parameters
const unsigned long HOMING_STEP_DELAY_US = 3000; // 3000 us step delay
const unsigned int  HOMING_PULSE_US      = 5;    // 5 us pulse width
const long          HOMING_MAX_STEPS_CW  = 3200; // Timeout while searching for the switch
const long          HOMING_MAX_STEPS_CCW = 2000; // Timeout while backing off the switch

// Watchdog & Telemetry intervals
const unsigned long WATCHDOG_TIMEOUT_MS  = 3000;
const unsigned long TELEMETRY_MOVING_MS  = 100;
const unsigned long TELEMETRY_IDLE_MS    = 1000;

// ─── State Machine ─────────────────────────────────────────────
enum StepperState {
  STATE_UNHOMED,
  STATE_HOMING,
  STATE_READY,
  STATE_MOVING,
  STATE_STOPPED,
  STATE_FAULT
};

StepperState currentState = STATE_UNHOMED;
String currentFaultCode = "";

// ─── Timing / receive state (declared early, used by several functions) ───
unsigned long lastRxTimeMs = 0;
unsigned long lastTelemetryMs = 0;

char rxBufUsb[64];
uint8_t rxIdxUsb = 0;

char rxBufUart2[64];
uint8_t rxIdxUart2 = 0;

// ─── AccelStepper Instances ────────────────────────────────────
AccelStepper baseStepper(AccelStepper::DRIVER, PIN_BASE_STEP, PIN_BASE_DIR);
AccelStepper shoulderStepper(AccelStepper::DRIVER, PIN_SHOULDER_STEP, PIN_SHOULDER_DIR);

// ─── Forward declaration ───────────────────────────────────────
void handleCommand(const char* rawCmd);

// ─── Dual-Port Serial Helper ───────────────────────────────────
void emitLine(const String& line) {
  Serial.println(line);
  Serial2.println(line);
}

void emitLine(const char* line) {
  Serial.println(line);
  Serial2.println(line);
}

// ─── Steps per Degree Calculation ──────────────────────────────
inline float getBaseStepsPerDeg() {
  return (STEPS_PER_REV * BASE_GEAR_RATIO) / 360.0f;
}

inline float getShoulderStepsPerDeg() {
  return (STEPS_PER_REV * SHOULDER_GEAR_RATIO) / 360.0f;
}

// ─── Coordinate Conversion Helpers ─────────────────────────────
long angleToSteps(float angle, float homeAngle, float stepsPerDeg, int sign) {
  return (long)round((angle - homeAngle) * stepsPerDeg * (float)sign);
}

float stepsToAngle(long steps, float homeAngle, float stepsPerDeg, int sign) {
  return ((float)steps / (stepsPerDeg * (float)sign)) + homeAngle;
}

float getCurrentBaseAngle() {
  return stepsToAngle(baseStepper.currentPosition(), BASE_HOME_ANGLE, getBaseStepsPerDeg(), BASE_SIGN);
}

float getCurrentShoulderAngle() {
  return stepsToAngle(shoulderStepper.currentPosition(), SHOULDER_HOME_ANGLE, getShoulderStepsPerDeg(), SHOULDER_SIGN);
}

// ─── Driver Enable / Disable ───────────────────────────────────
void enableDrivers(bool enable) {
  // Active LOW: LOW = enabled (holding torque), HIGH = disabled (freewheel)
  digitalWrite(PIN_ENABLE, enable ? LOW : HIGH);
}

// ─── Halt both steppers right where they are (torque is kept) ──
void haltSteppers() {
  // setCurrentPosition() resets target, speed and ramp state in AccelStepper,
  // so the motors stop cleanly and a later CLEAR / move starts from rest.
  baseStepper.setCurrentPosition(baseStepper.currentPosition());
  shoulderStepper.setCurrentPosition(shoulderStepper.currentPosition());
}

// ─── State Name String ─────────────────────────────────────────
// Takes int (not StepperState): the Arduino auto-generated prototype is placed
// above the enum declaration, which breaks compilation if the enum type is used.
const char* getStateString(int st) {
  switch (st) {
    case STATE_UNHOMED: return "UNHOMED";
    case STATE_HOMING:  return "HOMING";
    case STATE_READY:   return "READY";
    case STATE_MOVING:  return "MOVING";
    case STATE_STOPPED: return "STOPPED";
    case STATE_FAULT:   return "FAULT";
    default:            return "UNKNOWN";
  }
}

// ─── Telemetry Broadcast ───────────────────────────────────────
void sendStatus() {
  String st = "ST," + String(getStateString(currentState)) + "," +
              String(getCurrentBaseAngle(), 2) + "," +
              String(getCurrentShoulderAngle(), 2);
  emitLine(st);
}

// ─── Step Generation for Homing (both motors together) ─────────
void stepBothMotors(bool dirBaseCW, bool dirShoulderCW) {
  digitalWrite(PIN_BASE_DIR, dirBaseCW ? HIGH : LOW);
  digitalWrite(PIN_SHOULDER_DIR, dirShoulderCW ? HIGH : LOW);

  digitalWrite(PIN_BASE_STEP, HIGH);
  digitalWrite(PIN_SHOULDER_STEP, HIGH);
  delayMicroseconds(HOMING_PULSE_US);
  digitalWrite(PIN_BASE_STEP, LOW);
  digitalWrite(PIN_SHOULDER_STEP, LOW);
  delayMicroseconds(HOMING_STEP_DELAY_US - HOMING_PULSE_US);
}

// ─── Command handling while homing ─────────────────────────────
// Only STOP is acted on. PING and STATUS are still answered, anything else is
// rejected as busy. Returns true if the line was STOP.
bool handleHomingLine(const char* raw) {
  String c = String(raw);
  c.trim();
  c.toUpperCase();
  if (c.length() == 0) return false;

  lastRxTimeMs = millis();

  if (c == "STOP") return true;
  if (c == "PING") {
    emitLine("PONG");
  } else if (c == "STATUS") {
    sendStatus();
  } else {
    emitLine("ERR,BUSY_HOMING");
  }
  return false;
}

// Reads whatever is waiting on one stream. In homing mode lines go to
// handleHomingLine(), otherwise to handleCommand().
// Returns true if a STOP was seen while homing.
bool serviceStream(Stream& s, char* buf, uint8_t& idx, size_t cap, bool homing) {
  bool stopSeen = false;
  while (s.available()) {
    char c = (char)s.read();
    if (c == '\n' || c == '\r') {
      if (idx > 0) {
        buf[idx] = '\0';
        idx = 0;
        if (homing) {
          if (handleHomingLine(buf)) stopSeen = true;
        } else {
          handleCommand(buf);
        }
      }
    } else {
      if (idx < cap - 1) buf[idx++] = c;
    }
  }
  return stopSeen;
}

// Called between homing steps
bool checkStopDuringHoming() {
  bool a = serviceStream(Serial,  rxBufUsb,   rxIdxUsb,   sizeof(rxBufUsb),   true);
  bool b = serviceStream(Serial2, rxBufUart2, rxIdxUart2, sizeof(rxBufUart2), true);
  return a || b;
}

// ─── Full Homing Routine (Shared Switch on Pin 25) ─────────────
// Both motors move together to the single limit switch:
//   1. move toward the switch until pressed
//   2. pause 3 seconds
//   3. back off the opposite way until the switch is released
//   4. this point becomes the home pose (both step counters = 0)
bool runHomingSequence(bool searchCW) {
  currentState = STATE_HOMING;
  enableDrivers(true);

  bool alreadyPressed = isLimitSwitchPressed();

  // Phase 1: Toward switch (skipped if it is already pressed)
  if (!alreadyPressed) {
    emitLine(searchCW ? "EVT,HOMING,CW" : "EVT,HOMING,CCW");
    long stepsTakenCW = 0;

    while (!isLimitSwitchPressed()) {
      if (checkStopDuringHoming()) {
        currentState = STATE_UNHOMED;
        emitLine("OK,STOP");
        return false;
      }

      stepBothMotors(searchCW, searchCW);
      stepsTakenCW++;

      if (stepsTakenCW >= HOMING_MAX_STEPS_CW) {
        currentState = STATE_FAULT;
        currentFaultCode = searchCW ? "HOME_TIMEOUT_CW" : "HOME_TIMEOUT_CCW";
        emitLine(String("EVT,FAULT,") + currentFaultCode);
        return false;
      }
    }
  }

  // Phase 2: Pause 3 seconds
  emitLine("EVT,HOMING,PAUSE");
  unsigned long pauseStart = millis();
  while (millis() - pauseStart < 3000) {
    if (checkStopDuringHoming()) {
      currentState = STATE_UNHOMED;
      emitLine("OK,STOP");
      return false;
    }
    delay(10);
  }

  // Phase 3: Back off in the opposite direction until the switch is released
  bool backOffCW = !searchCW;
  emitLine(backOffCW ? "EVT,HOMING,BACKOFF_CW" : "EVT,HOMING,BACKOFF_CCW");
  long stepsTakenCCW = 0;

  while (isLimitSwitchPressed()) {
    if (checkStopDuringHoming()) {
      currentState = STATE_UNHOMED;
      emitLine("OK,STOP");
      return false;
    }

    stepBothMotors(backOffCW, backOffCW);
    stepsTakenCCW++;

    if (stepsTakenCCW >= HOMING_MAX_STEPS_CCW) {
      currentState = STATE_FAULT;
      currentFaultCode = backOffCW ? "HOME_TIMEOUT_CW" : "HOME_TIMEOUT_CCW";
      emitLine(String("EVT,FAULT,") + currentFaultCode);
      return false;
    }
  }

  // Zero both positions at home
  baseStepper.setCurrentPosition(0);
  shoulderStepper.setCurrentPosition(0);

  currentState = STATE_READY;
  currentFaultCode = "";
  lastRxTimeMs = millis();

  String homedEvt = "EVT,HOMED," + String(BASE_HOME_ANGLE, 2) + "," + String(SHOULDER_HOME_ANGLE, 2);
  emitLine(homedEvt);
  return true;
}

// ─── Command Parser ────────────────────────────────────────────
void handleCommand(const char* rawCmd) {
  String cmd = String(rawCmd);
  cmd.trim();
  if (cmd.length() == 0) return;

  lastRxTimeMs = millis();
  String upperCmd = cmd;
  upperCmd.toUpperCase();

  // 1. PING (Heartbeat)
  if (upperCmd == "PING") {
    emitLine("PONG");
    return;
  }

  // 2. STATUS
  if (upperCmd == "STATUS") {
    sendStatus();
    return;
  }

  // 3. STOP (allowed in any state): halt at once, keep holding torque
  if (upperCmd == "STOP") {
    haltSteppers();
    currentState = STATE_STOPPED;
    enableDrivers(true);
    emitLine("OK");
    return;
  }

  // 4. CLEAR (leave STOPPED, return to READY, position is kept)
  if (upperCmd == "CLEAR") {
    if (currentState == STATE_STOPPED) {
      currentState = STATE_READY;
      emitLine("OK");
    } else {
      emitLine("ERR,BAD_CMD");
    }
    return;
  }

  // 5. HOME: both motors together to the single shared limit switch
  if (upperCmd == "HOME" || upperCmd == "HOME,CW" || upperCmd == "HOME,CCW") {
    if (currentState == STATE_HOMING) {
      emitLine("ERR,BUSY_HOMING");
      return;
    }
    emitLine("OK");
    bool searchCW = (upperCmd != "HOME,CCW");
    runHomingSequence(searchCW);
    return;
  }

  // 6. SPEED,<stepsPerSec> (allowed in READY, UNHOMED)
  if (upperCmd.startsWith("SPEED,")) {
    if (currentState != STATE_READY && currentState != STATE_UNHOMED) {
      emitLine("ERR,BAD_CMD");
      return;
    }
    float newSpeed = upperCmd.substring(6).toFloat();
    if (newSpeed < MIN_SPEED_CLAMP || newSpeed > MAX_SPEED_CLAMP) {
      emitLine("ERR,BAD_ARG");
      return;
    }
    baseStepper.setMaxSpeed(newSpeed);
    shoulderStepper.setMaxSpeed(newSpeed);
    emitLine("OK");
    return;
  }

  // 7. Motion Commands: M,b,s or B,a or S,a
  bool isM = upperCmd.startsWith("M,");
  bool isB = upperCmd.startsWith("B,");
  bool isS = upperCmd.startsWith("S,");

  if (isM || isB || isS) {
    if (currentState == STATE_UNHOMED) { emitLine("ERR,NOT_HOMED"); return; }
    if (currentState == STATE_STOPPED) { emitLine("ERR,STOPPED"); return; }
    if (currentState == STATE_HOMING)  { emitLine("ERR,BUSY_HOMING"); return; }
    if (currentState == STATE_FAULT)   { emitLine("ERR,FAULT"); return; }

    float targetBase = getCurrentBaseAngle();
    float targetShoulder = getCurrentShoulderAngle();

    if (isM) {
      int comma1 = cmd.indexOf(',');
      int comma2 = cmd.indexOf(',', comma1 + 1);
      if (comma1 == -1 || comma2 == -1) {
        emitLine("ERR,BAD_ARG");
        return;
      }
      targetBase = cmd.substring(comma1 + 1, comma2).toFloat();
      targetShoulder = cmd.substring(comma2 + 1).toFloat();
    } else if (isB) {
      int comma = cmd.indexOf(',');
      if (comma == -1) { emitLine("ERR,BAD_ARG"); return; }
      targetBase = cmd.substring(comma + 1).toFloat();
    } else if (isS) {
      int comma = cmd.indexOf(',');
      if (comma == -1) { emitLine("ERR,BAD_ARG"); return; }
      targetShoulder = cmd.substring(comma + 1).toFloat();
    }

    // Validate limits
    if (targetBase < BASE_MIN_ANGLE || targetBase > BASE_MAX_ANGLE ||
        targetShoulder < SHOULDER_MIN_ANGLE || targetShoulder > SHOULDER_MAX_ANGLE) {
      emitLine("ERR,BAD_ARG");
      return;
    }

    // Convert angles to steps
    long bSteps = angleToSteps(targetBase, BASE_HOME_ANGLE, getBaseStepsPerDeg(), BASE_SIGN);
    long sSteps = angleToSteps(targetShoulder, SHOULDER_HOME_ANGLE, getShoulderStepsPerDeg(), SHOULDER_SIGN);

    baseStepper.moveTo(bSteps);
    shoulderStepper.moveTo(sSteps);

    if (baseStepper.distanceToGo() != 0 || shoulderStepper.distanceToGo() != 0) {
      currentState = STATE_MOVING;
    } else {
      currentState = STATE_READY;
    }

    emitLine("OK");
    return;
  }

  // 8. STEPS,<baseAbsSteps>,<shoulderAbsSteps> (debug)
  if (upperCmd.startsWith("STEPS,")) {
    if (currentState == STATE_UNHOMED) { emitLine("ERR,NOT_HOMED"); return; }
    if (currentState == STATE_STOPPED) { emitLine("ERR,STOPPED"); return; }
    if (currentState == STATE_HOMING)  { emitLine("ERR,BUSY_HOMING"); return; }
    if (currentState == STATE_FAULT)   { emitLine("ERR,FAULT"); return; }

    int comma1 = cmd.indexOf(',');
    int comma2 = cmd.indexOf(',', comma1 + 1);
    if (comma1 == -1 || comma2 == -1) { emitLine("ERR,BAD_ARG"); return; }

    long bSteps = cmd.substring(comma1 + 1, comma2).toInt();
    long sSteps = cmd.substring(comma2 + 1).toInt();

    baseStepper.moveTo(bSteps);
    shoulderStepper.moveTo(sSteps);

    if (baseStepper.distanceToGo() != 0 || shoulderStepper.distanceToGo() != 0) {
      currentState = STATE_MOVING;
    } else {
      currentState = STATE_READY;
    }

    emitLine("OK");
    return;
  }

  emitLine("ERR,BAD_CMD");
}

// ─── Stream Line Readers ───────────────────────────────────────
void pollSerialStreams() {
  serviceStream(Serial,  rxBufUsb,   rxIdxUsb,   sizeof(rxBufUsb),   false);
  serviceStream(Serial2, rxBufUart2, rxIdxUart2, sizeof(rxBufUart2), false);
}

// ─── Setup ─────────────────────────────────────────────────────
void setup() {
  Serial.begin(115200);
  Serial2.begin(115200, SERIAL_8N1, 16, 17); // RX2 = GPIO 16, TX2 = GPIO 17

  pinMode(PIN_ENABLE, OUTPUT);
  pinMode(PIN_LIMIT_SWITCH, INPUT_PULLUP);

  // Motors start enabled (holding torque) to prevent the arm dropping
  enableDrivers(true);

  // AccelStepper acceleration & speed
  baseStepper.setMaxSpeed(DEFAULT_MAX_SPEED);
  baseStepper.setAcceleration(BASE_ACCEL);

  shoulderStepper.setMaxSpeed(DEFAULT_MAX_SPEED);
  shoulderStepper.setAcceleration(SHOULDER_ACCEL);

  currentState = STATE_UNHOMED;
  lastRxTimeMs = millis();

  emitLine("EVT,BOOT");
  emitLine("INFO,READY_TO_HOME");
}

// ─── Main Loop ─────────────────────────────────────────────────
void loop() {
  // 1. Process UART / Serial commands
  pollSerialStreams();

  // 2. Run Stepper Stepping Engine
  if (currentState == STATE_MOVING || currentState == STATE_READY) {
    bool bRunning = baseStepper.run();
    bool sRunning = shoulderStepper.run();

    if (currentState == STATE_MOVING) {
      if (!bRunning && !sRunning && baseStepper.distanceToGo() == 0 && shoulderStepper.distanceToGo() == 0) {
        currentState = STATE_READY;
        String arrEvt = "EVT,ARRIVED," + String(getCurrentBaseAngle(), 2) + "," + String(getCurrentShoulderAngle(), 2);
        emitLine(arrEvt);
      }

      // Watchdog: if no packet received for 3 seconds while MOVING
      else if (millis() - lastRxTimeMs > WATCHDOG_TIMEOUT_MS) {
        haltSteppers();
        currentState = STATE_FAULT;
        currentFaultCode = "LINK_LOST";
        emitLine("EVT,FAULT,LINK_LOST");
      }
    }
  }

  // 3. Periodic Status Telemetry
  unsigned long now = millis();
  unsigned long telemetryInterval = (currentState == STATE_MOVING) ? TELEMETRY_MOVING_MS : TELEMETRY_IDLE_MS;

  if (now - lastTelemetryMs >= telemetryInterval) {
    lastTelemetryMs = now;
    sendStatus();
  }
}
