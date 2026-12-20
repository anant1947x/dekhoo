/* ============================================================
   Spider Web & Dust — Dust / Grain / Vignette Renderer
   Static atmosphere is cached offscreen; only individual motes
   animate, keeping the full-page scene light on CPU/GPU.
   ============================================================ */

class DustSystem {
  constructor(settings) {
    this.settings = settings;
    this.particles = [];
    this.settledParticles = [];
    this.width = 0;
    this.height = 0;
    this.time = 0;
    this.filmOpacity = 0;
    this.baseFilmOpacity = 0;
    this.staticCanvas = null;
    this.motionAccumulator = 0;
    this.reducedMotion = window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Dust placement is a global extension scene, just like the cobwebs.
    // It must not reshuffle merely because the user opens another website.
    this._seed = this._hashString([
      'spw-global-dust-layout-v3',
      settings.webDensity || 'medium',
      settings.dustIntensity || 'medium'
    ].join('::'));
  }

  _hashString(value) {
    let hash = 0;
    for (let index = 0; index < value.length; index++) {
      hash = ((hash << 5) - hash) + value.charCodeAt(index);
      hash |= 0;
    }
    return Math.abs(hash) || 7;
  }

  _mulberry32(seed) {
    return function () {
      let value = seed += 0x6D2B79F5;
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
  }

  onResize(width, height) {
    const ratio = this.baseFilmOpacity ? this.filmOpacity / this.baseFilmOpacity : 1;
    const previous = this.staticCanvas;
    const sameFilm = this.lastIntensity === this.settings.dustIntensity &&
      this.lastColor === this.settings.particleColor && this.lastTheme === this.settings.theme &&
      this.lastAge === this.settings._ageIntensity;
    this.width = width;
    this.height = height;
    this.generateParticles();
    this.filmOpacity *= ratio;
    if (ratio < 1 && previous && sameFilm) {
      // Preserve the brush marks on resize and keep the wipe coordinates
      // in the new viewport's CSS pixels.
      previous.getContext('2d').setTransform(previous.width / width, 0, 0, previous.height / height, 0, 0);
    } else this._buildStaticAtmosphere();
    this.lastIntensity = this.settings.dustIntensity;
    this.lastColor = this.settings.particleColor;
    this.lastTheme = this.settings.theme;
    this.lastAge = this.settings._ageIntensity;
  }

  generateParticles() {
    this.particles = [];
    this.settledParticles = [];

    const floatingCounts = { low: 14, medium: 45, high: 102 };
    const settledCounts = { low: 12, medium: 39, high: 80 };
    const age = Math.max(0, Math.min(1, Number(this.settings._ageIntensity) || 0));
    const countBoost = Math.round(age * 6);
    const floatingCount = (floatingCounts[this.settings.dustIntensity] || floatingCounts.medium) + countBoost;
    const settledCount = (settledCounts[this.settings.dustIntensity] || settledCounts.medium) + Math.round(countBoost * 0.55);
    const rng = this._mulberry32(this._seed + this.width * 17 + this.height);

    for (let index = 0; index < floatingCount; index++) {
      this.particles.push(this._createFloatingParticle(rng));
    }
    for (let index = 0; index < settledCount; index++) {
      this.settledParticles.push(this._createSettledParticle(rng));
    }

    const filmLevels = { low: 0.29, medium: 0.62, high: 0.94 };
    this.baseFilmOpacity = Math.min(1, (filmLevels[this.settings.dustIntensity] || 0.58) + age * 0.1);
    this.filmOpacity = this.baseFilmOpacity;
  }

  _createFloatingParticle(rng) {
    return {
      x: rng() * this.width,
      y: rng() * this.height,
      size: 0.55 + rng() * 1.8,
      opacity: 0.11 + rng() * 0.2,
      depth: 12 + rng() * 114,
      vx: (rng() - 0.5) * 0.55,
      vy: (rng() - 0.27) * 0.29,
      wobblePhase: rng() * Math.PI * 2,
      wobbleRate: 0.5 + rng() * 0.8,
      color: this._getColor(rng),
      alive: true,
      fade: 1
    };
  }

  _createSettledParticle(rng) {
    const edge = rng();
    const depth = 34 + rng() * 100;
    let x;
    let y;

    if (edge < 0.42) {
      x = rng() * this.width;
      y = this.height - rng() * depth;
    } else if (edge < 0.64) {
      x = rng() < 0.5 ? rng() * depth : this.width - rng() * depth;
      y = rng() < 0.5 ? rng() * depth : this.height - rng() * depth;
    } else if (edge < 0.84) {
      x = rng() < 0.5 ? rng() * depth : this.width - rng() * depth;
      y = rng() * this.height;
    } else {
      x = rng() * this.width;
      y = rng() * depth;
    }

    return {
      x,
      y,
      size: 0.7 + rng() * 2.1,
      opacity: 0.12 + rng() * 0.22,
      color: this._getColor(rng),
      alive: true,
      fade: 1
    };
  }

  _getColor(rng = Math.random) {
    const colors = this.settings._adaptiveColors || {};
    if (colors.customDust) return this.settings.particleColor;
    const value = rng();
    if (colors.isDark) {
      return value < 0.3 ? (colors.dustDark || '#827363')
        : value < 0.72 ? (this.settings.particleColor || '#c5b7a4')
          : (colors.dustLight || '#eee2d1');
    }
    return value < 0.32 ? (colors.dustDark || '#4b3d31')
      : value < 0.75 ? (this.settings.particleColor || '#716252')
        : (colors.dustLight || '#a9957e');
  }

  _buildStaticAtmosphere() {
    if (!this.width || !this.height) return;

    // Cache grime on the page surface separately from the airborne geometry.
    const maxEdge = 1600;
    const scale = Math.min(1, maxEdge / Math.max(this.width, this.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(this.width * scale));
    canvas.height = Math.max(1, Math.round(this.height * scale));
    const ctx = canvas.getContext('2d', { alpha: true });
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    const rng = this._mulberry32(this._seed + 999);
    const dark = this.settings._adaptiveColors?.isDark;
    const intensity = this.baseFilmOpacity;
    const w = canvas.width;
    const h = canvas.height;
    // Multiscale noise breaks up the perimeter into patches of fine powder,
    // soot and streaks. Only the cached bitmap is used during animation.
    const noise = document.createElement('canvas');
    const source = noise.getContext('2d');
    ctx.resetTransform();
    for (const [grain, weight] of [[85, 0.5], [27, 0.38], [8, 0.3], [2, 0.24]]) {
      noise.width = Math.ceil(w / grain) + 1;
      noise.height = Math.ceil(h / grain) + 1;
      const layer = source.createImageData(noise.width, noise.height);
      for (let i = 0; i < layer.data.length; i += 4) {
        layer.data[i] = 255 * rng();
        layer.data[i + 3] = 255;
      }
      source.putImageData(layer, 0, 0);
      ctx.globalAlpha = weight;
      ctx.drawImage(noise, 0, 0, w, h);
    }
    const film = ctx.getImageData(0, 0, w, h);
    const data = film.data;
    const depth = Math.min(w, h) * 0.105;
    const edge = d => Math.exp(-d / depth);
    const sides = Array.from({ length: w }, (_, x) => edge(Math.min(x, w - x)));
    const streak = sides.map(() => rng() ** 9);
    for (let y = 0; y < h; y++) {
      const floor = edge(h - y);
      const ceiling = edge(y);
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const patch = data[i] / 255;
        const grit = rng();
        const rim = sides[x] + floor * 1.18 + ceiling * 0.89;
        const dirt = Math.max(0, 1.8 * patch + 0.5 * grit - 0.56);
        // Uneven seepage leaves a darker mineral line at the dried edge.
        const wetEdge = (0.52 + patch * 1.42 + 0.27 * Math.sin(x / 47) +
          0.24 * Math.cos(x / 24) + 0.095 * grit) * depth;
        const water = Math.max(0, 1 - y / wetEdge) * 0.25 +
          Math.exp(-Math.abs(y - wetEdge) / (depth * 0.044)) * patch * 0.29;
        const stain = rim * dirt + ceiling * streak[x] * 0.28 + water;
        const powder = Math.min(1, Math.max(0, (patch - 0.34) * 3.1));
        data[i] = dark ? 17 + 150 * powder : 104 - 58 * patch;
        data[i + 1] = dark ? 14 + 131 * powder : 84 - 53 * patch;
        data[i + 2] = dark ? 12 + 103 * powder : 57 - 33 * patch;
        const opacity = dark ? 8 + stain * 53 : 13 + 12 * patch + stain * 78;
        data[i + 3] = Math.min(206, intensity * opacity);
      }
    }
    ctx.putImageData(film, 0, 0);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    this._weatherEdges(ctx, rng, intensity, dark);
    const grainCount = Math.min(35000, this.width * this.height * 0.011) * intensity;
    for (let i = 0; i < grainCount; i++) {
      const horizontal = rng() < 0.64;
      const along = rng();
      const inset = rng() ** 3.5 * 0.31;
      const across = rng() < 0.55 ? 1 - inset : inset;
      const x = (horizontal ? along : across) * this.width;
      const y = (horizontal ? across : along) * this.height;
      const size = 0.5 + rng() ** 7 * 2.2;
      ctx.fillStyle = this._getColor(rng);
      ctx.globalAlpha = (0.06 + rng() * 0.49) * (1 - inset * 2);
      if (size < 1) ctx.fillRect(x, y, size, size);
      else {
        ctx.beginPath();
        ctx.ellipse(x, y, size * 0.7, size * (0.18 + rng() * 0.42), rng() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Lint collects along the sill and where the page meets the frame.
    for (let i = 0; i < (this.width + this.height) * intensity * 0.49; i++) {
      const x = rng() * this.width;
      const y = (rng() ** 3 * 0.094) * this.height;
      const base = rng() < 0.68 ? this.height - y : y;
      const span = 1 + rng() ** 2 * 13;
      ctx.strokeStyle = this._getColor(rng);
      ctx.globalAlpha = 0.08 + rng() * 0.27;
      ctx.lineWidth = 0.36 + rng() * 0.65;
      ctx.beginPath();
      ctx.moveTo(x, base);
      ctx.quadraticCurveTo(x + span * 0.4, base - rng() * 3, x + span, base + (rng() - 0.5) * 6);
      ctx.stroke();
    }
    ctx.globalAlpha = Math.min(1, 0.15 + intensity);
    // Cool the edges of the scene without changing the host page's theme.
    ctx.save();
    ctx.scale(this.width, this.height);
    const shade = ctx.createRadialGradient(.5,.48,.09,.5,.48,.7);
    shade.addColorStop(0, dark ? 'rgba(4,8,13,.1)' : 'rgba(6,12,17,.14)');
    shade.addColorStop(.52,dark ? 'rgba(3,7,11,.24)' : 'rgba(7,13,18,.33)');
    shade.addColorStop(.83,dark ? 'rgba(1,4,8,.43)' : 'rgba(6,11,16,.56)');
    shade.addColorStop(1,'rgba(1,4,7,.74)');
    ctx.fillStyle = shade;
    ctx.fillRect(0,0,1,1);
    ctx.restore();
    ctx.globalAlpha = 1;
    this.staticCanvas = canvas;
  }

  _weatherEdges(ctx, rng, intensity, dark) {
    ctx.save();
    const colors = dark ? ['#938675', '#080604'] : ['#fff9eb', '#493421'];
    const length = Math.min(160, Math.min(this.width, this.height) * 0.2);
    // Fine branching cracks in the surface with a worn highlight on one lip.
    const crack = (x, y, angle, span, level) => {
      const path = new Path2D();
      path.moveTo(x, y);
      const count = 8 + Math.floor(rng() * 8);
      for (let j = 1; j <= count; j++) {
        const dir = angle + (rng() - 0.5) * 1.5;
        x += Math.cos(dir) * span / count;
        y += Math.sin(dir) * span / count;
        path.lineTo(x, y);
        if (level && rng() < 0.17) {
          crack(x, y, angle + (rng() < 0.5 ? 1 : -1) * 0.72, span * 0.32, level - 1);
        }
      }
      ctx.lineWidth = 0.42 + 0.27 * level;
      ctx.globalAlpha = intensity * (0.22 + level * 0.1);
      ctx.strokeStyle = colors[1];
      ctx.stroke(path);
      ctx.save();
      ctx.translate(0.8, 0.65);
      ctx.strokeStyle = colors[0];
      ctx.stroke(path);
      ctx.restore();
    };
    for (let i = 0; i < 8; i++) {
      const dir = i * Math.PI / 2;
      const x = i % 2 ? rng() * this.width : (i % 4 ? this.width : 0);
      const y = i % 2 ? (i % 4 === 1 ? 0 : this.height) : rng() * this.height;
      crack(x, y, dir + rng() - 0.5, length * (0.5 + rng()), 2);
    }
    ctx.restore();
  }

  update(delta) {
    this.time += delta;
    if (this.reducedMotion || this.filmOpacity <= 0) return;

    this.motionAccumulator += delta;
    if (this.motionAccumulator < 1 / 30) return;
    const step = Math.min(0.1, this.motionAccumulator);
    this.motionAccumulator = 0;

    for (const particle of this.particles) {
      if (!particle.alive) continue;
      const wobble = Math.sin(this.time * particle.wobbleRate + particle.wobblePhase) * 0.16;
      particle.x += (particle.vx + wobble) * step * 60;
      particle.y += particle.vy * step * 60;
      if (particle.x < -10) particle.x = this.width + 10;
      if (particle.x > this.width + 10) particle.x = -10;
      if (particle.y < -10) particle.y = this.height + 10;
      if (particle.y > this.height + 10) particle.y = -10;
    }
  }

  render(ctx, width, height) {
    if (this.filmOpacity <= 0) return;

    const atmosphereAlpha = this.baseFilmOpacity
      ? Math.max(0, Math.min(1, this.filmOpacity / this.baseFilmOpacity))
      : 0;
    if (this.staticCanvas) {
      ctx.save();
      ctx.globalAlpha = atmosphereAlpha;
      ctx.drawImage(this.staticCanvas, 0, 0, width, height);
      ctx.restore();
    }

    if (!this.flatDust) return;
    for (const particle of this.settledParticles) {
      if (particle.alive && particle.fade > 0) this._drawParticle(ctx, particle, atmosphereAlpha);
    }
    for (const particle of this.particles) {
      if (particle.alive && particle.fade > 0) this._drawParticle(ctx, particle, atmosphereAlpha);
    }
  }

  buildGeometry(scene) {
    if (!this.filmOpacity) return;
    const alpha = this.filmOpacity / this.baseFilmOpacity;
    const draw = p => {
      if (!p.alive) return;
      if (!p.rgb) {
        const {r,g,b} = this.hexToRgb(p.color);
        p.rgb = [r/255,g/255,b/255];
      }
      const z = p.depth ? p.depth + Math.sin(this.time * p.wobbleRate + p.wobblePhase) * 8 : 0;
      scene.ball([p.x,p.y,z],p.size*.56,p.rgb,9,alpha*p.opacity*p.fade);
    };
    this.particles.forEach(draw);
    this.settledParticles.forEach(draw);
  }

  _drawParticle(ctx, particle, atmosphereAlpha) {
    const rgb = this.hexToRgb(particle.color);
    ctx.fillStyle = 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',' +
      (particle.opacity * particle.fade * atmosphereAlpha).toFixed(3) + ')';
    ctx.fillRect(particle.x, particle.y, particle.size, particle.size);
  }

  cleanArea(x, y, radius) {
    const radiusSquared = radius * radius;
    const clean = particle => {
      if (!particle.alive) return;
      const [px,py] = particle.depth && !this.flatDust
        ? window.__spiderVectors.project([particle.x,particle.y,particle.depth],this.width,this.height)
        : [particle.x,particle.y];
      const dx = px - x;
      const dy = py - y;
      if (dx * dx + dy * dy > radiusSquared) return;
      particle.fade = Math.max(0, particle.fade - 0.42);
      if (particle.fade <= 0.03) particle.alive = false;
    };

    this.particles.forEach(clean);
    this.settledParticles.forEach(clean);
    if (this.staticCanvas) {
      const ctx = this.staticCanvas.getContext('2d');
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      const wipe = ctx.createRadialGradient(x, y, radius * 0.55, x, y, radius);
      wipe.addColorStop(0, 'rgba(0,0,0,0.96)');
      wipe.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = wipe;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      ctx.restore();
    }
    const areaFraction = Math.min(0.05, (Math.PI * radiusSquared) / Math.max(1, this.width * this.height));
    this.filmOpacity = Math.max(0, this.filmOpacity - Math.max(0.001, areaFraction * 0.26));
  }

  cleanAll() {
    for (const particle of this.particles) {
      particle.alive = false;
      particle.fade = 0;
    }
    for (const particle of this.settledParticles) {
      particle.alive = false;
      particle.fade = 0;
    }
    this.filmOpacity = 0;
  }

  isAllCleaned() {
    return this.filmOpacity <= 0.01;
  }

  hexToRgb(hex) {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '');
    return result
      ? { r: parseInt(result[1], 16), g: parseInt(result[2], 16), b: parseInt(result[3], 16) }
      : { r: 132, g: 114, b: 94 };
  }
}

window.__spiderDustSystem = DustSystem;
