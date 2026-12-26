# APPENDIX A  MAIN ESP32 FIRMWARE EXCERPTS

The listings below are copied from `robotic_arm_esp32.ino` (header version 2.0.0). Blank lines inside each range were removed to keep the listing compact.

## A.1 Stepper bridge and radio configuration

The bridge pins, the stepper state enumeration and the cached angles that the Main ESP32 mirrors are defined in one block so that the routing code has a single source of truth.

[[CODE]]
// --- Stepper Subsystem Bridge (UART2) ----------------------
#define PIN_STEPPER_RX2 16
#define PIN_STEPPER_TX2 17
#define STEPPER_BAUD    115200
enum BridgeStepperState {
  STEPPER_OFFLINE,
  STEPPER_UNHOMED,
  STEPPER_HOMING,
  STEPPER_READY,
  STEPPER_MOVING,
  STEPPER_STOPPED,
  STEPPER_FAULT
};
BridgeStepperState stepperState = STEPPER_OFFLINE;
float cachedBaseAngle     = 90.0f;
float cachedShoulderAngle = 90.0f;
unsigned long lastStepperRxMs   = 0;
unsigned long lastStepperPingMs = 0;
volatile bool stepperArrived    = false;
String stepperFaultCode         = "";
// --- PCA9685 Servo Driver ----------------------------------
Adafruit_PWMServoDriver pwm = Adafruit_PWMServoDriver(0x40);
[[/CODE]]

## A.2 Joint routing and state gating

`setJointAngle()` is the only function that routes a joint command. Channels 0 and 1 are converted to `B,<angle>` or `S,<angle>` lines for the stepper controller after the state gate; channels 2 to 4 are range-checked and written to the PCA9685.

[[CODE]]
// --- Single Routing Point: setJointAngle() -----------------
bool isStepperReady() {
  return (stepperState == STEPPER_READY || stepperState == STEPPER_MOVING);
}
const char* getStepperStateStr() {
  switch (stepperState) {
    case STEPPER_OFFLINE: return "OFFLINE";
    case STEPPER_UNHOMED: return "UNHOMED";
    case STEPPER_HOMING:  return "HOMING";
    case STEPPER_READY:   return "READY";
    case STEPPER_MOVING:  return "MOVING";
    case STEPPER_STOPPED: return "STOPPED";
    case STEPPER_FAULT:   return "FAULT";
    default:              return "UNKNOWN";
  }
}
bool setJointAngle(int idx, float angle) {
  if (idx < 0 || idx >= SERVO_COUNT) {
    sendToHosts("ERROR,INVALID_CHANNEL");
    return false;
  }
  // Route Base (ch0) and Shoulder (ch1) to Stepper ESP
  if (idx == 0 || idx == 1) {
    if (stepperState == STEPPER_OFFLINE) {
      sendToHosts("ERROR,STEPPER_OFFLINE");
      return false;
    }
    if (stepperState == STEPPER_UNHOMED) {
      sendToHosts("ERROR,STEPPER_NOT_HOMED");
      return false;
    }
    if (stepperState == STEPPER_HOMING) {
      sendToHosts("ERROR,STEPPER_BUSY");
      return false;
    }
    if (stepperState == STEPPER_STOPPED || stopped) {
      sendToHosts("ERROR,STOP_ACTIVE");
      return false;
    }
    if (stepperState == STEPPER_FAULT) {
      sendToHosts("ERROR,STEPPER_FAULT");
      return false;
    }
    ServoConfig& s = servos[idx];
    if (angle < (float)s.minAngle || angle > (float)s.maxAngle) {
      sendToHosts("ERROR,ANGLE_LIMIT");
      return false;
    }
    stepperArrived = false;
    char cmdBuf[32];
    if (idx == 0) {
      snprintf(cmdBuf, sizeof(cmdBuf), "B,%.2f\n", angle);
      Serial2.print(cmdBuf);
      servos[0].currentAngle = (int)round(angle);
      cachedBaseAngle = angle;
    } else {
      snprintf(cmdBuf, sizeof(cmdBuf), "S,%.2f\n", angle);
      Serial2.print(cmdBuf);
      servos[1].currentAngle = (int)round(angle);
      cachedShoulderAngle = angle;
    }
    return true;
  }
  // Channels 2, 3, 4: PCA9685 servos
  int iAngle = (int)round(angle);
  ServoConfig& s = servos[idx];
  if (iAngle < s.minAngle || iAngle > s.maxAngle) {
    sendToHosts("ERROR,ANGLE_LIMIT");
    return false;
  }
  targetServoAngle[idx] = iAngle;
  setServoAngle(idx, iAngle);
  return true;
}
[[/CODE]]
