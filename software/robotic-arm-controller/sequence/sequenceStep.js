/**
 * sequence/sequenceStep.js
 * Coordinates sequential Motion Sequence step execution, waiting until
 * both Stepper ESP32 (Base/Shoulder) and Main ESP32 servos physically complete
 * their moves before signalling step completion.
 */

'use strict';

class SequenceStepRunner {
  constructor(deps) {
    this.deps = deps;
    this._running = false;
    this._aborted = false;
    this._abortReason = null;
    this._servoWaiter = null;
    this._stepperWaiter = null;
  }

  /**
   * Convert absolute stepper steps from home into degrees using stepper-config axis settings.
   * Matches firmware stepsToAngle() in stepper_controller_esp32.ino.
   */
  static stepsToDeg(steps, axisCfg) {
    const homeAngle = axisCfg?.homeAngle ?? 90;
    const gearRatio = axisCfg?.gearRatio ?? 1;
    const sign = axisCfg?.sign ?? 1;
    const stepsPerDeg = (3200.0 * gearRatio) / 360.0;
    return (steps / (stepsPerDeg * sign)) + homeAngle;
  }

  /** Feed incoming Main ESP32 serial lines so SETBLK completions resolve immediately. */
  handleMainLine(line) {
    if (!this._servoWaiter) return;
    const w = this._servoWaiter;

    if (line === 'OK,STOP') {
      this._clearServoWaiter();
      w.reject(new Error('STOP_ACTIVE'));
      return;
    }

    if (line.startsWith(`OK,${w.ch},`)) {
      this._clearServoWaiter();
      w.resolve();
      return;
    }

    if (line.startsWith('ERROR,')) {
      this._clearServoWaiter();
      w.reject(new Error(line));
    }
  }

  /** Feed incoming Stepper ESP32 serial lines (requires server stepperState updated first). */
  handleStepperLine(line) {
    if (!this._stepperWaiter) return;
    const w = this._stepperWaiter;
    const st = this.deps.getStepperState();

    if (line === 'OK') {
      w.acked = true;
      return;
    }

    if (line.startsWith('ERR,')) {
      this._clearStepperWaiter();
      w.reject(new Error(line));
      return;
    }

    if (line.startsWith('EVT,FAULT,') || line === 'EVT,OFFLINE' || line.startsWith('ST,STOPPED')) {
      this._clearStepperWaiter();
      w.reject(new Error(`STEPPER_${line}`));
      return;
    }

    if (line.startsWith('ST,MOVING,')) {
      if (w.acked) w.sawMoving = true;
      return;
    }

    if (line.startsWith('EVT,ARRIVED,')) {
      if (w.acked) {
        this._clearStepperWaiter();
        w.resolve();
      }
      return;
    }

    if (line.startsWith('ST,READY,')) {
      if (!w.acked) return;
      const baseDiff = Math.abs((st.base ?? 0) - w.targetBaseDeg);
      const shDiff = Math.abs((st.shoulder ?? 0) - w.targetShoulderDeg);
      // Resolve if we saw MOVING complete, OR if steppers were already within 0.6° of target (zero-distance move)
      if (w.sawMoving || (baseDiff <= 0.6 && shDiff <= 0.6)) {
        this._clearStepperWaiter();
        w.resolve();
      }
    }
  }

  _clearServoWaiter() {
    if (this._servoWaiter) {
      clearTimeout(this._servoWaiter.timeoutTimer);
      clearInterval(this._servoWaiter.pollTimer);
      this._servoWaiter = null;
    }
  }

  _clearStepperWaiter() {
    if (this._stepperWaiter) {
      clearTimeout(this._stepperWaiter.timeoutTimer);
      clearInterval(this._stepperWaiter.pollTimer);
      this._stepperWaiter = null;
    }
  }

  /** Abort any in-flight step cleanly without requiring an emergency STOP. */
  abort(reason = 'SEQUENCE_ABORTED') {
    this._aborted = true;
    this._abortReason = reason;

    if (this._servoWaiter) {
      const w = this._servoWaiter;
      this._clearServoWaiter();
      w.reject(new Error(reason));
    }
    if (this._stepperWaiter) {
      const w = this._stepperWaiter;
      this._clearStepperWaiter();
      w.reject(new Error(reason));
    }
  }

