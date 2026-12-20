// Eight articulated legs use material contacts on the moving silk. Model
// dimensions are in 256 units per leg span and scale with the viewport.
(() => {
  const { add, sub, mul, mix, dot, cross, unit, project } = window.__spiderVectors;
  const TAU = 2 * Math.PI;
  const roots = [
    [11, -17, 19],
    [14, -10, 19],
    [14, -2, 18],
    [11, 5, 18]
  ];
  const toes = [
    [53, -94],
    [104, -39],
    [92, 33],
    [61, 93]
  ];
  const poles = [
    [0.41, -0.17, 1],
    [-0.1, -0.24, 1],
    [-0.1, 0.31, 1],
    [0.48, 0.17, 1]
  ];
  const offsets = [0.01, 0.53, 0.063, 0.56];
  const legColor = [0.245, 0.132, 0.074],
    black = [0.118, 0.075, 0.072],
    russet = [0.16, 0.082, 0.048];
  const hair = [0.12, 0.072, 0.041],
    straw = [0.74, 0.57, 0.38];
  const eye = [0.031, 0.027, 0.022];

  function kneePosition(a, b, l1, l2, pole) {
    const axis = unit(sub(b, a));
    // The two bones form a triangle only within these limits. Near a
    // folded ankle, dividing by the raw separation can launch the knee.
    const dist = clamp(Math.hypot(...sub(a, b)), Math.abs(l2 - l1) + 0.001, l1 + l2);
    const along = clamp((l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), -l1, l1);
    const up = unit(sub(pole, mul(axis, dot(pole, axis))));
    return add(add(a, mul(axis, along)), mul(up, Math.sqrt(Math.max(0, l1 * l1 - along * along))));
  }

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lengths = [51, 49, 41, 53];
  function withinReach(origin, point, limit) {
    const offset = sub(point, origin);
    const length = Math.hypot(...offset);
    return length > limit ? add(origin, mul(offset, limit / length)) : point;
  }
  const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const atContact = (grip) => grip.web.point(grip.thread, grip.t);
  const traits = [
    { name: 'orb-weaver', scale: 1, pace: 1 },
    { name: 'widow', scale: 0.641, pace: 0.84 },
    { name: 'wolf', scale: 0.698, pace: 1.32 }
  ];

  class SpiderRenderer {
    constructor(settings) {
      this.settings = settings;
      this.spiders = [];
      this.time = 0;
      this.arrived = 0;
      this.nextArrival = 0;
      this.nextFly = 10.5;
      this.cleaning = false;
      this.brushed = false;
      this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    getDensityConfig() {
      if (this.settings.spiderEnabled === false) return 0;
      const chosen = Math.round(Number(this.settings.spiderCount));
      return chosen > 0
        ? Math.min(6, chosen)
        : { low: 1, medium: 2, high: 3, extreme: 4 }[this.settings.webDensity] || 2;
    }

    syncCount() {
      const count = this.getDensityConfig();
      if (!count) {
        this.spiders = [];
        this.arrived = 0;
        this.fly = this.intro = null;
        for (const web of this.webs) web.finish();
        return;
      }
      if (this.intro || this.cleaning) return;
      this.spiders.length = Math.min(count, this.spiders.length);
      this.arrived = this.spiders.length;
      if (this.fly?.hunter && !this.spiders.includes(this.fly.hunter)) this.fly = null;
      while (this.arrived < count) this._spawn();
    }

    onResize(w, h) {
      const first = !this.webs;
      const sx = w / (this.width || w), sy = h / (this.height || h);
      this.width = w;
      this.height = h;
      this.webs = this.settings._webRoutes;
      this.span = Math.min(282, Math.min(w, h) * 0.47, Math.max(192, Math.min(w, h) * 0.32));
      this.fly = null;
      if (first && this.getDensityConfig() && !this.reducedMotion && !this.settings._skipIntro) {
        this.intro = this._animal(-1, 0, traits[0]);
        this.intro.state = 'descend';
      }
      if (this.intro) {
        this._fit(this.intro);
        this._introPose(0);
        return;
      }
      const residents = this.spiders;
      this.spiders = [];
      for (const s of residents) {
        this._fit(s);
        s.p = [s.p[0] * sx, s.p[1] * sy, s.p[2]];
        s.task = s.entry = s.jump = s.path = s.transit = null;
        s.stitch = false;
        s.display = s.stretch = 0;
        s.v = [0, 0, 0];
        if (!s.fleeing) {
          const web = this.webs[s.home];
          s.support = web.grip(s.p, w + h);
          if (s.support) this._place(s);
          else this._escape(s);
        }
        s.state = s.fleeing ? 'flee' : 'rest';
        this._pose(s);
        this.spiders.push(s);
      }
      if (!this.arrived && !this.cleaning && !this.brushed && this.getDensityConfig()) {
        this._spawn();
        if (this.reducedMotion || this.settings._skipIntro)
          while (this.arrived < this.getDensityConfig()) this._spawn();
      }
    }

    _fit(s) {
      s.size = s.id < 0 ? Math.min(610, Math.min(this.width, this.height) * 0.72) : this.span * s.build;
      s.unit = s.size / 256;
      s.stride = 56 * s.unit;
      s.mass = (s.size / 160) ** 2;
      s.feet = Array.from({ length: 8 }, () => ({}));
    }

    _animal(id, home, species) {
      return {
        id, home, traits: species, widow: species.name === 'widow', wolf: species.name === 'wolf',
        build: id === 0 ? 0.955 : Math.min(0.69, species.scale) * (0.964 + 0.066 * Math.random()),
        nextPause: this.time + 6 + Math.random() * 6,
        seed: Math.random() * 1e5,
        pace: species.pace * (0.91 + 0.19 * Math.random()),
        v: [0, 0, 0], angle: Math.PI / 2, phase: 0, time: 0, state: 'rest',
        contactDelay: 0, task: null, lift: 0, bank: 0, turn: 0, rest: 0.22
      };
    }

    _introPose(dt) {
      const s = this.intro;
      s.time += dt;
      const t = s.time;
      const down = clamp(t / 1.56, 0, 1);
      const up = clamp((t - (s.retreatAt ?? 2.78)) / 1.13, 0, 1);
      const travel = down * down * (3 - 2 * down) * (1 - up * up);
      const sway = Math.sin(t * 3.5) * Math.exp(-t * 0.46);
      const bob = Math.sin((t - 1.56) * 12) * Math.exp(-Math.abs(t - 1.56) * 4);
      s.angle = Math.PI / 2 + 0.09 * sway + 0.12 * Math.sin(3 * t) * travel;
      s.phase = (t * 0.3 + up * 1.5) % 1;
      s.state = up ? 'ascend' : down < 1 ? 'descend' : 'sense';
      s.p = [this.width * 0.49 + s.size * 0.06 * sway,
        -0.62 * s.size * (1 - travel) + this.height * 0.454 * travel + bob * s.size * 0.026,
        s.size * 0.12];
      s.anchor = [this.width * 0.49, -12, 0];
      this._pose(s, dt, false);
      if (up === 1) {
        this.intro = null;
        this.nextArrival = this.time + 0.14;
      }
    }

    // Compare silhouettes in the viewer's plane. A difference in depth
    // alone does not make it safe to walk across another animal.
    _blocker(s, p, margin = 0.46) {
      const center = project(p, this.width, this.height);
      return this.spiders.find(other => {
        if (other === s || other.fleeing) return false;
        const clearance = (s.size + other.size) * margin;
        return distance(center, project(other.p, this.width, this.height)) < clearance ||
          other.transit?.some(q => distance(center, q) < clearance);
      });
    }

    _edgeDistance(p) {
      const [x, y] = project(p, this.width, this.height);
      return Math.min(x, this.width - x, y, this.height - y);
    }

    _place(s) {
      const target = atContact(s.support);
      s.p = target;
      if (!this._blocker(s, target, 0.49) && this._edgeDistance(target) >= s.size * 0.19) return;
      // Resizes and fixed counts can put two animals on the same knot.
      // Find a nearby empty stay before the next frame is displayed.
      let best = Infinity;
      for (const web of this.webs) {
        if (!web.active) continue;
        for (const thread of web.threads) {
          if (thread.broken) continue;
          for (const t of [0.2, 0.5, 0.8]) {
            const p = web.point(thread, t);
            const edge = this._edgeDistance(p);
            const score = distance(p, target) + Math.max(0, s.size * 0.38 - edge) * 3;
            if (edge < s.size * 0.15 || score >= best || this._blocker(s, p, 0.49)) continue;
            s.support = { web, thread, t };
            s.p = p;
            best = score;
          }
        }
      }
      s.home = this.webs.indexOf(s.support.web);
    }

    _arc(start, end, t, size) {
      const p = mix(start, end, t);
      const arc = 4 * t * (1 - t);
      p[1] -= arc * Math.min(size * 0.28, start[1] * 0.58, end[1] * 0.58);
      p[2] += arc * Math.min(135, size * 0.44);
      return p;
    }

    // Reserve the projected flight path as well as the landing point.
    // Walkers will wait at the edge until the jumper has settled.
    _reserve(s, start, end, leap) {
      const samples = Math.max(4, Math.ceil(distance(start, end) / (s.size * 0.18)));
      const path = [];
      for (let i = 0; i <= samples; i++) {
        const t = i / samples;
        const p = leap ? this._arc(start, end, t, s.size) : mix(start, end, t);
        if (this._blocker(s, p, 0.47)) return false;
        path.push(project(p, this.width, this.height));
      }
      s.transit = path;
      return true;
    }

    _spawn() {
      const id = this.arrived++;
      const first = this.settings._firstWeb;
      const home = id < 2 ? (id === 0 ? first : 1 - first) : id % this.webs.length;
      const web = this.webs[home];
      const s = this._animal(id, home, traits[id < 2 ? home : id % 3]);
      this._fit(s);
      if (web.next && !this.spiders.some(other => other.work === home)) s.work = home;
      s.support = web.knot(s.work === undefined ? web.hub : web.last);
      if (this.spiders.some(other => other.home === home)) {
        s.support = this._destination(s, web, web.hub.p, true) || s.support;
      }
      if (!s.support) return;
      this._place(s);
      const bottom = s.p[1] > this.height * 0.65;
      s.angle = bottom ? -Math.PI / 2 : Math.PI / 2;
      if (!this.reducedMotion && !this.settings._skipIntro) {
        const from = [
          [s.p[0], bottom ? this.height + s.size * 0.5 : -s.size * 0.5, 0],
          [s.p[0] < this.width / 2 ? -s.size * 0.5 : this.width + s.size * 0.5, s.p[1], 0]
        ].find(start => this._reserve(s, start, s.p, false));
        if (from) {
          s.entry = { start: from, duration: 1.05 + distance(s.p, from) / 550 };
          s.angle = Math.atan2(s.p[1] - from[1], s.p[0] - from[0]);
          s.anchor = s.p = from;
        }
      }
      this.spiders.push(s);
      this._pose(s);
      this.nextArrival = this.time + 1.65 + Math.random() * 0.64;
    }

    _task(s, kind, target, seconds, grip = null) {
      s.task = { kind, target, until: this.time + seconds, seconds, grip };
      s.path = null;
      s.rest = 0;
    }

    // Pick a point on an actual strand. A retreat maximizes distance from
    // the disturbance, a patrol favors a new place within the same web.
    _destination(s, web, origin, away) {
      let best = -Infinity, grip;
      const near = s.p || origin;
      for (const thread of web.threads) {
        if (thread.broken || thread.type === 'guide') continue;
        const t = 0.18 + Math.random() * 0.64;
        const p = web.point(thread, t);
        const edge = this._edgeDistance(p);
        if (edge < s.size * 0.19 || this._blocker(s, p, 0.51)) continue;
        const range = distance(p, near);
        const score = (away ? distance(p, origin) - range * 0.55 : -Math.abs(range - s.size * 0.78))
          + Math.random() * s.size * 0.28 + Math.min(edge, s.size * 0.38) * 0.7;
        if (score > best) {
          grip = { thread, web, t };
          best = score;
        }
      }
      return grip;
    }

    _wander(s) {
      let web = s.support.web;
      const explore = !this.brushed && Math.random() < (s.wolf ? 0.24 : 0.11);
      if (explore) {
        const others = this.webs.filter(w => w !== web && w.active && !w.cleaned &&
          !this.spiders.some(other => other.support?.web === w || other.jump?.dest.web === w));
        others.sort((a, b) => distance(a.hub.p, s.p) - distance(b.hub.p, s.p));
        web = others[Math.floor(Math.random() * Math.min(3, others.length))] || web;
      }
      const dest = this._destination(s, web, s.p, false);
      if (dest) this._task(s, explore ? 'explore' : 'patrol', atContact(dest), 5, dest);
      else s.rest = 1;
    }

    _retreat(s, p, kind) {
      const web = s.support.web;
      // The first move should lead away from the tap, even when the
      // shortest path to a distant hiding spot doubles back via the hub.
      const { thread, t } = s.support;
      const choices = [0, 1].map(end => ({
        web, thread, t: t + clamp(end - t, -s.size * 0.8 / thread.length, s.size * 0.8 / thread.length)
      }));
      const escape = choices.sort((a, b) => distance(atContact(b), p) - distance(atContact(a), p))[0];
      const dest = distance(atContact(escape), p) > distance(s.p, p) + s.size * 0.35
        ? escape : this._destination(s, web, p, true);
      if (dest) this._task(s, kind, p, 1.1, dest);
      else {
        s.task = null;
        s.rest = 0.35;
      }
    }

    tap(x, y, stamp) {
      if (this.reducedMotion || this.cleaning) return;
      if (this.intro) {
        if (distance([x, y], this.intro.p) > this.intro.size * 0.62) return;
        this.intro.retreatAt ??= Math.min(2.78, this.intro.time);
        return;
      }
      const p = [x, y, 0];
      const double = this.lastTap && stamp - this.lastTap.stamp < 420 && distance(p, this.lastTap.p) < 52;
      const prior = this.lastTap?.nearest;
      const nearby = this.spiders.filter(s => !s.fleeing && !s.entry && !s.jump &&
        (distance(p, s.p) < s.size * 0.92 || (double && prior === s)))
        .sort((a, b) => distance(p, a.p) - distance(p, b.p));
      const nearest = double && nearby.includes(prior) ? prior : nearby[0];
      this.lastTap = double ? null : { stamp, p, nearest };
      if (!nearest) return;
      nearest.support.web.pluck(nearest.p, 62);
      nearest.contactDelay = 1.4;
      if (double && prior === nearest) this._task(nearest, 'strike', p, 0.72);
      else this._retreat(nearest, p, 'startle');
    }

    _pause(s) {
      s.nextPause = this.time + 9 + Math.random() * 16;
      const web = s.support.web;
      const choice = Math.random();
      const kind = choice < 0.44 ? 'pluck' : choice < 0.77 ? 'groom' : 'sense';
      const seconds = 1.1 + Math.random() * 1.6;
      this._task(s, kind, s.p.slice(), seconds);
      s.task.leg = Math.random() < 0.5 ? 0 : 4;
      if (kind === 'pluck') web.pluck(s.p, 28 + Math.random() * 27);
    }

    _goal(s) {
      const task = s.task;
      if (task) {
        const hunting = ['hunt', 'wrap', 'feed'].includes(task.kind);
        if ((hunting && this.fly?.hunter !== s) || task.grip?.thread.broken) s.task = null;
        else if (this.time >= task.until) {
          if (task.kind === 'wrap') {
            this.fly.wrap = 1;
            this._task(s, 'feed', s.p.slice(), 2.3);
          } else if (task.kind === 'threat' || task.kind === 'strike') {
            this._retreat(s, task.target, 'yield');
          } else {
            if (task.kind === 'feed') this.fly = null;
            s.task = null;
            s.rest = 0.39;
          }
        }
      }
      if (s.task) {
        s.state = s.task.kind;
        if (s.state === 'hunt') return { web: this.fly.web, thread: this.fly.line, t: this.fly.t };
        return s.task.grip;
      }
      if (this.time >= s.nextPause) {
        this._pause(s);
        s.state = s.task.kind;
        return null;
      }
      if (s.rest > 0) {
        s.state = 'rest';
        return null;
      }
      if (!this.webs[s.work]?.next) {
        s.work = undefined;
        if (!this.brushed && !this.cleaning) {
          const available = this.webs.findIndex((web, i) =>
            web.next && (i >= this.getDensityConfig() || i === s.id || this.arrived >= this.getDensityConfig()) &&
            !this.spiders.some(other => other.work === i));
          if (available >= 0) s.work = available;
        }
      }
      const web = this.webs[s.work];
      if (web?.next) {
        const returning = s.support.web !== web || (distance(s.p, web.last.p) > 1.5 && !s.stitch);
        s.state = returning ? 'return' : 'weave';
        s.stitch = !returning;
        const target = web.knot(returning ? web.last : web.next.target);
        if (target) return target;
        // A torn attachment is no longer a valid destination.
        web.cleaned = true;
        s.stitch = false;
      }
      this._wander(s);
      s.state = s.task?.kind || 'rest';
      return s.task?.grip;
    }

    _arrive(s) {
      s.path = null;
      if (s.state === 'weave') {
        const web = this.webs[s.work];
        web.tie();
        s.stitch = false;
        s.rest = 0.12 + Math.random() * 0.18;
      } else if (s.state === 'hunt' && this.fly) {
        this._task(s, 'wrap', s.p.slice(), 1.85);
      } else if (s.task) {
        s.task = null;
        s.rest = 1.5 + Math.random() ** 2 * 4;
      }
      s.state = 'rest';
    }

    _turn(s, point, dt, speed = 7) {
      const error = Math.atan2(point[1] - s.p[1], point[0] - s.p[0]) - s.angle;
      const angle = clamp(Math.atan2(Math.sin(error), Math.cos(error)), -speed * dt, speed * dt);
      s.angle += angle;
      s.turn = angle / dt;
      return Math.cos(error);
    }

    _leap(s, dt) {
      const jump = s.jump;
      jump.age += dt;
      const t = clamp((jump.age - 0.18) / jump.duration, 0, 1);
      const start = atContact(s.support), end = atContact(jump.dest);
      s.state = 'jump';
      this._turn(s, end, dt, 9);
      s.p = this._arc(start, end, t, s.size);
      s.lift = -s.unit * (t ? 0 : 9 * Math.sin(jump.age / 0.18 * Math.PI));
      s.stretch = Math.sin(Math.PI * t) ** 0.56;
      if (t < 1) return;
      s.support = jump.dest;
      s.home = this.webs.indexOf(s.support.web);
      s.jump = s.transit = null;
      s.stretch = 0;
      s.feet = Array.from({ length: 8 }, () => ({}));
      s.support.web.pluck(end, 64);
      s.lift = -s.unit * 8;
    }

    _wait(s) {
      s.path = s.task = null;
      s.stitch = false;
      s.state = 'rest';
      s.rest = 1.2 + Math.random() * 1.8;
    }

    _walk(s, dest, dt) {
      const web = s.support.web;
      if (!s.path || s.path.at(-1).thread !== dest.thread || s.path.at(-1).t !== dest.t ||
          s.path.some(g => g.thread.broken)) {
        s.path = web.route(s.support, dest);
        const gap = distance(s.p, atContact(dest));
        if (!s.path || (s.state === 'weave' && gap > s.size * 0.74 && s.path.length > 7)) {
          if (!this._reserve(s, s.p, atContact(dest), true)) return this._wait(s);
          s.path = null;
          s.jump = { dest, age: 0, duration: clamp(0.26 + gap / 930, 0.36, 1.16) };
          this._leap(s, dt);
          return;
        }
      }
      const rush = ['yield', 'startle', 'hunt'].includes(s.state);
      const rate = { yield: 0.72, startle: 1.24, hunt: 1.03, weave: 0.53, return: 0.61 }[s.state] || 0.34;
      let budget = rate * s.size * s.pace * dt;
      let turned = false;
      while (s.path.length) {
        const next = s.path[0], { thread, t } = next;
        if (thread !== s.support.thread) {
          const a = distance(s.p, thread.a.p) < distance(s.p, thread.b.p);
          s.support = { web, thread, t: a ? 0 : 1 };
        }
        const delta = t - s.support.t, len = Math.abs(delta) * thread.length;
        if (len > 0.01 && !turned) {
          // Keep the body aimed down the next stretch of spiral instead of
          // twisting toward every tiny intermediate junction.
          const aim = s.state === 'weave' ? atContact(dest) : atContact(next);
          const alignment = distance(s.p, aim) < s.size * 0.052 ? 1 : this._turn(s, aim, dt, rush ? 9 : 4.6);
          if (!rush) budget *= 0.48 + 0.52 * Math.max(0, alignment);
          turned = true;
        }
        const progress = len <= budget ? t : s.support.t + Math.sign(delta) * budget / thread.length;
        const candidate = web.point(thread, progress);
        // Even when both endpoints are visible a route through a curtain
        // can lead back to a wall peg. Pause on the silk before the edge.
        const edge = this._edgeDistance(candidate);
        if (s.task && edge < s.size * 0.16 && edge < this._edgeDistance(s.p)) return this._wait(s);
        const blocker = this._blocker(s, candidate);
        if (blocker && (blocker.transit || distance(candidate, blocker.p) <= distance(s.p, blocker.p))) {
          return this._wait(s);
        }
        s.support.t = progress;
        s.p = candidate;
        if (len > budget) return;
        budget -= len;
        s.path.shift();
      }
      this._arrive(s);
    }

    _step(s, dt) {
      s.time += dt;
      s.contactDelay -= dt;
      s.rest -= dt;
      s.turn = 0;
      s.display = 0;
      const start = s.p;
      if (s.fleeing) {
        const f = Math.min(1, dt * s.size * 2.9 / Math.max(1, distance(s.p, s.exit)));
        this._turn(s, s.exit, dt, 11);
        s.p = mix(s.p, s.exit, f);
      } else if (s.entry) {
        const t = clamp(s.time / s.entry.duration, 0, 1);
        s.state = 'enter';
        s.p = mix(s.entry.start, atContact(s.support), t * (2 - t));
        if (t === 1) {
          s.entry = s.transit = null;
          s.support.web.pluck(s.p, 42);
        }
      } else if (s.jump) {
        this._leap(s, dt);
      } else {
        s.p = atContact(s.support);
        const goal = this._goal(s);
        if (s.task) s.stitch = false;
        if (goal) this._walk(s, goal, dt);
        if (s.state === 'threat' || s.state === 'strike') {
          this._turn(s, s.task.target, dt, s.state === 'strike' ? 10 : 4);
          const progress = 1 - (s.task.until - this.time) / s.task.seconds;
          s.display = Math.sin(Math.PI * progress);
          s.snap = Math.exp(-(((progress - 0.64) / 0.115) ** 2));
        }
        const lift = s.display * 15 + (s.state === 'wrap' ? -7 : s.state === 'hunt' ? 5 : 0);
        s.lift += (lift * s.unit - s.lift) * (1 - Math.exp(-dt * 16));
      }
      s.v = mul(sub(s.p, start), 1 / dt);
      const stride = distance(start, s.p) / s.stride + Math.abs(s.turn) * dt * 0.5;
      if (!s.jump && stride > 0.001 && (s.entry || s.fleeing || s.path || s.turn)) {
        s.phase = (s.phase + Math.min(0.25, stride)) % 1;
      } else if (!s.jump && s.phase) {
        // Finish the current step and hold the feet still while listening.
        s.phase = Math.min(1, s.phase + dt * 2.5) % 1;
      }
    }

    // Stop before contact. One raises its forelegs and the other backs
    // away. Reserve the stronger strike for a deliberate double tap.
    _collide(a, b) {
      if (a.fleeing || b.fleeing || a.entry || b.entry || a.jump || b.jump ||
          a.contactDelay > 0 || b.contactDelay > 0 || this.cleaning) return;
      if (distance(a.p, b.p) >= (a.size + b.size) * 0.495) return;
      a.contactDelay = b.contactDelay = 9 + Math.random() * 4;
      const hunter = this.fly?.hunter;
      const stay = hunter === a || hunter === b ? hunter : a.mass > b.mass ? a : b;
      const back = stay === a ? b : a;
      if (stay !== this.fly?.hunter) this._task(stay, 'threat', back.p.slice(), 1.03);
      this._retreat(back, stay.p, 'yield');
    }

    _grip(aim, s, leg) {
      const { web, thread, t } = s.support;
      const nearby = web.grip(aim, s.size * 0.18);
      if (nearby || leg === 0 || leg === 3) return nearby;
      // On a single bridge, hook the middle feet around that same cable
      // on either side of the body while the long legs reach for the mesh.
      const direction = unit(sub(thread.b.p, thread.a.p));
      const along = clamp(dot(sub(aim, s.p), direction), -0.3 * s.size, 0.3 * s.size);
      return { web, thread, t: clamp(t + along / thread.length, 0, 1) };
    }

    _pose(s, dt = 0, load = true) {
      const forward = [Math.cos(s.angle), Math.sin(s.angle), 0];
      const right = [-forward[1], forward[0], 0];
      const contacts = [];
      let tilt = 0;
      const suspended = s.id < 0 || s.entry || s.jump || s.fleeing;
      const speed = Math.hypot(s.v[0], s.v[1]);
      for (let j = 0; j < 8; j++) {
        const i = j % 4,
          sign = j < 4 ? -1 : 1,
          foot = s.feet[j];
        const phase = (s.phase + offsets[i] + (sign < 0 ? 0.5 : 0)) % 1;
        const swing = Math.max(0, (phase - 0.59) / 0.41);
        const lead = foot.grip ? clamp(s.turn * 0.075, -0.38, 0.38) : 0;
        const reach = foot.grip ? Math.min(0.62 * s.stride, speed * 0.135) : 0;
        const x = toes[i][0] * sign * s.unit,
          y = toes[i][1] * s.unit - reach;
        const aim = add(
          s.p,
          sub(
            mul(right, x * Math.cos(lead) - y * Math.sin(lead)),
            mul(forward, x * Math.sin(lead) + y * Math.cos(lead))
          )
        );
        // Suspended animals feel for a landing with their front legs.
        // Spread and straighten them in flight, fold them for the preload.
        if (suspended) {
          const stretch = s.stretch || 0;
          const swing = Math.sin(TAU * s.phase + j * 2.37);
          const fan = s.jump ? 0.71 + stretch * 0.22 : 0.87 + swing * 0.085;
          const length = s.jump ? 0.7 + stretch * 0.61 : 0.88 + 0.105 * swing;
          foot.p = add(s.p, sub(mul(right, x * fan), mul(forward, toes[i][1] * s.unit * length)));
          foot.p[2] += (6 + 10 * swing + (i === 0 ? 29 * stretch : 0)) * s.unit;
          foot.grip = foot.next = null;
          continue;
        }
        if (!foot.grip || foot.grip.thread.broken || distance(atContact(foot.grip), s.p) > s.size * 0.51 ||
            distance(atContact(foot.grip), aim) > s.size * 0.35) {
          foot.grip = this._grip(aim, s, i);
          foot.next = null;
        }
        if (foot.next?.thread?.broken) foot.next = null;
        if (swing > 0 && !foot.next) foot.next = this._grip(aim, s, i);
        if (foot.next && distance(atContact(foot.next), s.p) > s.size * 0.62) foot.next = null;
        if (swing === 0 && foot.next) {
          foot.grip = foot.next;
          foot.next = null;
        }
        // On sparse stays a free leg remains lifted, probing for silk.
        const planted = foot.grip ? atContact(foot.grip) : mix(s.p, aim, 0.86);
        if (!foot.grip) planted[2] += s.unit * (10 + 6 * Math.sin(s.time * 5 + j));
        if (foot.next) {
          const f = swing * swing * (3 - 2 * swing);
          foot.p = mix(planted, atContact(foot.next), f);
          foot.p[2] += s.unit * 16 * Math.sin(swing * Math.PI) ** 2;
        } else {
          foot.p = planted;
          if (foot.grip && !(i === 0 && (s.state === 'wrap' || s.display)) && !(i === 3 && foot.guiding > 0.5))
            contacts.push(foot.grip);
        }
        // One hind leg draws out the line, then lays it against the next
        // junction. Ease back into the planted pose between stitches.
        if (i === 3) {
          const web = this.webs[s.work];
          const guiding =
            s.state === 'weave' && web?.next?.links.length && (web.cursor % 2 === 0 ? sign < 0 : sign > 0);
          foot.guiding =
            (foot.guiding || 0) + ((guiding ? 1 : 0) - (foot.guiding || 0)) * (1 - Math.exp(-dt * 22));
          if (guiding) {
            const thread = add(add(s.p, mul(forward, -s.unit * 57)), mul(right, sign * s.unit * 19));
            thread[2] += s.unit * 10;
            const target = web.next.target.p;
            const f = clamp(1 - distance(s.p, target) / (s.size * 0.27), 0, 1);
            foot.guide = mix(thread, target, f * f * (3 - 2 * f));
          }
          if (foot.guide && foot.guiding > 0.01) foot.p = mix(foot.p, foot.guide, foot.guiding);
        }
        if (i === 0 && s.state === 'wrap' && this.fly?.hunter === s) {
          const close = Math.sin(s.time * 14 + sign) * 0.5 + 0.5;
          const claw = add(this.fly.p, mul(right, sign * (6 + close * 9) * s.unit));
          claw[2] += (3 + 9 * close) * s.unit;
          foot.p = mix(foot.p, claw, Math.min(1, this.fly.wrap * 6, (1 - this.fly.wrap) * 6));
        }
        if (i === 0 && s.task?.leg === j) {
          const progress = clamp(1 - (s.task.until - this.time) / s.task.seconds, 0, 1);
          const blend = Math.sin(Math.PI * progress) ** 2;
          const cycle = Math.sin(TAU * progress * (s.state === 'sense' ? 1.5 : 4));
          if (s.state === 'groom') {
            const tip = add(
              add(s.p, mul(forward, (38 + cycle * 8) * s.unit)),
              mul(right, sign * 12 * s.unit)
            );
            tip[2] += s.unit * 22;
            foot.p = mix(foot.p, tip, blend);
          } else {
            const feel = s.state === 'sense';
            foot.p = add(foot.p, mul(right, cycle * (feel ? 24 : 7) * s.unit * blend));
            foot.p[2] += (1 + cycle) * (feel ? 15 : 5) * s.unit * blend;
          }
        }
        if (s.display && i < 2) {
          const jab = s.state === 'strike' ? s.snap : 0;
          const raised = add(s.p, add(mul(forward, (67 - i * 28 + jab * 46) * s.unit),
            mul(right, (36 + 40 * i - jab * 18) * sign * s.unit)));
          raised[2] += s.unit * (78 - 63 * jab);
          foot.p = mix(foot.p, raised, s.display);
        }
        tilt += (sign * planted[2]) / (s.size * 3);
      }
      const settle = dt ? 1 - Math.exp(-dt * 15) : 1;
      s.bank += (clamp(tilt, -0.28, 0.28) - s.bank) * settle;
      const side = unit([right[0], right[1], s.bank]);
      const back = mul(forward, -1);
      const up = cross(side, back);
      s.axes = [side, back, up];
      s.vector = (x, y, z) => add(add(mul(side, x * s.unit), mul(back, y * s.unit)), mul(up, z * s.unit));
      s.center = add(
        s.p,
        s.vector(0.92 * Math.sin(TAU * s.phase), s.state === 'strike' ? -s.snap * 32 : 0,
          1.18 * Math.cos(2 * TAU * s.phase) + s.lift / s.unit)
      );
      // Grip targets, hind-leg weaving, grooming and prey handling all
      // pass through the same final 3D constraint, even after a collision.
      s.feet.forEach((foot, j) => {
        const i = j % 4,
          sign = j < 4 ? -1 : 1;
        const [x, y, z] = roots[i];
        const hip = add(s.center, s.vector((x + 6) * sign, y + (i - 1.6) * 3, z + 2));
        const reach = (lengths[i] * 1.92 + (i === 2 ? 13 : 17)) * s.unit;
        foot.p = withinReach(hip, withinReach(s.center, foot.p, s.size * 0.5), reach);
      });
      [s.x, s.y] = project(s.center, this.width, this.height);
      const force = s.size * (0.48 + 0.085 * Math.sin(2 * TAU * s.phase)) * (s.state === 'wrap' ? 1.32 : 1);
      if (load && !suspended) {
        s.support.web.applyWeight(s.support, force * 0.3);
        for (const grip of contacts) grip.web.applyWeight(grip, force * 0.7 / Math.max(3, contacts.length));
      }
    }

    _prey(dt, load) {
      if (this.cleaning || !this.spiders.length) return;
      if (!this.fly && this.time >= this.nextFly) {
        // Only the adhesive silk can trap a fly. Never land it on the
        // bare frame or a temporary guide, or outside the hunter's reach.
        this.nextFly = this.time + 0.9;
        const candidates = [];
        for (const web of this.webs) {
          if (!web.active || web.cleaned) continue;
          const lines = web.threads.filter((line) => {
            if (line.broken || line.type !== 'capture') return false;
            const [x, y] = web.point(line, 0.5);
            return (
              x > this.span * 0.37 &&
              x < this.width - this.span * 0.37 &&
              y > this.span * 0.4 &&
              y < this.height - this.span * 0.45 &&
              this.spiders.every((s) => distance(s.p, [x, y]) > s.size * 0.42)
            );
          });
          if (lines.length) candidates.push({ web, lines });
        }
        if (!candidates.length) return;
        const { web, lines } = candidates[Math.floor(Math.random() * candidates.length)];
        const line = lines[Math.floor(Math.random() * lines.length)];
        const t = 0.32 + 0.36 * Math.random();
        const end = web.point(line, t);
        const start = [
          this.width * (0.34 + Math.random() * 0.32),
          Math.random() > 0.5 ? -50 : this.height + 50,
          145
        ];
        this.fly = {
          p: start,
          web,
          line,
          t,
          start,
          age: 0,
          flight: 2.8 + Math.random() * 1.1,
          bend: (Math.random() - 0.5) * this.width * 0.34,
          heading: Math.atan2(end[1] - start[1], end[0] - start[0]),
          wrap: 0
        };
        this.nextFly = this.time + 26 + Math.random() * 13;
      }
      const fly = this.fly;
      if (!fly) return;
      fly.age += dt;
      if (fly.hunter?.task?.kind === 'feed') {
        // Once picked up, the catch travels with the mouth even if its
        // original thread breaks. Sample after the hunter's pose updates.
        fly.meal = clamp((fly.hunter.task.until - this.time) / 0.68, 0.03, 1);
        return;
      }
      if (fly.line.broken || fly.age > fly.flight + 13) {
        this.fly = null;
        return;
      }
      const end = fly.web.point(fly.line, fly.t);
      const f = Math.min(1, fly.age / fly.flight);
      if (f < 1) {
        const p = mix(fly.start, end, f);
        const sweep = Math.sin(f * Math.PI);
        p[0] += sweep * (fly.bend + 41 * Math.sin(f * TAU * 2.5));
        p[1] += sweep * 32 * Math.cos(f * TAU * 3);
        p[2] += sweep * 23 * Math.sin(f * TAU * 1.5);
        const angle = Math.atan2(p[1] - fly.p[1], p[0] - fly.p[0]) - fly.heading;
        fly.heading += Math.atan2(Math.sin(angle), Math.cos(angle)) * Math.min(1, dt * 12);
        fly.p = p;
        return;
      }

      const stuck = fly.age - fly.flight;
      if (!fly.caught) {
        fly.caught = true;
        fly.web.pluck(end, 175);
      }
      fly.p = end;
      if (stuck > 0.74 && !fly.hunter) {
        const hunter = this.spiders
          .filter(
            (s) =>
              !s.fleeing &&
              !s.entry &&
              !s.jump && !this._blocker(s, end) && !['strike', 'threat', 'yield', 'startle'].includes(s.task?.kind) &&
              distance(s.p, end) < s.size * s.pace * 7
          )
          .sort((a, b) => distance(a.p, end) / a.pace - distance(b.p, end) / b.pace)[0];
        if (hunter) {
          fly.hunter = hunter;
          this._task(hunter, 'hunt', end, 8);
        }
      }
      const hunter = fly.hunter;
      if (hunter && !['hunt', 'wrap', 'feed'].includes(hunter.task?.kind)) {
        // A collision interrupted the hunt. Re-evaluate who is nearby.
        fly.hunter = null;
        fly.wrap = 0;
      }
      if (hunter?.task?.kind === 'wrap') {
        if (Math.hypot(...sub(hunter.p, end)) > hunter.size * 0.35) {
          // A collision or a moving strand has pulled the meal away.
          this._task(hunter, 'hunt', end, 4);
          fly.wrap = 0;
          return;
        }
        fly.wrap = clamp(1 - (hunter.task.until - this.time) / 1.85, 0, 1);
      }
      if (load) {
        const struggle = (1 - fly.wrap) * Math.sin(stuck * 29) * Math.cos(stuck * 8);
        fly.web.applyWeight({ thread: fly.line, t: fly.t }, 20 + 16 * struggle);
      }
    }

    update(delta) {
      if (this.reducedMotion) return;
      if (this.intro) {
        this.time += delta;
        this._introPose(delta);
        return;
      }
      let remaining = Math.min(0.1, Math.max(0, delta));
      while (remaining > 0) {
        const dt = Math.min(1 / 60, remaining);
        remaining -= dt;
        this.time += dt;
        if (
          !this.cleaning &&
          !this.brushed &&
          this.arrived < this.getDensityConfig() &&
          this.time >= this.nextArrival
        )
          this._spawn();
        this._prey(dt, remaining === 0);
        for (const s of this.spiders) {
          if (!s.fleeing && (s.support.thread.broken || s.jump?.dest.thread.broken)) {
            const replacement = s.support.web.grip(s.p, s.size * 0.2);
            if (!replacement) this._escape(s);
            else {
              s.support = replacement;
              s.jump = s.path = s.transit = null;
              this._place(s);
            }
          }
          this._step(s, dt);
        }
        for (let i = 0; i < this.spiders.length; i++)
          for (let j = i + 1; j < this.spiders.length; j++) this._collide(this.spiders[i], this.spiders[j]);
        for (const s of this.spiders) this._pose(s, dt, remaining === 0);
        const hunter = this.fly?.hunter;
        if (hunter?.task?.kind === 'feed') {
          const fly = this.fly;
          fly.liftFrom ??= fly.p.slice();
          const lift = clamp((2.3 - hunter.task.until + this.time) * 2, 0, 1);
          fly.p = mix(fly.liftFrom, add(hunter.center, hunter.vector(0, -38, 20)), lift);
        }
        this.spiders = this.spiders.filter((s) => !s.fleeing || distance(s.p, s.exit) > s.size * 0.05);
      }
    }

    _leg(scene, s, j) {
      const i = j % 4,
        sign = j < 4 ? -1 : 1;
      const v = s.vector,
        foot = s.feet[j].p;
      const [x, y, z] = roots[i];
      const root = add(s.center, v(x * sign, y, z));
      const hip = add(root, v(sign * 6, (i - 1.6) * 3, 2));
      const axis = unit(sub(foot, hip));
      const ankle = add(sub(foot, mul(axis, s.unit * (i === 2 ? 13 : 17))), v(0, 0, 2));
      const len = lengths[i] * s.unit;
      const knee = kneePosition(hip, ankle, len * 0.86, len * 1.06, v(poles[i][0] * sign, poles[i][1], 1));
      const patella = add(mix(knee, ankle, 0.18), v(0, 0, 2));
      const shin = add(mix(knee, ankle, 0.66), v(0, 0, 2.5));
      const points = [root, hip, knee, patella, shin, ankle, foot];
      const radius = [4.3, 3.65, 3.07, 2.77, 2.12, 1.29, 0.48];
      const w = s.unit * (s.widow ? 0.93 : s.wolf ? 1.31 : 1) * (i === 2 ? 0.9 : 1);
      const material = s.widow ? 6 : 5,
        color = s.widow ? russet : legColor;
      for (let part = 0; part < 6; part++) {
        const a = points[part],
          b = points[part + 1];
        const r = radius[part] * w;
        scene.tube(a, b, r, radius[part + 1] * w * 0.92, color, material);
        scene.ball(a, r * 1.04, black, material);
        // The bristle roots and directions are stable in the bone's frame.
        const dir = unit(sub(b, a));
        const normal = unit(cross(dir, s.axes[2]));
        const hairs = s.id < 0 ? 39 : s.widow ? 4 : 10;
        for (let k = 0; k < hairs; k++) {
          const jitter = Math.sin(k * 71.8 + j * 231 + part * 4.19);
          const t = (k + 0.5 + 0.45 * jitter) / hairs;
          const side = k % 2 ? 1 : -1;
          const tuft = add(mix(a, b, t), mul(normal, side * r * (1 - 0.27 * t) * 0.85));
          const length = s.unit * (k % 5 === 1 ? 5.1 : 2.2) * (0.8 + 0.39 * Math.sin(k * 37 + j));
          const end = add(tuft, mul(add(mul(normal, side * (0.86 + jitter * 0.31)), mul(dir, 1.18)), length));
          scene.tube(tuft, end, s.id < 0 ? 0.35 : 0.18, 0.035, k % 5 === 1 ? straw : hair, 10, 0.88);
        }
      }
    }

    _model(scene, s) {
      for (let j = 0; j < 8; j++) this._leg(scene, s, j);
      const v = s.vector;
      const body = (x, y, z) => add(s.center, v(x, y, z));
      const oval = (p, w, h, d, c, kind) => scene.ellipsoid(p, v(w, 0, 0), v(0, h, 0), v(0, 0, d), c, kind);
      const abdomen = body(-0.9 * Math.sin(TAU * s.phase), s.widow ? 24 : 22, 25);
      const width = s.widow ? 24 : s.wolf ? 19.5 : 23;
      oval(
        abdomen,
        width,
        s.wolf ? 24 : 28,
        s.widow ? 22 : 20,
        s.widow ? black : [0.16, 0.102, 0.074],
        s.widow ? 2 : s.wolf ? 11 : 1
      );
      oval(
        body(0, -10, 22),
        s.wolf ? 20 : 17,
        s.wolf ? 21 : 19,
        13.8,
        s.widow ? russet : legColor,
        s.widow ? 4 : 3
      );
      for (let i = 0; i < (s.id < 0 ? 720 : s.widow ? 72 : 218); i++) {
        const a = i * 2.39996 + s.seed;
        const x = Math.cos(a),
          y = Math.sin(a),
          z = (i % 9) * 0.055,
          r = Math.sqrt(1 - z * z);
        const p = add(abdomen, v(width * r * x, (s.wolf ? 24 : 28) * r * y, z * (s.widow ? 22 : 18)));
        const bristle = 0.92 + 0.64 * Math.cos(i * 31.1);
        const tip = add(p, v(x * 1.65 * bristle, (2.1 + y * 1.9) * bristle, 1.4));
        scene.tube(p, tip, s.id < 0 ? 0.32 : 0.15, 0.02, i % 5 === 0 ? straw : hair, 10, 0.74);
      }
      for (const side of [-1, 1]) {
        oval(body(side * 4.5, -27, 23.5), 4.7, 6, 6, russet, 6);
        const base = body(side * 11, -20, 18);
        const elbow = body(side * 15, -28, 24);
        const probe =
          s.state === 'feed'
            ? Math.sin(18 * s.time) * 1.3 - 1
            : Math.sin(TAU * s.phase) + Math.sin(4 * s.time + s.seed) * 0.4;
        const tip = body(side * (11 + probe * 2), -39 + probe, 20);
        scene.tube(base, elbow, s.unit * 2.6, s.unit * 2.1, russet, 6);
        scene.tube(elbow, tip, s.unit * 2.1, s.unit * 1.6, russet, 6);
        oval(tip, 2, 2.8, 2.4, black, 6);
        for (const [x, y, z] of [
          [2.15, -15.2, 8.25],
          [6.2, -13.5, 8.5],
          [2.36, -11.6, 10.8],
          [8.6, -10.5, 8.6]
        ]) {
          scene.ball(body(side * x, y - 10, z + 22), s.unit * (s.wolf && x < 3 ? 2.25 : 1.49), eye, 7);
        }
      }
    }

    buildGeometry(scene) {
      for (const s of this.intro ? [this.intro] : this.spiders) {
        const web = this.webs[s.work];
        if (s.entry || s.id < 0 || s.jump || s.fleeing) {
          const end = add(s.center, s.vector(0, 46, 18));
          const start = s.jump ? atContact(s.support) : s.anchor;
          scene.tube(start, end, s.id < 0 ? 0.82 : 0.47, 0.41, this.webs[0].color, 8, 0.82);
        }
        if (s.state === 'weave' && web?.next?.links.length) {
          const spinneret = add(s.center, s.vector(0, 46, 13));
          const start = web.last.p;
          const target = web.next.target.p;
          // The trailing leg guides fresh silk down to the attachment.
          const close = clamp(1 - distance(s.p, target) / (s.size * 0.26), 0, 1);
          const foot = s.feet[web.cursor % 2 === 0 ? 3 : 7];
          const end = mix(mix(spinneret, foot.p, foot.guiding || 0), target, close ** 4);
          const links = web.next.links;
          const segments = links.length * 4 + 12;
          let prev = start;
          for (let i = 1; i <= segments; i++) {
            const t = i / segments;
            let point = mix(start, end, t);
            point[1] += Math.sin(Math.PI * t) * distance(start, end) * 0.047;
            // Ease slack into the actual curve before fixing the last knot.
            if (close > 0) {
              const reversed = links[0].a !== web.last;
              const index = Math.min(links.length - 1, Math.floor(t * links.length));
              const u = t * links.length - index;
              point = mix(point, web.point(links[index], reversed ? 1 - u : u), close * close);
            }
            scene.tube(prev, point, 0.42, 0.42, web.color, 8, 0.81);
            prev = point;
          }
          scene.tube(end, spinneret, 0.34, 0.28, web.color, 8, 0.65);
        }
        this._model(scene, s);
      }
      if (this.fly) this._bluebottle(scene, this.fly);
    }

    // Local -Y faces forward. The feet, wing hinges and silk bindings
    // all share the insect's moving contact point on the strand.
    _bluebottle(scene, fly) {
      const size = clamp(this.span / 211, 0.82, 1.36) * (fly.meal || 1);
      const flutter = fly.caught ? (1 - fly.wrap) * (0.6 + 0.4 * Math.cos(fly.age * 9)) : 1;
      const a = fly.heading + Math.PI * 0.5 + (fly.caught ? 0.23 * Math.sin(fly.age * 27) * flutter : 0);
      const u = [Math.cos(a), Math.sin(a), 0],
        v = [-Math.sin(a), Math.cos(a), 0];
      const axis = (x, y, z) => mul([u[0] * x + v[0] * y, u[1] * x + v[1] * y, z], size);
      const at = (x, y, z) => add(fly.p, axis(x, y, z + 3.5));
      const shell = [0.072, 0.125, 0.131],
        limb = [0.13, 0.087, 0.055];
      const oval = (p, x, y, z, c, k) =>
        scene.ellipsoid(p, axis(x, 0, 0), axis(0, y, 0), axis(0, 0, z), c, k);
      oval(at(0, 5, 0), 4.65, 7.2, 3.95, [0.098, 0.42, 0.52], 12);
      oval(at(0, -2, 0), 5, 5.3, 4.6, shell, 12);
      oval(at(0, -8, 0), 4.75, 3.65, 3.55, [0.24, 0.19, 0.14], 9);
      for (const sign of [-1, 1]) {
        oval(at(sign * 2.75, -8.5, 1.3), 2.67, 3.25, 3.06, [0.59, 0.099, 0.03], 13);
        scene.tube(at(sign, -10, 1), at(sign * 2, -14, 1), 0.51, 0.1, limb, 10);
        for (let j = 0; j < 3; j++) {
          const kick = flutter * Math.sin(fly.age * 23 + j * 4 + sign);
          const knee = at(sign * (7 + j), j * 6 - 8, 1 + kick);
          const toe = at(sign * (10 + j + kick), j * 10 - 11 + kick, -3.3);
          scene.tube(at(sign * 3, j * 3 - 4, 0), knee, 0.73, 0.51, limb, 6);
          scene.tube(knee, toe, 0.53, 0.25, limb, 6);
          scene.tube(toe, add(toe, axis(1.6 * sign, j - 1, -0.3)), 0.26, 0.09, limb, 10);
        }
        const beat = flutter * Math.sin(fly.age * 67 + sign * 0.16);
        const base = at(sign * 3, -4, 2);
        const span = axis(sign * (6 + flutter * 3), 8.7 - flutter * 2, 1.7 + beat * 5);
        const across = mul(unit(cross(span, [0, 0, 1])), size * 4.65);
        const normal = unit(cross(across, span));
        const center = add(base, span);
        scene.ellipsoid(center, across, span, mul(normal, size * 0.39), [0.63, 0.77, 0.78], 14, 0.63);
        const vein = (x, y) =>
          add(add(center, mul(normal, size * 0.41)), add(mul(across, x * sign), mul(span, y)));
        for (const x of [-0.68, -0.24, 0.36, 0.82]) {
          const mid = vein(x * 0.75, -0.05);
          scene.tube(base, mid, 0.32, 0.19, shell, 10, 0.8);
          scene.tube(mid, vein(x, Math.sqrt(1 - x * x)), 0.2, 0.11, shell, 10, 0.72);
        }
        scene.tube(vein(-0.58, 0.37), vein(0.49, 0.22), 0.14, 0.12, shell, 10, 0.72);
      }
      // Successive strands bind the wings as the insect stops kicking.
      const silk = fly.web.color;
      for (let i = 0; i < fly.wrap * 19; i++) {
        const y = -9 + i * 1.07;
        const r = 6.1 + Math.cos(y * 0.16) * 1.7;
        const offset = 2.15 * Math.sin(i * 7.2);
        let prev = at(-r, y - offset, 0);
        for (let j = 1; j <= 9; j++) {
          const angle = (j * Math.PI) / 9;
          const point = at(-r * Math.cos(angle), y - offset * Math.cos(angle), Math.sin(angle) * 6.2);
          scene.tube(prev, point, 0.38 * size, 0.4 * size, silk, 8, 0.84);
          prev = point;
        }
      }
    }

    setCleaning(active) {
      this.cleaning = active;
      if (active) {
        this.fly = this.intro = this.lastTap = null;
      }
    }

    _escape(s) {
      s.entry = s.jump = s.task = s.path = s.transit = null;
      s.fleeing = true;
      s.work = undefined;
      s.state = 'flee';
      s.exit = [s.p[0], s.p[1] < this.height / 2 ? -s.size * 0.65 : this.height + s.size * 0.65, 0];
      s.anchor = s.exit;
    }

    cleanArea(x, y, radius) {
      this.brushed = true;
      this.fly = this.intro = null;
      for (const s of this.spiders) {
        if (!s.fleeing && (s.support.thread.broken || distance([x, y], s.p) <= radius + s.size * 0.38))
          this._escape(s);
      }
      if (this.reducedMotion) this.spiders = this.spiders.filter((s) => !s.fleeing);
    }

    cleanAll() {
      this.cleaning = true;
      this.spiders = [];
      this.fly = this.intro = null;
    }
    isAllCleaned() {
      return !this.intro && this.spiders.every((s) => s.fleeing);
    }
    destroy() {
      this.cleanAll();
    }
  }
  window.__spiderSpiderRenderer = SpiderRenderer;
})();
