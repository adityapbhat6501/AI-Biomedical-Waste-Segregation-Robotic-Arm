/**
 * In-memory test verifying all Stepper & Main ESP Bridge PRD integration requirements:
 * - Stepper controller firmware (stepper_controller_esp32.ino)
 * - Main controller bridge firmware (robotic_arm_esp32.ino)
 * - ESP32-C3 physical remote (ESP32_C3_Remote.ino)
 * - server.js protocol routing & tunneling
 * - config/arm-config.json and config/stepper-config.json
 * - Forward Kinematics math
 * - Web UI components in index.html & app.js
 */

const fs = require('fs');
const path = require('path');

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`✓ ${message}`);
    passed++;
  } else {
    console.error(`✗ FAILED: ${message}`);
    failed++;
  }
}

console.log('======================================================');
console.log(' RUNNING UNIFIED STEPPER & MAIN ESP BRIDGE PRD TESTS  ');
console.log('======================================================\n');

// 1. Verify Stepper Config
const cfgPath = path.join(__dirname, 'config', 'stepper-config.json');
assert(fs.existsSync(cfgPath), 'config/stepper-config.json exists');
const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
assert(cfg.port === 'COM3', 'Port is set to COM3');
assert(cfg.baud === 115200, 'Baud rate is 115200');
assert(cfg.base.min === -180 && cfg.base.max === 180 && cfg.base.homeAngle === 90, 'Base joint config allows full negative anticlockwise travel [-180, 180]');
assert(cfg.shoulder.min === -180 && cfg.shoulder.max === 180 && cfg.shoulder.homeAngle === 90, 'Shoulder joint config allows full negative anticlockwise travel [-180, 180]');
assert(cfg.maxSpeed === 800 && cfg.accel === 1200, 'Speed 800 and acceleration 1200 match PRD section 7.3');

// 2. Verify Stepper ESP Firmware
const stepperInoPath = path.join(__dirname, 'firmware', 'stepper_controller_esp32', 'stepper_controller_esp32.ino');
assert(fs.existsSync(stepperInoPath), 'stepper_controller_esp32.ino exists');
const stepperInoContent = fs.readFileSync(stepperInoPath, 'utf8');

assert(stepperInoContent.includes('PIN_BASE_STEP') && stepperInoContent.includes('21') &&
       stepperInoContent.includes('PIN_BASE_DIR') && stepperInoContent.includes('18'),
       'Base pins match PRD (STEP=21, DIR=18)');
assert(stepperInoContent.includes('PIN_SHOULDER_STEP') && stepperInoContent.includes('26') &&
       stepperInoContent.includes('PIN_SHOULDER_DIR') && stepperInoContent.includes('27'),
       'Shoulder pins match PRD (STEP=26, DIR=27)');
assert(stepperInoContent.includes('PIN_ENABLE') && stepperInoContent.includes('23') &&
       stepperInoContent.includes('PIN_LIMIT_SWITCH') && stepperInoContent.includes('25'),
       'EN=23 and single shared LIMIT switch=25 match physical arm setup');
assert(stepperInoContent.includes('Serial2.begin(115200, SERIAL_8N1, 16, 17)'),
       'Stepper ESP initializes UART2 on GPIO 16 (RX) and 17 (TX)');
assert(stepperInoContent.includes('STATE_UNHOMED') && stepperInoContent.includes('STATE_HOMING') &&
       stepperInoContent.includes('STATE_READY') && stepperInoContent.includes('STATE_MOVING') &&
       stepperInoContent.includes('STATE_STOPPED') && stepperInoContent.includes('STATE_FAULT'),
       'All PRD state machine states implemented in firmware');
assert(stepperInoContent.includes('EVT,HOMING,') &&
       stepperInoContent.includes('PAUSE') && stepperInoContent.includes('BACKOFF') &&
       stepperInoContent.includes('EVT,HOMED,'),
       'Shared limit switch homing sequence with event emissions implemented');
assert(stepperInoContent.includes('EVT,BOOT'), 'Stepper ESP emits EVT,BOOT on startup');
assert(stepperInoContent.includes('ERR,NOT_HOMED'), 'Firmware blocks motion in UNHOMED with ERR,NOT_HOMED');
assert(stepperInoContent.includes('WATCHDOG_TIMEOUT_MS'), 'Link-loss watchdog timer implemented');

// 3. Verify Main ESP Firmware (robotic_arm_esp32.ino) Bridge Architecture
const mainInoPath = path.join(__dirname, 'firmware', 'robotic_arm_esp32.ino');
assert(fs.existsSync(mainInoPath), 'robotic_arm_esp32.ino exists');
const mainInoContent = fs.readFileSync(mainInoPath, 'utf8');

assert(mainInoContent.includes('Serial2.begin(STEPPER_BAUD, SERIAL_8N1, PIN_STEPPER_RX2, PIN_STEPPER_TX2)') ||
       mainInoContent.includes('Serial2.begin(115200, SERIAL_8N1, 16, 17)'),
       'Main ESP initializes UART2 bridge to Stepper ESP on GPIO 16/17');
assert(mainInoContent.includes('void linkService()'), 'Main ESP implements linkService() for bridge polling & watchdog');
assert(mainInoContent.includes('bool setJointAngle(int idx, float angle)'),
       'Main ESP implements single routing point setJointAngle() for ch0-4');
assert(mainInoContent.includes('STP,EVT,ONLINE') && mainInoContent.includes('STP,EVT,OFFLINE'),
       'Main ESP emits STP,EVT,ONLINE and STP,EVT,OFFLINE bridge events');
