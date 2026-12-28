'use strict';
const {describe, it} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');

function loadApp() {
  const noop = () => {};
  const document = {
    getElementById: () => null,
    addEventListener: noop,
    querySelectorAll: () => [],
    querySelector: () => null,
  };
  const localStorage = {
    getItem: () => null,
    setItem: () => {},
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

describe('precip probability word', () => {
  const W = loadApp();
  const word = (row) => W.WFPrecipWord(row);

  it('says rain for a warm liquid hour', () => {
    assert.equal(word({tf: 48, rain: 0.12, snow: 0, shortForecast: 'Chance Rain Showers'}), 'rain');
    assert.equal(word({tf: 40, rain: 0, snow: 0, shortForecast: 'Mostly Cloudy'}), 'rain');
  });

  it('keeps clearly liquid rain when the hour is at or below freezing', () => {
    assert.equal(word({tf: 27, rain: 0.04, snow: 0, shortForecast: 'Chance Rain Showers'}), 'rain');
    assert.equal(word({tf: 32, rain: 0.1, snow: 0, shortForecast: 'Showers'}), 'rain');
    assert.equal(word({tf: 30, rain: 0.05, snow: 0, shortForecast: 'Slight Chance Drizzle'}), 'rain');
  });

  it('says snow when snow is forecast, including a freezing hour with no liquid wording', () => {
    assert.equal(word({tf: 27, rain: 0, snow: 0.4, shortForecast: 'Snow'}), 'snow');
    assert.equal(word({tf: 24, rain: 0, snow: 0, shortForecast: 'Chance Snow Showers'}), 'snow');
    assert.equal(word({tf: 18, rain: 0, snow: 0, shortForecast: 'Slight Chance Flurries'}), 'snow');
    assert.equal(word({tf: 10, rain: 0, snow: 1, shortForecast: 'Blizzard'}), 'snow');
    assert.equal(word({tf: 27, rain: 0, snow: 0, shortForecast: 'Cloudy'}), 'snow');
    assert.equal(word({temperature: 31, shortForecast: ''}), 'snow');
  });

  it('says mix when both snow and rain fall, or the forecast names a wintry mix', () => {
    assert.equal(word({tf: 33, rain: 0.08, snow: 0.4, shortForecast: 'Snow'}), 'mix');
    assert.equal(word({tf: 34, rain: 0, snow: 0, shortForecast: 'Sleet'}), 'mix');
    assert.equal(word({tf: 31, rain: 0.1, snow: 0, shortForecast: 'Freezing Rain'}), 'mix');
    assert.equal(word({tf: 30, rain: 0, snow: 0, shortForecast: 'Wintry Mix'}), 'mix');
    assert.equal(word({tf: 33, rain: 0, snow: 0, shortForecast: 'Rain And Snow'}), 'mix');
    assert.equal(word({tf: 35, rain: 0.2, snow: 0.3, shortForecast: 'Chance Rain and Snow Showers'}), 'mix');
  });

  it('labels the slider readout with that word instead of a hardcoded rain', () => {
    const html = W.WFTempReadoutHtml({
      t: Date.UTC(2026, 11, 28, 17),
      kind: 'forecast',
      tf: 27,
      pop: 96,
      sky: 100,
      rain: 0,
      snow: 0.4,
      shortForecast: 'Snow',
    });
    assert.match(html, /snow 96%/);
    assert.doesNotMatch(html, /rain /);
    const wet = W.WFTempReadoutHtml({
      t: Date.UTC(2026, 11, 28, 20),
      kind: 'forecast',
      tf: 36,
      pop: 40,
      rain: 0.04,
      snow: 0,
      shortForecast: 'Chance Rain Showers',
    });
    assert.match(wet, /rain 40%/);
  });
});
