/*
 * Robotic Arm Main ESP32 Controller Firmware
 * Hardware: ESP32 DevKit V1
 *   - Bluetooth Serial (SPP) for Web Dashboard
 *   - ESP-NOW for physical C3 Remote (joysticks)
 *   - I2C (Wire.begin(22, 21): SDA=22, SCL=21) -> PCA9685 -> Servos (Elbow ch2, Wrist ch3, Gripper ch4)
 *   - UART2 (GPIO 16 RX2, GPIO 17 TX2) -> Stepper ESP32 (Base & Shoulder NEMA17)
 * Version: 2.0.0 (Unified Bridge Architecture per PRD)
 */

#include <Arduino.h>
#include <Wire.h>
#include <Adafruit_PWMServoDriver.h>
#include <WiFi.h>
#include <esp_now.h>
#include <esp_wifi.h>

// ─── Bluetooth Configuration ───────────────────────────────
#define ENABLE_BLUETOOTH true

#if ENABLE_BLUETOOTH
  #include <BluetoothSerial.h>
  #if !defined(CONFIG_BT_ENABLED) || !defined(CONFIG_BLUEDROID_ENABLED)
    #error Bluetooth is not enabled! Please ensure Bluetooth is enabled in ESP32 board config
  #endif
  BluetoothSerial SerialBT;
#else
  struct NullBT {
    bool begin(const char*) { return true; }
    int available() { return 0; }
    int read() { return -1; }
    template <typename T> size_t print(T) { return 0; }
    template <typename T> size_t print(T, int) { return 0; }
    size_t println() { return 0; }
    template <typename T> size_t println(T) { return 0; }
    template <typename T> size_t println(T, int) { return 0; }
  };
  NullBT SerialBT;
#endif

#define BT_DEVICE_NAME "ESP32_RoboticArm"

// ─── Pickup Sensor Configuration ───────────────────────────
// 0 = None (default for compile; compiles out sensor logic entirely)
// 1 = Ultrasonic (HC-SR04 / HC-SR04P with TRIG & ECHO)
// 2 = IR Digital Input (single active-level detection pin)
// 3 = Future I2C distance sensor (VL53L0X placeholder, unassigned)
#define PICKUP_SENSOR_TYPE 0

// Hardware Pin Definitions (ADC1 / General GPIOs only)
// NEVER use GPIO 16, 17 (UART2 bridge) or 21, 22 (I2C PCA9685), or strapping pins 0, 2, 12, 15!
// NOTE: HC-SR04 ECHO outputs 5V logic and REQUIRES a voltage divider (e.g. 1k / 2k)
//       or level shifter before connecting to 3.3V ESP32 GPIO.
//       IR modules must be powered from 3.3V VCC or logic-level shifted.
#define PICKUP_PIN_A 32  // Ultrasonic TRIG or IR Digital Out
#define PICKUP_PIN_B 33  // Ultrasonic ECHO (for Ultrasonic mode only)

#define PICKUP_IR_ACTIVE_LOW true // Standard IR obstacle sensor pulls LOW on detection

enum PickupState {
  PICKUP_STATE_EMPTY = 0,
  PICKUP_STATE_PRESENT = 1,
  PICKUP_STATE_NOCAL = 2,
  PICKUP_STATE_ERROR = 3
};

// ─── Dual-Output Helper (BT + USB Serial) ───────────────────
void sendToHosts(const String& msg) {
  SerialBT.println(msg);
  Serial.println(msg);
}

void sendToHosts(const char* msg) {
  SerialBT.println(msg);
  Serial.println(msg);
}

// ─── Remote Protocol Configuration ─────────────────────────
#define REMOTE_PROTOCOL_VERSION 1
#define WIFI_CHANNEL 1                // Matches ESP32-C3 Remote
#define REMOTE_TIMEOUT_MS 3000
#define REMOTE_MAX_DEG_PER_TICK 0.7f
#define REMOTE_STEPPER_DEG_PER_TICK 1.0f
#define REMOTE_STEPPER_MAX_LEAD_DEG 5.0f

#pragma pack(push, 1)
struct RemotePacket {
  uint8_t  version;
  uint8_t  msgType;
  uint32_t seq;
  uint8_t  remoteEnabled;
  int16_t  axisBase;
  int16_t  axisShoulder;
  int16_t  axisElbow;
  int16_t  axisWrist;
  uint8_t  btnGripperOpen;
  uint8_t  btnGripperClose;
  uint8_t  btnHome;
  uint8_t  btnStop;
};
#pragma pack(pop)

// ─── Mode and Remote State ─────────────────────────────────
enum SystemMode {
  MODE_MANUAL = 0,
  MODE_AUTONOMOUS = 1,
  MODE_REMOTE = 2
};
SystemMode currentMode = MODE_MANUAL;

bool remoteConnected = false;
volatile unsigned long lastHeartbeatMs = 0;
float remoteTargets[5];
unsigned long lastRemoteStepperSendMs[2] = {0, 0};
float lastSentStepperAngle[2] = {90.0f, 90.0f};

// Shared between ESP-NOW callback and loop()
portMUX_TYPE packetMux = portMUX_INITIALIZER_UNLOCKED;
volatile bool newPacketAvailable = false;
volatile uint32_t rxCount = 0;
RemotePacket latestPacket;
volatile bool stopRequested = false;

// ─── Stepper Subsystem Bridge (UART2) ──────────────────────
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
float reportedBaseAngle   = 90.0f;
float reportedShoulderAngle = 90.0f;
unsigned long lastStepperRxMs   = 0;
unsigned long lastStepperPingMs = 0;
volatile bool stepperArrived    = false;
String stepperFaultCode         = "";

// ─── PCA9685 Servo Driver ──────────────────────────────────
Adafruit_PWMServoDriver pwm = Adafruit_PWMServoDriver(0x40);

