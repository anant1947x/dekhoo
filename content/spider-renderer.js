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
  const atContact = (grip) => (grip.web ? grip.web.point(grip.thread, grip.t) : grip.p);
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
      this.nextFly = 7.2;
      this.cleaning = false;
      this.brushed = false;
      this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    getDensityConfig() {
      if (this.settings.spiderEnabled === false) return 0;
      const chosen = Math.round(Number(this.settings.spiderCount));
      return chosen > 0
        ? Math.min(6, chosen)
        : { low: 2, medium: 3, high: 3, extreme: 4 }[this.settings.webDensity] || 3;
    }

    onResize(w, h) {
      const sx = w / (this.width || w),
        sy = h / (this.height || h);
      this.width = w;
      this.height = h;
      this.webs = this.settings._webRoutes;
      this.span = Math.min(282, Math.min(w, h) * 0.47, Math.max(192, Math.min(w, h) * 0.32));
      this.fly = null;
      for (const s of this.spiders) {
        s.p[0] *= sx;
        s.p[1] *= sy;
        s.task = null;
        s.resume = s.work !== undefined;
        s.entry = null;
        s.v = [0, 0, 0];
        s.state = s.fleeing ? 'flee' : 'rest';
        this._fit(s);
        this._pose(s);
      }
      if (!this.arrived && !this.cleaning && this.getDensityConfig()) {
        this._spawn();
        if (this.reducedMotion) while (this.arrived < this.getDensityConfig()) this._spawn();
      }
    }

    _fit(s) {
      s.size = this.span * s.build;
      s.unit = s.size / 256;
      s.stride = 56 * s.unit;
      s.mass = (s.size / 160) ** 2;
      s.feet = Array.from({ length: 8 }, () => ({}));
    }

    _spawn() {
      const id = this.arrived++;
      const first = this.settings._firstWeb;
      const home = id < 2 ? (id === 0 ? first : 1 - first) : id % this.webs.length;
      const species = traits[id < 2 ? home : id % 3];
      const web = this.webs[home];
      const start = web.hub.p.slice();
      if (id > 0) {
        const entry = [
          [0.78, 0.22],
          [0.43, 0.78],
          [0.12, 0.68],
          [0.55, 0.22],
          [0.83, 0.74]
        ][id - 1];
        start[0] =
          id === 1 ? web.hub.p[0] : this.width * clamp(entry[0] + (Math.random() - 0.5) * 0.22, 0.14, 0.86);
        start[1] = entry[1] * this.height;
        start[2] = 0;
      }
      const s = {
        id,
        home,
        traits: species,
        widow: species.name === 'widow',
        wolf: species.name === 'wolf',
        build:
          id === 0 ? 0.955 : (species.scale === 1 ? 0.69 : species.scale) * (0.964 + 0.066 * Math.random()),
        nextPause: this.time + 8 + Math.random() * 11,
        seed: Math.random() * 1e5,
        pace: species.pace * (0.91 + 0.19 * Math.random()),
        p: start,
        v: [0, 0, 0],
        angle: id ? Math.PI * 0.8 : 0.3,
        phase: 0,
        time: 0,
        state: 'rest',
        contactDelay: 0,
        task: null,
        lift: 0,
        bank: 0,
        turn: 0,
        rest: id === 0 ? 0.52 : 0.16
      };
      this._fit(s);
      if (id > 0 && !this.reducedMotion) {
        // Enter from the edge at full scale, trailing a safety line on the descent.
        const top = id % 2 === 1;
        const target = s.p.slice();
        s.p[1] = top ? -s.size * 0.46 : this.height + s.size * 0.46;
        s.angle = top ? Math.PI / 2 : -Math.PI / 2;
        s.entry = target;
      }
      this.spiders.push(s);
      if (id < 2 && !web.cleaned) {
        s.work = home;
        s.resume = id > 0;
      }
      this._pose(s);
      this.nextArrival = this.time + 7 + Math.random() * 2.8;
    }

    _inside(s, p) {
      const m = s.size * (s.work !== undefined || this.fly?.hunter === s ? 0.32 : 0.478);
      const x = clamp(p[0], m, this.width - m);
      const bottom = x > this.width - 265 ? Math.min(this.height * 0.18, 86) : 0;
      return [x, clamp(p[1], m, this.height - m - bottom), p[2] || 0];
    }

    _task(s, kind, target, seconds) {
      s.task = { kind, target, until: this.time + seconds };
      s.rest = 0;
    }

    _wander(s) {
      const silk = this.webs[s.home];
      const routes =
        silk.active && !silk.cleaned
          ? silk.threads.filter((l) => !l.broken && !l.a.pinned && !l.b.pinned)
          : [];
      // Scout several destinations and prefer free space to clustering.
      let target,
        best = -Infinity;
      const patrol = routes.length && Math.random() < (s.wolf ? 0.21 : 0.58);
      for (let i = 0; i < 4; i++) {
        const angle = Math.random() * TAU;
        const move = patrol
          ? silk.point(routes[Math.floor(Math.random() * routes.length)], Math.random())
          : add(s.p, mul([Math.cos(angle), Math.sin(angle), 0], s.size * (0.6 + Math.random() * 1.75)));
        const p = this._inside(s, move);
        let space = Math.min(s.size, distance(p, s.p));
        for (const other of this.spiders) {
          if (other !== s) space = Math.min(space, distance(p, other.p) - other.size * 0.32);
        }
        const score = space + Math.random() * s.size * 0.3;
        if (score > best) {
          target = p;
          best = score;
        }
      }
      this._task(s, patrol ? 'patrol' : 'explore', target, 2.6 + Math.random() * 2.6);
    }

    _pause(s) {
      s.nextPause = this.time + 9 + Math.random() * 16;
      const web = this.webs.find((w) => w.active && !w.cleaned && w.grip(s.p, s.size * 0.24));
      const choice = Math.random();
      const kind = web && choice < 0.44 ? 'pluck' : choice < 0.77 ? 'groom' : 'sense';
      const seconds = 1.1 + Math.random() * 1.6;
      this._task(s, kind, s.p.slice(), seconds);
      s.task.leg = Math.random() < 0.5 ? 0 : 4;
      s.task.seconds = seconds;
      if (kind === 'pluck') web.pluck(s.p, 46 + Math.random() * 43);
    }

    _goal(s) {
      if (s.fleeing) return s.exit;
      if (s.entry) {
        if (distance(s.p, s.entry) > s.size * 0.055) {
          s.state = 'enter';
          return s.entry;
        }
        s.entry = null;
      }
      // Interrupt construction only at a knot, never halfway through a line.
      if (!s.task && this.time >= s.nextPause && (s.work === undefined || s.rest > 0)) this._pause(s);
      const task = s.task;
      if (task) {
        const hunting = ['hunt', 'wrap', 'feed'].includes(task.kind);
        if (hunting && this.fly?.hunter !== s) s.task = null;
        else if (this.time >= task.until) {
          if (task.kind === 'wrap') {
            this.fly.wrap = 1;
            this._task(s, 'feed', s.p.slice(), 2.3);
          } else {
            if (task.kind === 'feed') this.fly = null;
            s.task = null;
            s.rest = task.kind === 'explore' ? 1.2 + Math.random() * 2 : 0.39;
          }
        }
      }
      if (s.task) {
        s.state = s.task.kind;
        if (s.state === 'hunt') return this.fly.p;
        if (['wrap', 'feed', 'groom', 'sense', 'pluck'].includes(s.state)) return null;
        return this._inside(s, s.task.target);
      }
      if (s.rest > 0) {
        s.state = 'rest';
        return null;
      }
      let web = this.webs[s.work];
      if (web && !web.next) {
        s.work = undefined;
        if (!this.brushed) {
          // A finished builder can move to another site. Leave the
          // wandering wolf spider free to hunt and reserve the widow's
          // first web while she is still descending.
          const available = this.webs.findIndex(
            (w, i) =>
              !w.active &&
              w.next &&
              (i >= 2 || this.getDensityConfig() === 1) &&
              !this.spiders.some((other) => other.work === i)
          );
          if (available >= 0) {
            s.work = s.home = available;
            s.resume = true;
          }
        }
        web = this.webs[s.work];
      }
      if (web?.next) {
        const from = web.last.p;
        if (s.resume && distance(s.p, this._inside(s, from)) > s.size * 0.18) {
          s.state = 'return';
          return this._inside(s, from);
        }
        web.active = true;
        s.resume = false;
        s.state = 'weave';
        return this._inside(s, web.next.target.p);
      }
      this._wander(s);
      s.state = 'explore';
      return s.task.target;
    }

    _arrive(s) {
      if (s.state === 'weave') {
        const web = this.webs[s.work];
        const stitch = web.next.links[0];
        web.tie();
        s.state = 'rest';
        s.rest =
          stitch?.type === 'capture'
            ? 0.035 + Math.random() * 0.062
            : stitch?.type === 'frame'
              ? 0.16
              : 0.075;
      } else if (s.state === 'hunt' && this.fly) {
        if (Math.hypot(...sub(s.p, this.fly.p)) <= s.size * 0.31) {
          s.v = [0, 0, 0];
          this._task(s, 'wrap', s.p.slice(), 1.85);
        }
      } else if (s.state === 'explore' || s.state === 'patrol') {
        s.task = null;
        s.rest = 0.42 + Math.random() ** 2 * 3;
      }
    }

    _step(s, dt) {
      s.time += dt;
      s.contactDelay -= dt;
      s.rest -= dt;
      const goal = this._goal(s);
      if (s.task && s.work !== undefined) s.resume = true;
      const dx = goal ? goal[0] - s.p[0] : 0,
        dy = goal ? goal[1] - s.p[1] : 0;
      const d = Math.hypot(dx, dy);
      const rush = ['flee', 'yield', 'hunt'].includes(s.state);
      const rate =
        { flee: 2.1, yield: 1.22, hunt: 1.1, weave: 0.69, return: 0.62, enter: 0.48 }[s.state] || 0.39;
      const reach = s.state === 'hunt' ? s.size * 0.17 : Math.max(2.6, s.size * 0.023);
      let speed = 0,
        turn = 0;
      // Turn toward a nearby catch before closing the front legs.
      const face = s.state === 'hunt' && d > 1 && dx * Math.cos(s.angle) + dy * Math.sin(s.angle) < 0.94 * d;
      if (goal && (d > reach || face)) {
        const delta = Math.atan2(dy, dx) - s.angle;
        const error = Math.atan2(Math.sin(delta), Math.cos(delta));
        const limit = (rush ? 7.6 : 4.65) * dt;
        turn = clamp(error, -limit, limit);
        s.angle += turn;
        if (d > reach)
          speed =
            Math.min(rate * s.size * s.pace, Math.sqrt(7.8 * s.size * d)) * Math.max(0, Math.cos(error));
      } else if (goal && !s.fleeing) this._arrive(s);
      const response = 1 - Math.exp(-dt * (rush ? 24 : 17));
      const start = s.p.slice();
      s.v[0] += ((d ? (dx / d) * speed : 0) - s.v[0]) * response;
      s.v[1] += ((d ? (dy / d) * speed : 0) - s.v[1]) * response;
      s.p = add(s.p, mul(s.v, dt));
      if (!s.fleeing && !s.entry) {
        const limited = this._inside(s, s.p);
        for (let k = 0; k < 2; k++) {
          // Keep retreat and re-emergence continuous across the edge.
          const limit = Math.max(s.size * dt * 1.5, Math.abs(s.v[k]) * dt);
          s.p[k] += clamp(limited[k] - s.p[k], -limit, limit);
        }
      }
      s.turn = turn / Math.max(0.001, dt);
      const progress = distance(start, s.p) / s.stride + Math.abs(turn) * 0.75;
      s.phase = (s.phase + progress) % 1;
      if (speed === 0 && Math.hypot(s.v[0], s.v[1]) < 4) {
        s.phase = Math.min(1, s.phase + dt * 2.5) % 1;
        if (s.phase < 0.05) s.phase = 0;
      }
      const lift = s.state === 'wrap' ? -s.size * 0.035 : s.state === 'hunt' ? s.size * 0.022 : 0;
      s.lift += (lift - s.lift) * (1 - Math.exp(-dt * 16));
    }

    // A broad leg envelope starts a yielding response. The inner volumes
    // resolve overlap with a mass-weighted impulse in world space.
    _collide(a, b) {
      if (a.fleeing || b.fleeing) return;
      const delta = sub(b.p, a.p);
      const d = Math.hypot(...delta);
      const span = a.size + b.size;
      const radius = span * 0.241;
      if (d >= span * 0.37) return;
      const normal = d > 0.001 ? mul(delta, 1 / d) : [1, 0, 0];
      const invA = 1 / a.mass,
        invB = 1 / b.mass;
      const relative = dot(sub(b.v, a.v), normal);
      if (d < radius) {
        const correction = (radius - d) / (invA + invB);
        a.p = sub(a.p, mul(normal, invA * correction));
        b.p = add(b.p, mul(normal, invB * correction));
        const impulse = (-Math.min(relative, 0) * 1.19) / (invA + invB);
        a.v = sub(a.v, mul(normal, impulse * invA));
        b.v = add(b.v, mul(normal, impulse * invB));
      }
      if (d < span * 0.278 && a.contactDelay <= 0 && b.contactDelay <= 0) {
        for (const s of [a, b]) {
          s.contactDelay = 1.5;
          this.webs[s.home].pluck(s.p, 95);
        }
        const workingA = this.webs[a.work]?.next,
          workingB = this.webs[b.work]?.next;
        const smaller =
          this.fly?.hunter === a
            ? b
            : this.fly?.hunter === b
              ? a
              : workingA && !workingB
                ? b
                : workingB && !workingA
                  ? a
                  : a.mass < b.mass
                    ? a
                    : b;
        const away = mul(normal, smaller === a ? -1 : 1);
        const tangent = [-away[1], away[0], 0];
        this._task(
          smaller,
          'yield',
          add(smaller.p, add(mul(away, smaller.size * 0.78), mul(tangent, smaller.size * 0.58))),
          0.65
        );
        const larger = smaller === a ? b : a;
        if (!larger.task) larger.rest = 0.34;
      }
    }

    _grip(aim, s) {
      let best = null,
        dist = s.size * 0.108;
      for (const web of this.webs) {
        if (!web.active) continue;
        const grip = web.grip(aim, dist);
        if (grip) {
          const d = distance(atContact(grip), aim);
          if (d < dist) {
            best = grip;
            dist = d;
          }
        }
      }
      return best || { p: [aim[0], aim[1], 0] };
    }

    _pose(s, dt = 0, load = true) {
      const forward = [Math.cos(s.angle), Math.sin(s.angle), 0];
      const right = [-forward[1], forward[0], 0];
      const contacts = [];
      let height = 0,
        tilt = 0;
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
        if (!foot.grip || foot.grip.thread?.broken || distance(atContact(foot.grip), s.p) > s.size * 0.56) {
          foot.grip = this._grip(aim, s);
          foot.next = null;
        }
        if (foot.next?.thread?.broken) foot.next = null;
        if (swing > 0 && !foot.next) foot.next = this._grip(aim, s);
        if (foot.next && distance(atContact(foot.next), s.p) > s.size * 0.62) foot.next = null;
        if (swing === 0 && foot.next) {
          foot.grip = foot.next;
          foot.next = null;
        }
        const planted = atContact(foot.grip);
        if (foot.next) {
          const f = swing * swing * (3 - 2 * swing);
          foot.p = mix(planted, atContact(foot.next), f);
          foot.p[2] += s.unit * 16 * Math.sin(swing * Math.PI) ** 2;
        } else {
          foot.p = planted;
          if (foot.grip.web && !(i === 0 && s.state === 'wrap') && !(i === 3 && foot.guiding > 0.5))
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
            const f = clamp(1 - distance(s.p, this._inside(s, target)) / (s.size * 0.27), 0, 1);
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
        height += planted[2] / 8;
        tilt += (sign * planted[2]) / (s.size * 3);
      }
      const settle = dt ? 1 - Math.exp(-dt * 15) : 1;
      s.p[2] += (height - s.p[2]) * settle;
      s.v[2] *= 1 - settle;
      s.bank += (clamp(tilt, -0.28, 0.28) - s.bank) * settle;
      const side = unit([right[0], right[1], s.bank]);
      const back = mul(forward, -1);
      const up = cross(side, back);
      s.axes = [side, back, up];
      s.vector = (x, y, z) => add(add(mul(side, x * s.unit), mul(back, y * s.unit)), mul(up, z * s.unit));
      s.center = add(
        s.p,
        s.vector(0.92 * Math.sin(TAU * s.phase), 0, 1.18 * Math.cos(2 * TAU * s.phase) + s.lift / s.unit)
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
      if (load) for (const grip of contacts) grip.web.applyWeight(grip, force / Math.max(3, contacts.length));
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
        this.nextFly = this.time + 18 + Math.random() * 10;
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
              distance(this._inside(s, end), end) < s.size * 0.14 &&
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
        for (const s of this.spiders) this._step(s, dt);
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
        const hairs = s.widow ? 4 : 10;
        for (let k = 0; k < hairs; k++) {
          const t = (k + 0.6) / hairs;
          const side = k % 2 ? 1 : -1;
          const tuft = add(mix(a, b, t), mul(normal, side * r * (1 - 0.27 * t) * 0.85));
          const length = s.unit * (k % 4 === 1 ? 5.9 : 3.6);
          const end = add(tuft, mul(add(mul(normal, side * 0.81), mul(dir, 1.18)), length));
          scene.tube(tuft, end, 0.18, 0.035, k % 5 === 1 ? straw : hair, 10, 0.88);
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
      for (let i = 0; i < (s.widow ? 72 : 218); i++) {
        const a = i * 2.39996 + s.seed;
        const x = Math.cos(a),
          y = Math.sin(a),
          z = (i % 9) * 0.055,
          r = Math.sqrt(1 - z * z);
        const p = add(abdomen, v(width * r * x, (s.wolf ? 24 : 28) * r * y, z * (s.widow ? 22 : 18)));
        const tip = add(p, v(x * 2.2, 2.9 + y * 2, 1.4));
        scene.tube(p, tip, 0.15, 0.02, i % 5 === 0 ? straw : hair, 10, 0.74);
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
          scene.ball(body(side * x, y - 10, z + 22), s.unit * (s.wolf && x < 3 ? 2.25 : 1.77), eye, 7);
        }
      }
    }

    buildGeometry(scene) {
      for (const s of this.spiders) {
        const web = this.webs[s.work];
        if (s.entry && s.id % 2) {
          const end = add(s.center, s.vector(0, 46, 18));
          scene.tube([s.entry[0], 0, 0], end, 0.45, 0.4, this.webs[0].color, 8, 0.71);
        }
        if (s.state === 'weave' && web?.next?.links.length) {
          const spinneret = add(s.center, s.vector(0, 46, 13));
          const start = web.last.p;
          const target = web.next.target.p;
          // The trailing leg guides fresh silk down to the attachment.
          const close = clamp(1 - distance(s.p, this._inside(s, target)) / (s.size * 0.26), 0, 1);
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
      if (active) this.fly = null;
    }

    cleanArea(x, y, radius) {
      this.brushed = true;
      this.fly = null;
      for (const s of this.spiders) {
        if (s.fleeing || distance([x, y], s.p) > radius + s.size * 0.38) continue;
        s.entry = null;
        s.fleeing = true;
        s.task = null;
        s.work = undefined;
        s.state = 'flee';
        const edge = [
          [-s.size * 0.65, s.y, 0],
          [this.width + s.size * 0.65, s.y, 0],
          [s.x, -s.size * 0.65, 0],
          [s.x, this.height + s.size * 0.65, 0]
        ];
        s.exit = edge.sort((a, b) => distance(s.p, a) - distance(s.p, b))[0];
      }
      if (this.reducedMotion) this.spiders = this.spiders.filter((s) => !s.fleeing);
    }

    cleanAll() {
      this.cleaning = true;
      this.spiders = [];
      this.fly = null;
    }
    isAllCleaned() {
      return this.spiders.every((s) => s.fleeing);
    }
    destroy() {
      this.cleanAll();
    }
  }
  window.__spiderSpiderRenderer = SpiderRenderer;
})();
