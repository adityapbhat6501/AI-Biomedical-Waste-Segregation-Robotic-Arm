/**
 * pickup/pickupCycle.js
 * Implements the Pickup Sensor Autonomous State Machine and pose orchestration.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const logger = require('./pickupValidationLog');

const PICKUP_CONFIG_PATH = path.join(__dirname, '..', 'config', 'pickup-config.json');
const ARM_CONFIG_PATH = path.join(__dirname, '..', 'config', 'arm-config.json');
const STEPPER_CONFIG_PATH = path.join(__dirname, '..', 'config', 'stepper-config.json');

class PickupCycleManager {
  constructor(deps) {
    /**
     * deps:
     * - writeSerial: fn(cmd)
     * - getStatus: fn() -> Promise({ raw, angles })
     * - getArmCurrentAngles: fn() -> { 0:a0, 1:a1, 2:a2, 3:a3, 4:a4 }
     * - getStepperState: fn() -> stepperState
     * - getIsStopped: fn() -> boolean
     * - getCurrentMode: fn() -> string
     * - getAutonomousSource: fn() -> 'camera'|'pickup'
     * - broadcast: fn(type, data)
     * - broadcastLog: fn(text)
     */
    this.deps = deps;

    this.config = this.loadConfig();
    this.sensorState = {
      type: this.config.sensor?.type || 'none',
      rawMm: -1,
      state: 'NOCAL',
      baselineMm: -1,
      enabled: false,
      lastChangeTs: Date.now(),
      error: null
    };

    this.pickupState = {
      state: 'IDLE',
      cycleId: 0,
      step: '',
      retries: 0,
      lastError: null
    };

    this.autoActive = false;
    this.cycleRunning = false;
    this.abortRequested = false;

    // Detection timing tracking
    this.presentStartTs = null;
    this.cycleStartTs = null;
    this.firstPresentTs = null;

    // Periodic watchdog timer for stuck sensor
    this.stuckWatchdogTimer = setInterval(() => this.checkStuckSensor(), 1000);
  }

  loadConfig() {
    try {
      if (fs.existsSync(PICKUP_CONFIG_PATH)) {
        const raw = fs.readFileSync(PICKUP_CONFIG_PATH, 'utf8');
        return JSON.parse(raw);
      }
    } catch (e) {
      console.error('[PICKUP] Failed to load pickup-config.json:', e.message);
    }
    return {
      sensor: { type: 'none', thresholdMm: 30, debounceMs: 500, pollingMs: 100 },
      poses: { HOME: [90, 90, 155, 165, 85], PICK_ABOVE: null, PICK: null, BIN_ABOVE: null, BIN: null },
      offsets: { aboveShoulderDeg: 20, aboveElbowDeg: 20 },
      gripper: { openDeg: 85, closeDeg: 30, dwellMs: 500 },
      timing: { presentConfirmMs: 500, cooldownMs: 2000, stepTimeoutMs: 20000, stuckSensorMs: 30000, maxRetries: 1, poseToleranceDeg: 2 }
    };
  }

  saveConfig(newCfg) {
    this.validateConfig(newCfg);
    const tempPath = PICKUP_CONFIG_PATH + '.tmp';
    fs.writeFileSync(tempPath, JSON.stringify(newCfg, null, 2), 'utf8');
    fs.renameSync(tempPath, PICKUP_CONFIG_PATH);
    this.config = newCfg;
    this.sensorState.type = this.config.sensor.type;
  }

  validateConfig(cfg) {
    if (!cfg || typeof cfg !== 'object') throw new Error('Invalid config object');
    if (!cfg.poses) throw new Error('Config missing poses object');

    // Check against arm and stepper config
    const armCfg = JSON.parse(fs.readFileSync(ARM_CONFIG_PATH, 'utf8'));
    const servos = Object.values(armCfg.servos).sort((a, b) => a.channel - b.channel);

    for (const [pName, pose] of Object.entries(cfg.poses)) {
      if (pose !== null) {
        this.validatePoseArray(pose, servos, pName);
      }
    }
  }

  validatePoseArray(pose, servos, poseName) {
    if (!Array.isArray(pose) || pose.length !== 5) {
      throw new Error(`Pose ${poseName} must be an array of 5 joint angles`);
    }
    for (let i = 0; i < 5; i++) {
      const ang = Number(pose[i]);
      if (isNaN(ang)) throw new Error(`Pose ${poseName} joint ${i} must be a valid number`);
      const min = servos[i].minAngle;
      const max = servos[i].maxAngle;
      if (ang < min || ang > max) {
        throw new Error(`Pose ${poseName} joint ${i} (${ang}°) exceeds limits [${min}°, ${max}°]`);
      }
    }
  }

  getEffectivePose(poseName) {
    const p = this.config.poses[poseName];
    if (p) return p;

    // Derived above poses
    const armCfg = JSON.parse(fs.readFileSync(ARM_CONFIG_PATH, 'utf8'));
    const servos = Object.values(armCfg.servos).sort((a, b) => a.channel - b.channel);

    if (poseName === 'PICK_ABOVE') {
      const pick = this.config.poses.PICK;
      if (!pick) return null;
      const shOffset = this.config.offsets?.aboveShoulderDeg ?? 0;
      const elOffset = this.config.offsets?.aboveElbowDeg ?? 0;
      const derived = [...pick];
      derived[1] = Math.max(servos[1].minAngle, Math.min(servos[1].maxAngle, derived[1] + shOffset));
      derived[2] = Math.max(servos[2].minAngle, Math.min(servos[2].maxAngle, derived[2] + elOffset));
      return derived;
    }

    if (poseName === 'BIN_ABOVE') {
      const bin = this.config.poses.BIN;
      if (!bin) return null;
      const shOffset = this.config.offsets?.aboveShoulderDeg ?? 0;
      const elOffset = this.config.offsets?.aboveElbowDeg ?? 0;
      const derived = [...bin];
      derived[1] = Math.max(servos[1].minAngle, Math.min(servos[1].maxAngle, derived[1] + shOffset));
      derived[2] = Math.max(servos[2].minAngle, Math.min(servos[2].maxAngle, derived[2] + elOffset));
      return derived;
    }

    return null;
  }

  hasRequiredPoses() {
    return !!(this.config.poses.HOME && this.config.poses.PICK && this.config.poses.BIN);
  }

  setPickupState(st, step = '', error = null) {
    this.pickupState.state = st;
    if (step) this.pickupState.step = step;
    if (error !== null) this.pickupState.lastError = error;
    this.deps.broadcast('pickup_state', this.pickupState);
  }

  handleSensorLine(line) {
    // SENS,<type>,<rawMm>,<state>
    if (line.startsWith('SENS,') && !line.startsWith('SENS,EVT,')) {
      const parts = line.split(',');
      if (parts.length >= 4) {
        this.sensorState.type = parts[1];
        this.sensorState.rawMm = parseInt(parts[2], 10);
        this.sensorState.state = parts[3];
        this.deps.broadcast('sensor_state', this.sensorState);
      }
      return;
    }

    // SENS,EVT,PRESENT | SENS,EVT,EMPTY | SENS,EVT,ERROR,<reason>
    if (line.startsWith('SENS,EVT,')) {
      const parts = line.split(',');
      const evt = parts[2];
      this.sensorState.lastChangeTs = Date.now();

      if (evt === 'PRESENT') {
        this.sensorState.state = 'PRESENT';
        this.presentStartTs = Date.now();
        if (!this.firstPresentTs) this.firstPresentTs = Date.now();
        logger.append({
          event: 'EVT_PRESENT',
          sensor_type: this.sensorState.type,
          raw_mm: this.sensorState.rawMm,
          baseline_mm: this.sensorState.baselineMm,
          sensor_state: 'PRESENT'
        });
        this.checkTriggerStart();
      } else if (evt === 'EMPTY') {
        if (this.presentStartTs && (Date.now() - this.presentStartTs < (this.config.timing.presentConfirmMs || 500))) {
          logger.recordFalseTrigger();
        }
        this.sensorState.state = 'EMPTY';
        this.presentStartTs = null;
        this.firstPresentTs = null;
        logger.append({
          event: 'EVT_EMPTY',
          sensor_type: this.sensorState.type,
          raw_mm: this.sensorState.rawMm,
          baseline_mm: this.sensorState.baselineMm,
          sensor_state: 'EMPTY'
        });
      } else if (evt === 'ERROR') {
        this.sensorState.state = 'ERROR';
        this.sensorState.error = parts[3] || 'UNKNOWN_ERROR';
        logger.append({
          event: 'EVT_ERROR',
          sensor_type: this.sensorState.type,
          sensor_state: 'ERROR',
          outcome: this.sensorState.error
        });
        if (this.cycleRunning) {
          this.abortCycle('SENSOR_ERROR');
        }
      }
      this.deps.broadcast('sensor_state', this.sensorState);
      return;
    }

    // OK,SENSOR,CAL,<baseline>
    if (line.startsWith('OK,SENSOR,CAL')) {
      const parts = line.split(',');
      if (parts.length >= 4) {
        this.sensorState.baselineMm = parseInt(parts[3], 10);
      }
      this.sensorState.state = 'EMPTY';
      this.deps.broadcast('sensor_state', this.sensorState);
      logger.append({
        event: 'CALIBRATE',
        sensor_type: this.sensorState.type,
        baseline_mm: this.sensorState.baselineMm,
        sensor_state: 'EMPTY'
      });
      return;
    }

    // OK,SENSOR,ON | OK,SENSOR,OFF
    if (line === 'OK,SENSOR,ON') {
      this.sensorState.enabled = true;
      this.deps.broadcast('sensor_state', this.sensorState);
      return;
    }
    if (line === 'OK,SENSOR,OFF') {
      this.sensorState.enabled = false;
      this.deps.broadcast('sensor_state', this.sensorState);
      return;
    }
  }

  checkStuckSensor() {
    if (this.pickupState.state === 'FAULT') return;
    if (this.sensorState.state === 'PRESENT' && !this.cycleRunning) {
      if (this.presentStartTs && (Date.now() - this.presentStartTs > (this.config.timing.stuckSensorMs || 30000))) {
        this.setPickupState('FAULT', 'IDLE', 'SENSOR_STUCK');
        this.deps.broadcastLog('⚠️ PICKUP FAULT: Sensor stuck PRESENT for > 30s');
        logger.append({
          event: 'FAULT',
          sensor_type: this.sensorState.type,
          sensor_state: 'PRESENT',
          outcome: 'FAULT:SENSOR_STUCK'
        });
      }
    }
  }

  isArmAtHome(tolerance = 2) {
    const home = this.config.poses.HOME;
    if (!home) return false;
    const cur = this.deps.getArmCurrentAngles();
    for (let i = 0; i < 5; i++) {
      if (Math.abs(cur[i] - home[i]) > tolerance) {
        return false;
      }
    }
    return true;
  }

  checkTriggerStart() {
    if (!this.autoActive || this.cycleRunning) return;
    if (this.pickupState.state === 'FAULT' || this.pickupState.state === 'COOLDOWN') return;
    if (this.deps.getIsStopped()) return;
    if (this.deps.getCurrentMode() !== 'AUTONOMOUS' || this.deps.getAutonomousSource() !== 'pickup') return;

    const stepper = this.deps.getStepperState();
    if (stepper.state !== 'READY') return;

    if (!this.isArmAtHome(this.config.timing.poseToleranceDeg || 2)) return;

    // Check confirmed PRESENT duration
    setTimeout(() => {
      if (this.autoActive && !this.cycleRunning && this.sensorState.state === 'PRESENT' &&
          this.presentStartTs && (Date.now() - this.presentStartTs >= (this.config.timing.presentConfirmMs || 500))) {
        const latencyMs = this.firstPresentTs ? (Date.now() - this.firstPresentTs) : 0;
        this.startCycle(false, latencyMs);
      }
    }, this.config.timing.presentConfirmMs || 500);
  }

  async waitForPose(targetAngles, tolerance = 2, timeoutMs = 20000) {
    const t0 = Date.now();

    // Check if already within tolerance
    const cur0 = this.deps.getArmCurrentAngles();
    let alreadyThere = true;
    for (let i = 0; i < 5; i++) {
      if (Math.abs(cur0[i] - targetAngles[i]) > tolerance) {
        alreadyThere = false;
        break;
      }
    }
    if (alreadyThere) return true;

    while (Date.now() - t0 < timeoutMs) {
      if (this.abortRequested || this.deps.getIsStopped()) {
        throw new Error('ABORTED');
      }

      // Query arm status
      try {
        await this.deps.getStatus();
      } catch (_) {}

      const cur = this.deps.getArmCurrentAngles();
      let ok = true;
      for (let i = 0; i < 5; i++) {
        if (Math.abs(cur[i] - targetAngles[i]) > tolerance) {
          ok = false;
          break;
        }
      }
      if (ok) return true;

      await new Promise(r => setTimeout(r, 200));
    }

    throw new Error('STEP_TIMEOUT');
  }

  async moveToPose(poseName, timeoutMs = 20000) {
    const target = this.getEffectivePose(poseName);
    if (!target) throw new Error(`Missing pose: ${poseName}`);

    // Send SET commands through standard writeSerial
    for (let i = 0; i < 5; i++) {
      if (this.deps.getIsStopped() || this.abortRequested) throw new Error('ABORTED');
      await this.deps.writeSerial(`SET,${i},${target[i]}`);
    }

    await this.waitForPose(target, this.config.timing.poseToleranceDeg || 2, timeoutMs);
  }

  async setGripper(angle, dwellMs = 500) {
    if (this.deps.getIsStopped() || this.abortRequested) throw new Error('ABORTED');
    await this.deps.writeSerial(`SET,4,${angle}`);
    await new Promise(r => setTimeout(r, dwellMs));
  }

  async startCycle(isRunOnce = false, detectionLatencyMs = 0) {
    if (this.cycleRunning) return { ok: false, error: 'CYCLE_IN_PROGRESS' };
    if (!this.hasRequiredPoses()) return { ok: false, error: 'REQUIRED_POSES_MISSING' };
    if (this.pickupState.state === 'FAULT') return { ok: false, error: 'FAULT_ACTIVE' };
    if (this.deps.getIsStopped()) return { ok: false, error: 'STOP_ACTIVE' };

    const stepper = this.deps.getStepperState();
    if (stepper.state !== 'READY') return { ok: false, error: 'STEPPER_NOT_READY' };

    this.cycleRunning = true;
    this.abortRequested = false;
    this.pickupState.cycleId++;
    this.pickupState.retries = 0;
    this.cycleStartTs = Date.now();

    logger.append({
      event: 'CYCLE_START',
      sensor_type: this.sensorState.type,
      cycle_id: this.pickupState.cycleId,
      step: 'START',
      outcome: isRunOnce ? 'RUN_ONCE' : 'AUTO'
    });

    this.deps.broadcastLog(`🚀 Starting Pickup Cycle #${this.pickupState.cycleId}${isRunOnce ? ' (Run-Once)' : ''}`);

    // Store loop promise so tests (and advanced callers) can await completion
    this._loopPromise = this.runCycleLoop(isRunOnce, detectionLatencyMs);
    return { ok: true, cycleId: this.pickupState.cycleId };
  }

  async runCycleLoop(isRunOnce, detectionLatencyMs) {
    const stepTimeout = this.config.timing.stepTimeoutMs || 20000;
    const openAngle = this.config.gripper.openDeg || 85;
    const closeAngle = this.config.gripper.closeDeg || 30;
    const dwell = this.config.gripper.dwellMs || 500;

    let success = false;
    let failureReason = null;

    try {
      while (true) {
        // 1. GRIP_OPEN
        this.setPickupState('GRIP_OPEN', 'GRIP_OPEN');
        await this.setGripper(openAngle, dwell);

        // 2. TO_PICK_ABOVE
        this.setPickupState('TO_PICK_ABOVE', 'TO_PICK_ABOVE');
        await this.moveToPose('PICK_ABOVE', stepTimeout);

        // 3. LOWER_PICK
        this.setPickupState('LOWER_PICK', 'LOWER_PICK');
        await this.moveToPose('PICK', stepTimeout);

        // 4. GRIP_CLOSE
        this.setPickupState('GRIP_CLOSE', 'GRIP_CLOSE');
        await this.setGripper(closeAngle, dwell);

        // 5. LIFT
        this.setPickupState('LIFT', 'LIFT');
        await this.moveToPose('PICK_ABOVE', stepTimeout);

        // 6. TO_BIN_ABOVE
        this.setPickupState('TO_BIN_ABOVE', 'TO_BIN_ABOVE');
        await this.moveToPose('BIN_ABOVE', stepTimeout);

        // 7. CHECK_PICKED (only if not run-once and sensor type is not 'none')
        this.setPickupState('CHECK_PICKED', 'CHECK_PICKED');
        if (!isRunOnce && this.sensorState.type !== 'none') {
          // Wait presentConfirmMs to confirm sensor is clear
          await new Promise(r => setTimeout(r, this.config.timing.presentConfirmMs || 500));
          if (this.sensorState.state === 'PRESENT') {
            // Pick failed!
            if (this.pickupState.retries < (this.config.timing.maxRetries || 1)) {
              this.pickupState.retries++;
              this.deps.broadcastLog(`⚠️ Pick confirmation failed: sensor still reads PRESENT. Retrying (${this.pickupState.retries}/${this.config.timing.maxRetries})…`);
              await this.moveToPose('PICK_ABOVE', stepTimeout);
              continue; // Retry loop
            } else {
              throw new Error('PICK_FAILED');
            }
          }
        }

        // 8. LOWER_BIN
        this.setPickupState('LOWER_BIN', 'LOWER_BIN');
        await this.moveToPose('BIN', stepTimeout);

        // 9. RELEASE
        this.setPickupState('RELEASE', 'RELEASE');
        await this.setGripper(openAngle, dwell);

        // 10. RAISE
        this.setPickupState('RAISE', 'RAISE');
        await this.moveToPose('BIN_ABOVE', stepTimeout);

        // 11. TO_HOME
        this.setPickupState('TO_HOME', 'TO_HOME');
        await this.moveToPose('HOME', stepTimeout);

        success = true;
        break;
      }
    } catch (err) {
      failureReason = err.message || 'UNKNOWN_ERROR';
    }

    const durationMs = Date.now() - this.cycleStartTs;
    this.cycleRunning = false;

    if (success) {
      this.setPickupState('COOLDOWN', 'COOLDOWN');
      this.deps.broadcastLog(`✓ Pickup Cycle #${this.pickupState.cycleId} SUCCESS (${durationMs}ms)`);
      logger.recordCycleResult('SUCCESS', durationMs, this.pickupState.retries, detectionLatencyMs);
      logger.append({
        event: 'CYCLE_END',
        sensor_type: this.sensorState.type,
        cycle_id: this.pickupState.cycleId,
        outcome: 'SUCCESS',
        duration_ms: durationMs,
        retries: this.pickupState.retries
      });

      // Cooldown before returning to wait
      setTimeout(() => {
        if (!this.cycleRunning && this.pickupState.state === 'COOLDOWN') {
          this.setPickupState(this.autoActive ? 'WAIT_OBJECT' : 'IDLE', 'READY');
          if (this.autoActive) this.checkTriggerStart();
        }
      }, this.config.timing.cooldownMs || 2000);
    } else {
      const outcome = (failureReason === 'ABORTED') ? 'ABORTED' : `FAULT:${failureReason}`;
      this.deps.broadcastLog(`❌ Pickup Cycle #${this.pickupState.cycleId} FAILED: ${failureReason}`);
      this.setPickupState((failureReason === 'ABORTED') ? 'ABORTED' : 'FAULT', this.pickupState.step, failureReason);
      logger.recordCycleResult(outcome, durationMs, this.pickupState.retries, detectionLatencyMs);
      logger.append({
        event: 'CYCLE_END',
        sensor_type: this.sensorState.type,
        cycle_id: this.pickupState.cycleId,
        step: this.pickupState.step,
        outcome: outcome,
        duration_ms: durationMs,
        retries: this.pickupState.retries
      });
      // Safety: Auto stops on fault/abort
      this.autoActive = false;
    }
  }

  abortCycle(reason = 'USER_ABORT') {
    this.abortRequested = true;
    this.autoActive = false;
    if (this.cycleRunning) {
      this.setPickupState('ABORTED', this.pickupState.step, reason);
    } else {
      this.setPickupState('IDLE', 'IDLE', null);
    }
  }

  clearFault() {
    if (this.pickupState.state === 'FAULT' || this.pickupState.state === 'ABORTED') {
      this.pickupState.state = 'IDLE';
      this.pickupState.step = '';
      this.pickupState.lastError = null;
      this.deps.broadcast('pickup_state', this.pickupState);
      this.deps.broadcastLog('✓ Pickup fault cleared.');
      return { ok: true };
    }
    return { ok: true, message: 'No active fault' };
  }

  startAuto() {
    if (!this.hasRequiredPoses()) return { ok: false, error: 'REQUIRED_POSES_MISSING' };
    if (this.pickupState.state === 'FAULT') return { ok: false, error: 'CLEAR_FAULT_FIRST' };
    this.autoActive = true;
    this.setPickupState('WAIT_OBJECT', 'WAITING');
    this.deps.broadcastLog('▶ Pickup Automation STARTED. Waiting for object in pickup square…');
    this.checkTriggerStart();
    return { ok: true };
  }

  stopAuto() {
    this.autoActive = false;
    if (!this.cycleRunning) {
      this.setPickupState('IDLE', 'STOPPED');
    }
    this.deps.broadcastLog('⏹ Pickup Automation STOPPED.');
    return { ok: true };
  }
}

module.exports = PickupCycleManager;
