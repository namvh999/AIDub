(() => {
  if (window.__aiVideoTranslatorYoutubeMainWorldLoaded) {
    return;
  }
  window.__aiVideoTranslatorYoutubeMainWorldLoaded = true;

  const TOGGLE_EVENT = "__ai_video_translator_youtube_filter_toggle__";
  let enabled = true;
  let watcherTimer = null;
  let observer = null;
  let isHandlingAd = false;
  let originalMuted = false;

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

  function dismissAntiAdblockModal() {
    const enforcements = document.querySelectorAll(
      "ytd-enforcement-message-view-model, tp-yt-paper-dialog:has(ytd-enforcement-message-view-model)"
    );
    if (!enforcements.length) {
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

    const player = document.getElementById("movie_player") || document.querySelector("#movie_player");
    if (player && typeof player.playVideo === "function") {
      try {
        player.playVideo();
      } catch {}
    }

    const video = player?.querySelector("video") || document.querySelector("video");
    if (video && video.paused) {
      video.play().catch(() => {});
    }
  }

  function handleInStreamAds() {
    const player = document.getElementById("movie_player") || document.querySelector("#movie_player");
    if (!player) {
      return;
    }

    const isAd = player.classList.contains("ad-showing");
    const video = player.querySelector("video") || document.querySelector("video");

    if (isAd) {
      if (!isHandlingAd) {
        isHandlingAd = true;
        originalMuted = video ? video.muted : false;
      }

      // 1. Call native YouTube player skipAd if available
      if (typeof player.skipAd === "function") {
        try {
          player.skipAd();
        } catch {}
      }

      // 2. Click any skip button immediately
      const skipButtons = player.querySelectorAll(
        ".ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, [class*='ytp-ad-skip'], button[id^='skip-button']"
      );
      for (const btn of skipButtons) {
        try {
          btn.click();
        } catch {}
      }

      // 3. For video element: mute during ad, and speed up only if not a live stream
      if (video) {
        try {
          video.muted = true;
          const isLive = isLiveStream(player, video);
          if (!isLive) {
            // Safe 4x speed for VOD ads without seek
            if (video.playbackRate < 4) {
              video.playbackRate = 4;
            }
          } else {
            // Live streams MUST remain at 1x to avoid buffer exhaustion
            if (video.playbackRate !== 1) {
              video.playbackRate = 1;
            }
          }
          if (video.paused) {
            video.play().catch(() => {});
          }
        } catch {}
      }
    } else {
      // Restore normal playback state when ad ends
      if (isHandlingAd) {
        isHandlingAd = false;
        if (video) {
          try {
            if (video.playbackRate !== 1) {
              video.playbackRate = 1;
            }
            video.muted = originalMuted;
          } catch {}
        }
      }
    }
  }

  function processWatchTasks() {
    if (!enabled) {
      return;
    }
    dismissAntiAdblockModal();
    handleInStreamAds();
  }

  function start() {
    if (watcherTimer !== null) {
      return;
    }
    processWatchTasks();
    watcherTimer = setInterval(processWatchTasks, 200);
    observer = new MutationObserver(processWatchTasks);
    if (document.documentElement) {
      observer.observe(document.documentElement, { childList: true, subtree: true });
    }
  }

  function stop() {
    if (watcherTimer !== null) {
      clearInterval(watcherTimer);
      watcherTimer = null;
    }
    if (observer) {
      observer.disconnect();
      observer = null;
    }
  }

  window.addEventListener(TOGGLE_EVENT, (event) => {
    enabled = event.detail?.enabled === true;
    if (enabled) {
      start();
    } else {
      stop();
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
