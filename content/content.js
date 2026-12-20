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

  function getAdaptiveColors(settings, pageTone) {
    // A web needs a little contrast on the current site, but it should never
    // read as a bright decal. The page-tone sample is local-only and examines
    // just computed colours; no page data leaves the tab.
    const isDark = settings.theme === 'dark' ||
      (settings.theme === 'auto' && Boolean(pageTone?.isDark));

    const adaptive = isDark
      ? {
          isDark: true,
          webColor: '#d8d2be',
          particleColor: '#c5b7a4',
          dustDark: '#817566',
          dustLight: '#ebe1d2',
          webShadowColor: 'rgba(0, 0, 0, 0.72)',
          webHighlightColor: 'rgba(255, 249, 238, 0.34)'
        }
      : {
          isDark: false,
          webColor: '#342e27',
          particleColor: '#716252',
          dustDark: '#493c31',
          dustLight: '#a89680',
          webShadowColor: 'rgba(26, 17, 11, 0.66)',
          webHighlightColor: 'rgba(255, 246, 230, 0.28)'
        };

    // Preserve a deliberate custom color chosen by the user, while the
    // shipped defaults inherit the selected fixed scene palette.
    const webColor = String(settings.webColor || '').toLowerCase();
    const particleColor = String(settings.particleColor || '').toLowerCase();
    const defaultWeb = !webColor || ['#e0e0e0', '#c8b89a'].includes(webColor);
    const defaultParticle = !particleColor || ['#b8b8b8', '#9e8e78'].includes(particleColor);

    return {
      ...adaptive,
      webColor: defaultWeb ? adaptive.webColor : settings.webColor,
      particleColor: defaultParticle ? adaptive.particleColor : settings.particleColor
    };
  }

  function scaleByAge(settings, days) {
    const scaled = { ...settings };
    const threshold = Math.max(1, Number(settings.inactivityDays) || 1);
    const ratio = Math.max(1, Math.min(days / threshold, 5));

    // Keep the user's density choice intact. Age enhances the chosen scene
    // rather than silently changing a Low setting into Extreme.
    scaled._ageIntensity = Math.min(1, Math.max(0, (ratio - 1) / 3));
    scaled._ageRatio = ratio;
    return scaled;
  }

  function destroyEffects() {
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
      const adaptiveColors = getAdaptiveColors(rawSettings, layoutAnalyzer.tone);
      const settings = scaleByAge({
        ...rawSettings,
        webColor: adaptiveColors.webColor,
        particleColor: adaptiveColors.particleColor,
        _adaptiveColors: adaptiveColors,
        _sceneLayout: layoutAnalyzer,
        _sceneSeed: sceneIdentity || (hostname + '::' + daysSinceVisit)
      }, daysSinceVisit);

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

      const scene = new window.__spiderScene3D(overlay, webRenderer, spiderRenderer, dustSystem);
      if (!scene.gl) {
        webRenderer.cleanAll();
        dustSystem.flatDust = true;
      }
      // Integrate the loaded web before solving foot placement and drawing.
      overlay.addRenderer(dustSystem);
      if (scene.gl) {
        overlay.addRenderer(webRenderer);
        overlay.addRenderer(spiderRenderer);
        overlay.addRenderer(scene);
      }
      overlay.addRenderer(dusterEngine);
      overlay.startRenderLoop(settings.animationSpeed);
      dusterEngine.init();

      lastDaysSinceVisit = daysSinceVisit;
      console.info('[Spider Web & Dust] Scene ready:', {
        density: settings.webDensity,
        ageIntensity: settings._ageIntensity,
        webCount: webRenderer.webs.length,
        pageTone: adaptiveColors.isDark ? 'dark' : 'light'
      });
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
    try {
      const response = await getSiteStatus(recordVisit);
      if (!response || !response.active) {
        destroyEffects();
        return response;
      }

      initEffects(
        response.settings,
        Number(response.daysSinceVisit) || 0,
        hostname + '::' + (Number(response.lastVisit) || response.daysSinceVisit || 'scene')
      );
      return response;
    } catch (error) {
      if (!chrome.runtime.lastError) {
        console.warn('[Spider Web & Dust] Site status check failed:', error);
      }
      return null;
    }
  }

  function applyChangedSettings(settings) {
    const explicitlyDisabled = !settings.globalEnabled || settings.enabledSites?.[hostname] === false;
    if (explicitlyDisabled) {
      destroyEffects();
      return;
    }

    // The initial stale check records the visit after returning its result.
    // A later setting change must therefore rebuild the active scene from
    // that result instead of re-checking and accidentally treating the same
    // page view as fresh.
    if (overlay?.isActive) {
      initEffects(settings, lastDaysSinceVisit, hostname + '::active::' + lastDaysSinceVisit);
    } else {
      refreshScene(false);
    }
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'FORCE_CLEAN') {
      if (dusterEngine) dusterEngine.forceClean();
      sendResponse({ success: Boolean(dusterEngine) });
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
    if (namespace !== 'local' || !changes.settings) return;
    applyChangedSettings(changes.settings.newValue || {});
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
      if (event.persisted) refreshScene(false);
    }, { passive: true });
    window.addEventListener('pagehide', () => {
      layoutObserver?.disconnect();
      layoutObserver = null;
      destroyEffects();
    }, { once: true, passive: true });
  }

  // The first check is intentionally atomic: the worker calculates stale
  // state from the previous visit, then records this visit after replying.
  installLifecycleObservers();
  refreshScene(true);
})();
