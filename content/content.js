/* ============================================================
   Spider Web & Dust — Content Script Entry Point
   Builds one layered, cleanable abandoned-room scene per site.
   ============================================================ */

(function () {
  'use strict';

  if (window.__spiderWebInitialized) return;
  window.__spiderWebInitialized = true;

  const url = window.location.href;
  if (url.startsWith('chrome://') || url.startsWith('chrome-extension://') ||
      url.startsWith('about:') || url.startsWith('edge://')) {
    return;
  }

  const hostname = window.location.hostname;
  if (!hostname) return;

  let overlay = null;
  let webRenderer = null;
  let dustSystem = null;
  let spiderRenderer = null;
  let soundManager = null;
  let dusterEngine = null;
  let layoutAnalyzer = null;
  let layoutObserver = null;
  let lastSceneUrl = window.location.href;
  let lastDaysSinceVisit = 0;
  let isInitializing = false;

  let requestId = 0;
  let introShown = false;
  let lastSettings;
  let cleaned = false;

  function reactToTap(event) {
    if (event.button !== 0 || event.isPrimary === false || !overlay?.isActive ||
        event.target?.closest?.('#spiderweb-clean-btn, #spiderweb-auto-btn, #spiderweb-done-btn')) return;
    spiderRenderer?.tap(event.clientX, event.clientY, event.timeStamp);
  }

  function destroyEffects() {
    requestId++;
    window.removeEventListener('pointerdown', reactToTap, true);
    soundManager?.dispose();
    if (dusterEngine && dusterEngine.destroy) dusterEngine.destroy();
    if (spiderRenderer && spiderRenderer.destroy) spiderRenderer.destroy();
    if (webRenderer && webRenderer.destroy) webRenderer.destroy();
    if (overlay && overlay.destroy) overlay.destroy();

    overlay = null;
    webRenderer = null;
    dustSystem = null;
    spiderRenderer = null;
    soundManager = null;
    dusterEngine = null;
  }

  function initEffects(rawSettings, daysSinceVisit, sceneIdentity = '') {
    if (isInitializing) return;
    isInitializing = true;

    try {
      destroyEffects();

      const LayoutAnalyzer = window.__spiderSceneLayout;
      if (!LayoutAnalyzer) {
        console.error('[Spider Web & Dust] Layout analyzer did not load.');
        return;
      }
      layoutAnalyzer = new LayoutAnalyzer();
      layoutAnalyzer.refresh(window.innerWidth, window.innerHeight, true);
      const settings = window.__spiderSceneSettings(rawSettings, layoutAnalyzer.tone, daysSinceVisit);
      settings._sceneSeed = sceneIdentity;
      settings._skipIntro = introShown;
      lastSettings = rawSettings;

      const OverlayCanvas = window.__spiderWebOverlay;
      const WebRenderer = window.__spiderWebRenderer;
      const DustSystem = window.__spiderDustSystem;
      const SpiderRenderer = window.__spiderSpiderRenderer;
      const SoundManagerClass = window.__spiderSoundManager;
      const DusterEngineClass = window.__spiderDusterEngine;

      if (!OverlayCanvas || !WebRenderer || !DustSystem || !SpiderRenderer ||
          !SoundManagerClass || !DusterEngineClass) {
        console.error('[Spider Web & Dust] Required renderer did not load.');
        return;
      }

      overlay = new OverlayCanvas();
      overlay.init();

      webRenderer = new WebRenderer(settings);
      dustSystem = new DustSystem(settings);
      spiderRenderer = new SpiderRenderer(settings);
      soundManager = new SoundManagerClass(settings);
      dusterEngine = new DusterEngineClass(
        settings,
        overlay,
        webRenderer,
        dustSystem,
        soundManager,
        spiderRenderer
      );
      dusterEngine.onComplete = () => {
        cleaned = true;
        window.removeEventListener('pointerdown', reactToTap, true);
      };

      const scene = new window.__spiderScene3D(overlay, webRenderer, spiderRenderer, dustSystem);
      dustSystem.flatDust = !scene.gl;
      // Integrate the silk before solving foot placement and drawing.
      for (const renderer of [dustSystem, webRenderer, spiderRenderer, scene, dusterEngine]) {
        overlay.addRenderer(renderer);
      }
      overlay.startRenderLoop(settings.animationSpeed);
      dusterEngine.init();
      window.addEventListener('pointerdown', reactToTap, { capture: true, passive: true });
      introShown ||= Boolean(spiderRenderer.intro);
      lastDaysSinceVisit = daysSinceVisit;
    } catch (error) {
      console.error('[Spider Web & Dust] Could not create scene:', error);
      destroyEffects();
    } finally {
      isInitializing = false;
    }
  }

  async function getSiteStatus(recordVisit) {
    return chrome.runtime.sendMessage({
      type: 'GET_SITE_STATUS',
      payload: { hostname, recordVisit: Boolean(recordVisit) }
    });
  }

  async function refreshScene(recordVisit = false) {
    const id = ++requestId;
    try {
      const response = await getSiteStatus(recordVisit);
      if (id !== requestId) return;
      if (!response?.active || cleaned) {
        destroyEffects();
        return;
      }
      if (overlay?.isActive) {
        updateScene(response.settings, response.daysSinceVisit);
        return;
      }
      initEffects(response.settings, Number(response.daysSinceVisit) || 0, hostname + '::' + response.lastVisit);
    } catch (error) {
      console.warn('[Spider Web & Dust] Site status check failed:', error);
    }
  }

  function updateScene(raw, days = lastDaysSinceVisit) {
    const old = lastSettings;
    const settings = webRenderer.settings;
    const resolved = window.__spiderSceneSettings(raw, layoutAnalyzer.tone, days);
    const changed = key => raw[key] !== old[key];
    lastSettings = raw;
    const ageChanged = days !== lastDaysSinceVisit || changed('inactivityDays');
    lastDaysSinceVisit = days;
    Object.assign(settings, resolved);
    overlay.speedMultiplier = settings.animationSpeed;
    soundManager.updateSettings(settings);
    if (changed('dusterStyle') || changed('cleaningMode')) dusterEngine.updateSettings(changed('cleaningMode'));
    if (changed('dustIntensity') || changed('particleColor') || changed('theme') || ageChanged) {
      dustSystem.onResize(overlay.width, overlay.height);
      webRenderer.revision++;
    }
    if (changed('webDensity')) {
      webRenderer.detail = ['low', 'medium', 'high', 'extreme'].indexOf(raw.webDensity);
      webRenderer.webs = [];
      webRenderer.onResize(overlay.width, overlay.height);
      // A different layout has different junctions, including different home webs.
      spiderRenderer.spiders = [];
      spiderRenderer.arrived = 0;
      settings._skipIntro = true;
      spiderRenderer.onResize(overlay.width, overlay.height);
    } else if (changed('webColor') || changed('theme')) {
      webRenderer.setColor(settings.webColor);
    }
    if (changed('spiderEnabled') || changed('spiderCount') || changed('webDensity')) {
      spiderRenderer.syncCount();
      webRenderer.revision++;
    }
  }

  function applyChangedSettings(settings) {
    if (!settings.globalEnabled || settings.enabledSites?.[hostname] === false) {
      destroyEffects();
    } else if (!overlay?.isActive || settings.inactivityDays !== lastSettings?.inactivityDays) {
      refreshScene();
    } else if (!cleaned && !dusterEngine.completionStarted) updateScene(settings);
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'FORCE_CLEAN') {
      const ready = Boolean(overlay?.isActive && !dusterEngine.completionStarted);
      if (ready) dusterEngine.forceClean();
      sendResponse({ success: ready });
      return false;
    } else if (message.type === 'SETTINGS_UPDATED') {
      if (message.settings) {
        applyChangedSettings(message.settings);
        sendResponse({ success: true });
        return false;
      } else {
        refreshScene(false).then(() => sendResponse({ success: true }));
        return true;
      }
    }
    return false;
  });

  chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace !== 'local') return;
    if (changes.visitHistory && !Object.keys(changes.visitHistory.newValue || {}).length) destroyEffects();
    if (changes.settings) applyChangedSettings(changes.settings.newValue || {});
  });

  function handlePossibleSpaNavigation() {
    const nextUrl = window.location.href;
    if (nextUrl === lastSceneUrl) return;
    lastSceneUrl = nextUrl;
    // A same-document navigation is still the same tracked host. We do not
    // write another visit timestamp, but do rebuild from the tab's active
    // stale-scene state when one exists.
    refreshScene(false);
  }

  function installLifecycleObservers() {
    if (typeof MutationObserver === 'function' && document.documentElement) {
      // The suspension points are viewport anchored. Page mutations only
      // matter when a client-side router changes the document URL.
      layoutObserver = new MutationObserver(handlePossibleSpaNavigation);
      layoutObserver.observe(document.documentElement, { childList: true, subtree: true });
    }

    window.addEventListener('popstate', handlePossibleSpaNavigation, { passive: true });
    window.addEventListener('hashchange', handlePossibleSpaNavigation, { passive: true });
    window.addEventListener('pageshow', event => {
      if (event.persisted) {
        layoutObserver?.observe(document.documentElement, { childList: true, subtree: true });
        refreshScene(false);
      }
    }, { passive: true });
    window.addEventListener('pagehide', () => {
      layoutObserver?.disconnect();
      destroyEffects();
    }, { passive: true });
  }

  // The first check is intentionally atomic: the worker calculates stale
  // state from the previous visit, then records this visit after replying.
  installLifecycleObservers();
  refreshScene(true);
})();
