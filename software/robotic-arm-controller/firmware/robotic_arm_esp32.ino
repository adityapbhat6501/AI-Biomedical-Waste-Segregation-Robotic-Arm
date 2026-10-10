/*
 * ============================================================
 * Robotic Arm ESP32 Firmware
 * Hardware: ESP32 + PCA9685 + 4x MG996R + 1x MG90S
 * Protocol: Text-based UART at 115200 baud
 * ============================================================
 *
 * COMMANDS:
 *   SET,<ch>,<angle>    Move channel ch smoothly (1°/15ms steps)
 *   SETIMM,<ch>,<angle> Move channel ch INSTANTLY — no interpolation
 *                       Use this for live slider / real-time control
 *   HOME               Move all servos to home positions (smooth)
 *   STOP               Halt all movement, reject further commands
 *   RESUME             Clear stop state, accept commands again
 *   STATUS             Return current angles for all servos
 *   PING               Health check — returns PONG
 *
 * RESPONSES:
 *   OK,<ch>,<angle>    Successful SET or SETIMM
 *   OK,HOME            All servos moved to home
 *   OK,STOP            Stop acknowledged
 *   OK,RESUME          Resume acknowledged
 *   STATUS,<a0>,<a1>,<a2>,<a3>,<a4>
 *   PONG
 *   ERROR,INVALID_COMMAND
 *   ERROR,INVALID_CHANNEL
 *   ERROR,ANGLE_LIMIT
 *   ERROR,STOP_ACTIVE
 * ============================================================
 */

#include <Wire.h>
#include <Adafruit_PWMServoDriver.h>

// ─── PCA9685 ───────────────────────────────────────────────
// Default I2C address 0x40. Change if A0..A5 address pins are set.
Adafruit_PWMServoDriver pwm = Adafruit_PWMServoDriver(0x40);

#define PWM_FREQUENCY  50       // Hz — standard for hobby servos
#define SERVO_COUNT    5        // Total servo channels in use

// ─── Smooth movement parameters (edit here to tune) ────────
#define MOVE_STEP_DEG  1        // Degrees per interpolation step
#define MOVE_DELAY_MS  15       // Milliseconds between steps (lower = faster)

// ─── Servo configuration struct ───────────────────────────
struct ServoConfig {
  uint8_t  channel;
  int      minAngle;
  int      maxAngle;
  int      homeAngle;
  int      minPulse;    // µs
  int      maxPulse;    // µs
  int      currentAngle;
  const char* name;
};

// ─── Per-servo calibration (mirror of arm-config.json) ────
// IMPORTANT: These are placeholder values. Calibrate against
// physical hardware. The firmware is the authority on limits.
ServoConfig servos[SERVO_COUNT] = {
  // ch  minA  maxA  home  minPulse  maxPulse  current  name
  {  0,   10,  170,   90,    500,     2500,     90,    "BASE"     },
  {  1,   20,  150,   70,    500,     2500,     70,    "SHOULDER" },
  {  2,   10,  160,   90,    500,     2500,     90,    "ELBOW"    },
  {  3,   10,  170,   90,    500,     2500,     90,    "WRIST"    },
  {  4,   20,  100,   20,    600,     2400,     20,    "GRIPPER"  },
};

// ─── System state ──────────────────────────────────────────
bool stopped = false;   // STOP command disables motion commands

// ─── PWM conversion ────────────────────────────────────────
// Centralised function. Never duplicate this logic.
uint16_t angleToPulse(int servoIdx, int angle) {
  ServoConfig& s = servos[servoIdx];
  // Map angle to pulse width in µs, then to PCA9685 ticks
  // PCA9685 tick = 1 / (PWM_FREQUENCY * 4096) seconds
  float pulseUs = map(angle, s.minAngle, s.maxAngle, s.minPulse, s.maxPulse);
  float ticksPerUs = (PWM_FREQUENCY * 4096.0f) / 1000000.0f;
  return (uint16_t)(pulseUs * ticksPerUs);
}

void setServoAngle(int idx, int angle) {
  uint16_t ticks = angleToPulse(idx, angle);
  pwm.setPWM(servos[idx].channel, 0, ticks);
  servos[idx].currentAngle = angle;
}

