(() => {
  if (window.__aiVideoTranslatorYoutubeAdFilterLoaded) {
    return;
  }
  window.__aiVideoTranslatorYoutubeAdFilterLoaded = true;

  const STYLE_ID = "__ai_video_translator_youtube_ad_filter";
  const AD_SELECTORS = [
    "ytd-ad-slot-renderer",
    "ytd-in-feed-ad-layout-renderer",
    "ytd-banner-promo-renderer",
    "ytd-banner-promo-renderer-v2",
    "ytd-promoted-sparkles-web-renderer",
    "ytd-compact-promoted-item-renderer",
    "ytd-statement-banner-renderer",
    "#player-ads",
    "#masthead-ad",
    ".ytd-merch-shelf-renderer",
    ".ytp-ad-image-overlay",
    ".ytp-ad-text-overlay"
  ];
  const SKIP_BUTTON_SELECTORS = [
    ".ytp-ad-skip-button",
    ".ytp-ad-skip-button-modern",
    ".ytp-skip-ad-button",
    "[class*='ytp-ad-skip']",
    "button[aria-label]",
    "[role='button'][aria-label]",
    "button[title]",
    "[role='button'][title]",
    "button[id^='skip-button']"
  ];
  const AD_SURFACE_SELECTORS = [
    "[class*='ytp-ad-badge']",
    ".ytp-ad-player-overlay-layout__ad-info-container",
    ".ytp-ad-player-overlay-layout__skip-or-preview-container",
    ".ytp-ad-persistent-progress-bar-container"
  ];
  const ANTI_ADBLOCK_SELECTORS = [
    "ytd-enforcement-message-view-model",
    "ytd-player-error-message-renderer",
    ".ytp-error"
  ];
  const MAIN_WORLD_TOGGLE_EVENT = "__ai_video_translator_youtube_filter_toggle__";
  const MIN_LEAK_VISIBLE_MS = 3000;
  const AD_PLAYBACK_RATE = 4;

  let enabled = false;
  let observer = null;
  let skipTimer = null;
  let adVisibleSince = null;
  let leakNoticeShown = false;
  let adPlaybackActive = false;
  let adVideo = null;
  let originalAdPlayback = null;
  const skipClickTimes = new WeakMap();

  function isLiveStream(player, video) {
    try {
      if (player?.getVideoData?.()?.isLive) {
        return true;
      }
    } catch {}
    if (location.pathname.startsWith("/live")) {
      return true;
    }
    if (document.querySelector(".ytp-live, .ytp-live-badge, ytd-watch-flexy[is-live-stream]")) {
      return true;
    }
    if (video && (video.duration === Infinity || isNaN(video.duration))) {
      return true;
    }
    return false;
  }

  function addStyle() {
    if (!document.documentElement || document.getElementById(STYLE_ID)) {
      return;
    }
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      ${AD_SELECTORS.join(",")} { display: none !important; }
      ytd-enforcement-message-view-model,
      tp-yt-paper-dialog:has(ytd-enforcement-message-view-model),
      ytd-popup-container:has(ytd-enforcement-message-view-model),
      tp-yt-iron-overlay-backdrop {
        display: none !important;
      }
    `;
    document.documentElement.appendChild(style);
  }

  function dismissAntiAdblockModal() {
    if (!enabled) {
      return;
    }
    const enforcements = document.querySelectorAll(
      "ytd-enforcement-message-view-model, tp-yt-paper-dialog:has(ytd-enforcement-message-view-model)"
    );
    if (enforcements.length === 0) {
      return;
    }

    for (const el of enforcements) {
      const dismissBtn = el.querySelector(
        "#dismiss-button, button[aria-label*='Close' i], button[aria-label*='Đóng' i], yt-button-renderer#dismiss-button button, tp-yt-paper-button"
      );
      if (dismissBtn) {
        try {
          dismissBtn.click();
        } catch {}
      }
      el.closest("tp-yt-paper-dialog")?.remove();
      el.remove();
    }

    document.querySelectorAll("tp-yt-iron-overlay-backdrop").forEach((backdrop) => {
      try {
        backdrop.remove();
      } catch {}
    });

    if (document.body && document.body.style.overflow === "hidden") {
      document.body.style.overflow = "auto";
    }

    const video = document.querySelector("#movie_player video, video.html5-main-video");
    if (video && video.paused) {
      video.play().catch(() => {});
    }
  }

  function collectSkipCandidates(player) {
    const candidates = new Set();
    const selectors = SKIP_BUTTON_SELECTORS.join(",");
    const visit = (root) => {
      for (const element of root.querySelectorAll(selectors)) {
        candidates.add(element);
      }
      for (const element of root.querySelectorAll("*")) {
        if (element.shadowRoot) {
          visit(element.shadowRoot);
        }
      }
    };
    visit(player);
    return candidates;
  }

  function isAdActive() {
    const player = document.querySelector("#movie_player");
    return player?.classList.contains("ad-showing") === true;
  }

  function clickSkipButtons() {
    if (!enabled) {
      return;
    }
    const player = document.querySelector("#movie_player");
    if (!player || !isAdActive()) {
      return;
    }

    for (const button of collectSkipCandidates(player)) {
      const label = [
        button.getAttribute("aria-label"),
        button.getAttribute("title"),
        button.textContent
      ].filter(Boolean).join(" ");
      const className = typeof button.className === "string" ? button.className : "";
      const isKnownSkipButton = /ytp-ad-skip/i.test(className)
        || button.id.startsWith("skip-button")
        || SKIP_BUTTON_SELECTORS.slice(0, 3).some((selector) => button.matches(selector));
      if (!isKnownSkipButton && !/(?:skip|bỏ\s+qua)/i.test(label)) {
        continue;
      }

      const lastClick = skipClickTimes.get(button) || 0;
      if (!button.disabled
        && button.getAttribute("aria-disabled") !== "true"
        && isVisible(button)
        && Date.now() - lastClick > 300) {
        skipClickTimes.set(button, Date.now());
        button.click();
        break;
      }
    }
  }

  function isVisible(element) {
    if (!element) {
      return false;
    }
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return rect.width > 0 && rect.height > 0
      && style.display !== "none"
      && style.visibility !== "hidden"
      && Number(style.opacity) > 0;
  }

  function checkAdLeakAndWarnings() {
    if (!enabled) {
      return;
    }
    dismissAntiAdblockModal();

    const player = document.querySelector("#movie_player");
    const visibleAdSurface = AD_SURFACE_SELECTORS.some((selector) =>
      Array.from(player?.querySelectorAll(selector) || []).some(isVisible)
    );
    if (isAdActive() && visibleAdSurface) {
      adVisibleSince ??= Date.now();
      if (!leakNoticeShown && Date.now() - adVisibleSince >= MIN_LEAK_VISIBLE_MS) {
        leakNoticeShown = true;
        console.warn("A YouTube ad surface remains visible; the filter will continue trying to skip or hide it.");
      }
    } else {
      adVisibleSince = null;
    }

    if (!leakNoticeShown) {
      const antiAdblockWarning = ANTI_ADBLOCK_SELECTORS.some((selector) =>
        Array.from(document.querySelectorAll(selector)).some((element) =>
          isVisible(element) && /ad[\s-]?block(?:er|ers)?|adblock/i.test(element.textContent || "")
        )
      );
      if (antiAdblockWarning) {
        leakNoticeShown = true;
        dismissAntiAdblockModal();
      }
    }
  }

  function notifyMainWorld(value) {
    window.dispatchEvent(new CustomEvent(MAIN_WORLD_TOGGLE_EVENT, {
      detail: { enabled: value }
    }));
  }

  function setAdPlaybackActive(value) {
    if (adPlaybackActive === value) {
      return;
    }
    adPlaybackActive = value;
    chrome.runtime.sendMessage({
      type: "YOUTUBE_AD_PLAYBACK_STATE",
      active: value
    }).then((response) => {
      if (!response?.ok) {
        console.warn("Unable to synchronize dubbing with YouTube ad playback:", response?.error);
      }
    }).catch((error) => {
      console.warn("Unable to synchronize dubbing with YouTube ad playback:", error);
    });
  }

  function restoreAdPlayback() {
    if (!adVideo || !originalAdPlayback) {
      adVideo = null;
      originalAdPlayback = null;
      return;
    }
    try {
      adVideo.playbackRate = originalAdPlayback.playbackRate || 1;
      adVideo.muted = originalAdPlayback.muted || false;
    } catch (error) {
      console.warn("Unable to restore YouTube playback after an ad:", error);
    }
    adVideo = null;
    originalAdPlayback = null;
  }

  function accelerateInStreamAd() {
    const player = document.querySelector("#movie_player");
    const adShowing = isAdActive();
    setAdPlaybackActive(adShowing);
    const video = adShowing
      ? (player?.querySelector("video") || document.querySelector("video"))
      : null;
    if (!video) {
      restoreAdPlayback();
      return;
    }
    if (video !== adVideo) {
      restoreAdPlayback();
      adVideo = video;
      originalAdPlayback = {
        playbackRate: video.playbackRate || 1,
        muted: video.muted || false
      };
    }
    try {
      video.muted = true;
      const isLive = isLiveStream(player, video);
      if (!isLive) {
        if (video.playbackRate < AD_PLAYBACK_RATE) {
          video.playbackRate = AD_PLAYBACK_RATE;
        }
      } else {
        if (video.playbackRate !== 1) {
          video.playbackRate = 1;
        }
      }
    } catch (error) {
      console.warn("Unable to speed up a YouTube ad:", error);
    }
  }

  function tick() {
    addStyle();
    dismissAntiAdblockModal();
    clickSkipButtons();
    accelerateInStreamAd();
    checkAdLeakAndWarnings();
  }

  function stop() {
    enabled = false;
    notifyMainWorld(false);
    setAdPlaybackActive(false);
    observer?.disconnect();
    observer = null;
    if (skipTimer !== null) {
      clearInterval(skipTimer);
      skipTimer = null;
    }
    restoreAdPlayback();
    adVisibleSince = null;
    document.getElementById(STYLE_ID)?.remove();
  }

  function start() {
    if (enabled) {
      return;
    }
    enabled = true;
    notifyMainWorld(true);
    addStyle();
    observer = new MutationObserver(tick);
    if (document.documentElement) {
      observer.observe(document.documentElement, { childList: true, subtree: true });
    }
    tick();
    skipTimer = setInterval(tick, 200);
  }

  function setEnabled(value) {
    if (value) {
      start();
    } else {
      stop();
    }
  }

  chrome.runtime.sendMessage({ type: "GET_YOUTUBE_AD_BLOCKING" })
    .then((response) => {
      if (!response?.ok) {
        throw new Error(response?.error || "Không thể đọc cài đặt chặn quảng cáo YouTube.");
      }
      setEnabled(response.enabled);
    })
    .catch((error) => console.warn("Unable to initialize YouTube ad filtering:", error));

  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === "YOUTUBE_AD_BLOCKING_CHANGED") {
      setEnabled(message.enabled === true);
    }
  });

  window.addEventListener("unload", stop, { once: true });
})();