#define PWM_FREQUENCY  50
#define SERVO_COUNT    5

#define MOVE_STEP_DEG  1
#define MOVE_DELAY_MS  20

struct ServoConfig {
  uint8_t  channel;
  int      minAngle;
  int      maxAngle;
  int      homeAngle;
  int      minPulse;
  int      maxPulse;
  int      currentAngle;
  const char* name;
};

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

volatile int targetServoAngle[SERVO_COUNT] = {90, 90, 155, 165, 58};

volatile bool stopped = false;

// ─── Unified Emergency Stop and Resume Routines ─────────────
void executeStop() {
  stopped = true;
  stopRequested = false;
  Serial2.println("STOP");
  for (int i = 2; i < SERVO_COUNT; i++) {
    targetServoAngle[i] = servos[i].currentAngle;
  }
}

void executeResume() {
  stopped = false;
  Serial2.println("CLEAR");
}

// Forward declaration
void linkService();

// ─── Safe Non-Blocking Delay ───────────────────────────────
void safeDelay(unsigned long ms) {
  unsigned long start = millis();
  while (millis() - start < ms) {
    linkService();
    delay(2);
  }
}

// ─── Radio Channel Lock ────────────────────────────────────
void lockChannel() {
  esp_wifi_set_promiscuous(true);
  esp_wifi_set_channel(WIFI_CHANNEL, WIFI_SECOND_CHAN_NONE);
  esp_wifi_set_promiscuous(false);
  esp_wifi_set_ps(WIFI_PS_NONE);
}

// ─── Servo PWM Conversion (Channels 2, 3, 4) ───────────────
uint16_t angleToPulse(int servoIdx, int angle) {
  ServoConfig& s = servos[servoIdx];
  float pulseUs = map(angle, s.minAngle, s.maxAngle, s.minPulse, s.maxPulse);
  float ticksPerUs = (PWM_FREQUENCY * 4096.0f) / 1000000.0f;
  return (uint16_t)(pulseUs * ticksPerUs);
}

void setServoAngle(int idx, int angle) {
  if (idx < 2) return; // Never drive channels 0 or 1 on PCA9685
  uint16_t ticks = angleToPulse(idx, angle);
  pwm.setPWM(servos[idx].channel, 0, ticks);
  servos[idx].currentAngle = angle;
}

// ─── Single Routing Point: setJointAngle() ─────────────────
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

// ─── Smooth Joint Movement (Non-blocking Target-based) ──────
void moveJointSmooth(int idx, float targetAngle) {
  if (idx == 0 || idx == 1) {
    // Stepper ESP's AccelStepper handles acceleration ramp internally!
    setJointAngle(idx, targetAngle);
    return;
  }

  int iAngle = (int)round(targetAngle);
  ServoConfig& s = servos[idx];
  if (iAngle < s.minAngle || iAngle > s.maxAngle) {
    sendToHosts("ERROR,ANGLE_LIMIT");
    return;
  }
  targetServoAngle[idx] = iAngle;
}

// ─── Smooth Joint Movement (Blocking) ──────────────────────
void moveJointSmoothBlocking(int idx, float targetAngle) {
  if (idx == 0 || idx == 1) {
    if (!setJointAngle(idx, targetAngle)) return;
    unsigned long t0 = millis();
    // Wait for EVT,ARRIVED from Stepper ESP or timeout/stopped
    while (!stepperArrived && (millis() - t0 < 10000) && !stopped) {
      safeDelay(20);
      if (stepperState == STEPPER_STOPPED || stepperState == STEPPER_FAULT || stepperState == STEPPER_OFFLINE) {
        break;
      }
    }
    return;
  }

  int target = (int)round(targetAngle);
  ServoConfig& s = servos[idx];
  if (target < s.minAngle || target > s.maxAngle) {
    sendToHosts("ERROR,ANGLE_LIMIT");
    return;
  }
  targetServoAngle[idx] = target;

  while (servos[idx].currentAngle != target) {
    if (stopped) return;

    int current = servos[idx].currentAngle;
    int step = (target > current) ? MOVE_STEP_DEG : -MOVE_STEP_DEG;
    current += step;
    if (step > 0 && current > target) current = target;
    if (step < 0 && current < target) current = target;

    setServoAngle(idx, current);
    safeDelay(MOVE_DELAY_MS);
  }
}

// ─── UART2 Stepper Link Service & Watchdog ─────────────────
char rxBufStepper[128];
uint8_t rxIdxStepper = 0;

