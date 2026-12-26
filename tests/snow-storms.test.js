'use strict';
const {describe, it} = require('node:test');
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
    Intl,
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

function stormFc(now) {
  // Sunday 18:00 ET through Monday night: ~16" with a dry gap, then 2" Thursday.
  const sunNight = Date.parse('2026-12-28T00:00:00-05:00');
  const thu = Date.parse('2026-12-31T06:00:00-05:00');
  return {
    now,
    daily: [
      {name: 'Sunday Night', startTime: '2026-12-27T18:00:00-05:00', endTime: '2026-12-28T06:00:00-05:00', isDaytime: false},
      {name: 'Monday', startTime: '2026-12-28T06:00:00-05:00', endTime: '2026-12-28T18:00:00-05:00', isDaytime: true},
      {name: 'Monday Night', startTime: '2026-12-28T18:00:00-05:00', endTime: '2026-12-29T06:00:00-05:00', isDaytime: false},
      {name: 'Thursday', startTime: '2026-12-31T06:00:00-05:00', endTime: '2026-12-31T18:00:00-05:00', isDaytime: true},
    ],
    snowIv: [
      {t0: sunNight, t1: sunNight + 6 * HOUR, v: 4.0},
      {t0: sunNight + 6 * HOUR, t1: sunNight + 18 * HOUR, v: 12.0},
      {t0: thu, t1: thu + 6 * HOUR, v: 2.0},
    ],
    qpfIv: [
      {t0: sunNight, t1: sunNight + 18 * HOUR, v: 1.6},
      {t0: thu, t1: thu + 6 * HOUR, v: 0.2},
    ],
  };
}

describe('snow storm grouping', () => {
  it('keeps snow together across a short lull and splits after a 12 h dry gap', () => {
    const W = loadApp('week');
    const now = Date.parse('2026-12-26T12:00:00-05:00');
    const fc = stormFc(now);
    const storms = W.WFSnowStorms(fc, now, now + 8 * 24 * HOUR);
    assert.equal(storms.length, 2);
    assert.ok(Math.abs(storms[0].snow - 16) < 0.05, 'first storm ' + storms[0].snow);
    assert.ok(Math.abs(storms[1].snow - 2) < 0.05, 'second storm ' + storms[1].snow);
    assert.equal(W.WFStormWindowLabel(storms[0], fc.daily), 'Sun night – Mon');
  });

  it('does not split when the dry gap is under 12 hours', () => {
    const W = loadApp('week');
    const now = Date.parse('2026-12-26T12:00:00-05:00');
    const t0 = Date.parse('2026-12-28T06:00:00-05:00');
    const fc = {
      snowIv: [
        {t0, t1: t0 + 3 * HOUR, v: 3},
        {t0: t0 + 10 * HOUR, t1: t0 + 13 * HOUR, v: 4},
      ],
    };
    const storms = W.WFSnowStorms(fc, now, now + 8 * 24 * HOUR);
    assert.equal(storms.length, 1);
    assert.ok(Math.abs(storms[0].snow - 7) < 0.05);
  });

  it('hides the banner under 2 inches and shows the biggest storm plus a second one', () => {
    const W = loadApp('week');
    const now = Date.parse('2026-12-26T12:00:00-05:00');
    assert.equal(W.WFSnowBanner({snowIv: [{t0: now, t1: now + 6 * HOUR, v: 1.4}]}, now), null);
    const model = W.WFSnowBanner(stormFc(now), now);
    assert.ok(model);
    assert.ok(model.main.snow >= 15.9);
    assert.ok(model.extra && Math.abs(model.extra.snow - 2) < 0.05);
    assert.match(model.window, /Sun night/);
  });
});

describe('cumulative and daily snow totals', () => {
  it('starts the running snow total at 0 at now and climbs through the storm', () => {
    const W = loadApp('week');
    W.WFAxis.setMode('week');
    W.WFAxis.setForecastEnd(Date.now() + 7 * 24 * HOUR);
    W.WFAxis.syncNow();
    const rg = W.WFAxis.range();
    const fc = {
      qpfIv: [{t0: rg.now + 2 * HOUR, t1: rg.now + 8 * HOUR, v: 0.80}],
      snowIv: [
        {t0: rg.now + 2 * HOUR, t1: rg.now + 5 * HOUR, v: 4.0},
        {t0: rg.now + 5 * HOUR, t1: rg.now + 8 * HOUR, v: 5.0},
      ],
    };
    const cum = W.WFSnowCumulative(fc, rg);
    assert.equal(cum.pts[0].t, rg.now);
    assert.equal(cum.pts[0].v, 0);
    assert.ok(Math.abs(cum.total - 9) < 1e-6, 'cum total ' + cum.total);
    assert.ok(cum.pts[cum.pts.length - 1].v >= 8.99);
    const mid = W.WFPrecipTotals(fc, rg.now, rg.now + 5 * HOUR);
    assert.ok(Math.abs(mid.snow - 4) < 1e-6);
  });

  it('labels 8 day calendar totals only for days at or above 0.5 inch', () => {
    const W = loadApp('week');
    W.WFAxis.setMode('week');
    W.WFAxis.setForecastEnd(Date.parse('2027-01-03T12:00:00-05:00'));
    W.WFAxis.syncNow();
    const rg = Object.assign({}, W.WFAxis.range(), {
      now: Date.parse('2026-12-26T12:00:00-05:00'),
      t0: Date.parse('2026-12-25T12:00:00-05:00'),
      t1: Date.parse('2027-01-03T12:00:00-05:00'),
      mode: 'week',
    });
    const fc = {
      snowIv: [
        {t0: Date.parse('2026-12-27T06:00:00-05:00'), t1: Date.parse('2026-12-27T18:00:00-05:00'), v: 4.0},
        {t0: Date.parse('2026-12-28T06:00:00-05:00'), t1: Date.parse('2026-12-28T18:00:00-05:00'), v: 12.0},
        {t0: Date.parse('2026-12-29T06:00:00-05:00'), t1: Date.parse('2026-12-29T12:00:00-05:00'), v: 0.3},
      ],
    };
    const days = W.WFDailySnowTotals(fc, rg);
    const labels = days.map((d) => d.label);
    assert.ok(labels.some((l) => /^Sun 4/.test(l)), labels.join(','));
    assert.ok(labels.some((l) => /^Mon 12/.test(l)), labels.join(','));
    assert.ok(!labels.some((l) => /Tue/.test(l)), labels.join(','));
  });

  it('uses 12 h buckets in 48 h view', () => {
    const W = loadApp('48h');
    W.WFAxis.setMode('48h');
    W.WFAxis.syncNow();
    const rg = W.WFAxis.range();
    const fc = {
      snowIv: [
        {t0: rg.now, t1: rg.now + 6 * HOUR, v: 1.2},
        {t0: rg.now + 14 * HOUR, t1: rg.now + 20 * HOUR, v: 2.4},
      ],
    };
    const days = W.WFDailySnowTotals(fc, rg);
    assert.equal(days.length, 2);
    assert.match(days[0].label, /^12 h /);
    assert.match(days[1].label, /^24 h /);
  });
});
