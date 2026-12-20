// Run with node --test. Step the real simulation independently of browser frame timing.
const { test } = require('node:test');
const assert = require('node:assert/strict');
global.window = { matchMedia: () => ({ matches: false }) };
require('../content/scene-3d.js');
require('../content/web-renderer.js');
require('../content/spider-renderer.js');
const V = window.__spiderVectors;

function scene(t, options = {}, w = 1280, h = 800) {
  let seed = 19;
  t.mock.method(Math, 'random', () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const settings = { webColor: '#d8d6ca', webDensity: 'medium', spiderCount: 0, ...options };
  const webs = new window.__spiderWebRenderer(settings);
  const colony = new window.__spiderSpiderRenderer(settings);
  const resize = (width, height) => {
    webs.onResize(width, height);
    colony.onResize(width, height);
  };
  resize(w, h);
  const advance = (frames, delta = 1 / 60) => {
    for (let i = 0; i < frames; i++) {
      webs.update(delta);
      colony.update(delta);
    }
  };
  return { webs, colony, advance, resize };
}

test('one giant descends and completely clears the frame before normal builders arrive', (t) => {
  const { colony, webs, advance, resize } = scene(t, { spiderCount: 3 });
  const giant = colony.intro;
  assert(giant.size > colony.span * 2 && giant.size < colony.span * 2.35);
  assert(giant.p[1] < 0);
  assert.equal(colony.spiders.length, 0);
  const [orb, sheet] = webs.webs;
  assert(orb.active && sheet.active);
  assert(webs.webs.filter(web => web.pattern.startsWith('corner')).length === 4);
  const initial = orb.threads.length;
  advance(120);
  assert(giant.p[1] > 300);
  assert(!colony.spiders.length && !colony.fly);
  advance(120);
  assert(!colony.intro && !colony.spiders.length);
  assert(giant.p[1] < 0);
  advance(60 * 7);
  assert(orb.threads.length > initial);
  assert.equal(colony.spiders.length, 3);
  assert.equal(new Set(colony.spiders.map((s) => s.traits.name)).size, 3);
  assert(sheet.active);
  assert(colony.spiders[0].size > 230);
  assert(colony.spiders.slice(1).every((s) => s.size >= 154 && s.size <= 186));
  const before = webs.webs.map((w) => w.cursor);
  resize(390, 760);
  assert.deepEqual(
    webs.webs.map((w) => w.cursor),
    before
  );
  assert(colony.spiders.every((s) => s.size >= 110));
});

test('three simulated minutes cover construction, hunting and rest without spontaneous attacks', (t) => {
  const { colony, webs, advance } = scene(t);
  const states = new Set();
  for (let i = 0; i < 10800; i++) {
    advance(1);
    for (const s of colony.spiders) {
      states.add(s.state);
      assert(s.p.every(Number.isFinite));
      assert(s.feet.every((f) => Math.hypot(...V.sub(f.p, s.center)) < s.size * 0.501));
      assert(s.phase >= 0 && s.phase < 1);
      if (!s.entry) assert(s.x >= 0 && s.x <= 1280 && s.y >= 0 && s.y <= 800);
    }
  }
  for (const mode of [
    'weave',
    'jump',
    'hunt',
    'wrap',
    'feed',
    'rest',
    'groom',
    'sense',
    'pluck',
    'patrol'
  ])
    assert(states.has(mode), mode);
  assert(!states.has('strike'));
  assert(webs.webs.every((w) => !w.next));
  assert(webs.webs[0].threads.length > webs.webs[1].threads.length);
  assert(webs.webs.every((w) => w.torn < w.threads.length * 0.05));
});

test('approaching spiders signal and yield before contact with a cooldown', (t) => {
  const { colony, advance } = scene(t, { _skipIntro: true, spiderCount: 2 });
  const [a, b] = colony.spiders;
  const web = a.support.web;
  const span = a.size + b.size;
  const thread = web.threads.find(line => !line.broken &&
    Math.hypot(...V.sub(a.p, web.point(line, 0.5))) / span > 0.47 &&
    Math.hypot(...V.sub(a.p, web.point(line, 0.5))) / span < 0.495);
  assert(thread);
  b.support = { web, thread, t: 0.5 };
  b.p = web.point(thread, 0.5);
  b.home = a.home;
  colony._collide(a, b);
  assert.deepEqual([a.task.kind, b.task.kind].sort(), ['threat', 'yield']);
  advance(20);
  assert(a.display > 0.8 && b.display === 0);
  advance(30);
  assert(a.contactDelay > 0 && b.contactDelay > 0);
  assert(Math.hypot(...V.sub(a.p, b.p)) > span * 0.45);
});

test('ordinary mouse movement is independent of spider motion and weaving is slow', (t) => {
  const listeners = [];
  const original = window.addEventListener;
  window.addEventListener = (kind) => listeners.push(kind);
  t.after(() => {
    window.addEventListener = original;
  });
  const { colony, advance } = scene(t, { _skipIntro: true });
  assert(!listeners.some((kind) => kind.includes('pointer') || kind.includes('mouse')));
  const [s] = colony.spiders;
  let speed = 0;
  for (let i = 0; i < 360; i++) {
    advance(1);
    speed = Math.max(speed, Math.hypot(s.v[0], s.v[1]));
  }
  assert(speed > 0.4 * s.size && speed < 1.2 * s.size);
});

test('every density follows frame, radii, outward guide, then inward capture silk', (t) => {
  const { webs } = scene(t);
  for (const webDensity of ['low', 'medium', 'high', 'extreme']) {
    const w = new window.__spiderWebRenderer({ ...webs.settings, webDensity });
    w.onResize(1280, 800);
    const [orb] = w.webs;
    assert(orb.cursor > 0 && orb.next);
    const order = [];
    for (const step of orb.steps) {
      const type = step.links[0]?.type;
      if (type && !order.includes(type)) order.push(type);
    }
    orb.finish();
    assert.deepEqual(order, ['frame', 'anchor', 'radius', 'guide', 'capture']);
    assert(orb.threads.filter((l) => l.type === 'guide').every((l) => l.broken));
    const sticky = orb.threads.filter((l) => l.type === 'capture');
    const radius = (l) => Math.hypot(...V.sub(l.b.rest, orb.hub.rest));
    assert(radius(sticky.at(-1)) < radius(sticky[0]) * 0.3);
    for (let i = 1; i < sticky.length; i++) assert.ok(sticky[i - 1].b === sticky[i].a);
    const line = sticky[4];
    assert.deepEqual(orb.point(line, 0), line.a.p);
    assert(Math.hypot(...V.sub(orb.point(line, 1), line.b.p)) < 0.0001);
    assert(Math.hypot(...V.sub(orb.point(line, 0.5), V.mix(line.a.p, line.b.p, 0.5))) > 0.05);
  }
});

test('the fly clings to moving capture silk until it is wrapped and carried to the mouth', (t) => {
  const { colony, advance } = scene(t);
  for (let i = 0; i < 60 * 65 && !colony.fly?.caught; i++) advance(1);
  const fly = colony.fly;
  assert(fly?.caught);
  assert.equal(fly.line.type, 'capture');
  const initial = fly.p.slice();
  advance(20);
  assert.deepEqual(fly.p, fly.web.point(fly.line, fly.t));
  assert(Math.hypot(...V.sub(initial, fly.p)) > 1);
  assert(!fly.hunter);
  let wrap = 0,
    food = false;
  for (let i = 0; i < 720 && colony.fly; i++) {
    advance(1);
    if (!colony.fly) break;
    assert(fly.wrap >= wrap);
    wrap = fly.wrap;
    if (fly.meal) food = true;
    if (i % 15 === 0) {
      const check = (...args) => assert(args.flat().every(Number.isFinite));
      colony._bluebottle({ tube: check, ball: check, ellipsoid: check }, fly);
    }
  }
  assert.equal(wrap, 1);
  assert(food && !colony.fly);
});

test('a pinned web flexes under load, releases, then tears and retracts under excess strain', (t) => {
  const { webs } = scene(t, { spiderEnabled: false });
  const web = webs.webs[0];
  const fixed = web.nodes.filter((n) => n.pinned);
  const line = web.threads.find((l) => l.type === 'capture');
  const grip = { thread: line, t: 0.5 };
  for (let i = 0; i < 10; i++) {
    web.applyWeight(grip, 55);
    web.advance(1 / 60, 0, 0);
  }
  assert(Math.hypot(...V.sub(line.a.p, line.a.rest)) > 1);
  for (const n of fixed) assert.deepEqual(n.p, n.rest);
  web.advance(1 / 60, 0, 0);
  assert(line.a.v.some((v) => Math.abs(v) > 0.01));
  line.a.p[0] += line.length * 3;
  web.cooldown = 0;
  web.advance(1 / 60, 0, 0);
  assert(web.torn > 0);
  assert(web.scraps.length >= 2);
  for (let i = 0; i < 180; i++) web.advance(1 / 60, 0, 0);
  assert(!web.scraps.length);
  assert(Math.hypot(...V.sub(line.a.p, line.a.rest)) < 1);
});

test('brushing pauses prey and surviving spiders resume building after cleaning', (t) => {
  const { colony, webs, advance } = scene(t, { _skipIntro: true, spiderCount: 1 });
  colony.setCleaning(true);
  colony.cleanArea(1150, 600, 30);
  advance(180);
  assert.equal(colony.fly, null);
  const cursor = webs.webs[0].cursor;
  colony.setCleaning(false);
  advance(60 * 12);
  assert(webs.webs[0].cursor > cursor);
  assert.equal(colony.spiders.length, 1);
});

test('brushing stops new arrivals and prevents reconstruction after clearing and resizing', (t) => {
  const { colony, webs, advance, resize } = scene(t);
  webs.cleanArea(500, 400, 1500);
  colony.cleanArea(500, 400, 1500);
  advance(1200);
  assert(colony.isAllCleaned() && webs.isAllCleaned());
  assert.equal(colony.spiders.length, 0);
  resize(390, 760);
  advance(300);
  assert.equal(colony.spiders.length, 0);
  assert(webs.isAllCleaned());
});

test('reduced motion renders static geometry at several depths and honors the count', (t) => {
  t.mock.method(window, 'matchMedia', () => ({ matches: true }));
  const { webs, colony, advance } = scene(t, { spiderCount: 1, webDensity: 'low' });
  assert.equal(colony.spiders.length, 1);
  assert.equal(webs.webs.length, 4);
  assert(!colony.intro);
  const original = colony.spiders[0].p.slice();
  advance(900);
  assert.deepEqual(colony.spiders[0].p, original);
  let min = Infinity,
    max = -Infinity;
  const check = (...args) => {
    assert(args.flat().every(Number.isFinite));
    min = Math.min(min, args[0][2]);
    max = Math.max(max, args[0][2]);
  };
  const scene3d = { tube: check, ellipsoid: check, ball: check };
  colony.buildGeometry(scene3d);
  webs.buildGeometry(scene3d);
  assert(max - min > 35);
  colony.cleanArea(0, 0, 1600);
  assert.equal(colony.spiders.length, 0);
});

test('folded ankles cannot send knees off screen, even near zero joint separation', (t) => {
  const { colony } = scene(t, { _skipIntro: true });
  const s = colony.spiders[0];
  const hip = V.add(s.center, s.vector(-17, -21.8, 21));
  for (const dz of [0, 14.99, 14.99999, 15, 15.00001, 15.01, 17, 22]) {
    s.feet[0].p = V.add(hip, s.vector(0, 0, dz));
    const check = (p) => assert(Math.hypot(...V.sub(p, s.center)) < s.size * 0.51);
    colony._leg(
      {
        tube(a, b) {
          check(a);
          check(b);
        },
        ball: check
      },
      s,
      0
    );
  }
});

test('visits vary the first species, knot order and web topology, resizing preserves them', (t) => {
  const { webs } = scene(t);
  const first = new Set(),
    routes = new Set(),
    sizes = new Set();
  for (let i = 0; i < 16; i++) {
    const settings = { ...webs.settings, _sceneSeed: 'same-page' };
    const w = new window.__spiderWebRenderer(settings);
    w.onResize(1280, 800);
    const opening = w.webs[settings._firstWeb];
    first.add(opening.pattern);
    const orb = w.webs[0];
    const plan = (web) => web.steps.map((step) => web.nodes.indexOf(step.target));
    const pattern = plan(orb);
    routes.add(pattern.slice(0, 22).join(','));
    sizes.add(pattern.length);
    assert.deepEqual(
      w.webs.map((z) => z.pattern),
      ['orb', 'sheet', 'fan', 'corner1', 'corner2', 'corner0', 'corner3']
    );
    for (const web of w.webs) web.finish();
    w.onResize(390, 760);
    assert.deepEqual(plan(w.webs[0]), pattern);
    assert(w.webs.every((web) => !web.next && web.threads.every((l) => l.a !== l.b)));
    assert.equal(w.webs[settings._firstWeb].pattern, opening.pattern);
  }
  assert.equal(first.size, 2);
  assert(routes.size >= 5 && sizes.size >= 5);
});

test('losing the insect during a wrap releases the claws and cancels the hunt', (t) => {
  const { webs, colony, advance } = scene(t, { _skipIntro: true });
  const [s] = colony.spiders;
  const web = webs.webs[0];
  web.finish();
  const line = web.threads.find((l) => l.type === 'capture');
  const p = web.point(line, 0.5);
  colony.fly = { p, line, t: 0.5, web, age: 4, flight: 3, caught: true, wrap: 0.4, hunter: s };
  colony._task(s, 'wrap', s.p.slice(), 1);
  colony._step(s, 1 / 60);
  colony._pose(s, 1 / 60);
  for (const foot of s.feet) assert(Math.hypot(...V.sub(foot.p, s.center)) <= s.size * 0.501);
  line.broken = true;
  advance(1);
  assert.equal(colony.fly, null);
  assert(!['wrap', 'hunt', 'feed'].includes(s.state));
});

test('one spider can finish the extra sites without a second builder', (t) => {
  const { webs, advance } = scene(t, { webDensity: 'high', spiderCount: 1 }, 760, 650);
  advance(30 * 350, 1 / 30);
  assert.equal(webs.webs.length, 8);
  assert(webs.webs.every((w) => w.active && !w.next));
});

test('taps interrupt work, double taps strike, and cleaning suppresses reactions', t => {
  const { colony, advance } = scene(t, { _skipIntro: true, spiderCount: 1 });
  const [s] = colony.spiders;
  const [x, y] = s.p;
  colony.tap(x + 500, y, 0);
  assert.equal(s.task, null);
  colony.tap(x, y, 20);
  advance(8);
  assert.equal(s.state, 'startle');
  assert(Math.hypot(s.p[0] - x, s.p[1] - y) > 10);
  colony.tap(x + 3, y - 1, 230);
  advance(27);
  assert.equal(s.state, 'strike');
  assert(s.snap > 0.8 && s.display > 0.7);
  advance(140);
  assert(!['strike', 'yield'].includes(s.state));
  colony.setCleaning(true);
  const task = s.task;
  colony.tap(x, y, 3000);
  assert.equal(s.task, task);
});

test('grounded bodies follow live curves, a leap extends legs then lands on the target strand', t => {
  const { colony, webs, advance } = scene(t, { _skipIntro: true, spiderCount: 1 });
  const [s] = colony.spiders;
  for (let i = 0; i < 240; i++) {
    advance(1);
    if (s.jump) continue;
    const { web, thread, t } = s.support;
    assert(!thread.broken);
    assert.deepEqual(s.p, web.point(thread, t));
  }
  const target = webs.webs[1 - s.home];
  const grip = target.knot(target.hub);
  colony._task(s, 'explore', target.hub.p, 5, grip);
  advance(1);
  assert(s.jump);
  const reach = () => Math.hypot(...V.sub(s.feet[0].p, s.center));
  const folded = reach();
  advance(Math.round((0.18 + s.jump.duration / 2) * 60));
  assert(s.stretch > 0.9 && reach() > folded && s.p[2] > 80);
  advance(40);
  assert(!s.jump && s.support.web === target);
  assert.deepEqual(s.p, target.hub.p);
});

test('density increases initial silk, explicit counts and disabling take effect immediately', t => {
  const { colony, webs } = scene(t, { _skipIntro: true });
  let prior = 0;
  for (const webDensity of ['low', 'medium', 'high', 'extreme']) {
    const w = new window.__spiderWebRenderer({ ...webs.settings, _layoutSeed: 9, webDensity });
    w.onResize(1280, 800);
    const amount = w.webs.reduce((sum, web) => sum + web.threads.filter(l => !l.broken).length, 0);
    assert(amount > prior);
    prior = amount;
  }
  for (const count of [6, 1, 4, 0]) {
    colony.settings.spiderCount = count;
    colony.syncCount();
    assert.equal(colony.spiders.length, count || 2);
  }
  colony.settings.spiderEnabled = false;
  colony.syncCount();
  assert(!colony.intro && !colony.spiders.length && !colony.fly);
  assert(webs.webs.every(w => !w.next));
});

test('six spiders maintain screen space through arrivals, jumps and viewport changes', t => {
  const { colony, advance, resize } = scene(t, { webDensity: 'low', spiderCount: 6 });
  for (let i = 0; i < 2100; i++) {
    if (i === 720) resize(390, 760);
    if (i === 1500) resize(1024, 600);
    advance(1, 1 / 30);
    if (i > 510) assert.equal(colony.spiders.length, 6);
    for (const a of colony.spiders) for (const b of colony.spiders) {
      if (a === b) continue;
      const separation = Math.hypot(a.x - b.x, a.y - b.y);
      assert(separation > (a.size + b.size) * 0.4, 'overlap on frame ' + i);
    }
  }
});
