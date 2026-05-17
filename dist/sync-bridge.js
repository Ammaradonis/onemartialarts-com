(function () {
  const current = document.currentScript;
  const schemaHash = current ? current.getAttribute("data-cc-schema-hash") : "";
  window.OneMartialArtsSyncBridge = {
    schemaHash,
    route: window.location.pathname,
    loadedAt: new Date().toISOString(),
  };
})();