void linkService() {
  // 1. Read incoming bytes from Stepper ESP over Serial2
  while (Serial2.available()) {
    char c = (char)Serial2.read();
    if (c == '\n' || c == '\r') {
      if (rxIdxStepper > 0) {
        rxBufStepper[rxIdxStepper] = '\0';
        String line = String(rxBufStepper);
        line.trim();
        rxIdxStepper = 0;

        if (line.length() > 0) {
          lastStepperRxMs = millis();

          // Transition from OFFLINE to ONLINE
          if (stepperState == STEPPER_OFFLINE) {
            stepperState = STEPPER_UNHOMED;
            sendToHosts("STP,EVT,ONLINE");
          }

          // Parse telemetry and events
          if (line.startsWith("ST,")) {
            // ST,<STATE>,<baseAngle>,<shoulderAngle>
            int c1 = line.indexOf(',');
            int c2 = line.indexOf(',', c1 + 1);
            int c3 = line.indexOf(',', c2 + 1);
            if (c1 != -1 && c2 != -1 && c3 != -1) {
              String stStr = line.substring(c1 + 1, c2);
              if (stStr == "UNHOMED")      stepperState = STEPPER_UNHOMED;
              else if (stStr == "HOMING")  stepperState = STEPPER_HOMING;
              else if (stStr == "READY")   stepperState = STEPPER_READY;
              else if (stStr == "MOVING")  stepperState = STEPPER_MOVING;
              else if (stStr == "STOPPED") stepperState = STEPPER_STOPPED;
              else if (stStr == "FAULT")   stepperState = STEPPER_FAULT;

              reportedBaseAngle = line.substring(c2 + 1, c3).toFloat();
              reportedShoulderAngle = line.substring(c3 + 1).toFloat();
              cachedBaseAngle = reportedBaseAngle;
              cachedShoulderAngle = reportedShoulderAngle;
              servos[0].currentAngle = (int)round(reportedBaseAngle);
              servos[1].currentAngle = (int)round(reportedShoulderAngle);
            }
            sendToHosts(String("STP,") + line);
          } else if (line == "EVT,BOOT") {
            stepperState = STEPPER_UNHOMED;
            sendToHosts("STP,EVT,BOOT");
            sendToHosts("STP,EVT,ONLINE");
          } else if (line.startsWith("EVT,HOMED,")) {
            stepperState = STEPPER_READY;
            int c1 = line.indexOf(',');
            int c2 = line.indexOf(',', c1 + 1);
            int c3 = line.indexOf(',', c2 + 1);
            if (c2 != -1 && c3 != -1) {
              reportedBaseAngle = line.substring(c2 + 1, c3).toFloat();
              reportedShoulderAngle = line.substring(c3 + 1).toFloat();
              cachedBaseAngle = reportedBaseAngle;
              cachedShoulderAngle = reportedShoulderAngle;
              servos[0].currentAngle = (int)round(reportedBaseAngle);
              servos[1].currentAngle = (int)round(reportedShoulderAngle);
            }
            sendToHosts(String("STP,") + line);
          } else if (line.startsWith("EVT,ARRIVED,")) {
            stepperArrived = true;
            stepperState = STEPPER_READY;
            int c1 = line.indexOf(',');
            int c2 = line.indexOf(',', c1 + 1);
            int c3 = line.indexOf(',', c2 + 1);
            if (c2 != -1 && c3 != -1) {
              reportedBaseAngle = line.substring(c2 + 1, c3).toFloat();
              reportedShoulderAngle = line.substring(c3 + 1).toFloat();
              cachedBaseAngle = reportedBaseAngle;
              cachedShoulderAngle = reportedShoulderAngle;
              servos[0].currentAngle = (int)round(reportedBaseAngle);
              servos[1].currentAngle = (int)round(reportedShoulderAngle);
            }
            sendToHosts(String("STP,") + line);
          } else if (line.startsWith("EVT,HOMING,")) {
            stepperState = STEPPER_HOMING;
            sendToHosts(String("STP,") + line);
          } else if (line.startsWith("EVT,FAULT,")) {
            stepperState = STEPPER_FAULT;
            stepperFaultCode = line.substring(10);
            sendToHosts(String("STP,") + line);
          } else if (line == "PONG") {
            // Heartbeat response
          } else {
            sendToHosts(String("STP,") + line);
          }
        }
      }
    } else {
      if (rxIdxStepper < sizeof(rxBufStepper) - 1) {
        rxBufStepper[rxIdxStepper++] = c;
      }
    }
  }

  // 2. Heartbeat Ping & Watchdog
  unsigned long now = millis();
  if (now - lastStepperPingMs >= 1000) {
    lastStepperPingMs = now;
    Serial2.println("PING");
  }

  // Link loss watchdog: 3 seconds without telemetry/reply
  if (stepperState != STEPPER_OFFLINE && (now - lastStepperRxMs > 3000)) {
    stepperState = STEPPER_OFFLINE;
    sendToHosts("STP,EVT,OFFLINE");
  }
}

// ─── Pickup Sensor Service & State (Main ESP32) ────────────
#if (PICKUP_SENSOR_TYPE == 1 || PICKUP_SENSOR_TYPE == 2)
bool sensorEnabled = false;
int baselineMm = -1;
int sensorThresholdMm = 30;
unsigned long sensorDebounceMs = 500;
PickupState currentState = PICKUP_STATE_NOCAL;
PickupState candidateState = PICKUP_STATE_NOCAL;
unsigned long candidateSinceMs = 0;
int lastRawMm = -1;
int consecutiveErrors = 0;
unsigned long lastSampleMs = 0;
unsigned long lastTelemetryMs = 0;

void initPickupSensorHardware() {
#if (PICKUP_SENSOR_TYPE == 1)
  pinMode(PICKUP_PIN_A, OUTPUT); // TRIG
  digitalWrite(PICKUP_PIN_A, LOW);
  pinMode(PICKUP_PIN_B, INPUT);  // ECHO (through divider to 3.3V)
#elif (PICKUP_SENSOR_TYPE == 2)
  pinMode(PICKUP_PIN_A, INPUT_PULLUP); // IR digital pin (powered 3.3V)
#endif
}

// Ultrasonic single sample with <= 10000 us timeout (~1.7m max range, <=10ms block)
int sampleUltrasonicSingleMm() {
  digitalWrite(PICKUP_PIN_A, LOW);
  delayMicroseconds(2);
  digitalWrite(PICKUP_PIN_A, HIGH);
  delayMicroseconds(10);
  digitalWrite(PICKUP_PIN_A, LOW);

  unsigned long durationUs = pulseIn(PICKUP_PIN_B, HIGH, 10000); // <= 10ms max!
  if (durationUs == 0) return -1;
  // Speed of sound = 343 m/s = 0.343 mm/us / 2
  return (int)(durationUs * 0.1715f);
}

