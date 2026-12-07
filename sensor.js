// sensor.js — pure, testable sensor math for web-sensor-tester.
// No DOM or browser APIs here; app.js wires these to live sensors.

/** Magnitude of a 3-axis vector. */
export function vectorMagnitude(x, y, z) {
  return Math.hypot(x, y, z);
}

/**
 * Pitch and roll (degrees) from accelerometer data, assuming the
 * device is (mostly) at rest so gravity dominates.
 * pitch: rotation around the X axis, roll: around the Y axis.
 */
export function tiltFromAccel(ax, ay, az) {
  const pitch = Math.atan2(ay, Math.hypot(ax, az)) * 180 / Math.PI;
  const roll = Math.atan2(-ax, Math.hypot(ay, az)) * 180 / Math.PI;
  return { pitch, roll };
}

/**
 * Tilt-compensated compass heading (degrees, 0 = magnetic north)
 * from a magnetometer reading and the current pitch/roll.
 * Uses the standard tilt-compensation rotation.
 */
export function compassHeading(mx, my, mz, pitchDeg, rollDeg) {
  const pitch = pitchDeg * Math.PI / 180;
  const roll = rollDeg * Math.PI / 180;
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  // Rotate the magnetic vector back to the horizontal plane.
  const xh = mx * cp + mz * sp;
  const yh = mx * sr * sp + my * cr - mz * sr * cp;
  let heading = Math.atan2(-yh, xh) * 180 / Math.PI;
  if (heading < 0) heading += 360;
  return heading;
}

/** One-pole low-pass filter step. alpha in (0, 1]; higher = less smoothing. */
export function lowPass(prev, next, alpha) {
  if (!Number.isFinite(prev)) return next;
  return prev + alpha * (next - prev);
}

/** Format a sensor value for display, with a fixed number of decimals. */
export function formatValue(v, decimals = 2) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(decimals);
}

/** Fixed-size ring buffer of samples, used for charts and CSV export. */
export class SampleBuffer {
  constructor(capacity = 600) {
    this.capacity = capacity;
    this.samples = [];
  }
  push(sample) {
    this.samples.push(sample);
    if (this.samples.length > this.capacity) this.samples.shift();
  }
  get length() { return this.samples.length; }
  toArray() { return [...this.samples]; }
  clear() { this.samples = []; }
  /** Largest absolute value of `key` across stored samples (0 when empty). */
  maxAbs(key) {
    let m = 0;
    for (const s of this.samples) {
      const v = Math.abs(s[key] ?? 0);
      if (v > m) m = v;
    }
    return m;
  }
}

const CSV_COLUMNS = [
  't_ms', 'ax', 'ay', 'az', 'gx', 'gy', 'gz', 'mx', 'my', 'mz', 'lux',
  'pitch_deg', 'roll_deg', 'heading_deg',
];

/** Build a CSV string from recorded samples. */
export function buildCsv(samples) {
  const lines = [CSV_COLUMNS.join(',')];
  for (const s of samples) {
    lines.push(CSV_COLUMNS.map((c) => {
      const v = s[c];
      return v === null || v === undefined ? '' : String(v);
    }).join(','));
  }
  return lines.join('\n') + '\n';
}

/** Build a JSON report object from recorded samples and meta info. */
export function buildReport(samples, meta = {}) {
  return {
    tool: 'web-sensor-tester',
    generatedAt: new Date().toISOString(),
    meta,
    samples,
  };
}

/** Classify ambient light (lux) into a human-readable band. */
export function lightBand(lux) {
  if (lux === null || lux === undefined || !Number.isFinite(lux)) return 'unknown';
  if (lux < 1) return 'pitch dark';
  if (lux < 10) return 'very dark';
  if (lux < 50) return 'dark';
  if (lux < 200) return 'dim indoor';
  if (lux < 1000) return 'indoor';
  if (lux < 10000) return 'bright indoor / shade';
  if (lux < 30000) return 'overcast daylight';
  return 'direct sunlight';
}
