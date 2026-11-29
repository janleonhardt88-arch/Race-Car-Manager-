// Boot.
(function () {
  function boot() {
    RCM.UI.init();
    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
      navigator.serviceWorker.register('sw.js').catch(function () { /* offline support optional */ });
    }
    // Save when the app goes to the background.
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && RCM.Game.state) RCM.Game.save();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
