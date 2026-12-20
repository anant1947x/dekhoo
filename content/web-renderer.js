// A junction is shared by every thread tied to it. Only finished stitches
// enter the spring network. The live strand runs from the last knot to the spinnerets.
(() => {
  const { add, sub, mul, mix, dot, unit, project } = window.__spiderVectors;
  const tau = Math.PI * 2;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

  class SilkWeb {
    constructor(pattern, w, h, rng, detail, color) {
      this.pattern = pattern;
      this.nodes = [];
      this.threads = [];
      this.steps = [];
      this.scraps = [];
      this.rng = rng;
      this.color = color;
      this.cursor = 0;
      this.torn = 0;
      this.cooldown = 0;
      this.cleaned = false;
      this.scale = Math.min(1.35, Math.min(w, h) / 800);
      if (pattern.startsWith('corner')) {
        this.corner(w, h, Number(pattern.at(-1)), detail);
        return;
      }
      if (pattern === 'fan' || pattern === 'canopy') {
        this.fringe(w, h, pattern === 'canopy', detail);
        return;
      }
      const orb = pattern === 'orb';
      const width = Math.min(w * (orb ? 0.144 : 0.13), h * 0.253) * (0.8 + rng() * 0.22);
      const height = Math.min(w * 0.222, h * 0.21) * (0.84 + rng() * 0.21);
      const x = orb
        ? Math.max(w * (0.168 + rng() * 0.047), width + Math.min(w * 0.13, h * 0.129))
        : Math.min(w * (0.79 + rng() * 0.062), w - width - Math.min(w * 0.13, h * 0.125));
      const y = h * (orb ? 0.254 + rng() * 0.099 : 0.41 + rng() * 0.18);
      this.hub = this.last = this.node([x, y, 34 * this.scale]);
      if (orb) this.orb(width, height, detail);
      else this.sheet(width, height, w, h, detail);
    }

    // Older silk gathers in loose, unequal curtains between the two walls.
    // Tie across folds at different depths, leaving holes and wispy edges.
    corner(w, h, side, detail) {
      const { rng, scale } = this;
      const right = side % 2, bottom = side > 1;
      const span = Math.min(w * 0.41, h * 0.52) * (0.63 + 0.14 * detail) *
        (side === 0 ? 0.68 : side === 3 ? 0.84 : 1);
      const rise = span * (0.73 + 0.45 * rng());
      const peg = (x, y, z, fixed) => this.node([right ? w - x : x, bottom ? h - y : y, z], fixed);
      const folds = [], rows = 5 + 2 * detail;
      for (let row = 0; row < rows; row++) {
        const size = 0.09 + 0.91 * ((row + rng() * 0.68) / rows) ** 1.34;
        const left = rise * size * (0.82 + 0.4 * rng());
        const top = span * size * (0.79 + 0.4 * rng());
        const pinch = 0.22 + rng() * 0.65;
        const line = [], count = 6 + Math.floor(rng() * 5);
        for (let i = 0; i <= count; i++) {
          const fixed = !i || i === count;
          const t = fixed ? i / count : (i + 0.64 * (rng() - 0.5)) / count;
          const curve = Math.sin(Math.PI * t);
          const x = top * t * (1 - (1 - t) * pinch);
          const y = left * (1 - t) * (1 - t * (pinch + 0.31)) +
            curve * size * rise * ((bottom ? -0.05 : 0.05) + (rng() - 0.5) * 0.044);
          const z = scale * curve * (8 + 16 * rng());
          const inset = fixed ? 0 : scale * 5 + z * 0.23;
          line.push(peg(Math.max(inset, x), Math.max(inset, y), z, fixed));
        }
        for (let i = 1; i <= count; i++) {
          const l = this.make(line[i - 1], line[i], 0.24 + rng() * 0.49, 'fold');
          this.curve(l, line[i - 2], line[i + 1]);
          this.attach(l);
        }
        folds.push(line);
      }
      this.hub = this.last = folds[rows - 2][3];
      for (let row = 1; row < rows; row++) {
        const outer = folds[row];
        for (let i = 1; i < outer.length - 1; i++) {
          if (rng() < 0.24) continue;
          const inner = folds[Math.max(0, row - 1 - Math.floor(rng() ** 2 * 3))];
          const j = Math.round((i / (outer.length - 1)) * (inner.length - 1) + (rng() - 0.5) * 3);
          const link = this.make(outer[i], inner[clamp(j, 0, inner.length - 1)], 0.25 + rng() * 0.37, 'lace');
          link.sag = 0.028 + rng() * 0.115;
          this.attach(link);
        }
      }
    }

    // Short open webs at the margins. Work back and forth, occasionally
    // turning early to leave a gap between two adjacent stays.
    fringe(w, h, top, detail) {
      const { rng, scale } = this;
      const direction = top ? 1 : -1;
      const edge = top ? 0 : h;
      const x = w * (top ? 0.53 + rng() * 0.1 : 0.27 + rng() * 0.16);
      const height = Math.min(w * 0.27, h * (0.17 + rng() * 0.085));
      const width = Math.min(w * 0.135, h * 0.205) * (0.77 + rng() * 0.36);
      const hub =
        (this.hub =
        this.last =
          this.node([x, edge + direction * height, scale * (14 + 16 * rng())]));
      const support = this.node([top ? w : 0, edge + direction * height * (1.28 + 0.32 * rng()), 0], true);
      this.connect(hub, support, 0.58, 'anchor');
      const count = 4 + Math.floor(rng() * 4);
      const rows = 3 + Math.floor(rng() * 3) + Math.floor(detail / 2);
      const rays = [];
      for (let i = 0; i < count; i++) {
        const side = (2 * i) / (count - 1) - 1;
        const peg = this.node([x + width * (side + 0.1 * (rng() - 0.5)), edge, 0], true);
        const ray = [hub];
        for (let j = 1; j <= rows; j++) {
          const t = (j + 0.11 * (rng() - 0.5)) / (rows + 1);
          const p = mix(hub.rest, peg.rest, t);
          p[1] += Math.sin(Math.PI * t) * height * (0.034 + 0.044 * side);
          p[2] += scale * Math.sin(t * Math.PI) * (rng() * 12 - 5);
          ray.push(this.node(p));
        }
        ray.push(peg);
        const stays = ray.slice(1).map((n, j) => this.make(ray[j], n, 0.57 + rng() * 0.18, 'radius'));
        if (i === 0 || i === count - 1) stays.forEach((l) => this.attach(l));
        else {
          this.go(peg, stays);
          this.go(hub);
        }
        rays.push(ray);
      }
      let k = rng() < 0.5 ? 0 : count - 1;
      const outward = rng() < 0.5;
      for (let row = 0; row < rows; row++) {
        const j = outward ? row + 1 : rows - row;
        const step = k < count / 2 ? 1 : -1;
        const stop = step > 0 ? count - 1 - Number(rng() < 0.28) : Number(rng() < 0.28);
        this.go(rays[k][j]);
        while (k !== stop) {
          const from = rays[k][j];
          k += step;
          const to = rays[k][j];
          const span = this.make(from, to, 0.51 + rng() * 0.16, 'capture');
          span.sag = 0.09 + rng() * 0.1;
          this.go(to, [span]);
        }
      }
      this.go(hub);
    }

    go(target, links = [], remove = []) {
      this.steps.push({ target, links, remove });
    }

    // A single loose Y carries the first frame. The short upper and longer
    // lower radii put the hub above the middle of the catching area.
    orb(width, height, detail) {
      const { hub, rng, scale } = this;
      const [x, y] = hub.rest;
      const count = 16 + 2 * detail + Math.floor(rng() * 5),
        turns = 10 + 2 * detail + Math.floor(rng() * 3);
      const direction = rng() < 0.5 ? 1 : -1;
      const startRay = Math.floor(rng() * count);
      const wrap = (i) => ((i % count) + count) % count;
      const order = (i) => wrap((i - startRay) * direction);
      const start = -0.68 + rng() * 0.18;
      const starter = new Set([0, Math.round(count / 3), Math.round((2 * count) / 3)]);
      const rim = [],
        rays = [];
      const braces = new Map([
        [Math.round(count * 0.586), [0, y + height * 0.25, 0]],
        [Math.round(count * 0.835), [x - width * 0.22, 0, 0]]
      ]);
      const phase = rng() * tau;
      for (let i = 0; i < count; i++) {
        const a = start + (tau * (i + (rng() - 0.5) * 0.28)) / count;
        const radius =
          0.94 +
          0.064 * Math.cos(3 * a + phase) +
          0.043 * Math.sin(2 * a + phase) +
          0.029 * Math.cos(5 * a) +
          0.116 * Number(starter.has(i) || braces.has(i));
        const dx = width * radius * Math.cos(a);
        const dy = height * radius * (Math.sin(a) + 0.126);
        const edge = this.node([
          x + dx,
          y + dy,
          (23 + 14 * Math.sin(a) + 9 * Math.cos(a * 2 + phase)) * scale
        ]);
        rim.push(edge);
        const ray = [hub];
        for (let j = 0; j < turns; j++) {
          // Spacing follows the spider's reach. Extra silk outside the
          // capture area bridges the gap to the unequal supports.
          const course =
            (j + 0.84 + (count - 1 - order(i)) / count + 0.17 * (rng() - 0.5) + 0.11 * Math.sin(a * 2 + j)) /
            (turns + 1.68);
          const f = Math.min(0.959, course / Math.pow(radius / 0.94, 0.71));
          const p = mix(hub.rest, edge.rest, f);
          p[1] += Math.sin(Math.PI * f) * scale * (3 + 1.4 * Math.sin(a));
          p[2] += Math.sin(Math.PI * f) * scale * (5 * Math.sin(a + phase) - 4);
          ray.push(this.node(p));
        }
        ray.push(edge);
        rays.push(ray);
      }
      const spoke = (i) => rays[i].slice(1).map((n, j) => this.make(rays[i][j], n, 0.75, 'radius'));
      const pegs = [
        [x + width * 1.33, 0],
        [0, y + height * 1.48],
        [0, Math.max(0, y - height * 1.16)]
      ];
      for (const i of starter) {
        this.connect(this.node([...pegs.shift(), 0], true), rim[i], 0.86, 'anchor');
        for (const line of spoke(i)) this.attach(line);
      }

      const origin = [...starter][Math.floor(rng() * starter.size)];
      const step = rng() < 0.5 ? 1 : -1;
      this.go(rim[origin]);
      for (let n = 0; n < count; n++) {
        const i = wrap(origin + n * step);
        const target = wrap(i + step);
        const next = rim[target];
        const line = this.make(rim[i], next, 0.61, 'frame');
        this.curve(line, rim[wrap(i - step)], rim[wrap(i + 2 * step)]);
        this.go(next, [line]);
        const peg = braces.get(target);
        if (peg) {
          const fixed = this.node(peg, true);
          this.go(fixed, [this.make(next, fixed, 0.63, 'anchor')]);
          this.go(next);
        }
      }
      this.go(hub);
      // Follow an existing radius out, shift along the frame, and tension
      // the new radius on the return. Work away from all three supports.
      const built = new Set(starter);
      while (built.size < count) {
        const frontier = [];
        for (const from of built) {
          for (const side of [-1, 1]) {
            const to = wrap(from + side);
            if (!built.has(to)) frontier.push([from, to]);
          }
        }
        const [from, to] = frontier[Math.floor(rng() * frontier.length)];
        this.go(rim[from]);
        this.go(rim[to]);
        this.go(hub, spoke(to).reverse());
        built.add(to);
      }

      // Outward, widely spaced dry scaffold. Its spans are taken down
      // individually as the inward adhesive spiral reaches each radius.
      let prev = hub;
      const scaffold = new Map();
      const rounds = rng() < 0.42 ? 1 : 2;
      const sequence = Array.from({ length: count }, (_, i) => rays[wrap(startRay + direction * i)]);
      for (let i = 0; i < count * rounds; i++) {
        const j = 1 + Math.floor((i * (turns - 1)) / (count * rounds));
        const knot = sequence[i % count][j];
        const line = this.make(prev, knot, 0.5, 'guide');
        this.go(knot, [line]);
        scaffold.set(knot, line);
        prev = knot;
      }
      const spiral = [];
      for (let j = turns; j > 0; j--) for (const ray of sequence) spiral.push(ray[j]);
      this.go(spiral[0]);
      for (let i = 1; i < spiral.length; i++) {
        const knot = spiral[i];
        const line = this.make(spiral[i - 1], knot, 0.49 + rng() * 0.17, 'capture');
        this.curve(line, spiral[i - 2], spiral[i + 1]);
        line.sag *= 1.8;
        this.go(knot, [line], scaffold.has(knot) ? [scaffold.get(knot)] : []);
      }
      this.go(hub);
    }

    // Build a hanging tangle between diverging supports. Every new run
    // starts and ends on existing silk, with intermediate attachment sites.
    sheet(width, height, w, h, detail) {
      const { hub, rng, scale } = this;
      const [x, y] = hub.rest;
      const anchors = [
        [x - width * 1.96, 0],
        [w, y - height * 1.01],
        [x - width * 0.65, h]
      ];
      const arms = [];
      for (const [ax, ay] of anchors) {
        const arm = [hub];
        const f = Math.min(0.79, (Math.hypot(width, height) * 0.83) / Math.hypot(ax - x, ay - y));
        for (const t of [0.24, 0.48, 0.73, 0.97, 1.18]) {
          const u = t * f;
          const p = mix(hub.rest, [ax, ay, 0], u);
          p[1] += scale * 15 * Math.sin(u * Math.PI);
          arm.push(this.node(p));
        }
        arm.push(this.node([ax, ay, 0], true));
        for (let i = 1; i < arm.length; i++) this.connect(arm[i - 1], arm[i], 0.77, 'anchor');
        arms.push(arm);
      }
      const [left, right, bottom] = rng() < 0.5 ? arms : [arms[1], arms[0], arms[2]];
      let from = left[4];
      this.go(from);
      const runs = [];
      const drape = (to, drop, depth, type) => {
        drop *= 0.67 + rng() * 0.59;
        const line = [from];
        for (let i = 1; i < 6; i++) {
          const t = (i + 0.34 * (rng() - 0.5)) / 6;
          const p = mix(from.rest, to.rest, t);
          p[1] += Math.sin(t * Math.PI) * height * drop;
          p[0] += Math.sin(t * Math.PI) * width * depth * 0.15;
          p[2] += Math.sin(t * Math.PI) * scale * depth * 35;
          line.push(this.node(p));
        }
        line.push(to);
        const links = line.slice(1).map((k, i) => {
          const silk = this.make(line[i], k, type === 'frame' ? 0.71 : 0.51 + rng() * 0.14, type);
          this.curve(silk, line[i - 1], line[i + 2]);
          return silk;
        });
        this.go(to, links);
        from = to;
        runs.push(line);
      };
      drape(right[4], 0.29, 0.56, 'frame');
      drape(bottom[2], 0.32, -0.89, 'frame');
      drape(runs[0][2], 0.19, -1.15, 'frame');
      const routes = [right[2], left[3], runs[0][4], bottom[3], runs[2][4], runs[1][2]];
      while (routes.length) {
        const [to] = routes.splice(Math.floor(rng() * routes.length), 1);
        drape(to, 0.17 + rng() * 0.31, rng() * 1.42 - 0.71, 'capture');
      }
      for (let i = 0; i < 12 + detail * 5; i++) {
        const run = runs[(i * 5 + 2) % 9];
        const index = 1 + Math.floor(rng() * 5);
        const to = run[index] === from ? run[(index % 5) + 1] : run[index];
        this.go(to, [this.make(from, to, 0.43 + rng() * 0.17, 'capture')]);
        from = to;
      }
    }

    // Hermite tangents across consecutive knots keep the strand smooth
    // as each junction moves. Keep short partial spans taut near the ends.
    curve(line, prior, after) {
      line.prior = prior;
      line.after = after;
      line.sag *= 0.19;
    }

    node(rest, pinned = false) {
      const node = { rest, p: rest.slice(), v: [0, 0, 0], force: [0, 0, 0], load: 0, pinned, links: [] };
      this.nodes.push(node);
      return node;
    }

    make(a, b, r, type) {
      return {
        a,
        b,
        r,
        type,
        inward:
          type === 'capture' && this.pattern === 'orb'
            ? unit(sub(this.hub.rest, mix(a.rest, b.rest, 0.5)))
            : null,
        length: Math.max(1, Math.hypot(...sub(a.rest, b.rest))),
        sag: type === 'capture' ? 0.063 + this.rng() * 0.073 : type === 'frame' ? 0.042 : 0.013,
        strain: 0,
        broken: false,
        tone: 0.66 + this.rng() * 0.32
      };
    }

    attach(thread) {
      this.threads.push(thread);
      thread.a.links.push(thread);
      thread.b.links.push(thread);
    }
    connect(a, b, r, type) {
      this.attach(this.make(a, b, r, type));
    }

    get next() {
      return this.cleaned ? null : this.steps[this.cursor];
    }

    tie() {
      const step = this.next;
      if (!step) return;
      for (const line of step.remove) line.broken = true;
      for (const link of step.links) this.attach(link);
      this.last = step.target;
      this.cursor++;
      this.last.v[1] += 20 * this.scale;
    }

    finish() {
      while (this.next) this.tie();
    }

    // Start with a weathered structure. Leave the inner spiral, cross ties
    // and fringe for live construction, with both ends on existing silk.
    prepare() {
      const remaining = this.pattern === 'orb' ? Math.floor(this.steps.length * 0.24)
        : this.pattern === 'sheet' ? 10 : Math.floor(this.steps.length * 0.35);
      while (this.cursor < this.steps.length - remaining) this.tie();
      for (const node of this.nodes) node.v[1] = 0;
    }

    knot(node) {
      const thread = node.links.find(l => !l.broken && l.type !== 'guide') || node.links.find(l => !l.broken);
      return thread && { web: this, thread, t: Number(thread.b === node) };
    }

    // A* between two material points. Keeping the edge parameters instead
    // of screen coordinates lets the path bend under the spider as it walks.
    route(start, end) {
      if (start.web !== this || end.web !== this || start.thread.broken || end.thread.broken) return null;
      if (start.thread === end.thread) return [end];
      const open = new Set(), best = new Map();
      const goal = this.point(end.thread, end.t);
      const visit = (node, cost, prev, thread) => {
        if (best.get(node)?.cost <= cost) return;
        best.set(node, { cost, prev, thread, score: cost + Math.hypot(...sub(goal, node.p)) });
        open.add(node);
      };
      visit(start.thread.a, start.thread.length * start.t, null, start.thread);
      visit(start.thread.b, start.thread.length * (1 - start.t), null, start.thread);
      while (open.size) {
        let node;
        for (const n of open) if (!node || best.get(n).score < best.get(node).score) node = n;
        open.delete(node);
        if (node === end.thread.a || node === end.thread.b) {
          const route = [end];
          while (node) {
            const { thread, prev } = best.get(node);
            route.push({ web: this, thread, t: Number(thread.b === node) });
            node = prev;
          }
          return route.reverse();
        }
        for (const line of node.links) {
          if (line.broken) continue;
          const next = node === line.a ? line.b : line.a;
          visit(next, best.get(node).cost + line.length, node, line);
        }
      }
      return null;
    }

    // A shallow catenary approximation shared by contact and rendering.
    point(thread, t) {
      const p = mix(thread.a.p, thread.b.p, t);
      const sag = 4 * t * (1 - t) * thread.length * thread.sag;
      if (thread.prior || thread.after) {
        const a = thread.a.p,
          b = thread.b.p;
        // Difference between cubic Hermite interpolation and the chord.
        const left = 0.5 * t * (1 - t) * (1 - t),
          right = 0.5 * t * t * (1 - t);
        for (let k = 0; k < 3; k++) {
          if (thread.prior) p[k] += left * (2 * a[k] - thread.prior.p[k] - b[k]);
          if (thread.after) p[k] += right * (2 * b[k] - thread.after.p[k] - a[k]);
        }
      }
      if (thread.inward) {
        const inward = thread.inward;
        p[0] += inward[0] * sag;
        p[1] += (inward[1] + 0.27) * sag;
      } else p[1] += sag;
      p[2] -= sag * 0.42;
      return p;
    }

    grip(pos, radius) {
      let nearest = null,
        best = radius * radius;
      for (const line of this.threads) {
        if (line.broken) continue;
        const a = line.a.p, b = line.b.p;
        const pad = radius + line.length * line.sag + 4;
        if (pos[0] < Math.min(a[0], b[0]) - pad || pos[0] > Math.max(a[0], b[0]) + pad ||
            pos[1] < Math.min(a[1], b[1]) - pad || pos[1] > Math.max(a[1], b[1]) + pad) continue;
        const axis = sub(b, a);
        const t = clamp(dot(sub(pos, a), axis) / Math.max(0.001, dot(axis, axis)), 0, 1);
        const p = this.point(line, t);
        const score = (pos[0] - p[0]) ** 2 + (pos[1] - p[1]) ** 2 + 0.12 * (pos[2] - p[2]) ** 2;
        if (score < best) {
          best = score;
          nearest = { web: this, thread: line, t };
        }
      }
      return nearest;
    }

    applyWeight({ thread, t }, force) {
      if (thread.broken) return;
      thread.a.load += force * (1 - t);
      thread.b.load += force * t;
    }

    pluck(p, strength) {
      const grip = this.grip(p, 90);
      if (!grip) return;
      const { a, b } = grip.thread;
      for (const node of [a, b]) {
        if (!node.pinned) {
          node.v[1] += strength;
          node.v[2] -= strength * 0.8;
        }
      }
    }

    snap(line) {
      if (line.broken) return;
      line.broken = true;
      this.torn++;
      this.cooldown = 6;
      const middle = this.point(line, 0.5);
      for (const root of [line.a, line.b]) {
        const axis = unit(sub(root.p, middle));
        if (!root.pinned) root.v = add(root.v, mul(axis, 52));
        this.scraps.push({ root, tip: middle.slice(), velocity: mul(axis, 120), life: 1.5, r: line.r });
      }
    }

    advance(dt, time, wind) {
      const substeps = Math.ceil(dt * 120);
      this.cooldown = Math.max(0, this.cooldown - dt);
      let weakest = null;
      for (let step = 0; step < substeps; step++) {
        const h = dt / substeps;
        for (const n of this.nodes) {
          for (let k = 0; k < 3; k++) n.force[k] = (n.rest[k] - n.p[k]) * 42 - n.v[k] * 8;
          n.force[0] += Math.sin(time * 1.67 + n.rest[1] * 0.011) * 13;
          n.force[1] += n.load * 65 + wind * 8;
          n.force[2] -= n.load * 47;
        }
        for (const line of this.threads) {
          if (line.broken) continue;
          const { a, b, length } = line;
          const dx = b.p[0] - a.p[0],
            dy = b.p[1] - a.p[1],
            dz = b.p[2] - a.p[2];
          const dist = Math.max(0.01, Math.sqrt(dx * dx + dy * dy + dz * dz));
          const stiffness = line.type === 'capture' ? 155 : 260;
          const tension = ((dist - length) * stiffness) / dist;
          a.force[0] += dx * tension;
          b.force[0] -= dx * tension;
          a.force[1] += dy * tension;
          b.force[1] -= dy * tension;
          a.force[2] += dz * tension;
          b.force[2] -= dz * tension;
          // Repeated loading fatigues the fine spiral before the frame.
          // Give very short spans some absolute slack under a footfall.
          const stretch = (dist - length) / Math.max(length, 24 * this.scale);
          line.strain = Math.max(0, line.strain + h * (Math.max(0, stretch - 0.145) * 3 - 0.038));
          if (
            line.type === 'capture' &&
            (line.strain > 1.02 || stretch > 0.76) &&
            (!weakest || line.strain > weakest.strain)
          )
            weakest = line;
        }
        for (const n of this.nodes) {
          if (n.pinned) continue;
          for (let k = 0; k < 3; k++) {
            n.v[k] += n.force[k] * h;
            n.p[k] += n.v[k] * h;
          }
        }
      }
      if (weakest && !this.cooldown && this.torn < Math.max(1, this.threads.length * 0.036))
        this.snap(weakest);
      for (const n of this.nodes) n.load = 0;
      for (const end of this.scraps) {
        end.life -= dt;
        end.velocity[1] += 180 * dt;
        const move = mul(sub(end.root.p, end.tip), 22 * dt);
        end.velocity = mul(add(end.velocity, move), Math.exp(-dt * 5));
        end.tip = add(end.tip, mul(end.velocity, dt));
      }
      this.scraps = this.scraps.filter((s) => s.life > 0);
    }

    draw(scene) {
      for (const line of this.threads) {
        if (line.broken) continue;
        const count = clamp(Math.ceil(line.length / 11), 2, 36);
        let prev = line.a.p;
        const old = line.type === 'fold' || line.type === 'lace';
        const alpha = (line.type === 'guide' ? 0.38 : line.type === 'anchor' ? 0.6 : old ? 0.72 : 0.77) * line.tone;
        // Stray fibres split from a cable and rejoin it at the next knot.
        const fuzzy = (old && line.tone > 0.71) || (line.type === 'anchor' && line.tone > 0.79);
        let stray = prev;
        for (let i = 1; i <= count; i++) {
          const p = this.point(line, i / count);
          const arc = Math.sin((i / count) * Math.PI);
          const r = line.r * 0.65 * (1 - 0.21 * arc);
          const glint = 0.84 + 0.32 * Math.sin(p[0] * 0.051 + p[1] * 0.025 + p[2] * 0.085);
          scene.tube(prev, p, r, r, this.color, 8, alpha * glint);
          if (fuzzy) {
            const q = [p[0] + arc * (line.tone - 0.85) * 23, p[1] + arc * (1 + line.tone * 2.9), p[2] - arc];
            scene.tube(stray, q, r * 0.5, r * 0.39, this.color, 8, alpha * 0.68);
            stray = q;
          }
          prev = p;
        }
        if ((old || line.type === 'capture') && line.tone > 0.9) {
          const t = (line.tone - 0.9) * 11 + 0.06;
          scene.ball(this.point(line, t), 0.4 + t * 0.64, this.color, 7, 0.64);
          if (old && t > 0.47) scene.ball(this.point(line, t - 0.16), 0.48, this.color, 7, 0.47);
        }
        // Wisps anchored to dusty corner knots, tapering into loose ends.
        if (old && line.tone > 0.84) {
          const reach = (line.tone - 0.83) * this.scale * 110;
          for (let k = 0; k < 3; k++) {
            const a = this.point(line, 0.1 + k * 0.065);
            const b = [a[0] + reach * Math.sin(line.length + k) * 0.36, a[1] + reach * 0.6, a[2]];
            const c = [b[0] + reach * 0.12, b[1] + reach * 0.55, b[2] + 1];
            scene.tube(a, b, 0.21, 0.13, this.color, 8, 0.5);
            scene.tube(b, c, 0.13, 0.03, this.color, 8, 0.31);
          }
        }
      }
      for (const { root, tip, r, life } of this.scraps)
        scene.tube(root.p, tip, r * 0.6, 0.12, this.color, 8, Math.min(0.8, life));
    }

    cleanArea(x, y, radius, w, h) {
      let touched = false;
      for (const line of this.threads) {
        if (line.broken) continue;
        const count = Math.max(1, Math.ceil((line.length / radius) * 2));
        for (let i = 0; i <= count; i++) {
          const [a, b] = project(this.point(line, i / count), w, h);
          if ((a - x) ** 2 + (b - y) ** 2 < radius ** 2) {
            line.broken = true;
            touched = true;
            break;
          }
        }
      }
      if (touched) {
        this.cleaned = true;
        this.scraps = [];
      }
    }
  }

  class WebRenderer {
    constructor(settings) {
      this.settings = settings;
      this.webs = [];
      this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.time = 0;
      this.revision = 0;
      // New layout per visit, repeatable topology on every resize.
      this.seed = settings._layoutSeed ?? Math.floor(Math.random() * 4294967296);
      this.detail = { low: 0, medium: 1, high: 2, extreme: 3 }[settings.webDensity] ?? 1;
      for (const c of String(settings._sceneSeed))
        this.seed = (Math.imul(this.seed, 31) + c.charCodeAt(0)) >>> 0;
    }

    onResize(w, h) {
      this.width = w;
      this.height = h;
      const settings = this.settings;
      const detail = this.detail;
      const rgb = parseInt(settings.webColor.slice(1), 16);
      const color = [(rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255];
      let seed = this.seed;
      const rng = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
      const mirror = rng() < 0.5;
      settings._firstWeb = this.seed % 10 < 4 ? 1 : 0;
      const patterns = ['orb', 'sheet', 'fan', 'canopy'].slice(0, Math.min(4, detail + 2));
      patterns.push('corner1', 'corner2');
      if (detail > 0) patterns.push('corner0', 'corner3');
      this.webs = patterns.map((pattern, i) => {
        const web = new SilkWeb(pattern, w, h, rng, detail, color);
        if (mirror) {
          for (const node of web.nodes) node.rest[0] = node.p[0] = w - node.rest[0];
          const flip = (line) => {
            if (line.inward) line.inward[0] *= -1;
          };
          web.threads.forEach(flip);
          for (const step of web.steps) step.links.forEach(flip);
        }
        const old = this.webs[i];
        web.active = old ? old.active : true;
        if (old) {
          while (web.next && web.cursor < old.cursor) web.tie();
          old.threads.forEach((line, j) => {
            if (line.broken) web.threads[j].broken = true;
          });
          web.cleaned = old.cleaned;
          web.torn = old.torn;
        } else if (this.reducedMotion || settings.spiderEnabled === false) web.finish();
        else web.prepare();
        return web;
      });
      settings._webRoutes = this.webs;
      this.revision++;
    }

    setColor(hex) {
      const rgb = parseInt(hex.slice(1), 16);
      const color = [(rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255];
      for (const web of this.webs) web.color = color;
      this.revision++;
    }

    update(delta, now, wind) {
      if (this.reducedMotion) return;
      this.time += delta;
      for (const web of this.webs) if (web.active) web.advance(delta, this.time, wind || 0);
    }

    buildGeometry(scene) {
      for (const web of this.webs) if (web.active) web.draw(scene);
    }

    cleanArea(x, y, radius) {
      this.revision++;
      for (const web of this.webs) if (web.active) web.cleanArea(x, y, radius, this.width, this.height);
    }

    cleanAll() {
      for (const web of this.webs) {
        web.active = false;
        web.cleaned = true;
      }
      this.revision++;
    }

    isAllCleaned() {
      return this.webs.every((web) => !web.active || web.threads.every((line) => line.broken));
    }
    destroy() {
      this.cleanAll();
    }
  }

  window.__spiderWebRenderer = WebRenderer;
})();
