// app.js — wires sensor.js logic to live browser sensors + simulator.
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
} from './sensor.js';

const $ = (id) => document.getElementById(id);
const els = {
  start: $('startBtn'), stop: $('stopBtn'), sim: $('simToggle'),
  record: $('recordToggle'), status: $('status'), support: $('support'),
  chart: $('chart'), sampleCount: $('sampleCount'),
  exportCsv: $('exportCsvBtn'), exportJson: $('exportJsonBtn'), clear: $('clearBtn'),
};

const state = {
  running: false,
  simulator: false,
  sensors: [],           // Generic Sensor instances
  handlers: [],          // {target, type, fn} for legacy listeners
  simTimer: null,
  startTime: 0,
  buffer: new SampleBuffer(600),
  latest: { ax: null, ay: null, az: null, gx: null, gy: null, gz: null,
            mx: null, my: null, mz: null, lux: null },
  smoothed: { ax: NaN, ay: NaN, az: NaN },
  source: 'none',
};

function setBadge(name, text) {
  const el = document.querySelector(`[data-badge="${name}"]`);
  if (el) el.textContent = text;
}

function supportInfo() {
  const parts = [];
  parts.push(`Generic Sensor API: ${'Accelerometer' in window ? 'yes' : 'no'}`);
  parts.push(`DeviceMotionEvent: ${'DeviceMotionEvent' in window ? 'yes' : 'no'}`);
  parts.push(`DeviceOrientationEvent: ${'DeviceOrientationEvent' in window ? 'yes' : 'no'}`);
  parts.push(`AmbientLightSensor: ${'AmbientLightSensor' in window ? 'yes' : 'no'}`);
  parts.push(`Secure context: ${window.isSecureContext ? 'yes' : 'no (sensors need HTTPS/localhost)'}`);
  els.support.textContent = parts.join(' · ');
}

function updateReadout() {
  const L = state.latest;
  $('ax').textContent = formatValue(L.ax);
  $('ay').textContent = formatValue(L.ay);
  $('az').textContent = formatValue(L.az);
  $('gx').textContent = formatValue(L.gx);
  $('gy').textContent = formatValue(L.gy);
  $('gz').textContent = formatValue(L.gz);
  $('mx').textContent = formatValue(L.mx, 1);
  $('my').textContent = formatValue(L.my, 1);
  $('mz').textContent = formatValue(L.mz, 1);
  $('lux').textContent = formatValue(L.lux, 0);
  $('amag').textContent = (L.ax !== null && L.ay !== null && L.az !== null)
    ? formatValue(vectorMagnitude(L.ax, L.ay, L.az)) : '—';
  $('gmag').textContent = (L.gx !== null && L.gy !== null && L.gz !== null)
    ? formatValue(vectorMagnitude(L.gx, L.gy, L.gz)) : '—';
  $('mmag').textContent = (L.mx !== null && L.my !== null && L.mz !== null)
    ? formatValue(vectorMagnitude(L.mx, L.my, L.mz), 1) : '—';
  if (L.ax !== null && L.ay !== null && L.az !== null) {
    const { pitch, roll } = tiltFromAccel(L.ax, L.ay, L.az);
    $('pitch').textContent = formatValue(pitch, 1);
    $('roll').textContent = formatValue(roll, 1);
    if (L.mx !== null && L.my !== null && L.mz !== null) {
      const heading = compassHeading(L.mx, L.my, L.mz, pitch, roll);
      $('heading').textContent = formatValue(heading, 0);
      $('compassArrow').style.transform = `rotate(${heading}deg)`;
    }
  }
  $('lightBand').textContent = lightBand(L.lux);
  els.sampleCount.textContent = String(state.buffer.length);
  els.exportCsv.disabled = state.buffer.length === 0;
  els.exportJson.disabled = state.buffer.length === 0;
  drawChart();
}

function ingest(partial) {
  Object.assign(state.latest, partial);
  const L = state.latest;
  state.smoothed.ax = lowPass(state.smoothed.ax, L.ax ?? NaN, 0.3);
  state.smoothed.ay = lowPass(state.smoothed.ay, L.ay ?? NaN, 0.3);
  state.smoothed.az = lowPass(state.smoothed.az, L.az ?? NaN, 0.3);
  if (els.record.checked) {
    const { pitch, roll } = (L.ax !== null && L.ay !== null && L.az !== null)
      ? tiltFromAccel(L.ax, L.ay, L.az) : { pitch: null, roll: null };
    const heading = (L.mx !== null && L.my !== null && L.mz !== null && pitch !== null)
      ? compassHeading(L.mx, L.my, L.mz, pitch, roll) : null;
    state.buffer.push({
      t_ms: Date.now() - state.startTime,
      ax: L.ax, ay: L.ay, az: L.az,
      gx: L.gx, gy: L.gy, gz: L.gz,
      mx: L.mx, my: L.my, mz: L.mz,
      lux: L.lux, pitch_deg: pitch, roll_deg: roll, heading_deg: heading,
    });
  }
  updateReadout();
}

