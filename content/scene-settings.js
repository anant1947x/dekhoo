// Shared by the live options preview and the page overlay.
(() => {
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
    const defaultWeb = !webColor || webColor === '#e0e0e0';
    const defaultParticle = !particleColor || particleColor === '#b8b8b8';

    return {
      ...adaptive,
      customDust: !defaultParticle,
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

  window.__spiderSceneSettings = (raw, tone, days = 0) => {
    const colors = getAdaptiveColors(raw, tone);
    return scaleByAge({
      ...raw, webColor: colors.webColor, particleColor: colors.particleColor, _adaptiveColors: colors
    }, days);
  };
})();