// Median of up to 5 valid ultrasonic samples
int readUltrasonicMedian5Mm() {
  int samples[5];
  int count = 0;
  for (int i = 0; i < 5; i++) {
    int mm = sampleUltrasonicSingleMm();
    if (mm > 15 && mm < 2000) {
      samples[count++] = mm;
    }
    delayMicroseconds(200);
  }
  if (count == 0) return -1;

  // Simple sort
  for (int i = 0; i < count - 1; i++) {
    for (int j = i + 1; j < count; j++) {
      if (samples[j] < samples[i]) {
        int t = samples[i];
        samples[i] = samples[j];
        samples[j] = t;
      }
    }
  }
  return samples[count / 2];
}

void calibrateSensorBaseline() {
#if (PICKUP_SENSOR_TYPE == 1)
  int samples[15];
  int count = 0;
  for (int i = 0; i < 15; i++) {
    int mm = sampleUltrasonicSingleMm();
    if (mm > 15 && mm < 2000) {
      samples[count++] = mm;
    }
    delayMicroseconds(500);
  }
  if (count >= 5) {
    for (int i = 0; i < count - 1; i++) {
      for (int j = i + 1; j < count; j++) {
        if (samples[j] < samples[i]) {
          int t = samples[i];
          samples[i] = samples[j];
          samples[j] = t;
        }
      }
    }
    baselineMm = samples[count / 2];
    currentState = PICKUP_STATE_EMPTY;
    candidateState = PICKUP_STATE_EMPTY;
    candidateSinceMs = millis();
    sendToHosts(String("OK,SENSOR,CAL,") + String(baselineMm));
  } else {
    sendToHosts("ERROR,CAL_FAILED");
  }
#elif (PICKUP_SENSOR_TYPE == 2)
  baselineMm = 1; // IR calibrated
  currentState = PICKUP_STATE_EMPTY;
  candidateState = PICKUP_STATE_EMPTY;
  candidateSinceMs = millis();
  sendToHosts("OK,SENSOR,CAL,1");
#endif
}

void pickupSensorService() {
  if (!sensorEnabled) return;
  unsigned long now = millis();

  // Rate-limit sampling to 10 Hz (every 100 ms)
  if (now - lastSampleMs < 100) return;
  lastSampleMs = now;

  PickupState instantState = PICKUP_STATE_EMPTY;
  int currentMm = -1;

#if (PICKUP_SENSOR_TYPE == 1)
  currentMm = readUltrasonicMedian5Mm();
  lastRawMm = currentMm;
  if (currentMm == -1) {
    consecutiveErrors++;
    if (consecutiveErrors >= 10) {
      currentState = PICKUP_STATE_ERROR;
      sendToHosts("SENS,EVT,ERROR,NO_ECHO");
      consecutiveErrors = 0;
    }
    return;
  } else {
    consecutiveErrors = 0;
    if (baselineMm <= 0) {
      instantState = PICKUP_STATE_NOCAL;
    } else if (currentMm <= (baselineMm - sensorThresholdMm)) {
      instantState = PICKUP_STATE_PRESENT;
    } else {
      instantState = PICKUP_STATE_EMPTY;
    }
  }
#elif (PICKUP_SENSOR_TYPE == 2)
  int rawPin = digitalRead(PICKUP_PIN_A);
  bool active = PICKUP_IR_ACTIVE_LOW ? (rawPin == LOW) : (rawPin == HIGH);
  currentMm = active ? 0 : 1;
  lastRawMm = currentMm;
  consecutiveErrors = 0;
  if (baselineMm <= 0) {
    instantState = PICKUP_STATE_NOCAL;
  } else {
    instantState = active ? PICKUP_STATE_PRESENT : PICKUP_STATE_EMPTY;
  }
#endif

  // Debouncing logic
  if (instantState != candidateState) {
    candidateState = instantState;
    candidateSinceMs = now;
  } else {
    if ((now - candidateSinceMs >= sensorDebounceMs) && (currentState != candidateState)) {
      currentState = candidateState;
      if (currentState == PICKUP_STATE_PRESENT) {
        sendToHosts("SENS,EVT,PRESENT");
      } else if (currentState == PICKUP_STATE_EMPTY) {
        sendToHosts("SENS,EVT,EMPTY");
      }
    }
  }

  // Periodic Telemetry at most 5 per second (every 200 ms)
  if (now - lastTelemetryMs >= 200) {
    lastTelemetryMs = now;
    String typeStr = (PICKUP_SENSOR_TYPE == 1) ? "ultrasonic" : "ir";
    String stStr = (currentState == PICKUP_STATE_PRESENT) ? "PRESENT" :
                   ((currentState == PICKUP_STATE_EMPTY) ? "EMPTY" :
                   ((currentState == PICKUP_STATE_NOCAL) ? "NOCAL" : "ERROR"));
    sendToHosts(String("SENS,") + typeStr + "," + String(lastRawMm) + "," + stStr);
  }
}
#endif