function drawChart() {
  const ctx = els.chart.getContext('2d');
  const { width, height } = els.chart;
  ctx.clearRect(0, 0, width, height);
  ctx.strokeStyle = '#888';
  ctx.beginPath(); ctx.moveTo(0, height / 2); ctx.lineTo(width, height / 2); ctx.stroke();
  const samples = state.buffer.toArray();
  if (samples.length < 2) return;
  const max = Math.max(12, state.buffer.maxAbs('ax'), state.buffer.maxAbs('ay'), state.buffer.maxAbs('az'));
  ctx.strokeStyle = '#2563eb';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  samples.forEach((s, i) => {
    const x = (i / (state.buffer.capacity - 1)) * width;
    const mag = vectorMagnitude(s.ax ?? 0, s.ay ?? 0, s.az ?? 0);
    const y = height - (mag / max) * (height - 8) - 4;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();
  ctx.fillStyle = '#666';
  ctx.font = '12px sans-serif';
  ctx.fillText(`0 – ${max.toFixed(1)} m/s²`, 8, 14);
}

function startGenericSensors() {
  const trySensor = (Ctor, name, map) => {
    try {
      const sensor = new Ctor({ frequency: 30 });
      sensor.addEventListener('reading', () => ingest(map(sensor)));
      sensor.addEventListener('error', () => setBadge(name, 'error'));
      sensor.start();
      state.sensors.push(sensor);
      setBadge(name, 'live');
      return true;
    } catch {
      setBadge(name, 'n/a');
      return false;
    }
  };
  let any = false;
  if ('Accelerometer' in window) {
    any = trySensor(window.Accelerometer, 'accel',
      (s) => ({ ax: s.x, ay: s.y, az: s.z })) || any;
  }
  if ('Gyroscope' in window) {
    any = trySensor(window.Gyroscope, 'gyro',
      (s) => ({ gx: s.x, gy: s.y, gz: s.z })) || any;
  }
  if ('Magnetometer' in window) {
    any = trySensor(window.Magnetometer, 'mag',
      (s) => ({ mx: s.x, my: s.y, mz: s.z })) || any;
  }
  if ('AmbientLightSensor' in window) {
    any = trySensor(window.AmbientLightSensor, 'light',
      (s) => ({ lux: s.illuminance })) || any;
  }
  return any;
}

function startLegacyEvents() {
  const onMotion = (e) => {
    const a = e.accelerationIncludingGravity;
    if (!a) return;
    ingest({ ax: a.x, ay: a.y, az: a.z });
    const r = e.rotationRate;
    if (r) ingest({ gx: r.alpha, gy: r.beta, gz: r.gamma });
  };
  window.addEventListener('devicemotion', onMotion);
  state.handlers.push({ target: window, type: 'devicemotion', fn: onMotion });
  setBadge('accel', 'live');
  setBadge('gyro', 'live');
}

async function requestIOSPermission() {
  if (typeof DeviceMotionEvent !== 'undefined'
      && typeof DeviceMotionEvent.requestPermission === 'function') {
    try {
      const res = await DeviceMotionEvent.requestPermission();
      return res === 'granted';
    } catch {
      return false;
    }
  }
  return true;
}

function startSimulator() {
  let t = 0;
  state.simTimer = setInterval(() => {
    t += 0.1;
    ingest({
      ax: 2.5 * Math.sin(t) + 0.4 * Math.sin(t * 2.7),
      ay: 1.8 * Math.sin(t * 1.3 + 1),
      az: 9.81 + 0.6 * Math.sin(t * 0.8),
      gx: 12 * Math.sin(t * 0.9),
      gy: 8 * Math.cos(t * 1.1),
      gz: 5 * Math.sin(t * 1.7),
      mx: 22 * Math.cos(t * 0.15),
      my: -14 * Math.sin(t * 0.15),
      mz: 38,
      lux: 320 + 120 * Math.sin(t * 0.2),
    });
  }, 100);
}

async function start() {
  state.startTime = Date.now();
  state.simulator = els.sim.checked;
  if (state.simulator) {
    state.source = 'simulator';
    startSimulator();
    for (const n of ['accel', 'gyro', 'mag', 'light']) setBadge(n, 'sim');
    els.status.textContent = 'Running with simulated sensor data (no hardware needed).';
  } else {
    const ok = await requestIOSPermission();
    if (!ok) {
      els.status.textContent = 'Motion permission was not granted. Enable the simulator or allow motion access and try again.';
      return;
    }
    const generic = startGenericSensors();
    if (!generic) {
      state.source = 'legacy events';
      startLegacyEvents();
      setBadge('mag', 'n/a');
      setBadge('light', 'n/a');
    } else {
      state.source = 'generic sensor api';
    }
    els.status.textContent = `Reading live sensors (${state.source}). Move or rotate your device.`;
  }
  state.running = true;
  els.start.disabled = true;
  els.stop.disabled = false;
  els.sim.disabled = true;
}

function stop() {
  for (const s of state.sensors) { try { s.stop(); } catch { /* already stopped */ } }
  state.sensors = [];
  for (const h of state.handlers) h.target.removeEventListener(h.type, h.fn);
  state.handlers = [];
  if (state.simTimer) { clearInterval(state.simTimer); state.simTimer = null; }
  state.running = false;
  els.start.disabled = false;
  els.stop.disabled = true;
  els.sim.disabled = false;
  for (const n of ['accel', 'gyro', 'mag', 'light']) setBadge(n, '—');
  els.status.textContent = `Stopped. ${state.buffer.length} samples recorded.`;
}

function download(filename, text, mime) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

els.start.addEventListener('click', start);
els.stop.addEventListener('click', stop);
els.clear.addEventListener('click', () => {
  state.buffer.clear();
  updateReadout();
});
els.exportCsv.addEventListener('click', () => {
  download('sensor-samples.csv', buildCsv(state.buffer.toArray()), 'text/csv');
});
els.exportJson.addEventListener('click', () => {
  const report = buildReport(state.buffer.toArray(), { source: state.source });
  download('sensor-report.json', JSON.stringify(report, null, 2), 'application/json');
});

supportInfo();
updateReadout();