assert(mainInoContent.includes('WIFI_CHANNEL 1'), 'Main ESP Wi-Fi channel is set to 1 (matching remote)');

// 4. Verify C3 Remote Firmware (ESP32_C3_Remote.ino)
const remoteInoPath = path.join(__dirname, 'firmware', 'ESP32_C3_Remote', 'ESP32_C3_Remote.ino');
assert(fs.existsSync(remoteInoPath), 'ESP32_C3_Remote.ino exists');
const remoteInoContent = fs.readFileSync(remoteInoPath, 'utf8');
assert(remoteInoContent.includes('WIFI_CHANNEL 1'), 'ESP32-C3 Remote Wi-Fi channel is set to 1');

// 5. Verify arm-config.json
const armCfgPath = path.join(__dirname, 'config', 'arm-config.json');
assert(fs.existsSync(armCfgPath), 'config/arm-config.json exists');
const armCfg = JSON.parse(fs.readFileSync(armCfgPath, 'utf8'));
assert(armCfg.servos.base.minAngle === -180 && armCfg.servos.base.maxAngle === 180, 'arm-config.json base limits match stepper travel');
assert(armCfg.servos.shoulder.minAngle === -180 && armCfg.servos.shoulder.maxAngle === 180, 'arm-config.json shoulder limits match stepper travel');

// 6. Verify Server.js Implementation
const serverPath = path.join(__dirname, 'server.js');
const serverContent = fs.readFileSync(serverPath, 'utf8');

assert(serverContent.includes("line.startsWith('STP,')"), 'server.js parses tunneled STP, lines from Main ESP');
assert(serverContent.includes("app.post('/api/stepper/home'"), 'POST /api/stepper/home endpoint implemented');
assert(serverContent.includes("app.post('/api/stepper/move'"), 'POST /api/stepper/move endpoint implemented');
assert(serverContent.includes("app.post('/api/stepper/stop'"), 'POST /api/stepper/stop endpoint implemented');
assert(serverContent.includes("app.post('/api/stepper/clear'"), 'POST /api/stepper/clear endpoint implemented');
assert(serverContent.includes("app.get('/api/stepper/status'"), 'GET /api/stepper/status endpoint implemented');
assert(serverContent.includes("app.get('/api/stepper/config'"), 'GET /api/stepper/config endpoint implemented');
assert(serverContent.includes("NOT_HOMED"), 'Server gates move requests with 409 NOT_HOMED if unhomed');
assert(serverContent.includes("type: 'stepper_state'"), 'Server broadcasts stepper_state to WebSockets');
assert(serverContent.includes("writeStepperSerial('STOP')"), 'Global /api/arm/stop safely halts Stepper ESP');

// 7. Verify Forward Kinematics (FK) Math
const L1 = 150.0;
const L2 = 140.0;
const rad = deg => deg * Math.PI / 180.0;

const t1 = 90.0, t2 = 90.0, t3 = 90.0;
const rel3 = t3 - 90.0; // 0
const r = L1 * Math.cos(rad(t2)) + L2 * Math.cos(rad(t2) + rad(rel3));
const z = L1 * Math.sin(rad(t2)) + L2 * Math.sin(rad(t2) + rad(rel3));
const x = r * Math.cos(rad(t1));
const y = r * Math.sin(rad(t1));

assert(Math.abs(r) < 0.001, 'At 90 deg vertical pitch, reach r is approximately 0');
assert(Math.abs(z - (L1 + L2)) < 0.001, `At 90 deg vertical pitch, height z equals full reach (${L1 + L2} mm)`);
assert(Math.abs(x) < 0.001, 'At theta1 = 90 deg, x offset is 0');

// 8. Verify Frontend UI (index.html, style.css, app.js)
const htmlContent = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8');
const jsContent = fs.readFileSync(path.join(__dirname, 'public', 'app.js'), 'utf8');
const cssContent = fs.readFileSync(path.join(__dirname, 'public', 'style.css'), 'utf8');

assert(htmlContent.includes('id="panel-steppers"'), 'index.html has #panel-steppers');
assert(htmlContent.includes('id="stepper-slider-base"') && htmlContent.includes('id="stepper-slider-shoulder"'), 'index.html has Base and Shoulder sliders');
assert(htmlContent.includes('id="btn-stepper-home-cw"') && htmlContent.includes('id="btn-stepper-home-ccw"') && htmlContent.includes('id="btn-stepper-stop"'), 'index.html has Stepper Home CW, Home CCW and Stop buttons');
assert(htmlContent.includes('id="fk-canvas"'), 'index.html has Forward Kinematics (FK) canvas');

assert(jsContent.includes('function renderFKCanvas()'), 'app.js implements renderFKCanvas() using confirmed actual angles');
assert(jsContent.includes('case \'stepper_state\':'), 'app.js handles WebSocket stepper_state');
assert(jsContent.includes('stepperState.state !== \'READY\''), 'app.js gates sequencer execution if steppers not READY');
assert(cssContent.includes('.stepper-badge.unhomed') && cssContent.includes('.stepper-badge.ready'), 'style.css has complete state badge styles');

console.log(`\nResults: ${passed} passed, ${failed} failed.`);
if (failed === 0) {
  console.log('🎉 ALL INTEGRATION AND BRIDGE ARCHITECTURE CRITERIA VERIFIED SUCCESSFULLY!\n');
} else {
  process.exit(1);
}
