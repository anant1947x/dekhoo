/* ============================================================
   Spider Web & Dust — Viewport Layout Analysis
   Finds low-conflict, edge-attached places for decorative silk without
   mutating or depending on a site's own DOM structure.
   ============================================================ */

class SceneLayoutAnalyzer {
  constructor() {
    this.width = 0;
    this.height = 0;
    this.blockers = [];
    this.tone = { isDark: false, luminance: 0.9 };
    this._lastRefresh = 0;
  }

  refresh(width = window.innerWidth, height = window.innerHeight, force = false) {
    this.width = Math.max(1, Math.round(width));
    this.height = Math.max(1, Math.round(height));
    const now = performance.now();
    if (!force && now - this._lastRefresh < 240) return this;
    this._lastRefresh = now;
    this.blockers = this._collectBlockers();
    this.tone = this._readPageTone();
    return this;
  }

  _collectBlockers() {
    const selectors = [
      'a[href]', 'button', 'input', 'textarea', 'select', '[contenteditable="true"]',
      '[role="button"]', '[role="link"]', '[role="dialog"]', '[role="menu"]',
      'header', 'nav', 'aside', 'footer', '[role="banner"]', '[role="navigation"]',
      '[role="main"]', '[role="complementary"]', '[aria-modal="true"]'
    ].join(',');
    const nodes = document.querySelectorAll(selectors);
    const blockers = [];
    const maxNodes = 520;

    for (let index = 0; index < nodes.length && blockers.length < maxNodes; index++) {
      const element = nodes[index];
      if (!this._isVisible(element) || element.closest('#spiderweb-dust-overlay, #spiderweb-clean-btn, #spiderweb-auto-btn')) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 8 || rect.right < 0 || rect.bottom < 0 ||
          rect.left > this.width || rect.top > this.height) continue;

      const interactive = element.matches('a[href], button, input, textarea, select, [contenteditable="true"], [role="button"], [role="link"]');
      const modal = element.matches('[role="dialog"], [aria-modal="true"]');
      blockers.push({
        left: Math.max(0, rect.left),
        top: Math.max(0, rect.top),
        right: Math.min(this.width, rect.right),
        bottom: Math.min(this.height, rect.bottom),
        weight: modal ? 2.8 : interactive ? 2.05 : 0.68
      });
    }
    return blockers;
  }

  _isVisible(element) {
    const style = window.getComputedStyle(element);
    return style.display !== 'none' && style.visibility !== 'hidden' &&
      Number.parseFloat(style.opacity || '1') > 0.04;
  }

  _readPageTone() {
    const samples = [document.documentElement, document.body].filter(Boolean);
    const additional = document.elementsFromPoint(
      Math.max(1, this.width * 0.5), Math.max(1, this.height * 0.5)
    ).slice(0, 6);
    samples.push(...additional);

    let total = 0;
    let count = 0;
    for (const element of samples) {
      const color = this._parseColor(window.getComputedStyle(element).backgroundColor);
      if (!color || color.a < 0.2) continue;
      total += (0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b) / 255;
      count++;
    }
    const luminance = count ? total / count : 0.9;
    return { luminance, isDark: luminance < 0.46 };
  }

  _parseColor(value) {
    const match = /^rgba?\(([^)]+)\)/i.exec(value || '');
    if (!match) return null;
    const channels = match[1].split(',').map(part => Number.parseFloat(part.trim()));
    if (channels.length < 3 || channels.slice(0, 3).some(value => !Number.isFinite(value))) return null;
    return { r: channels[0], g: channels[1], b: channels[2], a: Number.isFinite(channels[3]) ? channels[3] : 1 };
  }

  scoreRect(left, top, width, height, edgeBias = 0) {
    const right = left + width;
    const bottom = top + height;
    const area = Math.max(1, width * height);
    let score = edgeBias;
    for (const blocker of this.blockers) {
      const overlapWidth = Math.max(0, Math.min(right, blocker.right) - Math.max(left, blocker.left));
      const overlapHeight = Math.max(0, Math.min(bottom, blocker.bottom) - Math.max(top, blocker.top));
      if (!overlapWidth || !overlapHeight) continue;
      score += (overlapWidth * overlapHeight / area) * blocker.weight;
    }
    return score;
  }

  getSilkPaths() {
    const w = this.width;
    const h = this.height;
    const shortest = Math.min(w, h);
    // Each bridge has two edge attachments. Keep the control point between
    // them so a spider can follow the curve without a cusp or a U-turn.
    const paths = [];
    const point = (x, y) => ({ x: w * x, y: h * y });
    for (const [zone, sx, sy, reach, drop] of [
      ['top-left', 1, 1, 0.37, 0.43], ['bottom-right', -1, -1, 0.36, 0.43],
      ['top-right', -1, 1, 0.33, 0.37], ['bottom-left', 1, -1, 0.31, 0.46]
    ]) {
      const corner = point(sx < 0 ? 1 : 0, sy < 0 ? 1 : 0);
      const anchor = (x, y) => ({ x: corner.x + sx * x * w, y: corner.y + sy * y * h });
      paths.push({
        zone, start: anchor(0, drop), end: anchor(reach, 0),
        control: anchor(reach * 0.36, drop * (sy > 0 ? 0.53 : 0.39)),
        anchor: corner
      });
    }
    // Prefer quieter corners on sparse settings. The routes themselves
    // keep their zone IDs across resizes.
    const score = path => this.scoreRect(
      path.control.x - shortest * 0.085, path.control.y - shortest * 0.085,
      shortest * 0.17, shortest * 0.17
    );
    paths.sort((a,b) => score(a)-score(b));
    paths.push(
      { zone: 'top', start: point(0.1, 0), control: point(0.51, 0.34), end: point(0.87, 0), anchor: point(0.49, 0) },
      { zone: 'left', start: point(0, 0.14), control: { x: shortest * 0.28, y: h * 0.62 }, end: point(0, 0.86), anchor: point(0, 0.54) },
      { zone: 'right', start: point(1, 0.21), control: { x: w - shortest * 0.33, y: h * 0.47 }, end: point(1, 0.82), anchor: point(1, 0.43) },
      { zone: 'bottom', start: point(0.16, 1), control: point(0.62, 0.72), end: point(0.91, 1), anchor: point(0.62, 1) }
    );
    return paths;
  }
}

window.__spiderSceneLayout = SceneLayoutAnalyzer;
