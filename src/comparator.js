(function () {
  var PROTOCOL = {
    version: "1.0.0",
    schemaHash: "cc-phase6-v1-scroll-telemetry-annotations",
  };
  var MESSAGE_KINDS = {
    "cc:scroll": function (message) {
      return typeof message.ratio === "number" && message.ratio >= 0 && message.ratio <= 1;
    },
    "cc:viewport": function (message) {
      return typeof message.width === "number" && typeof message.height === "number";
    },
    "cc:bridge-ready": function () {
      return true;
    },
    "cc:section-visible": function (message) {
      return typeof message.selectorHash === "string";
    },
    "cc:cta-hover": function (message) {
      return typeof message.selectorHash === "string";
    },
    "cc:dead-click": function (message) {
      return typeof message.selectorHash === "string";
    },
    "cc:annotation-intent": function (message) {
      return typeof message.x === "number" && typeof message.contentY === "number";
    },
  };

  window.COMBAT_COMPARATOR_PROTOCOL = {
    version: PROTOCOL.version,
    schemaHash: PROTOCOL.schemaHash,
    messageKinds: Object.keys(MESSAGE_KINDS),
    validateMessage: validateMessage,
  };

  function ready(callback) {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", callback, { once: true });
    } else {
      callback();
    }
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function now() {
    return performance && performance.now ? performance.now() : Date.now();
  }

  function requestIdle(callback) {
    if ("requestIdleCallback" in window) {
      window.requestIdleCallback(callback, { timeout: 1200 });
      return;
    }
    window.setTimeout(callback, 120);
  }

  function parseDemoData() {
    var node = document.getElementById("cc-demo-data");
    if (!node) return null;
    try {
      return JSON.parse(node.textContent);
    } catch (error) {
      console.error("Comparator demo data could not be parsed.", error);
      return null;
    }
  }

  function validateMessage(message) {
    if (!message || typeof message.kind !== "string") return false;
    if (!MESSAGE_KINDS[message.kind]) return false;
    return MESSAGE_KINDS[message.kind](message);
  }

  function versionById(data, id) {
    return (data.versions || []).find(function (version) {
      return version.id === id;
    });
  }

  function storageKey(root, suffix) {
    return "cc:" + (root.dataset.projectId || "demo") + ":" + suffix;
  }

  function createComparator(root, data) {
    var frameEls = {
      old: root.querySelector('[data-side="old"]'),
      new: root.querySelector('[data-side="new"]'),
    };
    var state = {
      pair: (data.defaultPair || ["original", "live"]).slice(),
      mode: window.matchMedia("(max-width: 720px)").matches ? root.dataset.mobileMode || "stacked" : root.dataset.defaultMode || "split",
      modeLocked: false,
      device: "desktop",
      split: 50,
      activeTab: "new",
      loaded: false,
      scroll: { old: 0, new: 0 },
      viewportRatio: { old: 0.35, new: 0.35 },
      mutedUntil: { old: 0, new: 0 },
      showAnnotations: false,
      authorMode: true,
      conversionView: false,
      saliencyView: false,
      saliencyLoaded: false,
      recording: false,
      recordingStartedAt: 0,
      recordedEvents: [],
      recentEvents: [],
      annotations: loadAnnotations(),
      undoStack: [],
      channel: null,
      participantId: Math.random().toString(36).slice(2),
      remoteCursors: {},
    };
    var iframes = { old: null, new: null };
    var scrubber = root.querySelector("[data-cc-scrubber]");
    var divider = root.querySelector(".cc-divider");
    var health = root.querySelector(".cc-health");
    var recordingPanel = root.querySelector(".cc-recording-panel");
    var recordingEvents = root.querySelector(".cc-recording-events");
    var cursorLayer = root.querySelector(".cc-cursors");
    var prefetchLinks = new Set();
    var drag = null;
    var suppressBroadcast = false;

    root.tabIndex = 0;
    applyState();
    bindControls();
    bindFrameMessages();
    bindKeyboard();
    bindPrefetch();
    bindCoBrowseCursor();
    lazyLoadFrames();
    renderAnnotations();
    renderHeatmaps();

    function loadAnnotations() {
      try {
        var saved = localStorage.getItem(storageKey(root, "annotations"));
        if (saved) return JSON.parse(saved);
      } catch {}
      return (data.annotations || []).map(function (annotation) {
        return Object.assign({}, annotation);
      });
    }

    function saveAnnotations() {
      localStorage.setItem(storageKey(root, "annotations"), JSON.stringify(state.annotations));
    }

    function capture(type, props) {
      var event = {
        type: type,
        at: Date.now(),
        offsetMs: state.recordingStartedAt ? Math.round(now() - state.recordingStartedAt) : 0,
        props: Object.assign({ projectId: data.projectId }, props || {}),
      };
      state.recentEvents.push(event);
      if (state.recentEvents.length > 200) state.recentEvents.shift();
      if (state.recording) state.recordedEvents.push(event);
      window.__ccInteractionEvents = window.__ccInteractionEvents || [];
      window.__ccInteractionEvents.push(event);
      if (window.posthog && typeof window.posthog.capture === "function") {
        window.posthog.capture(type, event.props);
      }
      root.dispatchEvent(new CustomEvent("cc:interaction", { detail: event }));
      if (state.channel && !suppressBroadcast) {
        state.channel.postMessage({ from: state.participantId, type: "event", event: event });
      }
    }

    function broadcastState(reason) {
      if (!state.channel || suppressBroadcast) return;
      state.channel.postMessage({
        from: state.participantId,
        type: "state",
        reason: reason,
        state: {
          pair: state.pair,
          mode: state.mode,
          device: state.device,
          split: state.split,
          activeTab: state.activeTab,
          scroll: state.scroll,
        },
      });
    }

    function bindControls() {
      root.querySelectorAll("[data-cc-mode]").forEach(function (button) {
        button.addEventListener("click", function () {
          setMode(button.dataset.ccMode, true);
        });
      });

      root.querySelectorAll("[data-cc-device]").forEach(function (button) {
        button.addEventListener("click", function () {
          setDevice(button.dataset.ccDevice);
        });
      });

      root.querySelectorAll("[data-cc-pair]").forEach(function (button) {
        button.addEventListener("click", function () {
          var pair = button.dataset.ccPair.split(":");
          setPair(pair[0], pair[1]);
        });
      });

      root.querySelectorAll("[data-cc-version]").forEach(function (button) {
        button.addEventListener("click", function () {
          setPair(state.pair[0], button.dataset.ccVersion);
        });
      });

      root.querySelectorAll("[data-cc-tab]").forEach(function (button) {
        button.addEventListener("click", function () {
          state.activeTab = button.dataset.ccTab;
          applyState();
          postTo(state.activeTab, { kind: "cc:scroll-set", ratio: state.scroll[state.activeTab] || 0 });
          capture("comparator_tab_changed", { activeTab: state.activeTab });
          broadcastState("tab");
        });
      });

      root.querySelectorAll("[data-cc-toggle]").forEach(function (button) {
        button.addEventListener("click", function () {
          var toggle = button.dataset.ccToggle;
          if (toggle === "annotations") state.showAnnotations = !state.showAnnotations;
          if (toggle === "author") state.authorMode = !state.authorMode;
          if (toggle === "conversion") state.conversionView = !state.conversionView;
          if (toggle === "saliency") toggleSaliency();
          button.setAttribute("aria-pressed", String(Boolean(state[toggle + "View"] || state["showAnnotations"] && toggle === "annotations" || state.authorMode && toggle === "author")));
          applyState();
          renderAnnotations();
          renderHeatmaps();
          capture("comparator_tool_toggled", { tool: toggle, enabled: button.getAttribute("aria-pressed") === "true" });
        });
      });

      root.querySelector('[data-cc-action="suggest-annotations"]').addEventListener("click", suggestAnnotations);
      root.querySelector('[data-cc-action="record"]').addEventListener("click", toggleRecording);
      root.querySelector('[data-cc-action="playback"]').addEventListener("click", playRecording);
      root.querySelector('[data-cc-action="co-browse"]').addEventListener("click", startCoBrowse);
      root.querySelector('[data-cc-action="auto-scrub"]').addEventListener("click", autoScrub);

      if (scrubber) {
        scrubber.addEventListener("input", function () {
          setSplit(Number(scrubber.value), true);
        });
      }

      if (divider) {
        divider.addEventListener("pointerdown", startDividerDrag);
        divider.addEventListener("keydown", onDividerKeydown);
      }

      window.addEventListener("resize", function () {
        if (!state.modeLocked && window.matchMedia("(max-width: 720px)").matches) {
          setMode(root.dataset.mobileMode || "stacked", false);
        }
      });
    }

    function bindFrameMessages() {
      window.addEventListener("message", function (event) {
        var message = event.data;
        if (!validateMessage(message)) return;
        var side = sideForSource(event.source);
        if (!side) return;
        if (message.ccSchemaHash && message.ccSchemaHash !== PROTOCOL.schemaHash) {
          capture("comparator_protocol_drift", {
            side: side,
            received: message.ccSchemaHash,
            expected: PROTOCOL.schemaHash,
          });
          return;
        }

        if (message.kind === "cc:scroll") {
          state.scroll[side] = clamp(message.ratio, 0, 1);
          state.viewportRatio[side] = message.viewportRatio || state.viewportRatio[side];
          syncOtherFrame(side, message.ratio);
          renderAnnotations();
          capture("comparator_iframe_scroll", { side: side, ratio: message.ratio, velocity: message.velocity || 0 });
        }

        if (message.kind === "cc:viewport" || message.kind === "cc:bridge-ready") {
          state.viewportRatio[side] = message.viewportRatio || state.viewportRatio[side];
          postTo(side, { kind: "cc:scroll-lock", enabled: true });
          renderAnnotations();
        }

        if (message.kind === "cc:section-visible") {
          capture("comparator_section_visible", {
            side: side,
            selectorHash: message.selectorHash,
            visibility: message.visibility || 0,
            dwellMs: message.dwellMs || 0,
          });
        }

        if (message.kind === "cc:cta-hover") {
          capture("comparator_cta_hover", {
            side: side,
            selectorHash: message.selectorHash,
            labelHash: message.labelHash || "",
          });
        }

        if (message.kind === "cc:dead-click") {
          capture("comparator_dead_click", {
            side: side,
            selectorHash: message.selectorHash,
            x: message.x,
            y: message.y,
          });
        }

        if (message.kind === "cc:annotation-intent" && state.authorMode) {
          openAnnotationEditor(side, message);
        }
      });
    }

    function bindKeyboard() {
      document.addEventListener("keydown", function (event) {
        if (event.key === " " && state.mode === "scrubber" && !/input|textarea|select/i.test(event.target.tagName)) {
          event.preventDefault();
          autoScrub();
        }
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && state.undoStack.length) {
          event.preventDefault();
          state.annotations = state.undoStack.pop();
          saveAnnotations();
          renderAnnotations();
        }
      });
    }

    function bindPrefetch() {
      function maybePrefetch() {
        var scrollable = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        if (window.scrollY / scrollable < 0.3) return;
        state.pair.forEach(function (id) {
          var version = versionById(data, id);
          if (version) prefetch(version.url);
        });
        window.removeEventListener("scroll", maybePrefetch);
      }
      window.addEventListener("scroll", maybePrefetch, { passive: true });
      maybePrefetch();
    }

    function bindCoBrowseCursor() {
      var queued = false;
      root.addEventListener("pointermove", function (event) {
        if (!state.channel || queued) return;
        queued = true;
        requestAnimationFrame(function () {
          queued = false;
          var rect = root.getBoundingClientRect();
          state.channel.postMessage({
            from: state.participantId,
            type: "cursor",
            cursor: {
              x: clamp((event.clientX - rect.left) / Math.max(1, rect.width), 0, 1),
              y: clamp((event.clientY - rect.top) / Math.max(1, rect.height), 0, 1),
              name: "Guest",
            },
          });
        });
      });
    }

    function lazyLoadFrames() {
      var load = function () {
        if (state.loaded) return;
        state.loaded = true;
        requestIdle(function () {
          setPair(state.pair[0], state.pair[1], true);
        });
      };

      if (!("IntersectionObserver" in window)) {
        load();
        return;
      }

      var observer = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
              load();
              observer.disconnect();
            }
          });
        },
        { threshold: [0.5] }
      );
      observer.observe(root);
    }

    function prefetch(url) {
      if (!url || prefetchLinks.has(url)) return;
      prefetchLinks.add(url);
      var link = document.createElement("link");
      link.rel = "prefetch";
      link.href = url;
      document.head.appendChild(link);
    }

    function sideForSource(source) {
      if (iframes.old && iframes.old.contentWindow === source) return "old";
      if (iframes.new && iframes.new.contentWindow === source) return "new";
      return "";
    }

    function postTo(side, message) {
      if (!iframes[side] || !iframes[side].contentWindow) return;
      iframes[side].contentWindow.postMessage(message, "*");
    }

    function syncOtherFrame(side, ratio) {
      var target = side === "old" ? "new" : "old";
      var current = now();
      if (state.mutedUntil[side] > current) return;
      if (state.mode === "tabs") return;
      state.mutedUntil[target] = current + 180;
      postTo(target, { kind: "cc:scroll-set", ratio: clamp(ratio, 0, 1) });
      state.scroll[target] = clamp(ratio, 0, 1);
      broadcastState("scroll");
    }

    function loadFrame(side, url) {
      var frame = frameEls[side];
      var loading = frame.querySelector(".cc-loading");
      var iframe = iframes[side];
      var startedAt = now();

      if (!iframe) {
        iframe = document.createElement("iframe");
        iframe.title = (side === "old" ? "Old" : "New") + " version of " + (data.clientName || "client") + " site";
        iframe.loading = "lazy";
        iframe.referrerPolicy = "no-referrer";
        iframe.sandbox = "allow-scripts allow-same-origin allow-forms";
        iframe.setAttribute("fetchpriority", "low");
        iframe.setAttribute("importance", "low");
        frame.insertBefore(iframe, frame.firstChild);
        iframes[side] = iframe;
      }

      loading.hidden = false;
      iframe.addEventListener(
        "load",
        function () {
          loading.hidden = true;
          postTo(side, { kind: "cc:scroll-lock", enabled: true });
          postTo(side, { kind: "cc:bridge-ping" });
          capture("iframe_loaded", { side: side, loadTimeMs: Math.round(now() - startedAt), url: url });
        },
        { once: true }
      );
      iframe.src = url;
      iframe.dataset.url = url;
    }

    function setPair(leftId, rightId, silent) {
      var left = versionById(data, leftId);
      var right = versionById(data, rightId);
      if (!left || !right) return;
      state.pair = [left.id, right.id];
      root.querySelectorAll("[data-cc-pair]").forEach(function (button) {
        button.setAttribute("aria-pressed", String(button.dataset.ccPair === left.id + ":" + right.id));
      });
      root.querySelectorAll("[data-cc-version]").forEach(function (button) {
        button.setAttribute("aria-pressed", String(button.dataset.ccVersion === right.id));
      });
      loadFrame("old", healthyUrl(left));
      loadFrame("new", healthyUrl(right));
      renderHealth();
      prefetch(left.url);
      prefetch(right.url);
      if (!silent) {
        capture("comparator_pair_changed", { left: left.id, right: right.id });
        broadcastState("pair");
      }
    }

    function healthyUrl(version) {
      var healthEntry = data.snapshotHealth && data.snapshotHealth[version.id];
      if (healthEntry && healthEntry.status !== "healthy" && healthEntry.lastKnownGood) {
        return healthEntry.lastKnownGood;
      }
      return version.url;
    }

    function renderHealth() {
      if (!health) return;
      var entries = state.pair.map(function (id) {
        return data.snapshotHealth && data.snapshotHealth[id] ? data.snapshotHealth[id] : { status: "unknown" };
      });
      var failed = entries.find(function (entry) {
        return entry.status !== "healthy";
      });
      health.textContent = failed
        ? "Demo readiness failed. Last-known-good live HTML is being used."
        : "Demo readiness passed. Both live iframe versions are healthy.";
      health.dataset.status = failed ? "failed" : "healthy";
    }

    function setMode(mode, userInitiated) {
      state.mode = mode;
      state.modeLocked = state.modeLocked || Boolean(userInitiated);
      applyState();
      capture("comparator_mode_changed", { mode: mode });
      broadcastState("mode");
    }

    function setDevice(device) {
      state.device = device;
      applyState();
      capture("comparator_device_changed", { device: device });
      broadcastState("device");
    }

    function setSplit(value, emit) {
      state.split = clamp(value, 0, 100);
      root.style.setProperty("--cc-split", state.split + "%");
      if (divider) divider.setAttribute("aria-valuenow", String(Math.round(state.split)));
      if (scrubber) scrubber.value = String(Math.round(state.split));
      if (emit) {
        capture("comparator_dragged", { finalRatio: state.split / 100, projectId: data.projectId });
        broadcastState("split");
      }
    }

    function applyState() {
      root.dataset.mode = state.mode;
      root.dataset.device = state.device;
      root.dataset.activeTab = state.activeTab;
      root.dataset.annotations = String(state.showAnnotations || state.authorMode);
      root.dataset.conversion = String(state.conversionView);
      root.dataset.saliency = String(state.saliencyView);
      setSplit(state.split, false);

      root.querySelectorAll("[data-cc-mode]").forEach(function (button) {
        button.setAttribute("aria-checked", String(button.dataset.ccMode === state.mode));
      });
      root.querySelectorAll("[data-cc-device]").forEach(function (button) {
        button.setAttribute("aria-checked", String(button.dataset.ccDevice === state.device));
      });
      root.querySelectorAll("[data-cc-tab]").forEach(function (button) {
        button.setAttribute("aria-selected", String(button.dataset.ccTab === state.activeTab));
      });
    }

    function startDividerDrag(event) {
      event.preventDefault();
      var rect = root.querySelector("[data-cc-stage]").getBoundingClientRect();
      drag = {
        startedAt: now(),
        rect: rect,
      };
      divider.setPointerCapture(event.pointerId);
      setSplit(((event.clientX - rect.left) / rect.width) * 100, false);
      window.addEventListener("pointermove", onDividerDrag);
      window.addEventListener("pointerup", endDividerDrag, { once: true });
    }

    function onDividerDrag(event) {
      if (!drag) return;
      setSplit(((event.clientX - drag.rect.left) / drag.rect.width) * 100, false);
    }

    function endDividerDrag() {
      if (!drag) return;
      capture("comparator_dragged", {
        finalRatio: state.split / 100,
        dragDuration: Math.round(now() - drag.startedAt),
        projectId: data.projectId,
      });
      broadcastState("split");
      drag = null;
      window.removeEventListener("pointermove", onDividerDrag);
    }

    function onDividerKeydown(event) {
      var step = event.key === "PageUp" || event.key === "PageDown" ? 10 : 1;
      if (event.key === "ArrowLeft" || event.key === "PageDown") {
        event.preventDefault();
        setSplit(state.split - step, true);
      }
      if (event.key === "ArrowRight" || event.key === "PageUp") {
        event.preventDefault();
        setSplit(state.split + step, true);
      }
    }

    function autoScrub() {
      setMode("scrubber", true);
      var start = now();
      var duration = 5000;
      function tick() {
        var progress = clamp((now() - start) / duration, 0, 1);
        var wave = (1 - Math.cos(progress * Math.PI * 2)) / 2;
        setSplit(10 + wave * 80, false);
        if (progress < 1) {
          requestAnimationFrame(tick);
        } else {
          setSplit(50, true);
        }
      }
      requestAnimationFrame(tick);
    }

    function openAnnotationEditor(side, message) {
      var frame = frameEls[side];
      var editor = document.createElement("form");
      var y = viewportY(side, { contentY: message.contentY, viewportRatio: message.viewportRatio });
      editor.className = "cc-annotation-editor";
      editor.style.left = clamp(message.x * 100, 4, 86) + "%";
      editor.style.top = clamp(y * 100, 4, 86) + "%";
      editor.innerHTML =
        '<label>Annotation text<textarea required rows="3"></textarea></label><div><button type="submit">Save</button><button type="button" data-cancel>Cancel</button></div>';
      frame.appendChild(editor);
      editor.querySelector("textarea").focus();
      editor.addEventListener("submit", function (event) {
        event.preventDefault();
        pushUndo();
        state.annotations.push({
          id: "ann-" + Date.now(),
          side: side,
          x: clamp(message.x, 0, 1),
          contentY: clamp(message.contentY, 0, 1),
          scrollRatio: clamp(message.scrollRatio || state.scroll[side] || 0, 0, 1),
          viewportRatio: clamp(message.viewportRatio || state.viewportRatio[side] || 0.35, 0.05, 1),
          deviceMode: state.device,
          text: editor.querySelector("textarea").value.trim(),
          isPublic: true,
        });
        editor.remove();
        saveAnnotations();
        renderAnnotations();
        capture("comparator_annotation_created", { side: side });
      });
      editor.querySelector("[data-cancel]").addEventListener("click", function () {
        editor.remove();
      });
    }

    function pushUndo() {
      state.undoStack.push(JSON.parse(JSON.stringify(state.annotations)));
      if (state.undoStack.length > 20) state.undoStack.shift();
    }

    function viewportY(side, annotation) {
      var viewport = clamp(state.viewportRatio[side] || annotation.viewportRatio || 0.35, 0.05, 1);
      var viewportTop = clamp(state.scroll[side] || 0, 0, 1) * Math.max(0, 1 - viewport);
      return (annotation.contentY - viewportTop) / viewport;
    }

    function renderAnnotations() {
      ["old", "new"].forEach(function (side) {
        var layer = frameEls[side].querySelector(".cc-annotation-layer");
        layer.innerHTML = "";
        if (!state.showAnnotations && !state.authorMode) return;
        state.annotations
          .filter(function (annotation) {
            return annotation.side === side && (state.authorMode || annotation.isPublic);
          })
          .forEach(function (annotation, index) {
            var y = viewportY(side, annotation);
            if (y < -0.1 || y > 1.1) return;
            var pin = document.createElement("button");
            pin.type = "button";
            pin.className = "cc-pin";
            pin.style.left = clamp(annotation.x * 100, 0, 100) + "%";
            pin.style.top = clamp(y * 100, -10, 110) + "%";
            pin.innerHTML = "<span>" + (index + 1) + "</span><em>" + escapeText(annotation.text) + "</em>";
            pin.addEventListener("contextmenu", function (event) {
              event.preventDefault();
              pushUndo();
              state.annotations = state.annotations.filter(function (item) {
                return item.id !== annotation.id;
              });
              saveAnnotations();
              renderAnnotations();
              capture("comparator_annotation_deleted", { side: side });
            });
            pin.addEventListener("pointerdown", function (event) {
              if (!state.authorMode || event.button !== 0) return;
              startPinDrag(event, annotation, side);
            });
            layer.appendChild(pin);
          });
      });
    }

    function escapeText(text) {
      return String(text || "").replace(/[&<>"']/g, function (char) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[char];
      });
    }

    function startPinDrag(event, annotation, side) {
      event.preventDefault();
      event.stopPropagation();
      pushUndo();
      var frame = frameEls[side];
      function move(moveEvent) {
        var rect = frame.getBoundingClientRect();
        var x = clamp((moveEvent.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
        var y = clamp((moveEvent.clientY - rect.top) / Math.max(1, rect.height), 0, 1);
        var viewport = clamp(state.viewportRatio[side] || annotation.viewportRatio || 0.35, 0.05, 1);
        var viewportTop = clamp(state.scroll[side] || 0, 0, 1) * Math.max(0, 1 - viewport);
        annotation.x = x;
        annotation.contentY = clamp(viewportTop + y * viewport, 0, 1);
        annotation.scrollRatio = state.scroll[side] || 0;
        annotation.viewportRatio = viewport;
        renderAnnotations();
      }
      function up() {
        window.removeEventListener("pointermove", move);
        saveAnnotations();
        renderAnnotations();
        capture("comparator_annotation_moved", { side: side });
      }
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up, { once: true });
    }

    function suggestAnnotations() {
      var suggestions = [
        { id: "suggest-hero", side: "new", x: 0.2, contentY: 0.1, text: "Primary trial CTA is visible in the first viewport.", isPublic: true },
        { id: "suggest-proof", side: "new", x: 0.48, contentY: 0.3, text: "Proof now appears before the visitor reaches the form.", isPublic: true },
        { id: "suggest-form", side: "new", x: 0.7, contentY: 0.56, text: "Shorter form reduces friction while preserving lead quality.", isPublic: true },
        { id: "suggest-old-friction", side: "old", x: 0.78, contentY: 0.72, text: "Original flow pushes pricing intent too far down the page.", isPublic: true },
      ];
      pushUndo();
      suggestions.forEach(function (suggestion) {
        if (
          !state.annotations.some(function (annotation) {
            return annotation.id === suggestion.id;
          })
        ) {
          state.annotations.push(
            Object.assign(
              {
                scrollRatio: 0,
                viewportRatio: 0.35,
                deviceMode: state.device,
              },
              suggestion
            )
          );
        }
      });
      state.showAnnotations = true;
      saveAnnotations();
      applyState();
      renderAnnotations();
      capture("comparator_ai_annotations_suggested", { count: suggestions.length });
    }

    function renderHeatmaps() {
      ["old", "new"].forEach(function (side) {
        var layer = frameEls[side].querySelector(".cc-heatmap-layer");
        layer.innerHTML = "";
        if (!state.conversionView) return;
        (data.heatmapAggregates || [])
          .filter(function (point) {
            return point.side === side && point.sampleSize >= 30;
          })
          .forEach(function (point) {
            var marker = document.createElement("span");
            marker.className = "cc-heat";
            marker.style.left = point.x * 100 + "%";
            marker.style.top = point.y * 100 + "%";
            marker.style.setProperty("--cc-heat-size", 54 + point.intensity * 90 + "px");
            marker.title = point.label + " - " + point.sampleSize + " samples";
            layer.appendChild(marker);
          });
      });
    }

    function toggleSaliency() {
      state.saliencyView = !state.saliencyView;
      if (state.saliencyView && !state.saliencyLoaded) {
        requestIdle(function () {
          state.saliencyLoaded = true;
          ["old", "new"].forEach(function (side) {
            var layer = frameEls[side].querySelector(".cc-saliency-layer");
            layer.innerHTML = '<span class="cc-saliency-hot a"></span><span class="cc-saliency-hot b"></span><span class="cc-saliency-hot c"></span>';
          });
          applyState();
        });
      }
      applyState();
    }

    function toggleRecording() {
      if (!state.recording && root.dataset.recordingConsent !== "true") return;
      state.recording = !state.recording;
      var button = root.querySelector('[data-cc-action="record"]');
      if (state.recording) {
        state.recordingStartedAt = now();
        state.recordedEvents = [];
        button.textContent = "Stop";
        capture("comparator_recording_started", { consent: true });
      } else {
        capture("comparator_recording_stopped", { count: state.recordedEvents.length });
        localStorage.setItem(storageKey(root, "recording"), JSON.stringify(state.recordedEvents));
        button.textContent = "Record";
      }
    }

    function playRecording() {
      var events = state.recordedEvents;
      if (!events.length) {
        try {
          events = JSON.parse(localStorage.getItem(storageKey(root, "recording")) || "[]");
        } catch {
          events = [];
        }
      }
      recordingPanel.hidden = false;
      recordingEvents.innerHTML = events.length
        ? events
            .map(function (event) {
              return '<button type="button" data-offset="' + event.offsetMs + '">' + event.offsetMs + " ms - " + escapeText(event.type) + "</button>";
            })
            .join("")
        : "<p>No recording is available yet.</p>";
      if (!events.length) return;
      var started = now();
      events.forEach(function (event) {
        window.setTimeout(function () {
          applyRecordedEvent(event);
        }, Math.max(0, event.offsetMs - (now() - started)));
      });
      capture("comparator_recording_playback_started", { count: events.length });
    }

    function applyRecordedEvent(event) {
      if (event.type === "comparator_dragged" && event.props.finalRatio != null) {
        setSplit(event.props.finalRatio * 100, false);
      }
      if (event.type === "comparator_mode_changed" && event.props.mode) {
        state.mode = event.props.mode;
        applyState();
      }
      if (event.type === "comparator_device_changed" && event.props.device) {
        state.device = event.props.device;
        applyState();
      }
      if (event.type === "comparator_pair_changed") {
        setPair(event.props.left, event.props.right, true);
      }
    }

    function startCoBrowse() {
      if (!("BroadcastChannel" in window)) {
        health.textContent = "Co-browse needs BroadcastChannel support in this browser.";
        return;
      }
      var room = new URLSearchParams(window.location.search).get("room") || "demo";
      if (state.channel) state.channel.close();
      state.channel = new BroadcastChannel("cc-cobrowse-" + room);
      root.dataset.cobrowse = "true";
      health.textContent = "Co-browse room " + room + " is active in this browser profile.";
      state.channel.addEventListener("message", function (event) {
        var message = event.data || {};
        if (message.from === state.participantId) return;
        if (message.type === "cursor") {
          state.remoteCursors[message.from] = message.cursor;
          renderRemoteCursors();
        }
        if (message.type === "state") {
          suppressBroadcast = true;
          applyRemoteState(message.state);
          suppressBroadcast = false;
        }
      });
      broadcastState("join");
      capture("comparator_cobrowse_started", { room: room });
    }

    function applyRemoteState(remoteState) {
      state.pair = remoteState.pair || state.pair;
      state.mode = remoteState.mode || state.mode;
      state.device = remoteState.device || state.device;
      state.split = typeof remoteState.split === "number" ? remoteState.split : state.split;
      state.activeTab = remoteState.activeTab || state.activeTab;
      state.scroll = remoteState.scroll || state.scroll;
      setPair(state.pair[0], state.pair[1], true);
      applyState();
      ["old", "new"].forEach(function (side) {
        postTo(side, { kind: "cc:scroll-set", ratio: state.scroll[side] || 0 });
      });
    }

    function renderRemoteCursors() {
      cursorLayer.innerHTML = "";
      Object.keys(state.remoteCursors).forEach(function (id) {
        var cursor = state.remoteCursors[id];
        var marker = document.createElement("span");
        marker.className = "cc-cursor";
        marker.style.left = cursor.x * 100 + "%";
        marker.style.top = cursor.y * 100 + "%";
        marker.textContent = cursor.name || "Guest";
        cursorLayer.appendChild(marker);
      });
    }
  }

  ready(function () {
    var data = parseDemoData();
    if (!data) return;
    document.querySelectorAll(".cc-comparator").forEach(function (root) {
      createComparator(root, data);
    });
  });
})();
