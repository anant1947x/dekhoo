const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

// Exercise the worker's real message handler with isolated tab and local state.
function worker() {
  const area = (data = {}) => ({
    get: async () => structuredClone(data),
    set: async update => Object.assign(data, structuredClone(update)),
    remove: async key => { delete data[key]; }
  });
  const local = area({ visitHistory: { 'test.invalid': Date.now() - 9 * 86400000 } });
  let listener;
  const chrome = {
    runtime: {
      onMessage: { addListener: fn => { listener = fn; } },
      onInstalled: { addListener() {} }
    },
    tabs: { onRemoved: { addListener() {} } },
    storage: { local, session: area() }
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../background/service-worker.js'), 'utf8'), { chrome });
  const send = (type, payload) => new Promise(resolve => {
    listener({ type, payload }, { tab: { id: 2 } }, resolve);
  });
  const update = settings => send('UPDATE_SETTINGS', settings);
  const status = (recordVisit = false) => send('GET_SITE_STATUS', { hostname: 'test.invalid', recordVisit });
  return { send, update, status };
}

test('age threshold follows the original visit while toggling global and per-site settings', async () => {
  const { status, update } = worker();
  assert.equal((await status(true)).daysSinceVisit, 9);
  await update({ inactivityDays: 10 });
  assert.equal((await status()).active, false);
  await update({ inactivityDays: 8 });
  assert.equal((await status()).active, true);
  await update({ globalEnabled: false });
  assert.equal((await status()).reason, 'disabled');
  await update({ globalEnabled: true, enabledSites: { 'test.invalid': false } });
  assert.equal((await status()).reason, 'site_disabled');
  await update({ enabledSites: {} });
  assert.equal((await status()).daysSinceVisit, 9);
  assert.equal((await status(true)).active, false);
});

test('zero days shows webs every load but cleaning lasts until navigation', async () => {
  const { send, update, status } = worker();
  await update({ inactivityDays: 0 });
  assert((await status(true)).active);
  await send('MARK_CLEANED', { hostname: 'test.invalid' });
  await update({ webDensity: 'extreme' });
  assert.equal((await status()).active, false);
  assert((await status(true)).active);
  await send('RESET_SETTINGS');
  await send('CLEAR_HISTORY');
  assert.equal((await status()).reason, 'first_visit');
  assert.equal((await send('GET_ALL_SITES')).sites.length, 0);
});

test('rapid saves retain independent controls and clamp imported ranges', async () => {
  const { send, update } = worker();
  await Promise.all([
    update({ spiderEnabled: false, spiderCount: 20 }),
    update({ webDensity: 'extreme', webColor: '#82a135' }),
    update({ theme: 'dark', particleColor: '#a9a9a9', dustIntensity: 'high' }),
    update({ dusterStyle: 'magic', cleaningMode: 'manual' }),
    update({ animationSpeed: 3, soundEnabled: false, soundVolume: 0 })
  ]);
  const { settings } = await send('GET_SETTINGS');
  assert.deepEqual(structuredClone(settings), {
    globalEnabled: true, inactivityDays: 7, enabledSites: {},
    webDensity: 'extreme', webColor: '#82a135', spiderCount: 6, spiderEnabled: false,
    dustIntensity: 'high', theme: 'dark', particleColor: '#a9a9a9',
    dusterStyle: 'magic', cleaningMode: 'manual', soundEnabled: false, soundVolume: 0,
    animationSpeed: 2
  });
});

test('dust intensity controls both particle layers and film, custom colors override auto contrast', () => {
  global.window = { matchMedia: () => ({ matches: false }) };
  require('../content/scene-settings.js');
  require('../content/dust-system.js');
  const defaults = { theme: 'auto', particleColor: '#b8b8b8', webColor: '#e0e0e0' };
  const dark = window.__spiderSceneSettings(defaults, { isDark: true });
  const light = window.__spiderSceneSettings(defaults, { isDark: false });
  assert.notEqual(dark.webColor, light.webColor);
  let last = [0, 0, 0];
  for (const dustIntensity of ['low', 'medium', 'high']) {
    const settings = window.__spiderSceneSettings({
      ...defaults, particleColor: '#901be4', webColor: '#ad7451', dustIntensity
    }, { isDark: true });
    const dust = new window.__spiderDustSystem(settings);
    dust.generateParticles();
    assert.equal(settings.webColor, '#ad7451');
    assert(dust.particles.every(p => p.color === '#901be4'));
    const values = [dust.particles.length, dust.settledParticles.length, dust.filmOpacity];
    assert(values.every((v, i) => v > last[i]));
    last = values;
  }
});
