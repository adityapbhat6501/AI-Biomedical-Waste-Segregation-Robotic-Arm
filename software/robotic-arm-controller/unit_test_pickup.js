/**
 * unit_test_pickup.js
 * Comprehensive unit and integration test suite for Pickup Sensor Autonomous Feature
 *
 * Covers:
 *  1. Firmware static checks (defaults, pin rules, no delay/blocking in sampling)
 *  2. Config validation & derived above poses (PICK_ABOVE, BIN_ABOVE)
 *  3. Full cycle sequence order (GRIP_OPEN -> TO_PICK_ABOVE -> ... -> TO_HOME)
 *  4. Gating conditions (unhomed steppers, STOP active)
 *  5. STOP mid-cycle abort and clearFault()
 *  6. Camera path isolation guard (no SET,0/1 when autonomousSource = 'pickup')
 *  7. Validation CSV logger stats
 *  8. Step timeout transitions to FAULT
 *  9. Retry on PICK_FAILED; FAULT after maxRetries
 * 10. Stuck-sensor watchdog fault (sensorState PRESENT > stuckSensorMs)
 * 11. Zero-distance move returns without stalling (already at target)
 */

'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const PickupCycleManager = require('./pickup/pickupCycle');
const logger = require('./pickup/pickupValidationLog');

let passed = 0;
let failed = 0;

function ok(label) {
  console.log(`  ✓ ${label}`);
  passed++;
}

function fail(label, err) {
  console.error(`  ✗ ${label}`);
  console.error(`    ${err.message || err}`);
  failed++;
}

function checkAssert(fn, label) {
  try {
    fn();
    ok(label);
  } catch (err) {
    fail(label, err);
  }
}

/** Poll pickupState.state until it leaves the running states (or times out). */
async function waitForCycleEnd(mgr, timeoutMs = 8000) {
  const runningStates = new Set([
    'GRIP_OPEN', 'TO_PICK_ABOVE', 'LOWER_PICK', 'GRIP_CLOSE',
    'LIFT', 'TO_BIN_ABOVE', 'CHECK_PICKED', 'LOWER_BIN',
    'RELEASE', 'RAISE', 'TO_HOME'
  ]);
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (!runningStates.has(mgr.pickupState.state)) return;
    await new Promise(r => setTimeout(r, 20));
  }
  throw new Error(`waitForCycleEnd timed out; state = ${mgr.pickupState.state}`);
}

console.log('======================================================');
console.log(' RUNNING PICKUP SENSOR AUTONOMOUS INTEGRATION TESTS   ');
console.log('======================================================\n');

// ─────────────────────────────────────────────────────────────────────────────
// TEST GROUP 1: Static Firmware Checks
// ─────────────────────────────────────────────────────────────────────────────
console.log('Group 1: Firmware static checks');
const firmwarePath = path.join(__dirname, 'firmware', 'robotic_arm_esp32.ino');

checkAssert(() => assert(fs.existsSync(firmwarePath)), 'robotic_arm_esp32.ino exists');

const fwText = fs.existsSync(firmwarePath) ? fs.readFileSync(firmwarePath, 'utf8') : '';

checkAssert(() => assert(fwText.includes('#define PICKUP_SENSOR_TYPE 0')),
  'PICKUP_SENSOR_TYPE default is 0 (compiled out)');

checkAssert(() => assert(fwText.includes('#define PICKUP_PIN_A 32') && fwText.includes('#define PICKUP_PIN_B 33')),
  'Pins 32 and 33 assigned for sensor');

const prohibitedPins = ['16', '17', '21', '22', '0', '2', '12', '15'];
prohibitedPins.forEach(pin => {
  checkAssert(() =>
    assert(!fwText.includes(`#define PICKUP_PIN_A ${pin}`) && !fwText.includes(`#define PICKUP_PIN_B ${pin}`)),
    `Pin ${pin} is correctly prohibited from pickup sensor defines`);
});

// Auto-prototype safety: enum PickupState must be defined above first function
checkAssert(() => {
  const enumIdx = fwText.indexOf('enum PickupState');
  const firstFuncIdx = fwText.indexOf('void sendToHosts');
  assert(enumIdx !== -1 && enumIdx < firstFuncIdx,
    `enumIdx=${enumIdx} firstFuncIdx=${firstFuncIdx}`);
}, 'enum PickupState defined before first function (auto-prototype rule)');

