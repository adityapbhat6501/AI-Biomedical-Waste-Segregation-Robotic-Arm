/*
 * ============================================================
 * ESP32-C3 Mini — Robotic Arm USB Remote Controller
 * Hardware: ESP32-C3 Mini + 2x Analog Joysticks + 1x Potentiometer + 2x Buttons
 * Communication: Native USB CDC Serial @ 115200 baud
 * Target: Connected directly to Laptop / Server via USB Cable
 *
 * NOTE FOR ARDUINO IDE:
 * Tools > USB CDC On Boot > Enabled is REQUIRED for Serial output over USB.
 *
 * No Wi-Fi radio or ESP-NOW required:
 * Eliminates packet drops, modem-sleep jitter, and Bluetooth coexistence issues.
 * Features strict deadzone (120 counts) and delta-filtering so sticks at rest
 * do NOT flood the serial stream or cause motor heating.
 * ============================================================
 */

#include <Arduino.h>

// ════════════════════════════════════════════════════════════
// 1. CONFIGURATION & PIN ASSIGNMENTS (ADC1 pins only)
// ════════════════════════════════════════════════════════════

// Wi-Fi Channel kept for unit-test compatibility & reference
#define WIFI_CHANNEL 1

#define PIN_JOY1_X  0 // ADC1_CH0 — Base (Yaw)
#define PIN_JOY1_Y  1 // ADC1_CH1 — Shoulder (Pitch)
#define PIN_JOY2_X  2 // ADC1_CH2 — Wrist (Pitch)
#define PIN_JOY2_Y  3 // ADC1_CH3 — Elbow (Pitch)
#define PIN_POT     4 // ADC1_CH4 — Gripper Potentiometer Wiper (Analog input only)

#define PIN_BTN_STOP  9 // Emergency Stop (Active LOW, INPUT_PULLUP, Strapping Pin)
#define PIN_BTN_HOME 10 // Home Button     (Active LOW, INPUT_PULLUP)

// NOTE: GPIO 20, 21, and MODE button are intentionally not configured.
// GPIO 4 is used strictly as an analog input (pinMode(4, INPUT_PULLUP) is NEVER called).

// ─── Button State & Debouncing Types ────────────────────────
struct ButtonTracker {
  uint8_t pin;
  const char* name;
  bool lastReading;
  bool debouncedState;
  unsigned long lastDebounceTime;
  unsigned long pressTime;
};

// ─── Joystick Deadzone & Calibration ────────────────────────
#define JOY_DEADZONE 120

int joy1_center_x = 2048;
int joy1_center_y = 2048;
int joy2_center_x = 2048;
int joy2_center_y = 2048;

#define INVERT_JOY1_X false // Base
#define INVERT_JOY1_Y false // Shoulder
#define INVERT_JOY2_X false // Wrist
#define INVERT_JOY2_Y false // Elbow

// Normalize raw ADC [0..4095] with deadzone into deflection percentage [-100..+100]
int16_t processJoystickAxis(int rawValue, int center, bool invert) {
  int diff = rawValue - center;

  if (abs(diff) <= JOY_DEADZONE) {
    return 0;
  }

  int16_t deflection = 0;
  if (diff > 0) {
    int maxPositive = 4095 - center - JOY_DEADZONE;
    if (maxPositive > 0) {
      deflection = (int16_t)(((diff - JOY_DEADZONE) * 100) / maxPositive);
    }
  } else {
    int maxNegative = center - JOY_DEADZONE;
    if (maxNegative > 0) {
      deflection = (int16_t)(((diff + JOY_DEADZONE) * 100) / maxNegative);
    }
  }

  if (deflection > 100) deflection = 100;
  if (deflection < -100) deflection = -100;

  if (invert) {
    deflection = -deflection;
  }

  return deflection;
}

// ─── Buttons ────────────────────────────────────────────────
ButtonTracker btnStop = {PIN_BTN_STOP, "STOP", HIGH, HIGH, 0, 0};
ButtonTracker btnHome = {PIN_BTN_HOME, "HOME", HIGH, HIGH, 0, 0};

void checkButton(ButtonTracker& btn) {
  bool reading = digitalRead(btn.pin);
  unsigned long now = millis();

  if (reading != btn.lastReading) {
    btn.lastDebounceTime = now;
    btn.lastReading = reading;
  }

  if ((now - btn.lastDebounceTime) >= 30) {
    if (reading != btn.debouncedState) {
      btn.debouncedState = reading;
      if (btn.debouncedState == LOW) {
        // Active LOW Pressed
        btn.pressTime = now;
        Serial.printf("BTN,%s\n", btn.name);
      }
    }
  }
}

// ─── Potentiometer Tracking with EMA & Hysteresis ───────────
float potFiltered = -1.0f;
int lastSentGripperDeg = -999;
unsigned long lastPotSendTime = 0;

int readPotAverage() {
  long sum = 0;
  for (int i = 0; i < 16; i++) {
    sum += analogRead(PIN_POT);
    delayMicroseconds(50);
  }
  return (int)(sum / 16);
}

// ─── Joystick Rate Limiting & Zero-State Tracking ───────────
int16_t lastSentBase     = 0;
int16_t lastSentShoulder = 0;
int16_t lastSentElbow    = 0;
int16_t lastSentWrist    = 0;
bool lastWasZero         = true;
unsigned long lastJoySendTime = 0;

