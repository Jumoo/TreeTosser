// Tree Tosser - Copyright (c) 2026 Jumoo. Licensed under the GNU AGPL v3: see LICENSE.
// The bits only the app needs. Runs after the game's own scripts, so it can see their variables.
{
  const { App, Share } = Capacitor.Plugins;

  // The app is always full screen, so the first tap has nothing to do
  document.documentElement.requestFullscreen = undefined;

  // Android's web view has no share sheet of its own
  navigator.share = async data => {
    try { await Share.share(data); }
    catch (e) { throw /cancell?ed/i.test(e?.message) ? new DOMException('Share cancelled', 'AbortError') : e; }
  };

  // Back button: close whatever is open, then step back a screen, and leave from the title screen
  App.addListener('backButton', () => {
    if (settingsOpen) toggleTune(false);
    else if (state === 'result' && result.entry?.editing) document.getElementById('nameSkip').click();
    else if (state === 'menu') { if (menuPage === 'map') pickLevel('back'); else App.minimizeApp(); }
    else if (state !== 'charging') { if (lvl) goMap(); else goMenu(); }
  });
}
