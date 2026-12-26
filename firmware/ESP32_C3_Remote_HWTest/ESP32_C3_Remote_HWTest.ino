/*
 * ============================================================================
 * ESP32-C3 Mini Remote — Standalone Hardware Verification Test
 * Target: ESP32-C3 Mini (FQBN: esp32:esp32:esp32c3)
 *
 * NOTE FOR ARDUINO IDE:
 * Tools > USB CDC On Boot > Enabled is REQUIRED for Serial output over USB.
 *
 * NO Radio: WiFi and ESP-NOW are NOT included or initialized.
 * This sketch verifies wiring for joysticks, potentiometer, and buttons only.
 * ============================================================================
 */

#include <Arduino.h>

// ─── Pin Assignments (3.3V logic, ADC1 pins only) ─────────────
#define PIN_JOY1_X     0 // ADC1_CH0 — Base
#define PIN_JOY1_Y     1 // ADC1_CH1 — Shoulder
#define PIN_JOY2_X     2 // ADC1_CH2 — Wrist
#define PIN_JOY2_Y     3 // ADC1_CH3 — Elbow
#define PIN_POT        4 // ADC1_CH4 — Gripper Potentiometer Wiper (Analog input only)

#define PIN_BTN_STOP   9 // Emergency Stop (INPUT_PULLUP, Active LOW, Strapping Pin)
#define PIN_BTN_HOME  10 // Home Button     (INPUT_PULLUP, Active LOW)

// NOTE: GPIO 20, 21, and MODE button are intentionally NOT configured.
// GPIO 4 is used strictly as an analog input (pinMode(4, INPUT_PULLUP) is NEVER called).

// ─── Types ─────────────────────────────────────────────────────
// IMPORTANT: this struct must stay ABOVE the first function in the file.
// The Arduino IDE auto-generates function prototypes and inserts them above
// the first function. If a prototype uses ButtonTracker before this struct is
// declared, the build fails with "'ButtonTracker' was not declared".
struct ButtonTracker {
  uint8_t pin;
  const char* name;
  bool lastReading;
  bool debouncedState;
  unsigned long lastDebounceTime;
  unsigned long pressTime;
};

// ─── Joystick Deadzone & Calibration ──────────────────────────
#define JOY_DEADZONE 120

int joy1_center_x = 2048;
int joy1_center_y = 2048;
int joy2_center_x = 2048;
int joy2_center_y = 2048;

// Copied verbatim from existing remote sketch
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

  if (deflection > 100)
    deflection = 100;
  if (deflection < -100)
    deflection = -100;

  if (invert) {
    deflection = -deflection;
  }

  return deflection;
}

// ─── Button State & Debouncing (30 ms) ─────────────────────────
ButtonTracker btnStop = {PIN_BTN_STOP, "STOP", HIGH, HIGH, 0, 0};
ButtonTracker btnHome = {PIN_BTN_HOME, "HOME", HIGH, HIGH, 0, 0};

void updateButton(ButtonTracker& btn) {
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
        // Pressed
        btn.pressTime = now;
        Serial.printf("BTN %-4s  PRESSED   t=%lu\n", btn.name, now);
      } else {
        // Released
        unsigned long held = (now >= btn.pressTime) ? (now - btn.pressTime) : 0;
        Serial.printf("BTN %-4s  RELEASED  t=%lu  held=%lu ms\n", btn.name, now, held);
      }
    }
  }
}

// ─── Potentiometer Tracking ────────────────────────────────────
int potMinRaw = 4095;
int potMaxRaw = 0;
int lastPrintedPotRaw = -999;
unsigned long lastPotPrintTime = 0;

int readPotAverage() {
  long sum = 0;
  for (int i = 0; i < 8; i++) {
    sum += analogRead(PIN_POT);
  }
  return (int)(sum / 8);
}

// ─── Joystick Rate Limiting & Tracking ─────────────────────────
int16_t lastPrintedDeflB = 999;
int16_t lastPrintedDeflS = 999;
int16_t lastPrintedDeflE = 999;
int16_t lastPrintedDeflW = 999;
unsigned long lastJoyPrintTime = 0;

