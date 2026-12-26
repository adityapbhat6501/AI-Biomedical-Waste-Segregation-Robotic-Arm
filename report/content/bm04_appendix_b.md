# APPENDIX B  STEPPER CONTROLLER FIRMWARE EXCERPTS

The listings below are copied from `stepper_controller_esp32.ino` (version 2.2.0), with blank lines removed.

## B.1 Pin map, motion constants and state enumeration

The pulse timing, the search limits, the acceleration values and the six states are all compile-time constants, which is why the test script can assert them directly.

[[CODE]]
#define PIN_BASE_STEP       21
#define PIN_BASE_DIR        18
#define PIN_SHOULDER_STEP   26
#define PIN_SHOULDER_DIR    27
#define PIN_ENABLE          23
#define PIN_LIMIT_SWITCH    25 // Single shared limit switch for both Base & Shoulder
inline bool isLimitSwitchPressed() {
  return digitalRead(PIN_LIMIT_SWITCH) == LOW;
}
// --- Stepper & Kinematics Configuration ------------------------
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
// --- State Machine ---------------------------------------------
enum StepperState {
  STATE_UNHOMED,
  STATE_HOMING,
  STATE_READY,
  STATE_MOVING,
  STATE_STOPPED,
  STATE_FAULT
};
[[/CODE]]

## B.2 Shared-switch homing routine

The routine implements the search, the three-second pause, the back-off and the zeroing of both counters. STOP is serviced in every phase, and a timeout raises a fault code.

[[CODE]]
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
[[/CODE]]