// No delay() inside pickupSensorService()
checkAssert(() => {
  const serviceIdx = fwText.indexOf('void pickupSensorService()');
  const serviceEndIdx = fwText.indexOf('// ─── Command Parser', serviceIdx);
  if (serviceIdx !== -1 && serviceEndIdx !== -1) {
    const serviceBlock = fwText.substring(serviceIdx, serviceEndIdx);
    assert(!serviceBlock.includes('delay('));
  }
}, 'No delay() calls inside pickupSensorService()');

// pulseIn timeout <= 10000 us
checkAssert(() => assert(fwText.includes('pulseIn(PICKUP_PIN_B, HIGH, 10000)')),
  'pulseIn echo timeout is bounded at <= 10000 us');

console.log('');

// ─────────────────────────────────────────────────────────────────────────────
// TEST GROUP 2: Config Validation & Derived Above Poses
// ─────────────────────────────────────────────────────────────────────────────
console.log('Group 2: Config & derived poses');

const configPath = path.join(__dirname, 'config', 'pickup-config.json');
checkAssert(() => assert(fs.existsSync(configPath)), 'config/pickup-config.json exists');

const rawCfg = fs.existsSync(configPath) ? JSON.parse(fs.readFileSync(configPath, 'utf8')) : {};

checkAssert(() => assert(rawCfg.gripper && rawCfg.gripper.openDeg === 85 && rawCfg.gripper.closeDeg === 30),
  'Gripper angles match existing pick sequence (85 open, 30 close)');

// Shared mock state
let serialCommands = [];
let armCurrentAngles = { 0: 90, 1: 90, 2: 155, 3: 165, 4: 85 };
let stepperState = { state: 'READY', base: 90, shoulder: 90 };
let isStopped = false;

function makeDeps(modeOverride = 'AUTONOMOUS', srcOverride = 'pickup') {
  return {
    writeSerial: async (cmd) => {
      serialCommands.push(cmd);
      // Simulate instant servo arrival: update armCurrentAngles for SET commands
      if (cmd.startsWith('SET,')) {
        const p = cmd.split(',');
        armCurrentAngles[parseInt(p[1], 10)] = parseFloat(p[2]);
      }
    },
    getStatus: async () => ({ raw: 'STATUS', angles: Object.values(armCurrentAngles) }),
    getArmCurrentAngles: () => ({ ...armCurrentAngles }),
    getStepperState: () => ({ ...stepperState }),
    getIsStopped: () => isStopped,
    getCurrentMode: () => modeOverride,
    getAutonomousSource: () => srcOverride,
    broadcast: () => {},
    broadcastLog: () => {}
  };
}

function makeManager(modeOverride, srcOverride) {
  const mgr = new PickupCycleManager(makeDeps(modeOverride, srcOverride));
  clearInterval(mgr.stuckWatchdogTimer); // prevent watchdog from interfering with tests
  return mgr;
}

const mgr2 = makeManager();
mgr2.config.poses.PICK = [45, 60, 110, 140, 85];
mgr2.config.poses.BIN = [-45, 70, 120, 140, 85];
mgr2.config.poses.PICK_ABOVE = null;
mgr2.config.poses.BIN_ABOVE = null;

checkAssert(() => {
  const pa = mgr2.getEffectivePose('PICK_ABOVE');
  assert(pa !== null);
  assert(pa[1] === 60 + mgr2.config.offsets.aboveShoulderDeg);
  assert(pa[2] === 110 + mgr2.config.offsets.aboveElbowDeg);
}, 'Derived PICK_ABOVE has shoulder+elbow offsets applied');

checkAssert(() => {
  const ba = mgr2.getEffectivePose('BIN_ABOVE');
  assert(ba !== null);
  assert(ba[1] === 70 + mgr2.config.offsets.aboveShoulderDeg);
}, 'Derived BIN_ABOVE has shoulder offset applied');

console.log('');

