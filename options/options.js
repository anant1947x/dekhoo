/* ============================================================
   Spider Web & Dust — Options Page Logic
   Full settings management, site table, live preview, import/export.
   ============================================================ */

document.addEventListener('DOMContentLoaded', async () => {

  let currentSettings = null;
  let allSites = [];
  let preview = null;
  let previewAnimId = null;

  // ── Navigation ──────────────────────────────────────────

  const navItems = document.querySelectorAll('.nav-item');
  const sections = document.querySelectorAll('.settings-section');

  navItems.forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      const sectionId = item.dataset.section;

      navItems.forEach(n => n.classList.remove('active'));
      sections.forEach(s => s.classList.remove('active'));

      item.classList.add('active');
      document.getElementById(sectionId).classList.add('active');

      if (sectionId === 'visual') updatePreview();
      else stopPreview();
      if (sectionId === 'sites') loadSites();
    });
  });

  // ── Load Settings ───────────────────────────────────────

  const response = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' });
  currentSettings = response.settings;
  for (const control of document.querySelectorAll('.setting-row input')) {
    const title = control.closest('.setting-row').querySelector('h3')?.textContent;
    if (title && !control.hasAttribute('aria-label')) control.setAttribute('aria-label', title);
  }
  applySettings(currentSettings);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.settings?.newValue) {
      currentSettings = changes.settings.newValue;
      applySettings(currentSettings);
      updatePreview();
    }
    if (document.querySelector('#sites.active') && (changes.settings || changes.visitHistory)) loadSites();
  });

  // Load sites
  loadSites();

  // ── Apply Settings to UI ────────────────────────────────

  function applySettings(s) {
    // General
    document.getElementById('opt-global-enabled').checked = s.globalEnabled;

    const daysSlider = document.getElementById('opt-inactivity-days');
    const daysNum = document.getElementById('opt-inactivity-days-num');
    daysSlider.value = s.inactivityDays;
    daysNum.value = s.inactivityDays;
    updateSliderFill(daysSlider);

    const speedSlider = document.getElementById('opt-animation-speed');
    speedSlider.value = s.animationSpeed;
    document.getElementById('opt-speed-value').textContent = `${s.animationSpeed.toFixed(1)}×`;
    updateSliderFill(speedSlider);

    // Visual
    setOptionGroup('opt-web-density', s.webDensity);
    setOptionGroup('opt-dust-intensity', s.dustIntensity);
    setOptionGroup('opt-theme', s.theme);
    document.getElementById('opt-spider-enabled').checked = s.spiderEnabled !== false;
    const spiderCountSlider = document.getElementById('opt-spider-count');
    const spiderCount = Number(s.spiderCount) || 0;
    spiderCountSlider.value = spiderCount;
    document.getElementById('opt-spider-count-value').textContent = spiderCount === 0 ? 'Auto' : String(spiderCount);
    updateSliderFill(spiderCountSlider);
    setSpiderCountEnabled(s.spiderEnabled !== false);

    document.getElementById('opt-web-color').value = s.webColor;
    document.getElementById('web-color-label').textContent = s.webColor;
    document.getElementById('opt-dust-color').value = s.particleColor;
    document.getElementById('dust-color-label').textContent = s.particleColor;

    // Cleaning
    setOptionGroup('opt-cleaning-mode', s.cleaningMode);

    const dusterCards = document.querySelectorAll('#opt-duster-style .duster-card');
    dusterCards.forEach(card => {
      card.classList.toggle('active', card.dataset.value === s.dusterStyle);
      card.setAttribute('aria-pressed', String(card.dataset.value === s.dusterStyle));
    });

    document.getElementById('opt-sound-enabled').checked = s.soundEnabled;
    const volSlider = document.getElementById('opt-sound-volume');
    volSlider.value = s.soundVolume;
    updateSliderFill(volSlider);

    // Update volume row visibility
    volSlider.disabled = !s.soundEnabled;
    document.getElementById('volume-row').style.opacity = s.soundEnabled ? '1' : '0.4';
  }

  function setOptionGroup(groupId, value) {
    const btns = document.querySelectorAll(`#${groupId} .option-btn`);
    btns.forEach(btn => {
      btn.classList.toggle('active', btn.dataset.value === value);
      btn.setAttribute('aria-pressed', String(btn.dataset.value === value));
    });
  }

  // ── Event Listeners ─────────────────────────────────────

  // Global toggle
  document.getElementById('opt-global-enabled').addEventListener('change', (e) => {
    save({ globalEnabled: e.target.checked });
  });

  // Days slider + number input (sync)
  const daysSlider = document.getElementById('opt-inactivity-days');
  const daysNum = document.getElementById('opt-inactivity-days-num');

  daysSlider.addEventListener('input', () => {
    daysNum.value = daysSlider.value;
    updateSliderFill(daysSlider);
  });
  daysSlider.addEventListener('change', () => {
    save({ inactivityDays: parseInt(daysSlider.value) });
  });
  daysNum.addEventListener('change', () => {
    const parsed = Number.parseInt(daysNum.value, 10);
    const val = Math.max(0, Math.min(90, Number.isFinite(parsed) ? parsed : 7));
    daysNum.value = val;
    daysSlider.value = val;
    updateSliderFill(daysSlider);
    save({ inactivityDays: val });
  });

  // Speed slider
  const speedSlider = document.getElementById('opt-animation-speed');
  speedSlider.addEventListener('input', () => {
    document.getElementById('opt-speed-value').textContent = `${parseFloat(speedSlider.value).toFixed(1)}×`;
    updateSliderFill(speedSlider);
  });
  speedSlider.addEventListener('change', () => {
    save({ animationSpeed: parseFloat(speedSlider.value) });
  });

  // Option groups
  setupOptionGroup('opt-web-density', 'webDensity');
  setupOptionGroup('opt-dust-intensity', 'dustIntensity');
  setupOptionGroup('opt-theme', 'theme');
  setupOptionGroup('opt-cleaning-mode', 'cleaningMode');

  document.getElementById('opt-spider-enabled').addEventListener('change', (e) => {
    setSpiderCountEnabled(e.target.checked);
    save({ spiderEnabled: e.target.checked });
  });

  const spiderCountSlider = document.getElementById('opt-spider-count');
  spiderCountSlider.addEventListener('input', () => {
    const count = Number(spiderCountSlider.value) || 0;
    document.getElementById('opt-spider-count-value').textContent = count === 0 ? 'Auto' : String(count);
    updateSliderFill(spiderCountSlider);
  });
  spiderCountSlider.addEventListener('change', () => {
    // Saving only after a completed adjustment prevents needless scene
    // rebuilds while the handle is being dragged.
    save({ spiderCount: parseInt(spiderCountSlider.value, 10) || 0 });
  });

  function setSpiderCountEnabled(enabled) {
    const slider = document.getElementById('opt-spider-count');
    const row = document.getElementById('spider-count-row');
    slider.disabled = !enabled;
    row.style.opacity = enabled ? '1' : '0.42';
    row.setAttribute('aria-disabled', String(!enabled));
  }

  function setupOptionGroup(groupId, settingKey) {
    const btns = document.querySelectorAll(`#${groupId} .option-btn`);
    btns.forEach(btn => {
      btn.addEventListener('click', () => {
        btns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        save({ [settingKey]: btn.dataset.value });
      });
    });
  }

  // Duster style cards
  const dusterCards = document.querySelectorAll('#opt-duster-style .duster-card');
  dusterCards.forEach(card => {
    card.setAttribute('role', 'button');
    card.tabIndex = 0;
    card.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        card.click();
      }
    });
    card.addEventListener('click', () => {
      dusterCards.forEach(c => c.classList.remove('active'));
      card.classList.add('active');
      save({ dusterStyle: card.dataset.value });
    });
  });

  // Color pickers
  document.getElementById('opt-web-color').addEventListener('input', (e) => {
    document.getElementById('web-color-label').textContent = e.target.value;
  });
  document.getElementById('opt-web-color').addEventListener('change', e => save({ webColor: e.target.value }));

  document.getElementById('opt-dust-color').addEventListener('input', (e) => {
    document.getElementById('dust-color-label').textContent = e.target.value;
  });
  document.getElementById('opt-dust-color').addEventListener('change', e => save({ particleColor: e.target.value }));

  // Sound
  document.getElementById('opt-sound-enabled').addEventListener('change', (e) => {
    save({ soundEnabled: e.target.checked });
    document.getElementById('volume-row').style.opacity = e.target.checked ? '1' : '0.4';
  });

  const volSlider = document.getElementById('opt-sound-volume');
  volSlider.addEventListener('input', () => updateSliderFill(volSlider));
  volSlider.addEventListener('change', () => {
    save({ soundVolume: parseFloat(volSlider.value) });
  });

  // ── Sites Management ───────────────────────────────────

  async function loadSites() {
    const response = await chrome.runtime.sendMessage({ type: 'GET_ALL_SITES' });
    allSites = response.sites || [];
    const query = document.getElementById('site-search').value.toLowerCase();
    renderSitesTable(allSites.filter(s => s.hostname.includes(query)));
  }

  function renderSitesTable(sites) {
    const tbody = document.getElementById('sites-tbody');

    if (sites.length === 0) {
      tbody.innerHTML = `<tr class="loading-row"><td colspan="5">No sites tracked yet. Browse some websites!</td></tr>`;
      return;
    }

    tbody.innerHTML = sites.map(site => `
      <tr data-hostname="${site.hostname}">
        <td><span class="site-domain">${site.hostname}</span></td>
        <td>${site.lastVisitDate}</td>
        <td>${site.daysSince} days</td>
        <td><span class="stale-badge ${site.isStale ? 'stale' : 'fresh'}">${site.isStale ? '🕸️ Dusty' : '✅ Fresh'}</span></td>
        <td>
          <label class="toggle-switch" style="width:36px;height:20px;">
            <input type="checkbox" class="site-toggle" data-hostname="${site.hostname}" aria-label="Enable on ${site.hostname}" ${site.enabled ? 'checked' : ''}>
            <span class="toggle-slider" style="border-radius:20px;"></span>
          </label>
        </td>
      </tr>
    `).join('');

    // Wire up toggles
    tbody.querySelectorAll('.site-toggle').forEach(toggle => {
      toggle.addEventListener('change', async (e) => {
        const hostname = e.target.dataset.hostname;
        const enabledSites = { ...currentSettings.enabledSites };
        enabledSites[hostname] = e.target.checked;
        await save({ enabledSites });
      });
    });
  }

  // Site search
  document.getElementById('site-search').addEventListener('input', (e) => {
    const query = e.target.value.toLowerCase();
    const filtered = allSites.filter(s => s.hostname.includes(query));
    renderSitesTable(filtered);
  });

  // Bulk actions
  document.getElementById('bulk-enable').addEventListener('click', async () => {
    const enabledSites = {};
    allSites.forEach(s => enabledSites[s.hostname] = true);
    await save({ enabledSites });
    loadSites();
    showToast('All sites enabled');
  });

  document.getElementById('bulk-disable').addEventListener('click', async () => {
    const enabledSites = {};
    allSites.forEach(s => enabledSites[s.hostname] = false);
    await save({ enabledSites });
    loadSites();
    showToast('All sites disabled');
  });

  // ── Import / Export ─────────────────────────────────────

  document.getElementById('export-btn').addEventListener('click', async () => {
    const data = JSON.stringify(currentSettings, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'spiderweb-dust-settings.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Settings exported!');
  });

  document.getElementById('import-input').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    try {
      const text = await file.text();
      const imported = JSON.parse(text);

      // Validate basic shape
      if (!imported || typeof imported !== 'object' ||
          !Number.isFinite(Number(imported.inactivityDays))) {
        throw new Error('Invalid settings file');
      }

      const response = await chrome.runtime.sendMessage({
        type: 'UPDATE_SETTINGS',
        payload: imported
      });

      if (!response?.settings) throw new Error('Could not save settings');
      currentSettings = response.settings;
      applySettings(currentSettings);
      showToast('Settings imported successfully!');
    } catch (err) {
      showToast('Failed to import: ' + err.message);
    }

    e.target.value = ''; // Reset file input
  });

  // Reset settings
  document.getElementById('reset-btn').addEventListener('click', async () => {
    if (!confirm('Reset all settings to defaults? This cannot be undone.')) return;

    const response = await chrome.runtime.sendMessage({ type: 'RESET_SETTINGS' });
    currentSettings = response.settings;
    applySettings(currentSettings);
    showToast('Settings reset to defaults');
  });

  // Clear history
  document.getElementById('clear-history-btn').addEventListener('click', async () => {
    if (!confirm('Clear all visit history? Webs and dust will reset for all sites.')) return;

    await chrome.runtime.sendMessage({ type: 'CLEAR_HISTORY' });
    loadSites();
    showToast('Visit history cleared');
  });

  // ── Save Helper ─────────────────────────────────────────

  async function save(partial) {
    const response = await chrome.runtime.sendMessage({
      type: 'UPDATE_SETTINGS',
      payload: partial
    });
    if (!response?.settings) {
      applySettings(currentSettings);
      showToast('Could not save settings');
    }
  }

  // ── Slider Fill ─────────────────────────────────────────

  function updateSliderFill(slider) {
    const val = slider.value;
    const min = slider.min || 0;
    const max = slider.max || 100;
    const pct = ((val - min) / (max - min)) * 100;
    slider.style.background = `linear-gradient(to right, #a78bfa ${pct}%, #27272a ${pct}%)`;
  }

  // Init all slider fills
  document.querySelectorAll('.slider').forEach(updateSliderFill);

  // ── Toast ───────────────────────────────────────────────

  function showToast(message) {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.classList.add('visible');
    setTimeout(() => toast.classList.remove('visible'), 3000);
  }

  // ── Live Preview Canvas ─────────────────────────────────

  // Use the same simulation as the content script and scale it to fit.
  const container = document.querySelector('.preview-container');
  const canvas = document.getElementById('preview-canvas');
  const replay = document.getElementById('replay');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function stopPreview() {
    cancelAnimationFrame(previewAnimId);
    if (!preview) return;
    preview.scene.dispose();
    preview.scene.canvas.remove();
    preview = null;
  }

  function updatePreview(withIntro = false) {
    stopPreview();
    if (!container.clientWidth || document.hidden || !currentSettings) return;
    const settings = window.__spiderSceneSettings(currentSettings, { isDark: true });
    settings._skipIntro = !withIntro;
    settings._layoutSeed = 19;
    settings._preview = true;
    const w = Math.min(1000, container.clientWidth * 1.5), h = w * container.clientHeight / container.clientWidth;
    container.style.background = settings._adaptiveColors.isDark ? '#10161c' : '#e8e6e0';
    replay.disabled = motion.matches || !settings.spiderEnabled;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    const webs = new window.__spiderWebRenderer(settings);
    const spiders = new window.__spiderSpiderRenderer(settings);
    const dust = new window.__spiderDustSystem(settings);
    const scene = new window.__spiderScene3D({ container }, webs, spiders, dust);
    dust.flatDust = !scene.gl;
    preview = { scene, spiders, w, h };
    for (const renderer of [dust, webs, spiders, scene]) renderer.onResize(w, h);
    let last = performance.now();
    function draw(now) {
      const elapsed = Math.max(0, (now - last) / 1000) * settings.animationSpeed;
      const dt = Math.min(0.1, elapsed);
      last = now;
      ctx.clearRect(0, 0, w, h);
      dust.update(dt);
      dust.render(ctx, w, h);
      webs.update(dt);
      spiders.update(spiders.intro ? Math.min(0.5, elapsed) : dt);
      scene.render();
      if (!motion.matches) previewAnimId = requestAnimationFrame(draw);
    }
    draw(last);
  }

  replay.addEventListener('click', () => updatePreview(true));
  container.addEventListener('click', event => {
    if (!preview || !event.detail) return;
    const { spiders, w, h } = preview;
    const rect = container.getBoundingClientRect();
    spiders.tap((event.clientX - rect.left) * w / rect.width,
      (event.clientY - rect.top) * h / rect.height, event.timeStamp);
  });
  document.addEventListener('visibilitychange', () => updatePreview());
  motion.addEventListener('change', () => updatePreview());
  new ResizeObserver(() => updatePreview()).observe(container);
});