// ─── Command Parser (Web / Bluetooth / USB) ────────────────
void handleCommand(String cmd) {
  cmd.trim();
  if (cmd.length() == 0) return;

  if (cmd == "PING") {
    sendToHosts("PONG");
    return;
  }

  // ── SENSOR Commands for Pickup Sensor ──────────────────────
  if (cmd.startsWith("SENSOR") || cmd.startsWith("sensor")) {
    String upper = cmd;
    upper.toUpperCase();
#if (PICKUP_SENSOR_TYPE == 0)
    sendToHosts("ERROR,SENSOR_DISABLED");
    return;
#elif (PICKUP_SENSOR_TYPE == 1 || PICKUP_SENSOR_TYPE == 2)
    if (upper == "SENSOR,ON") {
      sensorEnabled = true;
      consecutiveErrors = 0;
      sendToHosts("OK,SENSOR,ON");
      return;
    }
    if (upper == "SENSOR,OFF") {
      sensorEnabled = false;
      sendToHosts("OK,SENSOR,OFF");
      return;
    }
    if (upper == "SENSOR,CAL") {
      calibrateSensorBaseline();
      return;
    }
    if (upper.startsWith("SENSOR,SET,")) {
      int c1 = upper.indexOf(',', 7);
      if (c1 != -1) {
        int th = upper.substring(11, c1).toInt();
        unsigned long db = (unsigned long)upper.substring(c1 + 1).toInt();
        if (th > 0) sensorThresholdMm = th;
        if (db > 0) sensorDebounceMs = db;
        sendToHosts(String("OK,SENSOR,SET,") + String(sensorThresholdMm) + "," + String(sensorDebounceMs));
        return;
      }
      sendToHosts("ERROR,BAD_ARG");
      return;
    }
    if (upper == "SENSOR,STATUS") {
      String tStr = (PICKUP_SENSOR_TYPE == 1) ? "ultrasonic" : "ir";
      String sStr = (currentState == PICKUP_STATE_PRESENT) ? "PRESENT" :
                    ((currentState == PICKUP_STATE_EMPTY) ? "EMPTY" :
                    ((currentState == PICKUP_STATE_NOCAL) ? "NOCAL" : "ERROR"));
      sendToHosts(String("OK,SENSOR,") + tStr + "," + String(sensorEnabled ? "ON" : "OFF") + "," +
                  String(baselineMm) + "," + String(sensorThresholdMm) + "," +
                  String(sensorDebounceMs) + "," + sStr);
      return;
    }
    sendToHosts("ERROR,UNKNOWN_SENSOR_CMD");
    return;
#elif (PICKUP_SENSOR_TYPE == 3)
    // Future I2C Distance Sensor (e.g. VL53L0X) placeholder
    sendToHosts("ERROR,SENSOR_NOT_IMPLEMENTED");
    return;
#else
    sendToHosts("ERROR,SENSOR_DISABLED");
    return;
#endif
  }

  // STATUS reply: format STATUS,a0,a1,a2,a3,a4
  // Entries 0 and 1 come from cached stepper angles!
  if (cmd == "STATUS") {
    String st = "STATUS," + String((int)round(cachedBaseAngle)) + "," +
                String((int)round(cachedShoulderAngle)) + "," +
                String(servos[2].currentAngle) + "," +
                String(servos[3].currentAngle) + "," +
                String(servos[4].currentAngle);
    sendToHosts(st);
    return;
  }

  // STP,* passthrough commands from host to Stepper ESP
  if (cmd.startsWith("STP,")) {
    String subCmd = cmd.substring(4);
    subCmd.trim();
    if (subCmd.length() > 0) {
      Serial2.println(subCmd);
    }
    return;
  }

  // HOME command: moves all joints to saved home angles
  if (cmd == "HOME") {
    if (stopped) {
      sendToHosts("ERROR,STOP_ACTIVE");
      return;
    }
    // Base & Shoulder steppers
    if (isStepperReady()) {
      moveJointSmoothBlocking(0, servos[0].homeAngle);
      moveJointSmoothBlocking(1, servos[1].homeAngle);
    } else {
      sendToHosts("WARN,STEPPERS_NOT_HOMED_SKIPPED");
    }
    // Servos
    for (int i = 2; i < SERVO_COUNT; i++) {
      moveJointSmoothBlocking(i, servos[i].homeAngle);
    }
    sendToHosts("OK,HOME");
    return;
  }

  if (cmd == "STOP") {
    executeStop();
    sendToHosts("OK,STOP");
    return;
  }

  if (cmd == "RESUME") {
    executeResume();
    sendToHosts("OK,RESUME");
    return;
  }

  if (cmd == "MODE" || cmd == "MODE,GET") {
    String mStr = "MODE,";
    if (currentMode == MODE_MANUAL) mStr += "MANUAL";
    else if (currentMode == MODE_AUTONOMOUS) mStr += "AUTONOMOUS";
    else mStr += "REMOTE";
    sendToHosts(mStr);
    return;
  }

  if (cmd == "MODE,MANUAL") {
    currentMode = MODE_MANUAL;
    sendToHosts("OK,MODE,MANUAL");
    return;
  }

  if (cmd == "MODE,AUTONOMOUS") {
    currentMode = MODE_AUTONOMOUS;
    sendToHosts("OK,MODE,AUTONOMOUS");
    return;
  }

  if (cmd == "MODE,REMOTE") {
    currentMode = MODE_REMOTE;
    remoteTargets[0] = reportedBaseAngle;
    remoteTargets[1] = reportedShoulderAngle;
    lastSentStepperAngle[0] = reportedBaseAngle;
    lastSentStepperAngle[1] = reportedShoulderAngle;
    for (int i = 2; i < SERVO_COUNT; i++) {
      remoteTargets[i] = (float)servos[i].currentAngle;
    }
    sendToHosts("OK,MODE,REMOTE");
    return;
  }

  // Remote mode locks out website movement commands
  if (currentMode == MODE_REMOTE) {
    if (cmd.startsWith("SET,") || cmd.startsWith("SETIMM,") || cmd.startsWith("SETBLK,") ||
        cmd == "HOME" || cmd.startsWith("PICK") || cmd.startsWith("DROP_")) {
      sendToHosts("ERROR,REMOTE_ACTIVE");
      return;
    }
  }

  // ── SET / SETIMM / SETBLK ────────────────────────────────
  bool isSet    = cmd.startsWith("SET,");
  bool isSetImm = cmd.startsWith("SETIMM,");
  bool isSetBlk = cmd.startsWith("SETBLK,");

  if (isSet || isSetImm || isSetBlk) {
    if (stopped) {
      sendToHosts("ERROR,STOP_ACTIVE");
      return;
    }

    int firstComma  = cmd.indexOf(',');
    int secondComma = cmd.indexOf(',', firstComma + 1);
    if (firstComma == -1 || secondComma == -1) {
      sendToHosts("ERROR,INVALID_COMMAND");
      return;
    }

    int channel = cmd.substring(firstComma + 1, secondComma).toInt();
    float angle = cmd.substring(secondComma + 1).toFloat();

    if (channel < 0 || channel >= SERVO_COUNT) {
      sendToHosts("ERROR,INVALID_CHANNEL");
      return;
    }

    bool ok = false;
    if (isSetImm)      ok = setJointAngle(channel, angle);
    else if (isSetBlk) { moveJointSmoothBlocking(channel, angle); ok = true; }
    else               { moveJointSmooth(channel, angle); ok = true; }

    if (ok) {
      String resp = "OK," + String(channel) + "," + String((int)round(angle));
      sendToHosts(resp);
    }
    return;
  }

  // ── PICK / PICK,<base>,<shoulder>,<elbow>,<wrist> ────────
  if (cmd.startsWith("PICK")) {
    if (stopped) {
      sendToHosts("ERROR,STOP_ACTIVE");
      return;
    }
    if (!isStepperReady()) {
      sendToHosts("ERROR,STEPPER_NOT_HOMED");
      return;
    }

    int pBase     = 90;
    int pShoulder = 60;
    int pElbow    = 110;
    int pWrist    = 70;

    if (cmd.startsWith("PICK,")) {
      int c1 = cmd.indexOf(',');
      int c2 = cmd.indexOf(',', c1 + 1);
      int c3 = cmd.indexOf(',', c2 + 1);
      int c4 = cmd.indexOf(',', c3 + 1);
      if (c1 != -1 && c2 != -1 && c3 != -1 && c4 != -1) {
        pBase     = cmd.substring(c1 + 1, c2).toInt();
        pShoulder = cmd.substring(c2 + 1, c3).toInt();
        pElbow    = cmd.substring(c3 + 1, c4).toInt();
        pWrist    = cmd.substring(c4 + 1).toInt();
      }
    }

    setJointAngle(4, 85); // open gripper
    safeDelay(400);

    moveJointSmoothBlocking(0, pBase);

    int hShoulder = (pShoulder + 14 > 150) ? 150 : (pShoulder + 14);
    int hElbow    = (pElbow + 12 > 160) ? 160 : (pElbow + 12);
    moveJointSmoothBlocking(1, hShoulder);
    moveJointSmoothBlocking(2, hElbow);
    moveJointSmoothBlocking(3, pWrist);
    safeDelay(500);

    moveJointSmoothBlocking(1, pShoulder);
    moveJointSmoothBlocking(2, pElbow);
    safeDelay(400);

    setJointAngle(4, 25); // close gripper
    safeDelay(500);

    moveJointSmoothBlocking(1, 90);
    moveJointSmoothBlocking(2, 150);
    moveJointSmoothBlocking(3, 165);

    sendToHosts("OK,PICK");
    sendToHosts("STATUS:DONE");
    return;
  }

  // ── DROP_RED / DROP_YELLOW / DROP_BLUE ───────────────────
  if (cmd == "DROP_RED" || cmd == "DROP_YELLOW" || cmd == "DROP_BLUE") {
    if (stopped) {
      sendToHosts("ERROR,STOP_ACTIVE");
      return;
    }
    if (!isStepperReady()) {
      sendToHosts("ERROR,STEPPER_NOT_HOMED");
      return;
    }

    int dropBase = (cmd == "DROP_RED") ? 45 : ((cmd == "DROP_YELLOW") ? 135 : 15);

    moveJointSmoothBlocking(0, dropBase);
    safeDelay(400);

    setJointAngle(4, 85); // open gripper
    safeDelay(500);

    sendToHosts(String("OK,") + cmd);
    sendToHosts("STATUS:DONE");
    return;
  }

  sendToHosts("ERROR,INVALID_COMMAND");
}

