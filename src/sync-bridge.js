(function () {
  var SCHEMA_VERSION = "1.0.0";
  var SCHEMA_HASH = "cc-phase6-v1-scroll-telemetry-annotations";

  if (window.__CC_SYNC_BRIDGE__) return;
  window.__CC_SYNC_BRIDGE__ = true;
  if (window.parent === window) return;

  var lockEnabled = true;
  var scrollFrame = 0;
  var lastScrollY = window.scrollY || 0;
  var lastScrollAt = performance.now();

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function documentHeight() {
    return Math.max(
      document.body ? document.body.scrollHeight : 0,
      document.documentElement ? document.documentElement.scrollHeight : 0
    );
  }

  function maxScroll() {
    return Math.max(0, documentHeight() - window.innerHeight);
  }

  function scrollRatio() {
    var max = maxScroll();
    return max > 0 ? clamp(window.scrollY / max, 0, 1) : 0;
  }

  function viewportRatio() {
    var height = documentHeight();
    return height > 0 ? clamp(window.innerHeight / height, 0, 1) : 1;
  }

  function contentYRatio(clientY) {
    var height = documentHeight();
    return height > 0 ? clamp((window.scrollY + clientY) / height, 0, 1) : 0;
  }

  function hashValue(value) {
    var hash = 2166136261;
    var text = String(value || "");
    for (var index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }

  function selectorFor(element) {
    if (!element || !element.tagName) return "unknown";
    var selector = element.tagName.toLowerCase();
    if (element.id) selector += "#" + element.id;
    if (element.className && typeof element.className === "string") {
      selector += "." + element.className.trim().split(/\s+/).slice(0, 3).join(".");
    }
    return selector;
  }

  function post(kind, payload) {
    window.parent.postMessage(
      Object.assign(
        {
          kind: kind,
          ccProtocolVersion: SCHEMA_VERSION,
          ccSchemaHash: SCHEMA_HASH,
          href: window.location.pathname,
        },
        payload || {}
      ),
      "*"
    );
  }

  function emitScroll() {
    scrollFrame = 0;
    var now = performance.now();
    var deltaY = window.scrollY - lastScrollY;
    var deltaMs = Math.max(16, now - lastScrollAt);
    lastScrollY = window.scrollY;
    lastScrollAt = now;
    post("cc:scroll", {
      ratio: scrollRatio(),
      velocity: deltaY / deltaMs,
      viewportRatio: viewportRatio(),
    });
  }

  function scheduleScroll() {
    if (scrollFrame) return;
    scrollFrame = requestAnimationFrame(emitScroll);
  }

  function emitViewport() {
    post("cc:viewport", {
      width: window.innerWidth,
      height: window.innerHeight,
      documentHeight: documentHeight(),
      viewportRatio: viewportRatio(),
      ratio: scrollRatio(),
    });
  }

  window.addEventListener("scroll", scheduleScroll, { passive: true });
  window.addEventListener("resize", emitViewport);
  window.addEventListener("message", function (event) {
    var data = event.data || {};
    if (data.kind === "cc:scroll-set" && lockEnabled) {
      window.scrollTo(0, maxScroll() * clamp(Number(data.ratio) || 0, 0, 1));
    }
    if (data.kind === "cc:scroll-lock") {
      lockEnabled = Boolean(data.enabled);
    }
    if (data.kind === "cc:bridge-ping") {
      post("cc:bridge-ready", {
        viewportRatio: viewportRatio(),
        ratio: scrollRatio(),
      });
    }
  });

  document.addEventListener(
    "mouseover",
    function (event) {
      var target = event.target.closest("a, button, [role='button'], input[type='submit']");
      if (!target) return;
      post("cc:cta-hover", {
        selectorHash: hashValue(selectorFor(target)),
        labelHash: hashValue(target.textContent || target.value || target.getAttribute("aria-label") || ""),
        ratio: scrollRatio(),
      });
    },
    true
  );

  document.addEventListener(
    "click",
    function (event) {
      if (event.altKey) {
        post("cc:annotation-intent", {
          x: clamp(event.clientX / Math.max(1, window.innerWidth), 0, 1),
          y: clamp(event.clientY / Math.max(1, window.innerHeight), 0, 1),
          contentY: contentYRatio(event.clientY),
          scrollRatio: scrollRatio(),
          viewportRatio: viewportRatio(),
        });
        event.preventDefault();
        return;
      }

      var interactive = event.target.closest("a, button, input, select, textarea, label, summary, [role='button']");
      if (!interactive) {
        post("cc:dead-click", {
          x: clamp(event.clientX / Math.max(1, window.innerWidth), 0, 1),
          y: clamp(event.clientY / Math.max(1, window.innerHeight), 0, 1),
          selectorHash: hashValue(selectorFor(event.target)),
          ratio: scrollRatio(),
        });
      }
    },
    true
  );

  function setupSections() {
    var sections = Array.prototype.slice.call(document.querySelectorAll("[data-comparator-section], section, main"));
    var visibleSince = new Map();

    if (!("IntersectionObserver" in window) || !sections.length) {
      post("cc:section-visible", {
        selectorHash: hashValue("document"),
        visibility: 1,
        dwellMs: 0,
        ratio: scrollRatio(),
      });
      return;
    }

    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          var selector = entry.target.getAttribute("data-comparator-section") || selectorFor(entry.target);
          var key = hashValue(selector);
          var now = performance.now();
          var started = visibleSince.get(entry.target) || now;

          if (entry.isIntersecting) {
            visibleSince.set(entry.target, started);
          } else {
            visibleSince.delete(entry.target);
          }

          post("cc:section-visible", {
            selectorHash: key,
            visibility: entry.intersectionRatio,
            dwellMs: Math.max(0, now - started),
            ratio: scrollRatio(),
          });
        });
      },
      { threshold: [0, 0.25, 0.5, 0.75, 1] }
    );

    sections.forEach(function (section) {
      observer.observe(section);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", setupSections, { once: true });
  } else {
    setupSections();
  }

  emitViewport();
  scheduleScroll();
  post("cc:bridge-ready", {
    viewportRatio: viewportRatio(),
    ratio: scrollRatio(),
  });
})();
