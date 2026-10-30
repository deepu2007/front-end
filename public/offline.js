// Loaded by offline.html. Kept as an external file because the site's CSP
// (script-src 'self') blocks inline scripts and inline onclick handlers.
(function () {
  function retry() { location.reload(); }

  var btn = document.getElementById('retry');
  if (btn) btn.addEventListener('click', retry);

  // Reload on its own as soon as the browser reports the connection is back.
  window.addEventListener('online', retry);
})();
