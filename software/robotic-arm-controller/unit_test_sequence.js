/**
 * unit_test_sequence.js
 * Unit and integration tests for Motion Sequence Playback Modes
 * ("Wait Complete / Sequential" vs "Timed (Fast)").
 */

'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const SequenceStepRunner = require('./sequence/sequenceStep');

let passed = 0;
let failed = 0;

function check(fn, label) {
  try {
    fn();
    console.log(`  ✓ ${label}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ ${label}: ${err.message}`);
    failed++;
  }
}

const stepperCfg = {
  base: { min: -180, max: 180, homeAngle: 90, gearRatio: 1, sign: 1 },
  shoulder: { min: -180, max: 180, homeAngle: 90, gearRatio: 1, sign: 1 }
};

function makeHarness({ mainOpen = true, stepperOpen = true, stepperInitialState = 'READY' } = {}) {
  const mainCmds = [];
  const stepperCmds = [];
  const eventsLog = [];
  const stepperState = {
    connected: stepperOpen,
    state: stepperInitialState,
    base: 90,
    shoulder: 90,
    targetBase: 0,
    targetShoulder: 0
  };
  const armAngles = { 0: 90, 1: 90, 2: 155, 3: 165, 4: 58 };
  let stopped = false;
  let mode = 'MANUAL';

  const runner = new SequenceStepRunner({
    writeSerial: async (cmd) => { mainCmds.push(cmd); },
    writeStepperSerial: async (cmd) => { stepperCmds.push(cmd); },
    isMainConnected: () => mainOpen,
    isStepperConnected: () => stepperOpen,
    getStepperState: () => stepperState,
    getStepperConfig: () => stepperCfg,
    getArmCurrentAngles: () => armAngles,
    updateArmAngle: (ch, ang) => { armAngles[ch] = ang; },
    setStepperTarget: (b, s) => { stepperState.targetBase = b; stepperState.targetShoulder = s; },
    getIsStopped: () => stopped,
    getCurrentMode: () => mode,
    validateAngle: (_ch, ang) => Number.isInteger(ang) && ang >= -180 && ang <= 180
  });

  return {
    runner,
    mainCmds,
    stepperCmds,
    eventsLog,
    stepperState,
    armAngles,
    setStopped: (v) => { stopped = v; },
    setMode: (v) => { mode = v; }
  };
}

console.log('======================================================');
console.log(' RUNNING MOTION SEQUENCE SEQUENTIAL MODE TESTS        ');
console.log('======================================================\n');

