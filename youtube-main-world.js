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
      isHandlingAd = true;

      // 1. Call native YouTube player skipAd if available
      if (typeof player.skipAd === "function") {
        try {
          player.skipAd();
        } catch {}
      }

      // 2. Click skip buttons immediately
      const skipButtons = player.querySelectorAll(
        ".ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, [class*='ytp-ad-skip'], button[id^='skip-button']"
      );
      for (const btn of skipButtons) {
        try {
          btn.click();
        } catch {}
      }

      // 3. Fast-forward the ad video safely
      if (video) {
        try {
          video.muted = true;
          if (isFinite(video.duration) && video.duration > 0 && video.currentTime < video.duration - 0.2) {
            video.currentTime = video.duration - 0.1;
          }
          if (video.playbackRate < 8) {
            video.playbackRate = 8;
          }
          if (video.paused) {
            video.play().catch(() => {});
          }
        } catch {}
      }
    } else {
      // When ad is no longer active, restore normal video playback
      if (isHandlingAd) {
        isHandlingAd = false;
        if (video) {
          try {
            if (video.playbackRate > 2) {
              video.playbackRate = 1;
            }
            video.muted = false;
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
