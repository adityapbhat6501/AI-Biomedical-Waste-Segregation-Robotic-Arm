# APPENDIX C  SERVER ROUTE EXCERPTS

The listings below are copied from `server.js`, with blank lines removed.

## C.1 Gate on a joint move

The HTTP handler checks the connection, the stop flag, the mode and the stepper state before it writes to the serial port.

[[CODE]]
app.post('/api/arm/move', async (req, res) => {
  const { joint, angle } = req.body;
  if (!serialPort?.isOpen) return res.status(503).json({ error: 'Not connected' });
  if (isStopped)           return res.status(403).json({ error: 'STOP_ACTIVE' });
  if (currentArmMode === 'REMOTE') return res.status(403).json({ error: 'REMOTE_ACTIVE - Arm is currently in Remote Mode' });
  const ch  = parseInt(joint, 10);
  const ang = parseInt(angle, 10);
  if (!validateChannel(ch))       return res.status(400).json({ error: 'INVALID_CHANNEL' });
  if (!validateAngle(ch, ang))    return res.status(400).json({ error: 'ANGLE_LIMIT' });
  // PRD Section 10.1: Reject SET on channels 0 and 1 unless stepper is READY or MOVING
  if ((ch === 0 || ch === 1) && stepperState.state !== 'READY' && stepperState.state !== 'MOVING') {
    return res.status(409).json({ error: 'STEPPER_NOT_HOMED', state: stepperState.state });
  }
  // Skip if the last sent angle is identical (avoids redundant writes)
  if (channelLastAngle[ch] === ang) {
    return res.json({ ok: true, skipped: true, channel: ch, angle: ang });
  }
  channelLastAngle[ch] = ang;
  try {
    await writeSerial(`SET,${ch},${ang}`);
    res.json({ ok: true, channel: ch, angle: ang });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
// POST /api/arm/move/smooth  { joint: 0-4, angle: int }
[[/CODE]]