// ─── ESP-NOW Receive Callback ──────────────────────────────
static void storeRemotePacket(const uint8_t *incomingData, int len) {
  if (len != sizeof(RemotePacket)) return;
  const RemotePacket* pkt = (const RemotePacket*)incomingData;
  if (pkt->version != REMOTE_PROTOCOL_VERSION) return;

  if (pkt->btnStop) {
    stopped = true;
    stopRequested = true;
  }

  portENTER_CRITICAL(&packetMux);
  memcpy((void*)&latestPacket, incomingData, sizeof(RemotePacket));
  newPacketAvailable = true;
  lastHeartbeatMs = millis();
  rxCount++;
  portEXIT_CRITICAL(&packetMux);
}

#if defined(ESP_ARDUINO_VERSION_MAJOR) && (ESP_ARDUINO_VERSION_MAJOR >= 3)
void onDataRecv(const esp_now_recv_info_t *info, const uint8_t *incomingData, int len) {
  (void)info;
  storeRemotePacket(incomingData, len);
}
#else
void onDataRecv(const uint8_t *mac, const uint8_t *incomingData, int len) {
  (void)mac;
  storeRemotePacket(incomingData, len);
}
#endif

// ─── Setup ─────────────────────────────────────────────────
void setup() {
  Serial.begin(115200);
  delay(500);

  Serial.println("\n==========================================");
  Serial.println("  ROBOTIC ARM UNIFIED CONTROLLER V2.0    ");
  Serial.println("==========================================");

  // 1. Initialize UART2 link to Stepper ESP32
  Serial2.begin(STEPPER_BAUD, SERIAL_8N1, PIN_STEPPER_RX2, PIN_STEPPER_TX2);
  stepperState = STEPPER_OFFLINE;
  lastStepperRxMs = millis();
  lastStepperPingMs = millis();
  Serial.println("INFO,UART2_STEPPER_BRIDGE_INIT_DONE");

  // 2. Bluetooth Serial
  SerialBT.begin(BT_DEVICE_NAME);
  Serial.print("INFO,BLUETOOTH_NAME,");
  Serial.println(BT_DEVICE_NAME);

  // 3. Wi-Fi and ESP-NOW
  WiFi.mode(WIFI_STA);
  WiFi.disconnect();
  delay(100);
  lockChannel();

  uint8_t staMac[6];
  esp_wifi_get_mac(WIFI_IF_STA, staMac);
  char macAddressStr[18];
  snprintf(macAddressStr, sizeof(macAddressStr), "%02X:%02X:%02X:%02X:%02X:%02X",
           staMac[0], staMac[1], staMac[2], staMac[3], staMac[4], staMac[5]);
  Serial.print(">>> MAIN ESP32 MAC ADDRESS: ");
  Serial.println(macAddressStr);

  if (esp_now_init() == ESP_OK) {
    esp_now_register_recv_cb(onDataRecv);
    Serial.println("INFO,ESPNOW_INIT_DONE");
  } else {
    Serial.println("ERROR,ESPNOW_INIT_FAILED");
  }

  // 4. I2C and PCA9685 Auto-Detection & Initialization
  bool pcaFound = false;
  int sdaPin = 22, sclPin = 21;

  // Try SDA=22, SCL=21 first
  Wire.begin(22, 21);
  delay(10);
  Wire.beginTransmission(0x40);
  if (Wire.endTransmission() == 0) {
    pcaFound = true;
    sdaPin = 22; sclPin = 21;
  } else {
    // Try SDA=21, SCL=22 (Standard ESP32 I2C pins)
    Wire.begin(21, 22);
    delay(10);
    Wire.beginTransmission(0x40);
    if (Wire.endTransmission() == 0) {
      pcaFound = true;
      sdaPin = 21; sclPin = 22;
    }
  }

  if (pcaFound) {
    Serial.printf("INFO,PCA9685_FOUND_ON_SDA_%d_SCL_%d\n", sdaPin, sclPin);
    sendToHosts(String("INFO,PCA9685_FOUND,SDA=") + String(sdaPin) + ",SCL=" + String(sclPin));
  } else {
    Serial.println("WARN,PCA9685_NOT_RESPONDING_AT_0x40");
    sendToHosts("WARN,PCA9685_NOT_FOUND");
    // Scan bus on current Wire pins to see what's connected
    for (uint8_t addr = 1; addr < 127; addr++) {
      Wire.beginTransmission(addr);
      if (Wire.endTransmission() == 0) {
        Serial.printf("INFO,I2C_DEVICE_AT_0x%02X\n", addr);
      }
    }
  }

  pwm.begin();
  pwm.setOscillatorFrequency(25000000);
  pwm.setPWMFreq(PWM_FREQUENCY);
  delay(100);
  Serial.println("INFO,PCA9685_INIT_DONE");

  // Move servos (ch2, ch3, ch4) to home angles
  for (int i = 0; i < SERVO_COUNT; i++) {
    targetServoAngle[i] = servos[i].homeAngle;
  }
  setServoAngle(2, servos[2].homeAngle);
  setServoAngle(3, servos[3].homeAngle);
  setServoAngle(4, servos[4].homeAngle);

  remoteTargets[0] = reportedBaseAngle;
  remoteTargets[1] = reportedShoulderAngle;
  lastSentStepperAngle[0] = reportedBaseAngle;
  lastSentStepperAngle[1] = reportedShoulderAngle;
  for (int i = 2; i < SERVO_COUNT; i++) {
    remoteTargets[i] = (float)servos[i].homeAngle;
  }

  sendToHosts("BOOT,ROBOTIC_ARM_BRIDGE_V2");
  sendToHosts("READY");

#if (PICKUP_SENSOR_TYPE == 1 || PICKUP_SENSOR_TYPE == 2)
  initPickupSensorHardware();
#endif
}