(async () => {
  // ─── Test 1: Waits until BOTH steppers AND all SETBLK servos complete ───
  console.log('Group 1: True wait-for-completion across steppers and servos');
  {
    const h = makeHarness();
    // Override writeSerial / writeStepperSerial to simulate delayed hardware completion
    let servoDone = false;
    let stepperDone = false;

    h.runner.deps.writeStepperSerial = async (cmd) => {
      h.stepperCmds.push(cmd);
      if (cmd.startsWith('STEPS,')) {
        const [, bStr, sStr] = cmd.split(',');
        const bDeg = SequenceStepRunner.stepsToDeg(parseInt(bStr, 10), stepperCfg.base);
        const sDeg = SequenceStepRunner.stepsToDeg(parseInt(sStr, 10), stepperCfg.shoulder);
        setTimeout(() => {
          h.runner.handleStepperLine('OK');
          h.stepperState.state = 'MOVING';
          h.runner.handleStepperLine(`ST,MOVING,${h.stepperState.base.toFixed(2)},${h.stepperState.shoulder.toFixed(2)}`);
        }, 10);
        // Simulate 160ms physical stepper travel
        setTimeout(() => {
          stepperDone = true;
          h.stepperState.state = 'READY';
          h.stepperState.base = bDeg;
          h.stepperState.shoulder = sDeg;
          h.runner.handleStepperLine(`EVT,ARRIVED,${bDeg.toFixed(2)},${sDeg.toFixed(2)}`);
        }, 160);
      }
    };

    h.runner.deps.writeSerial = async (cmd) => {
      h.mainCmds.push(cmd);
      if (cmd.startsWith('SETBLK,')) {
        const [, ch, ang] = cmd.split(',');
        // Each servo takes 60ms -> 3 servos = 180ms total
        setTimeout(() => {
          if (ch === '4') servoDone = true;
          h.runner.handleMainLine(`OK,${ch},${ang}`);
        }, 60);
      }
    };

    const p = h.runner.executeStep({
      angles: [90, 90, 120, 100, 30],
      stepperSteps: { base: 400, shoulder: -200 },
      timeoutMs: 3000
    });

    // At 90ms, neither servos nor steppers should be finished, so step must still be waiting
    await new Promise(r => setTimeout(r, 90));
    check(() => assert(!servoDone && !stepperDone && h.runner._running),
      'Step does NOT resolve early while hardware is still moving');

    const res = await p;
    check(() => assert(res.ok && servoDone && stepperDone),
      'Step resolves only after BOTH steppers (EVT,ARRIVED) and all servos (OK,ch,ang) finish');

    // Verify SETBLK,0 and SETBLK,1 were NOT sent (only 2,3,4)
    check(() => assert(
      !h.mainCmds.some(c => c.startsWith('SETBLK,0,') || c.startsWith('SETBLK,1,')) &&
      h.mainCmds.includes('SETBLK,2,120') &&
      h.mainCmds.includes('SETBLK,3,100') &&
      h.mainCmds.includes('SETBLK,4,30')
    ), 'Skips SETBLK,0/1 when stepperSteps is active; sends SETBLK,2,3,4 sequentially');
  }
  console.log('');

  // ─── Test 2: Zero-distance stepper move resolves fast via STATUS ───
  console.log('Group 2: Zero-distance stepper move + servo completion');
  {
    const h = makeHarness();
    // Base/Shoulder already at 0 steps = 90°, 90°
    h.runner.deps.writeStepperSerial = async (cmd) => {
      h.stepperCmds.push(cmd);
      if (cmd.startsWith('STEPS,')) {
        setTimeout(() => h.runner.handleStepperLine('OK'), 5);
      } else if (cmd === 'STATUS') {
        setTimeout(() => h.runner.handleStepperLine('ST,READY,90.00,90.00'), 5);
      }
    };
    h.runner.deps.writeSerial = async (cmd) => {
      h.mainCmds.push(cmd);
      if (cmd.startsWith('SETBLK,')) {
        const [, ch, ang] = cmd.split(',');
        setTimeout(() => h.runner.handleMainLine(`OK,${ch},${ang}`), 10);
      }
    };

    const t0 = Date.now();
    const res = await h.runner.executeStep({
      angles: [90, 90, 155, 165, 58],
      stepperSteps: { base: 0, shoulder: 0 },
      timeoutMs: 3000
    });
    const elapsed = Date.now() - t0;

    check(() => assert(res.ok && elapsed < 300),
      `Zero-distance step resolves quickly without waiting for 1s telemetry (${elapsed}ms)`);
  }
  console.log('');

  // ─── Test 3: Legacy servo-only fallback sends all [0..4] when no stepper ───
  console.log('Group 3: Servo-only fallback (no steppers connected)');
  {
    const h = makeHarness({ mainOpen: true, stepperOpen: false });
    h.runner.deps.writeSerial = async (cmd) => {
      h.mainCmds.push(cmd);
      if (cmd.startsWith('SETBLK,')) {
        const [, ch, ang] = cmd.split(',');
        setTimeout(() => h.runner.handleMainLine(`OK,${ch},${ang}`), 5);
      }
    };

    const res = await h.runner.executeStep({
      angles: [80, 70, 120, 100, 40],
      stepperSteps: null,
      timeoutMs: 3000
    });

    check(() => assert(res.ok && h.mainCmds.length === 5 && h.mainCmds[0] === 'SETBLK,0,80'),
      'Commands all 5 channels [0..4] sequentially when no stepper controller is active');
  }
  console.log('');

  // ─── Test 4: Mid-step abort cancels immediately without sending next channels ───
  console.log('Group 4: Mid-step abort & STOP handling');
  {
    const h = makeHarness({ mainOpen: true, stepperOpen: false });
    // Hang channel 2 forever until abort
    h.runner.deps.writeSerial = async (cmd) => { h.mainCmds.push(cmd); };

    const p = h.runner.executeStep({
      angles: [80, 70, 120, 100, 40],
      stepperSteps: null,
      timeoutMs: 5000
    });

    setTimeout(() => h.runner.abort('SEQUENCE_ABORTED'), 40);

    let errMsg = '';
    try {
      await p;
    } catch (e) {
      errMsg = e.message;
    }

    check(() => assert(errMsg === 'SEQUENCE_ABORTED'),
      'abort() rejects pending step immediately with SEQUENCE_ABORTED');
    check(() => assert(h.mainCmds.length === 1 && h.mainCmds[0] === 'SETBLK,0,80'),
      'Subsequent channels are NOT sent after abort');
  }
  console.log('');

  // ─── Test 5: Static UI & Server Integration Verification ───
  console.log('Group 5: UI & server hook checks');
  {
    const serverCode = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
    const htmlCode = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8');
    const appCode = fs.readFileSync(path.join(__dirname, 'public', 'app.js'), 'utf8');
    const cssCode = fs.readFileSync(path.join(__dirname, 'public', 'style.css'), 'utf8');

    check(() => assert(serverCode.includes("app.post('/api/arm/sequence/execute-step'")),
      'server.js exposes POST /api/arm/sequence/execute-step');
    check(() => assert(serverCode.includes("app.post('/api/arm/sequence/abort'")),
      'server.js exposes POST /api/arm/sequence/abort');
    check(() => assert(htmlCode.includes('id="btn-seq-mode-sequential"') && htmlCode.includes('id="btn-seq-mode-timed"')),
      'index.html renders Sequential vs Timed playback mode pills');
    check(() => assert(appCode.includes("fetch('/api/arm/sequence/execute-step'") && appCode.includes('setSequenceMode')),
      'app.js implements Sequential & Timed modes cleanly');
    check(() => assert(cssCode.includes('.seq-mode-pill.active')),
      'style.css styles .seq-mode-pill.active');
  }
  console.log('');

  console.log('======================================================');
  if (failed === 0) {
    console.log(` ALL SEQUENCE TESTS PASSED (${passed} assertions)`);
  } else {
    console.log(` SEQUENCE TESTS: ${passed} passed, ${failed} FAILED`);
    process.exit(1);
  }
  console.log('======================================================');
})();