// ─────────────────────────────────────────────────────────────────────────────
// TEST GROUP 3: Full Cycle Sequence Order (Run-Once)
// ─────────────────────────────────────────────────────────────────────────────
(async () => {
  console.log('Group 3: Full cycle sequence order');
  try {
    // Reset arm to HOME
    armCurrentAngles = { 0: 90, 1: 90, 2: 155, 3: 165, 4: 85 };
    serialCommands = [];
    stepperState = { state: 'READY' };
    isStopped = false;

    const mgr3 = makeManager();
    mgr3.config.poses = {
      HOME:      [90, 90, 155, 165, 85],
      PICK_ABOVE:[45, 80, 130, 140, 85],
      PICK:      [45, 60, 110, 140, 85],
      BIN_ABOVE: [-45, 90, 140, 140, 85],
      BIN:       [-45, 70, 120, 140, 85]
    };
    mgr3.config.timing.stepTimeoutMs = 2000;
    mgr3.config.timing.cooldownMs = 20;
    mgr3.config.gripper.dwellMs = 5;

    const startResult = await mgr3.startCycle(true);
    checkAssert(() => assert(startResult.ok), 'startCycle(run-once) returns ok');

    // Await the cycle loop to finish
    await mgr3._loopPromise;
    // Also wait out the cooldown
    await new Promise(r => setTimeout(r, mgr3.config.timing.cooldownMs + 50));

    checkAssert(() => assert(serialCommands.includes('SET,4,85')), 'Sequence: gripper open (SET,4,85)');
    checkAssert(() => assert(serialCommands.includes('SET,4,30')), 'Sequence: gripper close (SET,4,30)');
    checkAssert(() => assert(serialCommands[0] === 'SET,4,85'), 'First command is gripper open');

    // Verify PICK_ABOVE comes before PICK and BIN_ABOVE before BIN in commands
    const idxPickAbove = serialCommands.findIndex(c => c === 'SET,0,45');
    const idxPick      = serialCommands.findIndex((c, i) => c === 'SET,0,45' && i > idxPickAbove);
    const idxGripClose = serialCommands.indexOf('SET,4,30');
    const idxBinAbove  = serialCommands.findIndex(c => c === 'SET,0,-45');
    checkAssert(() => assert(idxGripClose > idxPickAbove, `grip-close(${idxGripClose}) > pick-above-first(${idxPickAbove})`),
      'Gripper close happens after moving to PICK_ABOVE');
    checkAssert(() => assert(idxBinAbove > idxGripClose, `bin-above(${idxBinAbove}) > grip-close(${idxGripClose})`),
      'BIN_ABOVE move happens after gripper close');

    checkAssert(() => assert(mgr3.pickupState.state === 'IDLE' || mgr3.pickupState.state === 'COOLDOWN'),
      'Cycle ends in COOLDOWN or IDLE state after success');

  } catch (err) {
    fail('Full cycle sequence (unexpected throw)', err);
  }
  console.log('');

  // ─────────────────────────────────────────────────────────────────────────
  // TEST GROUP 4: Gating Conditions
  // ─────────────────────────────────────────────────────────────────────────
  console.log('Group 4: Gating conditions');
  try {
    const mgr4 = makeManager();
    mgr4.config.poses = {
      HOME: [90, 90, 155, 165, 85],
      PICK: [45, 60, 110, 140, 85],
      BIN:  [-45, 70, 120, 140, 85]
    };

    // 4a. Steppers unhomed
    stepperState = { state: 'UNHOMED' };
    isStopped = false;
    let r = await mgr4.startCycle(true);
    checkAssert(() => assert(!r.ok && r.error === 'STEPPER_NOT_READY'),
      'Cycle refused when steppers UNHOMED');

    // 4b. STOP active
    stepperState = { state: 'READY' };
    isStopped = true;
    r = await mgr4.startCycle(true);
    checkAssert(() => assert(!r.ok && r.error === 'STOP_ACTIVE'),
      'Cycle refused when STOP is active');
    isStopped = false;

    // 4c. Required poses missing
    const mgr4c = makeManager();
    mgr4c.config.poses = { HOME: [90, 90, 155, 165, 85], PICK: null, BIN: null };
    r = await mgr4c.startCycle(true);
    checkAssert(() => assert(!r.ok && r.error === 'REQUIRED_POSES_MISSING'),
      'Cycle refused when required poses are missing');

  } catch (err) {
    fail('Gating conditions (unexpected throw)', err);
  }
  console.log('');

  // ─────────────────────────────────────────────────────────────────────────
  // TEST GROUP 5: STOP Abort and clearFault
  // ─────────────────────────────────────────────────────────────────────────
  console.log('Group 5: Abort and clearFault');
  try {
    const mgr5 = makeManager();
    // abortCycle when no cycle is running → IDLE (safe no-op)
    mgr5.abortCycle('STOP_ACTIVE');
    checkAssert(() => assert(mgr5.pickupState.state === 'IDLE' || mgr5.pickupState.state === 'ABORTED'),
      'abortCycle() sets state to IDLE (no active cycle) or ABORTED');

    const r = mgr5.clearFault();
    checkAssert(() => assert(r.ok && mgr5.pickupState.state === 'IDLE'),
      'clearFault() leaves state as IDLE');

    // clearFault on FAULT state too
    const mgr5b = makeManager();
    mgr5b.pickupState.state = 'FAULT';
    mgr5b.pickupState.lastError = 'PICK_FAILED';
    mgr5b.clearFault();
    checkAssert(() => assert(mgr5b.pickupState.state === 'IDLE'),
      'clearFault() on FAULT state restores IDLE');

    // abortCycle during an active cycle → ABORTED
    const frozenAng = { 0: 90, 1: 90, 2: 155, 3: 165, 4: 85 };
    const mgr5c = new PickupCycleManager({
      writeSerial: async () => {},
      getStatus: async () => ({ raw: 'STATUS', angles: Object.values(frozenAng) }),
      getArmCurrentAngles: () => ({ ...frozenAng }), // never arrives → cycle waits
      getStepperState: () => ({ state: 'READY' }),
      getIsStopped: () => false,
      getCurrentMode: () => 'AUTONOMOUS',
      getAutonomousSource: () => 'pickup',
      broadcast: () => {},
      broadcastLog: () => {}
    });
    clearInterval(mgr5c.stuckWatchdogTimer);
    mgr5c.config.poses = {
      HOME: [90, 90, 155, 165, 85], PICK_ABOVE: [45, 80, 130, 140, 85],
      PICK: [45, 60, 110, 140, 85], BIN_ABOVE: [-45, 90, 140, 140, 85],
      BIN: [-45, 70, 120, 140, 85]
    };
    mgr5c.config.timing.stepTimeoutMs = 5000;
    mgr5c.config.gripper.dwellMs = 5;
    const sr5c = await mgr5c.startCycle(true);
    assert(sr5c.ok);
    await new Promise(r => setTimeout(r, 60)); // let cycle start
    mgr5c.abortCycle('STOP_ACTIVE');
    await mgr5c._loopPromise;
    checkAssert(() => assert(mgr5c.pickupState.state === 'ABORTED'),
      'abortCycle() mid-cycle transitions state to ABORTED');

  } catch (err) {
    fail('Abort and clearFault (unexpected throw)', err);
  }
  console.log('');

  // ─────────────────────────────────────────────────────────────────────────
  // TEST GROUP 6: Camera Path Isolation Guard
  // ─────────────────────────────────────────────────────────────────────────
  console.log('Group 6: Camera isolation guard');
  try {
    const serverPath = path.join(__dirname, 'server.js');
    const serverCode = fs.readFileSync(serverPath, 'utf8');
    checkAssert(() => assert(serverCode.includes("if (autonomousSource === 'pickup') return;")),
      "server.js has guard: camera servoing skipped when autonomousSource === 'pickup'");
    checkAssert(() => assert(serverCode.includes("if (currentArmMode !== 'AUTONOMOUS' || currentArmMode === 'REMOTE')")),
      "server.js uses currentArmMode (not currentMode) in mode-change handler");
  } catch (err) {
    fail('Camera isolation guard (unexpected throw)', err);
  }
  console.log('');

  // ─────────────────────────────────────────────────────────────────────────
  // TEST GROUP 7: Validation CSV Logger
  // ─────────────────────────────────────────────────────────────────────────
  console.log('Group 7: Validation CSV logger');
  try {
    const stats = logger.getStats();
    checkAssert(() => assert(typeof stats.cycles === 'number' && typeof stats.falseTriggers === 'number'),
      'Logger tracks numeric stats (cycles, falseTriggers)');

    const csv = logger.getCsvContent();
    checkAssert(() => assert(csv.startsWith('timestamp_iso,event,sensor_type')),
      'CSV log header format is correct');
  } catch (err) {
    fail('Validation logger (unexpected throw)', err);
  }
  console.log('');

  // ─────────────────────────────────────────────────────────────────────────
  // TEST GROUP 8: Step Timeout → FAULT
  // ─────────────────────────────────────────────────────────────────────────
  console.log('Group 8: Step timeout -> FAULT');
  try {
    // Use a writeSerial that does NOT update armCurrentAngles,
    // so waitForPose will never see the arm arrive → timeout
    const timeoutCmds = [];
    const frozenAngles = { 0: 90, 1: 90, 2: 155, 3: 165, 4: 85 };
    const mgr8 = new PickupCycleManager({
      writeSerial: async (cmd) => { timeoutCmds.push(cmd); },
      getStatus: async () => ({ raw: 'STATUS', angles: Object.values(frozenAngles) }),
      getArmCurrentAngles: () => ({ ...frozenAngles }),
      getStepperState: () => ({ state: 'READY' }),
      getIsStopped: () => false,
      getCurrentMode: () => 'AUTONOMOUS',
      getAutonomousSource: () => 'pickup',
      broadcast: () => {},
      broadcastLog: () => {}
    });
    clearInterval(mgr8.stuckWatchdogTimer);

    mgr8.config.poses = {
      HOME:      [90, 90, 155, 165, 85],
      PICK_ABOVE:[45, 80, 130, 140, 85],
      PICK:      [45, 60, 110, 140, 85],
      BIN_ABOVE: [-45, 90, 140, 140, 85],
      BIN:       [-45, 70, 120, 140, 85]
    };
    // Very short timeout so the test completes quickly
    mgr8.config.timing.stepTimeoutMs = 300;
    mgr8.config.gripper.dwellMs = 5;

    const sr8 = await mgr8.startCycle(true);
    assert(sr8.ok);
    await mgr8._loopPromise;

    checkAssert(() => assert(mgr8.pickupState.state === 'FAULT' || mgr8.pickupState.state === 'ABORTED'),
      'Step timeout causes cycle to enter FAULT or ABORTED state');
    checkAssert(() => {
      const e = mgr8.pickupState.lastError || '';
      assert(e.includes('TIMEOUT') || e.includes('timeout') || e.includes('STEP_TIMEOUT'),
        `lastError should contain TIMEOUT, got: "${e}"`);
    }, 'Step timeout lastError contains TIMEOUT');

  } catch (err) {
    fail('Step timeout (unexpected throw)', err);
  }
  console.log('');

  // ─────────────────────────────────────────────────────────────────────────
  // TEST GROUP 9: Retry on PICK_FAILED, then FAULT after maxRetries
  // ─────────────────────────────────────────────────────────────────────────
  console.log('Group 9: PICK_FAILED retry -> FAULT');
  try {
    const pickCmds = [];
    // Arm always arrives (mirror commands to angles)
    const pickAngles = { 0: 90, 1: 90, 2: 155, 3: 165, 4: 85 };
    const mgr9 = new PickupCycleManager({
      writeSerial: async (cmd) => {
        pickCmds.push(cmd);
        if (cmd.startsWith('SET,')) {
          const p = cmd.split(',');
          pickAngles[parseInt(p[1], 10)] = parseFloat(p[2]);
        }
      },
      getStatus: async () => ({ raw: 'STATUS', angles: Object.values(pickAngles) }),
      getArmCurrentAngles: () => ({ ...pickAngles }),
      getStepperState: () => ({ state: 'READY' }),
      getIsStopped: () => false,
      getCurrentMode: () => 'AUTONOMOUS',
      getAutonomousSource: () => 'pickup',
      broadcast: () => {},
      broadcastLog: () => {}
    });
    clearInterval(mgr9.stuckWatchdogTimer);

    mgr9.config.poses = {
      HOME:      [90, 90, 155, 165, 85],
      PICK_ABOVE:[45, 80, 130, 140, 85],
      PICK:      [45, 60, 110, 140, 85],
      BIN_ABOVE: [-45, 90, 140, 140, 85],
      BIN:       [-45, 70, 120, 140, 85]
    };
    mgr9.config.timing.stepTimeoutMs = 2000;
    mgr9.config.timing.presentConfirmMs = 10; // fast confirmation for test
    mgr9.config.timing.maxRetries = 1;
    mgr9.config.timing.cooldownMs = 20;
    mgr9.config.gripper.dwellMs = 5;
    // Sensor type must be non-none and state stuck PRESENT for CHECK_PICKED to fail
    mgr9.sensorState.type = 'ultrasonic';
    mgr9.sensorState.state = 'PRESENT'; // object never leaves → pick keeps failing

    const sr9 = await mgr9.startCycle(false /* not run-once, so CHECK_PICKED fires */);
    assert(sr9.ok);
    await mgr9._loopPromise;

    checkAssert(() => assert(mgr9.pickupState.state === 'FAULT'),
      'After maxRetries exhausted on PICK_FAILED, state is FAULT');
    checkAssert(() => assert((mgr9.pickupState.lastError || '').includes('PICK_FAILED')),
      'lastError contains PICK_FAILED');
    checkAssert(() => assert(mgr9.pickupState.retries >= mgr9.config.timing.maxRetries),
      `Retries (${mgr9.pickupState.retries}) >= maxRetries (${mgr9.config.timing.maxRetries})`);

  } catch (err) {
    fail('PICK_FAILED retry -> FAULT (unexpected throw)', err);
  }
  console.log('');

  // ─────────────────────────────────────────────────────────────────────────
  // TEST GROUP 10: Stuck-Sensor Watchdog → FAULT
  // ─────────────────────────────────────────────────────────────────────────
  console.log('Group 10: Stuck-sensor watchdog');
  try {
    const mgr10 = makeManager();
    clearInterval(mgr10.stuckWatchdogTimer);

    mgr10.config.timing.stuckSensorMs = 50; // very short for test
    mgr10.sensorState.state = 'PRESENT';
    mgr10.cycleRunning = false;         // not in a cycle (so watchdog fires)
    mgr10.presentStartTs = Date.now() - 100; // older than stuckSensorMs

    // Fire watchdog manually
    mgr10.checkStuckSensor();

    checkAssert(() => assert(mgr10.pickupState.state === 'FAULT'),
      'Stuck sensor (PRESENT > stuckSensorMs) causes FAULT');
    checkAssert(() => assert((mgr10.pickupState.lastError || '').includes('SENSOR_STUCK')),
      'Stuck-sensor FAULT lastError is SENSOR_STUCK');

  } catch (err) {
    fail('Stuck-sensor watchdog (unexpected throw)', err);
  }
  console.log('');

  // ─────────────────────────────────────────────────────────────────────────
  // TEST GROUP 11: Zero-Distance Move (already at target)
  // ─────────────────────────────────────────────────────────────────────────
  console.log('Group 11: Zero-distance move (already at target)');
  try {
    const zmCmds = [];
    const targetAngles = [90, 90, 155, 165, 85];
    const zmAngles = { 0: 90, 1: 90, 2: 155, 3: 165, 4: 85 }; // already at target

    const mgr11 = new PickupCycleManager({
      writeSerial: async (cmd) => { zmCmds.push(cmd); },
      getStatus: async () => ({ raw: 'STATUS', angles: Object.values(zmAngles) }),
      getArmCurrentAngles: () => ({ ...zmAngles }),
      getStepperState: () => ({ state: 'READY' }),
      getIsStopped: () => false,
      getCurrentMode: () => 'AUTONOMOUS',
      getAutonomousSource: () => 'pickup',
      broadcast: () => {},
      broadcastLog: () => {}
    });
    clearInterval(mgr11.stuckWatchdogTimer);

    const t0 = Date.now();
    const result = await mgr11.waitForPose(targetAngles, 2, 5000);
    const elapsed = Date.now() - t0;

    checkAssert(() => assert(result === true), 'waitForPose returns true for zero-distance move');
    checkAssert(() => assert(elapsed < 100, `Should return immediately (<100 ms), took ${elapsed} ms`),
      'waitForPose returns immediately when arm is already within tolerance');

  } catch (err) {
    fail('Zero-distance move (unexpected throw)', err);
  }
  console.log('');

  // ─────────────────────────────────────────────────────────────────────────
  // Final Summary
  // ─────────────────────────────────────────────────────────────────────────
  console.log('======================================================');
  if (failed === 0) {
    console.log(` ALL PICKUP UNIT TESTS PASSED (${passed} assertions)`);
  } else {
    console.log(` PICKUP UNIT TESTS: ${passed} passed, ${failed} FAILED`);
  }
  console.log('======================================================');

  if (failed > 0) process.exit(1);
})();
