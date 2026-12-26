'use strict';
const {describe, it, before} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const HOUR = 36e5;

function loadAxis(span) {
  const store = {};
  if (span) store['wfw-span'] = span;
  const noop = () => {};
  const document = {
    getElementById: () => null,
    addEventListener: noop,
    querySelectorAll: () => [],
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
  return context.window.WFAxis;
}

function nowPlotFraction(A, rg) {
  const plot = A.W - A.L - A.R;
  return (A.x(rg.now, rg) - A.L) / plot;
}

describe('shared chart time axis', () => {
  it('uses the same 48 h domain on both charts, with now at 50% of the plot', () => {
    const A = loadAxis('48h');
    A.setMode('48h');
    const temp = A.range();
    const wind = A.windRange();
    assert.equal(temp.mode, '48h');
    assert.deepEqual(
      {t0: wind.t0, t1: wind.t1, now: wind.now, mode: wind.mode},
      {t0: temp.t0, t1: temp.t1, now: temp.now, mode: temp.mode},
    );
    assert.equal(temp.t1 - temp.t0, 48 * HOUR);
    assert.equal(temp.now - temp.t0, 24 * HOUR);
    assert.equal(temp.t1 - temp.now, 24 * HOUR);
    const xn = A.x(temp.now, temp);
    assert.equal(A.x(wind.now, wind), xn);
    assert.ok(Math.abs(nowPlotFraction(A, temp) - 0.5) < 1e-9);
    assert.equal(xn, A.L + (A.W - A.L - A.R) / 2);
  });

  it('uses the same 8 day domain and x(t) split, with now at the same plot fraction', () => {
    const A = loadAxis('week');
    A.setMode('week');
    A.setForecastEnd(Date.now() + 7 * 24 * HOUR);
    const temp = A.range();
    const wind = A.windRange();
    assert.equal(temp.mode, 'week');
    assert.deepEqual(
      {t0: wind.t0, t1: wind.t1, now: wind.now, mode: wind.mode},
      {t0: temp.t0, t1: temp.t1, now: temp.now, mode: temp.mode},
    );
    assert.equal(temp.now - temp.t0, 24 * HOUR);
    const xnTemp = A.x(temp.now, temp);
    const xnWind = A.x(wind.now, wind);
    assert.equal(xnTemp, xnWind);
    const frac = nowPlotFraction(A, temp);
    assert.ok(Math.abs(frac - 0.38) < 1e-9);
    const later = temp.now + 12 * HOUR;
    assert.equal(A.x(later, temp), A.x(later, wind));
    const earlier = temp.now - 6 * HOUR;
    assert.equal(A.x(earlier, temp), A.x(earlier, wind));
  });

  it('keeps matching padL/padR and viewBox width constants', () => {
    const A = loadAxis('week');
    assert.equal(A.W, 400);
    assert.equal(A.L, A.padL);
    assert.equal(A.R, A.padR);
    assert.equal(A.L, 38);
    assert.equal(A.R, 46);
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert.match(html, /id="spant"[\s\S]*?>48 h<[\s\S]*?>8 day</);
    assert.match(html, /id="wspant"[\s\S]*?>48 h<[\s\S]*?>8 day</);
    assert.match(html, /id="roset"[\s\S]*?>12 h<[\s\S]*?>24 h<[\s\S]*?>7 day<[\s\S]*?>30 day</);
    assert.match(html, /id="snowban"/);
    assert.doesNotMatch(html, />2 day</);
    const forecast = fs.readFileSync(path.join(ROOT, 'forecast.js'), 'utf8');
    const wind = fs.readFileSync(path.join(ROOT, 'wind.js'), 'utf8');
    assert.match(forecast, /viewBox="0 0 \$\{W\} \$\{H\}"/);
    assert.match(wind, /viewBox="0 0 \$\{W\} \$\{H\+\(ribbon\?DR:0\)\}"/);
  });
});