// ─── Main Loop ─────────────────────────────────────────────
String inputBufferBt  = "";
String inputBufferUsb = "";

void loop() {
  // 1. Maintain Stepper Subsystem Link & Watchdog
  linkService();

#if (PICKUP_SENSOR_TYPE == 1 || PICKUP_SENSOR_TYPE == 2)
  // 1a. Pickup Sensor Service (rate-limited, non-blocking)
  pickupSensorService();
#endif

  // Forward Emergency STOP to Stepper ESP if requested
  if (stopRequested) {
    executeStop();
    sendToHosts("OK,STOP");
  }

  // 1b. Smooth Non-Blocking Servo Stepping (Channels 2, 3, 4)
  static unsigned long lastServoStepMs = 0;
  if (!stopped && (millis() - lastServoStepMs >= MOVE_DELAY_MS)) {
    lastServoStepMs = millis();
    for (int i = 2; i < SERVO_COUNT; i++) {
      int current = servos[i].currentAngle;
      int target  = targetServoAngle[i];
      if (current != target) {
        int step = (target > current) ? MOVE_STEP_DEG : -MOVE_STEP_DEG;
        current += step;
        if (step > 0 && current > target) current = target;
        if (step < 0 && current < target) current = target;
        setServoAngle(i, current);
      }
    }
  }

  // 2. Bluetooth Serial Read
  while (SerialBT.available()) {
    char c = (char)SerialBT.read();
    if (c == '\n' || c == '\r') {
      if (inputBufferBt.length() > 0) {
        handleCommand(inputBufferBt);
        inputBufferBt = "";
      }
    } else {
      inputBufferBt += c;
    }
  }

  // 3. USB Serial Read
  while (Serial.available()) {
    char c = (char)Serial.read();
    if (c == '\n' || c == '\r') {
      if (inputBufferUsb.length() > 0) {
        handleCommand(inputBufferUsb);
        inputBufferUsb = "";
      }
    } else {
      inputBufferUsb += c;
    }
  }

  // 4. Remote Link-Loss Detection
  if (remoteConnected && (millis() - lastHeartbeatMs > REMOTE_TIMEOUT_MS)) {
    remoteConnected = false;
    sendToHosts("INFO,REMOTE_LINK,DISCONNECTED");
  }

  // 5. Channel drift check & periodic telemetry
  static unsigned long lastStatusTick = 0;
  if (millis() - lastStatusTick >= 1000) {
    lastStatusTick = millis();
    uint8_t ch; wifi_second_chan_t sc;
    esp_wifi_get_channel(&ch, &sc);
    if (ch != WIFI_CHANNEL) lockChannel();
  }

  // 6. Process Incoming Remote Packet
  if (newPacketAvailable) {
    RemotePacket pkt;
    portENTER_CRITICAL(&packetMux);
    pkt = latestPacket;
    newPacketAvailable = false;
    portEXIT_CRITICAL(&packetMux);

    if (!remoteConnected) {
      remoteConnected = true;
      sendToHosts("INFO,REMOTE_LINK,CONNECTED");
    }

    if (pkt.btnStop) {
      executeStop();
      sendToHosts("OK,STOP");
    }

    // HOME on remote clears stop
    if (pkt.btnHome && stopped && !pkt.btnStop &&
        currentMode != MODE_AUTONOMOUS && pkt.remoteEnabled) {
      executeResume();
      sendToHosts("OK,RESUME");
    }

    // Remote motion
    if (currentMode != MODE_AUTONOMOUS && pkt.remoteEnabled && !stopped) {
      // Re-sync resting servo axes to actual angles to avoid jumps
      if (pkt.axisElbow == 0) remoteTargets[2] = (float)servos[2].currentAngle;
      if (pkt.axisWrist == 0) remoteTargets[3] = (float)servos[3].currentAngle;

      // Gripper Buttons
      if (pkt.btnGripperOpen) {
        setJointAngle(4, 85);
        remoteTargets[4] = 85.0f;
      } else if (pkt.btnGripperClose) {
        setJointAngle(4, 25);
        remoteTargets[4] = 25.0f;
      }

      // HOME Button on Remote (moves to home angles)
      if (pkt.btnHome) {
        if (isStepperReady()) {
          setJointAngle(0, servos[0].homeAngle);
          setJointAngle(1, servos[1].homeAngle);
          lastSentStepperAngle[0] = (float)servos[0].homeAngle;
          lastSentStepperAngle[1] = (float)servos[1].homeAngle;
          remoteTargets[0] = (float)servos[0].homeAngle;
          remoteTargets[1] = (float)servos[1].homeAngle;
        }
        for (int i = 2; i < SERVO_COUNT; i++) {
          setJointAngle(i, servos[i].homeAngle);
          remoteTargets[i] = (float)servos[i].homeAngle;
        }
        sendToHosts("OK,HOME");
      }

      unsigned long nowMs = millis();

      // ── Stepper Axes: Base (0) & Shoulder (1) ──
      bool stepperCanAct = isStepperReady();
      const int16_t stepperAxes[2] = { pkt.axisBase, pkt.axisShoulder };

      for (int i = 0; i < 2; i++) {
        float repAngle = (i == 0) ? reportedBaseAngle : reportedShoulderAngle;
        if (!stepperCanAct || stepperAxes[i] == 0) {
          // When ignoring (stick centered or not ready), re-sync to reported angle
          remoteTargets[i] = repAngle;
        } else {
          // Integrate
          float delta = (stepperAxes[i] / 100.0f) * REMOTE_STEPPER_DEG_PER_TICK;
          remoteTargets[i] += delta;

          // Lead limit: keep within +-5 degrees of the reported angle
          remoteTargets[i] = constrain(remoteTargets[i],
                                       repAngle - REMOTE_STEPPER_MAX_LEAD_DEG,
                                       repAngle + REMOTE_STEPPER_MAX_LEAD_DEG);

          // Clamp to joint min/max limits
          remoteTargets[i] = constrain(remoteTargets[i],
                                       (float)servos[i].minAngle,
                                       (float)servos[i].maxAngle);

          // Rate-limit to 40 ms and require at least 0.5 deg change since last send
          if ((nowMs - lastRemoteStepperSendMs[i] >= 40) &&
              (fabs(remoteTargets[i] - lastSentStepperAngle[i]) >= 0.5f)) {
            lastRemoteStepperSendMs[i] = nowMs;
            lastSentStepperAngle[i] = remoteTargets[i];
            setJointAngle(i, remoteTargets[i]);
          }
        }
      }

      // ── Servo Axes: Elbow (2) & Wrist (3) ──
      const int16_t servoAxes[2] = { pkt.axisElbow, pkt.axisWrist };
      for (int s = 0; s < 2; s++) {
        int i = s + 2;
        if (servoAxes[s] != 0) {
          float delta = (servoAxes[s] / 100.0f) * REMOTE_MAX_DEG_PER_TICK;
          remoteTargets[i] = constrain(remoteTargets[i] + delta,
                                       (float)servos[i].minAngle,
                                       (float)servos[i].maxAngle);
          int targetAngle = (int)round(remoteTargets[i]);
          if (targetAngle != servos[i].currentAngle) {
            setJointAngle(i, targetAngle);
          }
        }
      }
    } else {
      // Ignoring because packet disabled, mode is autonomous, or stopped:
      // Re-sync stepper targets to reported angles
      remoteTargets[0] = reportedBaseAngle;
      remoteTargets[1] = reportedShoulderAngle;
    }
  }
}