// ─── Smooth movement (interruptible) ───────────────────────
// Used by SET (live slider). Exits early when new serial data
// arrives so the next command is processed immediately.
void moveServoSmooth(int idx, int targetAngle) {
  int current = servos[idx].currentAngle;
  if (current == targetAngle) return;
  int step = (targetAngle > current) ? MOVE_STEP_DEG : -MOVE_STEP_DEG;

  while (current != targetAngle) {
    if (stopped) return;

    // If a new command is waiting, stop here so loop() can process it.
    // The servo stays at its current physical position; the next SET
    // command will continue from wherever we left off.
    if (Serial.available()) return;

    current += step;
    if (step > 0 && current > targetAngle) current = targetAngle;
    if (step < 0 && current < targetAngle) current = targetAngle;

    setServoAngle(idx, current);
    delay(MOVE_DELAY_MS);
  }
}

// ─── Smooth movement (blocking / non-interruptible) ────────
// Used by HOME and sequences. Runs the full move in one shot —
// new serial data does NOT interrupt it. This matches the
// original "HOME feels great" behaviour the user liked.
void moveServoSmoothBlocking(int idx, int targetAngle) {
  int current = servos[idx].currentAngle;
  if (current == targetAngle) return;
  int step = (targetAngle > current) ? MOVE_STEP_DEG : -MOVE_STEP_DEG;

  while (current != targetAngle) {
    if (stopped) return;   // Only STOP can interrupt this

    current += step;
    if (step > 0 && current > targetAngle) current = targetAngle;
    if (step < 0 && current < targetAngle) current = targetAngle;

    setServoAngle(idx, current);
    delay(MOVE_DELAY_MS);
  }
}

// ─── Command parser ────────────────────────────────────────
void handleCommand(String cmd) {
  cmd.trim();
  if (cmd.length() == 0) return;

  // ── PING ─────────────────────────────────────────────────
  if (cmd == "PING") {
    Serial.println("PONG");
    return;
  }

  // ── STATUS ───────────────────────────────────────────────
  if (cmd == "STATUS") {
    Serial.print("STATUS");
    for (int i = 0; i < SERVO_COUNT; i++) {
      Serial.print(",");
      Serial.print(servos[i].currentAngle);
    }
    Serial.println();
    return;
  }

  // ── HOME ─────────────────────────────────────────────────
  if (cmd == "HOME") {
    if (stopped) {
      Serial.println("ERROR,STOP_ACTIVE");
      return;
    }
    // Use blocking smooth move — completes fully in one command,
    // matches the "super smooth single-click" behaviour.
    for (int i = 0; i < SERVO_COUNT; i++) {
      moveServoSmoothBlocking(i, servos[i].homeAngle);
    }
    Serial.println("OK,HOME");
    return;
  }


  // ── STOP ─────────────────────────────────────────────────
  if (cmd == "STOP") {
    stopped = true;
    Serial.println("OK,STOP");
    return;
  }

  // ── RESUME ───────────────────────────────────────────────
  if (cmd == "RESUME") {
    stopped = false;
    Serial.println("OK,RESUME");
    return;
  }

  // ── SET,<ch>,<angle>  (smooth interpolation) ─────────────
  if (cmd.startsWith("SET,")) {
    if (stopped) {
      Serial.println("ERROR,STOP_ACTIVE");
      return;
    }

    int firstComma  = cmd.indexOf(',');
    int secondComma = cmd.indexOf(',', firstComma + 1);
    if (firstComma == -1 || secondComma == -1) {
      Serial.println("ERROR,INVALID_COMMAND");
      return;
    }

    int channel = cmd.substring(firstComma + 1, secondComma).toInt();
    int angle   = cmd.substring(secondComma + 1).toInt();

    if (channel < 0 || channel >= SERVO_COUNT) {
      Serial.println("ERROR,INVALID_CHANNEL");
      return;
    }

    ServoConfig& s = servos[channel];
    if (angle < s.minAngle || angle > s.maxAngle) {
      Serial.println("ERROR,ANGLE_LIMIT");
      return;
    }

    moveServoSmooth(channel, angle);

    Serial.print("OK,");
    Serial.print(channel);
    Serial.print(",");
    Serial.println(angle);
    return;
  }

  // ── SETIMM,<ch>,<angle>  (instant — for live slider use) ──
  if (cmd.startsWith("SETIMM,")) {
    if (stopped) {
      Serial.println("ERROR,STOP_ACTIVE");
      return;
    }

    int firstComma  = cmd.indexOf(',');
    int secondComma = cmd.indexOf(',', firstComma + 1);
    if (firstComma == -1 || secondComma == -1) {
      Serial.println("ERROR,INVALID_COMMAND");
      return;
    }

    int channel = cmd.substring(firstComma + 1, secondComma).toInt();
    int angle   = cmd.substring(secondComma + 1).toInt();

    if (channel < 0 || channel >= SERVO_COUNT) {
      Serial.println("ERROR,INVALID_CHANNEL");
      return;
    }

    ServoConfig& s = servos[channel];
    if (angle < s.minAngle || angle > s.maxAngle) {
      Serial.println("ERROR,ANGLE_LIMIT");
      return;
    }

    // Instant move — no blocking loop, serial stays responsive
    setServoAngle(channel, angle);

    Serial.print("OK,");
    Serial.print(channel);
    Serial.print(",");
    Serial.println(angle);
    return;
  }

  // ── SETBLK,<ch>,<angle>  (blocking smooth — for HOME/sequences) ──
  // Like SET but non-interruptible. The server uses this when sending
  // home positions from arm-config.json so they queue correctly.
  if (cmd.startsWith("SETBLK,")) {
    if (stopped) {
      Serial.println("ERROR,STOP_ACTIVE");
      return;
    }

    int firstComma  = cmd.indexOf(',');
    int secondComma = cmd.indexOf(',', firstComma + 1);
    if (firstComma == -1 || secondComma == -1) {
      Serial.println("ERROR,INVALID_COMMAND");
      return;
    }

    int channel = cmd.substring(firstComma + 1, secondComma).toInt();
    int angle   = cmd.substring(secondComma + 1).toInt();

    if (channel < 0 || channel >= SERVO_COUNT) {
      Serial.println("ERROR,INVALID_CHANNEL");
      return;
    }

    ServoConfig& s = servos[channel];
    if (angle < s.minAngle || angle > s.maxAngle) {
      Serial.println("ERROR,ANGLE_LIMIT");
      return;
    }

    moveServoSmoothBlocking(channel, angle);

    Serial.print("OK,");
    Serial.print(channel);
    Serial.print(",");
    Serial.println(angle);
    return;
  }

  // ── Unknown ───────────────────────────────────────────────
  Serial.println("ERROR,INVALID_COMMAND");
}