// ─── Serial Command Handler ────────────────────────────────────
void handleSerialCommands() {
  while (Serial.available()) {
    char c = (char)Serial.read();
    if (c == 'c' || c == 'C') {
      Serial.println();
      Serial.println("--- POTENTIOMETER STATS ---");
      Serial.printf("  Min Raw Seen : %d\n", potMinRaw);
      Serial.printf("  Max Raw Seen : %d\n", potMaxRaw);
      Serial.printf("  Dynamic Range: %d counts (out of 4095)\n", (potMaxRaw - potMinRaw));
      int currentPot = readPotAverage();
      potMinRaw = currentPot;
      potMaxRaw = currentPot;
      Serial.println("  [Stats reset to current reading]");
      Serial.println("---------------------------");
    } else if (c == 'h' || c == 'H') {
      Serial.println();
      Serial.println("--- HARDWARE TEST HELP ---");
      Serial.println("  Pins:");
      Serial.println("    GPIO 0: Joy1 X (Base)");
      Serial.println("    GPIO 1: Joy1 Y (Shoulder)");
      Serial.println("    GPIO 2: Joy2 X (Wrist)");
      Serial.println("    GPIO 3: Joy2 Y (Elbow)");
      Serial.println("    GPIO 4: Gripper Potentiometer (ADC1_CH4)");
      Serial.println("    GPIO 9: STOP Button (Active LOW, INPUT_PULLUP)");
      Serial.println("    GPIO 10: HOME Button (Active LOW, INPUT_PULLUP)");
      Serial.println("  Commands:");
      Serial.println("    'c': Display and reset Potentiometer min/max stats");
      Serial.println("    'h': Display this help menu");
      Serial.println("--------------------------");
    }
  }
}

// ─── Setup ─────────────────────────────────────────────────────
void setup() {
  Serial.begin(115200);
  delay(1000); // Allow USB CDC connection to stabilize if connected

  analogReadResolution(12);

  pinMode(PIN_BTN_STOP, INPUT_PULLUP);
  pinMode(PIN_BTN_HOME, INPUT_PULLUP);
  // Note: GPIO 4 is strictly analog ADC; no pinMode called.

  Serial.println();
  Serial.println("================================================================");
  Serial.println(" ESP32-C3 Mini Remote — Standalone Hardware Verification Test   ");
  Serial.println(" Target: ESP32-C3 Mini | No Radio | Serial @ 115200 baud        ");
  Serial.println("================================================================");
  Serial.println("PIN MAP:");
  Serial.println("  GPIO 0 : Joy1 X (Base)");
  Serial.println("  GPIO 1 : Joy1 Y (Shoulder)");
  Serial.println("  GPIO 2 : Joy2 X (Wrist)");
  Serial.println("  GPIO 3 : Joy2 Y (Elbow)");
  Serial.println("  GPIO 4 : Gripper Potentiometer Wiper (ADC1_CH4)");
  Serial.println("  GPIO 9 : STOP Button (INPUT_PULLUP, Active LOW)");
  Serial.println("  GPIO 10: HOME Button (INPUT_PULLUP, Active LOW)");
  Serial.println("----------------------------------------------------------------");
  Serial.println("INITIAL SELF-CHECK:");

  // 1. Check STOP button (GPIO 9 is strapping pin)
  int stopVal = digitalRead(PIN_BTN_STOP);
  Serial.printf("  STOP Button (GPIO 9) : %s (%s)\n",
                (stopVal == HIGH) ? "HIGH [Released]" : "LOW [Pressed]",
                (stopVal == HIGH) ? "OK" : "WARNING");
  if (stopVal == LOW) {
    Serial.println("  >> WARNING: STOP button reads LOW at boot! Check wiring (must be normally open to GND).");
    Serial.println("     Note: GPIO 9 is an ESP32-C3 boot-strap pin; do NOT hold down at power-up!");
  }

  // 2. Check HOME button
  int homeVal = digitalRead(PIN_BTN_HOME);
  Serial.printf("  HOME Button (GPIO 10): %s (%s)\n",
                (homeVal == HIGH) ? "HIGH [Released]" : "LOW [Pressed]",
                (homeVal == HIGH) ? "OK" : "WARNING");
  if (homeVal == LOW) {
    Serial.println("  >> WARNING: HOME button reads LOW at boot! Check wiring (must be normally open to GND).");
  }

  // 3. Check Potentiometer
  int initPot = readPotAverage();
  potMinRaw = initPot;
  potMaxRaw = initPot;
  int initPct = constrain((int)round((initPot / 4095.0f) * 100.0f), 0, 100);
  int initDeg = (int)round(20.0f + initPct * 0.8f);
  Serial.printf("  Gripper Pot (GPIO 4) : raw=%d pct=%d gripper_deg=%d\n", initPot, initPct, initDeg);
  if (initPot < 50) {
    Serial.println("  >> WARNING: Pot raw < 50 at idle! Check wiper connection (wiper near GND or disconnected).");
  }
  if (initPot > 4045) {
    Serial.println("  >> WARNING: Pot raw > 4045 at idle! Check wiper connection (wiper near 3.3V or floating high).");
  }

  // 4. Measure resting joystick centers (average 20 readings)
  Serial.println("Measuring resting joystick centers (keep sticks centered)...");
  long sum1X = 0, sum1Y = 0, sum2X = 0, sum2Y = 0;
  for (int i = 0; i < 20; i++) {
    sum1X += analogRead(PIN_JOY1_X);
    sum1Y += analogRead(PIN_JOY1_Y);
    sum2X += analogRead(PIN_JOY2_X);
    sum2Y += analogRead(PIN_JOY2_Y);
    delay(15);
  }
  if (sum1X / 20 > 200) joy1_center_x = sum1X / 20;
  if (sum1Y / 20 > 200) joy1_center_y = sum1Y / 20;
  if (sum2X / 20 > 200) joy2_center_x = sum2X / 20;
  if (sum2Y / 20 > 200) joy2_center_y = sum2Y / 20;

  Serial.printf("  CALIBRATED CENTERS   : J1(x=%d,y=%d) J2(x=%d,y=%d)\n",
                joy1_center_x, joy1_center_y, joy2_center_x, joy2_center_y);
  Serial.println("----------------------------------------------------------------");
  Serial.println("READY. Move controls or press buttons to view live updates.");
  Serial.println("Commands: 'c' = print & reset pot min/max stats, 'h' = help");
  Serial.println("================================================================");
}

