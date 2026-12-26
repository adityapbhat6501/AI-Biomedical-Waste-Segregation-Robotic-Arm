/**
 * pickup/pickupValidationLog.js
 * Appends pickup cycle and sensor events to logs/pickup_validation.csv
 * Keeps in-memory statistics for reporting and dashboard display.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const LOG_DIR = path.join(__dirname, '..', 'logs');
const CSV_PATH = path.join(LOG_DIR, 'pickup_validation.csv');

const CSV_HEADER = 'timestamp_iso,event,sensor_type,raw_mm,baseline_mm,sensor_state,cycle_id,step,outcome,duration_ms,retries\n';

class PickupValidationLog {
  constructor() {
    this.ensureLogDir();
    this.stats = {
      cycles: 0,
      successes: 0,
      failures: 0,
      totalDurationMs: 0,
      averageCycleTimeMs: 0,
      totalLatencyMs: 0,
      detectionLatencyCount: 0,
      averageDetectionLatencyMs: 0,
      falseTriggers: 0,
      lastCycleTimeMs: 0,
      lastError: null
    };
  }

  ensureLogDir() {
    try {
      if (!fs.existsSync(LOG_DIR)) {
        fs.mkdirSync(LOG_DIR, { recursive: true });
      }
      if (!fs.existsSync(CSV_PATH)) {
        fs.writeFileSync(CSV_PATH, CSV_HEADER, 'utf8');
      }
    } catch (e) {
      console.error('[PICKUP LOG] Error initializing log file:', e.message);
    }
  }

  append(entry) {
    try {
      const row = [
        entry.timestamp_iso || new Date().toISOString(),
        entry.event || '',
        entry.sensor_type || '',
        entry.raw_mm !== undefined && entry.raw_mm !== null ? entry.raw_mm : '',
        entry.baseline_mm !== undefined && entry.baseline_mm !== null ? entry.baseline_mm : '',
        entry.sensor_state || '',
        entry.cycle_id || '',
        entry.step || '',
        entry.outcome || '',
        entry.duration_ms !== undefined && entry.duration_ms !== null ? entry.duration_ms : '',
        entry.retries !== undefined && entry.retries !== null ? entry.retries : ''
      ].join(',') + '\n';

      fs.appendFileSync(CSV_PATH, row, 'utf8');
    } catch (e) {
      console.error('[PICKUP LOG] Failed to append to CSV:', e.message);
    }
  }

  recordCycleResult(outcome, durationMs, retries, latencyMs) {
    this.stats.cycles++;
    if (outcome === 'SUCCESS') {
      this.stats.successes++;
      this.stats.totalDurationMs += durationMs;
      this.stats.averageCycleTimeMs = Math.round(this.stats.totalDurationMs / this.stats.successes);
    } else {
      this.stats.failures++;
      this.stats.lastError = outcome;
    }
    this.stats.lastCycleTimeMs = durationMs;

    if (latencyMs && latencyMs > 0) {
      this.stats.totalLatencyMs += latencyMs;
      this.stats.detectionLatencyCount++;
      this.stats.averageDetectionLatencyMs = Math.round(this.stats.totalLatencyMs / this.stats.detectionLatencyCount);
    }
  }

  recordFalseTrigger() {
    this.stats.falseTriggers++;
  }

  getStats() {
    return { ...this.stats };
  }

  getCsvContent() {
    try {
      if (fs.existsSync(CSV_PATH)) {
        return fs.readFileSync(CSV_PATH, 'utf8');
      }
    } catch (_) {}
    return CSV_HEADER;
  }
}

module.exports = new PickupValidationLog();