  _moveSingleServoBlocking(ch, ang, perJointTimeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      if (this._aborted || this.deps.getIsStopped()) {
        return reject(new Error(this._abortReason || 'STOP_ACTIVE'));
      }

      const timeoutTimer = setTimeout(() => {
        if (this._servoWaiter && this._servoWaiter.ch === ch) {
          this._clearServoWaiter();
          reject(new Error(`SERVO_TIMEOUT_CH_${ch}`));
        }
      }, perJointTimeoutMs);

      const pollTimer = setInterval(() => {
        if (this._aborted || this.deps.getIsStopped()) {
          if (this._servoWaiter && this._servoWaiter.ch === ch) {
            this._clearServoWaiter();
            reject(new Error(this._abortReason || 'STOP_ACTIVE'));
          }
        }
      }, 50);

      this._servoWaiter = { ch, resolve, reject, timeoutTimer, pollTimer };

      this.deps.writeSerial(`SETBLK,${ch},${ang}`).catch(err => {
        if (this._servoWaiter && this._servoWaiter.ch === ch) {
          this._clearServoWaiter();
          reject(err);
        }
      });
    });
  }

  _moveSteppersAndWait(bSteps, sSteps, timeoutMs = 30000) {
    const cfg = this.deps.getStepperConfig() || {};
    const targetBaseDeg = SequenceStepRunner.stepsToDeg(bSteps, cfg.base);
    const targetShoulderDeg = SequenceStepRunner.stepsToDeg(sSteps, cfg.shoulder);

    this.deps.setStepperTarget(bSteps, sSteps);

    return new Promise((resolve, reject) => {
      if (this._aborted || this.deps.getIsStopped()) {
        return reject(new Error(this._abortReason || 'STOP_ACTIVE'));
      }

      const timeoutTimer = setTimeout(() => {
        if (this._stepperWaiter) {
          this._clearStepperWaiter();
          reject(new Error('STEPPER_MOVE_TIMEOUT'));
        }
      }, timeoutMs);

      const pollTimer = setInterval(() => {
        if (this._aborted || this.deps.getIsStopped()) {
          if (this._stepperWaiter) {
            this._clearStepperWaiter();
            reject(new Error(this._abortReason || 'STOP_ACTIVE'));
          }
        }
      }, 50);

      this._stepperWaiter = {
        targetBaseDeg,
        targetShoulderDeg,
        acked: false,
        sawMoving: false,
        resolve,
        reject,
        timeoutTimer,
        pollTimer
      };

      this.deps.writeStepperSerial(`STEPS,${bSteps},${sSteps}`).catch(err => {
        if (this._stepperWaiter) {
          this._clearStepperWaiter();
          reject(err);
        }
      });
    });
  }

  /**
   * Execute a single motion sequence step and wait until physical motion completes.
   * opts: { angles?: number[], stepperSteps?: { base, shoulder }, timeoutMs?: number }
   */
  async executeStep(opts = {}) {
    const { angles, stepperSteps, timeoutMs = 30000 } = opts;

    if (this.deps.getIsStopped()) {
      const err = new Error('STOP_ACTIVE');
      err.status = 403;
      throw err;
    }
    if (this.deps.getCurrentMode() === 'REMOTE') {
      const err = new Error('REMOTE_ACTIVE — Arm is currently in Remote Mode');
      err.status = 403;
      throw err;
    }

    const mainOpen = this.deps.isMainConnected();
    const stepperOpen = this.deps.isStepperConnected();
    if (!mainOpen && !stepperOpen) {
      const err = new Error('Not connected');
      err.status = 503;
      throw err;
    }

    const hasStepperMove = !!(stepperSteps && stepperOpen);
    let bSteps = 0;
    let sSteps = 0;
    if (hasStepperMove) {
      const st = this.deps.getStepperState();
      if (st.state !== 'READY' && st.state !== 'MOVING') {
        const err = new Error('NOT_HOMED');
        err.status = 409;
        throw err;
      }
      bSteps = Math.round(Number(stepperSteps.base));
      sSteps = Math.round(Number(stepperSteps.shoulder));
      if (isNaN(bSteps) || isNaN(sSteps)) {
        const err = new Error('INVALID_STEPS');
        err.status = 400;
        throw err;
      }
    }

    // If steppers handle Base & Shoulder (0,1), only move PCA9685 servo channels [2,3,4]
    // so SETBLK,0/1 does not fight STP,STEPS or stall Main ESP32.
    const servoChannels = hasStepperMove ? [2, 3, 4] : [0, 1, 2, 3, 4];
    const hasServoMove = !!(mainOpen && Array.isArray(angles) && angles.length === 5);

    if (hasServoMove) {
      for (const ch of servoChannels) {
        const ang = parseInt(angles[ch], 10);
        if (!this.deps.validateAngle(ch, ang)) {
          const err = new Error(`ANGLE_LIMIT on channel ${ch}`);
          err.status = 400;
          throw err;
        }
      }
    }

    // Abort any dangling waiter from a previous interrupted call
    if (this._running) {
      this.abort('SUPERSEDED');
    }

    this._running = true;
    this._aborted = false;
    this._abortReason = null;

    try {
      let stepperPromise = Promise.resolve();

      if (hasStepperMove) {
        stepperPromise = this._moveSteppersAndWait(bSteps, sSteps, timeoutMs);
        // Prevent transient unhandledRejection during the 20ms STATUS settle delay
        stepperPromise.catch(() => {});
        await new Promise(r => setTimeout(r, 20));
        if (!this._aborted && !this.deps.getIsStopped() && this._stepperWaiter) {
          await this.deps.writeStepperSerial('STATUS').catch(() => {});
        }
      }

      const servoPromise = (async () => {
        if (!hasServoMove) return;
        for (const ch of servoChannels) {
          if (this._aborted || this.deps.getIsStopped()) {
            throw new Error(this._abortReason || 'STOP_ACTIVE');
          }
          const ang = parseInt(angles[ch], 10);
          await this._moveSingleServoBlocking(ch, ang, Math.min(timeoutMs, 15000));
          this.deps.updateArmAngle(ch, ang);
        }
      })();

      await Promise.all([stepperPromise, servoPromise]);
      return { ok: true, waited: true };
    } finally {
      this._clearServoWaiter();
      this._clearStepperWaiter();
      this._running = false;
    }
  }
}

module.exports = SequenceStepRunner;