// ─── Setup ─────────────────────────────────────────────────
void setup() {
  Serial.begin(115200);
  while (!Serial) { delay(10); }   // Wait for USB serial on some ESP32 variants

  Serial.println("BOOT,ROBOTIC_ARM_CONTROLLER_V1");

  // I²C — custom pin assignment: SDA=22, SCL=21
  Wire.begin(22, 21);  // SDA=GPIO22, SCL=GPIO21

  // ── I²C bus scan: lists every device found ────────────────
  // Expected: PCA9685 at 0x40 (all address pins low)
  Serial.println("INFO,SCANNING_I2C");
  int foundCount = 0;
  for (uint8_t addr = 1; addr < 127; addr++) {
    Wire.beginTransmission(addr);
    if (Wire.endTransmission() == 0) {
      Serial.print("INFO,I2C_DEVICE_FOUND,0x");
      if (addr < 16) Serial.print("0");
      Serial.println(addr, HEX);
      foundCount++;
    }
  }
  if (foundCount == 0) {
    Serial.println("ERROR,NO_I2C_DEVICES_FOUND");
  }

  // PCA9685 init
  // NOTE: Most PCA9685 breakout boards use a 25 MHz oscillator.
  // If servos behave erratically or don't move, this is the first thing to fix.
  pwm.begin();
  pwm.setOscillatorFrequency(25000000);  // 25 MHz — standard PCA9685 breakout
  pwm.setPWMFreq(PWM_FREQUENCY);

  delay(100);  // Settle time after PCA9685 init

  Serial.println("INFO,PCA9685_INIT_DONE");

  // Safety: do NOT auto-move servos on boot.
  // servos[] already carry home angles as initial currentAngle values.
  // The arm will hold its physical position; no PWM pulse sent until
  // the first explicit command arrives.

  Serial.println("READY");
}

// ─── Main loop ─────────────────────────────────────────────
String inputBuffer = "";

void loop() {
  // Non-blocking serial read — build command line until '\n'
  while (Serial.available()) {
    char c = (char)Serial.read();
    if (c == '\n' || c == '\r') {
      if (inputBuffer.length() > 0) {
        handleCommand(inputBuffer);
        inputBuffer = "";
      }
    } else {
      inputBuffer += c;
    }
  }
}