// ─── Heartbeat Tracking ─────────────────────────────────────
unsigned long lastHeartbeatTime = 0;

// ════════════════════════════════════════════════════════════
// SETUP
// ════════════════════════════════════════════════════════════
void setup() {
  Serial.begin(115200);
  delay(800); // Allow USB CDC connection to stabilize

  analogReadResolution(12);

  pinMode(PIN_BTN_STOP, INPUT_PULLUP);
  pinMode(PIN_BTN_HOME, INPUT_PULLUP);
  // GPIO 4 is strictly analog ADC; no pinMode called.

  // Multi-sample joystick center calibration (average 16 samples)
  long sum1X = 0, sum1Y = 0, sum2X = 0, sum2Y = 0;
  for (int i = 0; i < 16; i++) {
    sum1X += analogRead(PIN_JOY1_X);
    sum1Y += analogRead(PIN_JOY1_Y);
    sum2X += analogRead(PIN_JOY2_X);
    sum2Y += analogRead(PIN_JOY2_Y);
    delay(10);
  }
  joy1_center_x = (int)(sum1X / 16);
  joy1_center_y = (int)(sum1Y / 16);
  joy2_center_x = (int)(sum2X / 16);
  joy2_center_y = (int)(sum2Y / 16);

  Serial.println("EVT,ONLINE");
  Serial.printf("INFO,CENTERS,%d,%d,%d,%d\n", joy1_center_x, joy1_center_y, joy2_center_x, joy2_center_y);
}

// ════════════════════════════════════════════════════════════
// MAIN LOOP
// ════════════════════════════════════════════════════════════
void loop() {
  unsigned long now = millis();

  // 1. Process Buttons (instant response with 30 ms debounce)
  checkButton(btnStop);
  checkButton(btnHome);

  // 2. Read Joysticks (Rate-limited to 40 ms = 25 Hz)
  if (now - lastJoySendTime >= 40) {
    int raw1X = analogRead(PIN_JOY1_X);
    int raw1Y = analogRead(PIN_JOY1_Y);
    int raw2X = analogRead(PIN_JOY2_X);
    int raw2Y = analogRead(PIN_JOY2_Y);

    int16_t deflBase     = processJoystickAxis(raw1X, joy1_center_x, INVERT_JOY1_X);
    int16_t deflShoulder = processJoystickAxis(raw1Y, joy1_center_y, INVERT_JOY1_Y);
    int16_t deflElbow    = processJoystickAxis(raw2Y, joy2_center_y, INVERT_JOY2_Y);
    int16_t deflWrist    = processJoystickAxis(raw2X, joy2_center_x, INVERT_JOY2_X);

    bool isZero = (deflBase == 0 && deflShoulder == 0 && deflElbow == 0 && deflWrist == 0);

    // Send only if:
    // a) Active deflection changed by >= 2%
    // b) Or transitioning from deflected to centered (sends JOY,0,0,0,0 once to halt movement)
    bool changed = (abs(deflBase - lastSentBase) >= 2 ||
                    abs(deflShoulder - lastSentShoulder) >= 2 ||
                    abs(deflElbow - lastSentElbow) >= 2 ||
                    abs(deflWrist - lastSentWrist) >= 2);

    if (changed || (!isZero && (now - lastJoySendTime >= 100)) || (!lastWasZero && isZero)) {
      Serial.printf("JOY,%d,%d,%d,%d\n", deflBase, deflShoulder, deflElbow, deflWrist);
      lastSentBase     = deflBase;
      lastSentShoulder = deflShoulder;
      lastSentElbow    = deflElbow;
      lastSentWrist    = deflWrist;
      lastWasZero      = isZero;
      lastJoySendTime  = now;
    }
  }

  // 3. Read Gripper Potentiometer (Filtered with EMA + 2-degree deadband)
  if (now - lastPotSendTime >= 60) {
    int rawPot = readPotAverage();
    if (potFiltered < 0) {
      potFiltered = (float)rawPot;
    } else {
      potFiltered = (potFiltered * 0.80f) + (rawPot * 0.20f); // Smooth Exponential Moving Average
    }

    // Convert smoothed 0..4095 to gripper range (20 deg closed to 100 deg fully open)
    int potPct = constrain((int)round((potFiltered / 4095.0f) * 100.0f), 0, 100);
    int gripperDeg = (int)round(20.0f + potPct * 0.8f);

    // Strict deadband: only send if physical angle has shifted by at least 2 degrees
    if (abs(gripperDeg - lastSentGripperDeg) >= 2) {
      Serial.printf("POT,%d,%d\n", (int)round(potFiltered), gripperDeg);
      lastSentGripperDeg = gripperDeg;
      lastPotSendTime    = now;
    }
  }

  // 4. Idle Heartbeat (every 2000 ms to notify host remote is alive and healthy)
  if (now - lastHeartbeatTime >= 2000) {
    lastHeartbeatTime = now;
    Serial.println("HEARTBEAT");
  }

  // Check incoming serial (e.g., PING or recalibration requests)
  while (Serial.available()) {
    char c = (char)Serial.read();
    if (c == 'p' || c == 'P') {
      Serial.println("PONG");
    }
  }
}