// ─── Main Loop ─────────────────────────────────────────────────
void loop() {
  handleSerialCommands();

  // 1. Process Buttons (debounced 30 ms)
  updateButton(btnStop);
  updateButton(btnHome);

  unsigned long now = millis();

  // 2. Process Potentiometer (8-sample average, delta >= 40, max 10 Hz)
  int potRaw = readPotAverage();
  if (potRaw < potMinRaw) potMinRaw = potRaw;
  if (potRaw > potMaxRaw) potMaxRaw = potRaw;

  if (abs(potRaw - lastPrintedPotRaw) >= 40 && (now - lastPotPrintTime >= 100)) {
    lastPrintedPotRaw = potRaw;
    lastPotPrintTime = now;
    int pct = constrain((int)round((potRaw / 4095.0f) * 100.0f), 0, 100);
    int gripper_deg = (int)round(20.0f + pct * 0.8f);
    Serial.printf("POT raw=%d pct=%d gripper_deg=%d\n", potRaw, pct, gripper_deg);
  }

  // 3. Process Joysticks (delta >= 5 in any deflection, max 5 Hz)
  int raw1X = analogRead(PIN_JOY1_X);
  int raw1Y = analogRead(PIN_JOY1_Y);
  int raw2X = analogRead(PIN_JOY2_X);
  int raw2Y = analogRead(PIN_JOY2_Y);

  int16_t deflB = processJoystickAxis(raw1X, joy1_center_x, false); // Base
  int16_t deflS = processJoystickAxis(raw1Y, joy1_center_y, false); // Shoulder
  int16_t deflE = processJoystickAxis(raw2Y, joy2_center_y, false); // Elbow
  int16_t deflW = processJoystickAxis(raw2X, joy2_center_x, false); // Wrist

  bool joyChanged = (abs(deflB - lastPrintedDeflB) >= 5 ||
                     abs(deflS - lastPrintedDeflS) >= 5 ||
                     abs(deflE - lastPrintedDeflE) >= 5 ||
                     abs(deflW - lastPrintedDeflW) >= 5);

  if (joyChanged && (now - lastJoyPrintTime >= 200)) {
    lastJoyPrintTime = now;
    lastPrintedDeflB = deflB;
    lastPrintedDeflS = deflS;
    lastPrintedDeflE = deflE;
    lastPrintedDeflW = deflW;
    Serial.printf("JOY J1(x=%d,y=%d) J2(x=%d,y=%d) defl[B:%d S:%d E:%d W:%d]\n",
                  raw1X, raw1Y, raw2X, raw2Y, deflB, deflS, deflE, deflW);
  }

  delay(2);
}
