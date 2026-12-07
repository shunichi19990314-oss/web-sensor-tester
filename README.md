# Web Sensor Tester

[![CI](https://github.com/shunichi19990314-oss/web-sensor-tester/actions/workflows/ci.yml/badge.svg)](https://github.com/shunichi19990314-oss/web-sensor-tester/actions/workflows/ci.yml)

Test your device's **motion and environment sensors** right in the browser — no install, no app store, nothing uploaded.

**Live demo:** https://shunichi19990314-oss.github.io/web-sensor-tester/

## What it tests

| Sensor | API used | What you see |
| --- | --- | --- |
| Accelerometer | Generic Sensor API / `devicemotion` fallback | X / Y / Z in m/s², magnitude, pitch & roll |
| Gyroscope | Generic Sensor API / `devicemotion` fallback | Rotation rate in °/s on each axis |
| Magnetometer | Generic Sensor API | Field in µT and a tilt-compensated compass heading |
| Ambient light | Generic Sensor API | Illuminance in lux + a human-readable condition |

## Features

- **Live readouts** with pitch/roll derived from acceleration and a tilt-compensated compass heading.
- **Live chart** of acceleration magnitude — tilt, shake or rotate your device and watch the trace.
- **Recording & export** — samples are stored locally and can be downloaded as CSV or a JSON report. Nothing leaves your browser.
- **Built-in simulator** — generates realistic sensor data so you can try the UI on a desktop with no hardware.
- **iOS support** — requests motion permission on tap (required by Safari) and falls back to legacy `devicemotion` / `deviceorientation` events where the Generic Sensor API is unavailable.

## Use it

1. Open the [live demo](https://shunichi19990314-oss.github.io/web-sensor-tester/) on a phone or tablet (HTTPS is required for sensors).
2. Press **Start sensors** and grant motion permission if asked.
3. Move the device — or tick **Simulator** on a desktop.
4. Download the recording as CSV / JSON when you're done.

Or run it locally:

```bash
npx serve .        # any static server works
```

## Why this exists

Building AR, game or fitness features that read device motion usually means debugging blind: sensor test pages are mostly closed websites, native tools need an install, and browser DevTools can't fake a magnetometer. This is a small, open, dependency-free page that shows exactly what the browser sees — and lets you export the raw samples.

## Development

```bash
npm test           # node:test, 25 tests for the sensor math
```

Pure logic lives in `sensor.js` (magnitude, tilt, compass heading, filters, CSV/JSON export) and is fully unit-tested; `app.js` only wires it to browser APIs.

## Browser support

- Chrome / Edge on Android: full (Generic Sensor API).
- Safari on iOS 13+: accelerometer & gyroscope via `devicemotion` (permission on tap); magnetometer and light sensor are not exposed.
- Desktop: simulator mode; real sensors only on devices that have them.

## License

MIT — see [LICENSE](LICENSE).
