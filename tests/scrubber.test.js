'use strict';
const {describe, it, before} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const HOUR = 36e5;

function loadApp(span) {
  const store = {};
  if (span) store['wfw-span'] = span;
  const noop = () => {};
  const document = {
    getElementById: () => null,
    addEventListener: noop,
    querySelectorAll: () => [],
    querySelector: () => null,
  };
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
  };
  const context = {
    document,
    localStorage,
    Date,
    Math,
    Map,
    Set,
    JSON,
    Number,
    String,
    isFinite,
    parseInt,
    parseFloat,
    console,
    setTimeout: () => 0,
    setInterval: () => 0,
    fetch: async () => { throw new Error('network disabled in unit test'); },
  };
  context.window = context;
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'wind.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'forecast.js'), 'utf8'), context);
  return context.window;
}

function sampleRows(A, rg) {
  const hours = [];
  for (let t = Math.floor(rg.t0 / HOUR) * HOUR; t < rg.t1; t += HOUR) {
    if (t + HOUR <= rg.now) {
      hours.push({t, kind: 'measured', x: A.hourX('measured', t, rg)});
    }
    if (t + HOUR > rg.now) {
      hours.push({t, kind: 'forecast', x: A.hourX('forecast', t, rg)});
    }
  }
  return hours;
}

describe('shared hour scrubber', () => {
  it('looks up the nearest hour on the measured or forecast side of now', () => {
    const W = loadApp('48h');
    const A = W.WFAxis, S = W.WFScrub;
    A.setMode('48h');
    const rg = A.range();
    const rows = sampleRows(A, rg);
    const xn = A.x(rg.now, rg);

    const past = rows.find((r) => r.kind === 'measured' && r.t === Math.floor((rg.now - 3 * HOUR) / HOUR) * HOUR);
    const fut = rows.find((r) => r.kind === 'forecast' && r.t === Math.floor((rg.now + 5 * HOUR) / HOUR) * HOUR);
    assert.ok(past && fut);

    const hitPast = S.pickRow(rows, past.x, rg);
    assert.equal(hitPast.t, past.t);
    assert.equal(hitPast.kind, 'measured');

    const hitFut = S.pickRow(rows, fut.x, rg);
    assert.equal(hitFut.t, fut.t);
    assert.equal(hitFut.kind, 'forecast');

    const left = S.pickRow(rows, xn - 0.4, rg);
    const right = S.pickRow(rows, xn + 0.4, rg);
    assert.equal(left.kind, 'measured');
    assert.equal(right.kind, 'forecast');
  });

  it('maps the same hour to the same X on the temp and wind charts in 48 h and 8 day views', () => {
    for (const span of ['48h', 'week']) {
      const W = loadApp(span);
      const A = W.WFAxis, S = W.WFScrub;
      A.setMode(span);
      A.setForecastEnd(Date.now() + 7 * 24 * HOUR);
      const tempRg = A.range();
      const windRg = A.windRange();
      assert.deepEqual(
        {t0: windRg.t0, t1: windRg.t1, now: windRg.now, mode: windRg.mode},
        {t0: tempRg.t0, t1: tempRg.t1, now: tempRg.now, mode: tempRg.mode},
      );

      const hours = [
        tempRg.now - 6 * HOUR,
        tempRg.now - HOUR,
        tempRg.now + 2 * HOUR,
        tempRg.now + 18 * HOUR,
      ];
      hours.forEach((t) => {
        const kind = t < tempRg.now ? 'measured' : 'forecast';
        const xTemp = A.hourX(kind, t, tempRg);
        const xWind = A.hourX(kind, t, windRg);
        assert.equal(xTemp, xWind, span + ' hourX mismatch at ' + t);
        assert.equal(A.x(t, tempRg), A.x(t, windRg));
      });

      const rows = sampleRows(A, tempRg);
      const probe = rows.find((r) => r.kind === 'forecast');
      const pickedTemp = S.pickRow(rows, probe.x + 0.2, tempRg);
      const pickedWind = S.pickRow(rows, probe.x + 0.2, windRg);
      assert.equal(pickedTemp.t, pickedWind.t);
      assert.equal(pickedTemp.x, pickedWind.x);

      const plotW = 338;
      assert.equal(S.linePx(pickedTemp.x, plotW), S.linePx(pickedWind.x, plotW));
      assert.equal(S.linePx(pickedTemp.x, plotW), (pickedTemp.x / A.W) * plotW);
    }
  });

  it('builds a compact forecast temp readout with rain, cloud, and hourly amount', () => {
    const W = loadApp('week');
    const html = W.WFTempReadoutHtml({
      t: Date.UTC(2026, 11, 24, 18),
      kind: 'forecast',
      tf: 27.4,
      pop: 40,
      sky: 82,
      rain: 0.04,
      snow: 0,
      ice: 0,
      shortForecast: 'Chance Rain Showers',
    });
    assert.match(html, /forecast/);
    assert.match(html, /27°/);
    assert.match(html, /rain 40%/);
    assert.match(html, /cloud 82%/);
    assert.match(html, /0\.04" this hour · 0\.04" so far/);
    assert.doesNotMatch(html, /❄️/);
    const snowy = W.WFTempReadoutHtml({
      t: Date.UTC(2026, 11, 25, 12),
      kind: 'forecast',
      tf: 24.2,
      pop: 80,
      sky: 100,
      rain: 0,
      snow: 0.8,
      snowSoFar: 9.4,
      ice: 0,
      shortForecast: 'Snow',
    });
    assert.match(snowy, /snow 80%/);
    assert.doesNotMatch(snowy, /rain /);
    assert.match(snowy, /❄️ 0\.8" this hour · 9\.4" so far/);
    assert.doesNotMatch(snowy, /0\.30" rain/);
    const freezing = W.WFTempReadoutHtml({
      t: Date.UTC(2026, 11, 28, 17),
      kind: 'forecast',
      tf: 27,
      pop: 96,
      sky: 100,
      rain: 0,
      snow: 0.4,
      shortForecast: 'Snow',
    });
    assert.match(freezing, /27°/);
    assert.match(freezing, /snow 96%/);
    assert.doesNotMatch(freezing, /rain /);
    const mixed = W.WFTempReadoutHtml({
      t: Date.UTC(2026, 11, 25, 18),
      kind: 'forecast',
      tf: 33.1,
      pop: 70,
      sky: 90,
      rain: 0.20,
      rainSoFar: 0.55,
      snow: 0,
      ice: 0,
      shortForecast: 'Rain Showers',
    });
    assert.match(mixed, /0\.20" this hour · 0\.55" so far/);
    const measured = W.WFTempReadoutHtml({
      t: Date.UTC(2026, 11, 23, 15),
      kind: 'measured',
      tf: 31.2,
    });
    assert.match(measured, /measured/);
    assert.match(measured, /31°/);
    assert.doesNotMatch(measured, /rain /);
  });
});
