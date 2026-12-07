import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  vectorMagnitude,
  tiltFromAccel,
  compassHeading,
  lowPass,
  formatValue,
  SampleBuffer,
  buildCsv,
  buildReport,
  lightBand,
} from '../sensor.js';

describe('vectorMagnitude', () => {
  it('computes the 3-4-5 triangle', () => {
    assert.equal(vectorMagnitude(3, 4, 0), 5);
  });
  it('is zero for a zero vector', () => {
    assert.equal(vectorMagnitude(0, 0, 0), 0);
  });
  it('handles gravity on one axis', () => {
    assert.ok(Math.abs(vectorMagnitude(0, 0, 9.81) - 9.81) < 1e-9);
  });
});

describe('tiltFromAccel', () => {
  it('is level when gravity points straight down Z', () => {
    const { pitch, roll } = tiltFromAccel(0, 0, 9.81);
    assert.ok(Math.abs(pitch) < 1e-9);
    assert.ok(Math.abs(roll) < 1e-9);
  });
  it('reports ~90 deg pitch when gravity is on +Y', () => {
    const { pitch } = tiltFromAccel(0, 9.81, 0);
    assert.ok(Math.abs(pitch - 90) < 1e-9);
  });
  it('reports ~90 deg roll when gravity is on -X', () => {
    const { roll } = tiltFromAccel(-9.81, 0, 0);
    assert.ok(Math.abs(roll - 90) < 1e-9);
  });
});

describe('compassHeading', () => {
  it('points north when the field is on +X and the device is level', () => {
    assert.ok(Math.abs(compassHeading(20, 0, 0, 0, 0)) < 1e-9);
  });
  it('points east when the field is on -Y and the device is level', () => {
    assert.ok(Math.abs(compassHeading(0, -20, 0, 0, 0) - 90) < 1e-9);
  });
  it('stays in [0, 360)', () => {
    for (const h of [0, 90, 180, 270, 359]) {
      const rad = (h * Math.PI) / 180;
      const heading = compassHeading(Math.cos(rad), -Math.sin(rad), 0, 0, 0);
      assert.ok(heading >= 0 && heading < 360);
      assert.ok(Math.abs(heading - h) < 1e-6, `expected ${h}, got ${heading}`);
    }
  });
  it('tilt compensation keeps north when pitched 30 deg', () => {
    // Level field pointing north; pitch the device 30 deg forward.
    // A tilt-compensated reading should still report ~0 deg.
    const p = (30 * Math.PI) / 180;
    const mx = 20 * Math.cos(p);
    const mz = -20 * Math.sin(p);
    const heading = compassHeading(mx, 0, mz, 30, 0);
    assert.ok(Math.abs(heading) < 1e-6, `got ${heading}`);
  });
});

describe('lowPass', () => {
  it('returns the next value when there is no previous value', () => {
    assert.equal(lowPass(NaN, 5, 0.5), 5);
  });
  it('moves halfway with alpha 0.5', () => {
    assert.equal(lowPass(0, 10, 0.5), 5);
  });
  it('converges toward a steady input', () => {
    let v = 0;
    for (let i = 0; i < 50; i++) v = lowPass(v, 10, 0.2);
    assert.ok(Math.abs(v - 10) < 0.001);
  });
});

describe('formatValue', () => {
  it('formats finite numbers', () => {
    assert.equal(formatValue(1.23456), '1.23');
    assert.equal(formatValue(1.23456, 1), '1.2');
  });
  it('shows a dash for missing values', () => {
    assert.equal(formatValue(null), '—');
    assert.equal(formatValue(undefined), '—');
    assert.equal(formatValue(NaN), '—');
  });
});

describe('SampleBuffer', () => {
  it('keeps at most capacity samples', () => {
    const buf = new SampleBuffer(3);
    for (let i = 0; i < 5; i++) buf.push({ t_ms: i });
    assert.equal(buf.length, 3);
    assert.deepEqual(buf.toArray().map((s) => s.t_ms), [2, 3, 4]);
  });
  it('maxAbs tracks the largest absolute value', () => {
    const buf = new SampleBuffer();
    buf.push({ ax: 1 });
    buf.push({ ax: -4 });
    buf.push({ ax: 2 });
    assert.equal(buf.maxAbs('ax'), 4);
  });
  it('maxAbs is 0 when empty', () => {
    assert.equal(new SampleBuffer().maxAbs('ax'), 0);
  });
  it('clear empties the buffer', () => {
    const buf = new SampleBuffer();
    buf.push({ ax: 1 });
    buf.clear();
    assert.equal(buf.length, 0);
  });
});

describe('buildCsv', () => {
  it('writes the header and one row per sample', () => {
    const csv = buildCsv([
      { t_ms: 0, ax: 1, ay: 2, az: 3 },
      { t_ms: 100, ax: 4, ay: 5, az: 6 },
    ]);
    const lines = csv.trim().split('\n');
    assert.equal(lines.length, 3);
    assert.ok(lines[0].startsWith('t_ms,ax,ay,az'));
    assert.ok(lines[1].startsWith('0,1,2,3'));
    assert.ok(lines[2].startsWith('100,4,5,6'));
  });
  it('leaves missing fields blank', () => {
    const csv = buildCsv([{ t_ms: 0 }]);
    assert.ok(csv.split('\n')[1].startsWith('0,,,,'));
  });
  it('is just the header for no samples', () => {
    assert.equal(buildCsv([]).trim().split('\n').length, 1);
  });
});

describe('buildReport', () => {
  it('wraps samples with tool name and timestamp', () => {
    const report = buildReport([{ t_ms: 0 }], { source: 'simulator' });
    assert.equal(report.tool, 'web-sensor-tester');
    assert.equal(report.meta.source, 'simulator');
    assert.equal(report.samples.length, 1);
    assert.ok(!Number.isNaN(Date.parse(report.generatedAt)));
  });
});

describe('lightBand', () => {
  it('classifies common light levels', () => {
    assert.equal(lightBand(0.5), 'pitch dark');
    assert.equal(lightBand(100), 'dim indoor');
    assert.equal(lightBand(500), 'indoor');
    assert.equal(lightBand(20000), 'overcast daylight');
    assert.equal(lightBand(80000), 'direct sunlight');
  });
  it('is unknown for missing values', () => {
    assert.equal(lightBand(null), 'unknown');
    assert.equal(lightBand(NaN), 'unknown');
  });
});
