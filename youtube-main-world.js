(() => {
  if (window.__aiVideoTranslatorYoutubeMainWorldLoaded) {
    return;
  }
  window.__aiVideoTranslatorYoutubeMainWorldLoaded = true;

  const TOGGLE_EVENT = "__ai_video_translator_youtube_filter_toggle__";
  let enabled = true;
  let watcherTimer = null;
  let observer = null;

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

    // ONLY consider ad active if player has ad-showing class
    const isAd = player.classList.contains("ad-showing");
    if (!isAd) {
      return;
    }

    // Call native YouTube player skipAd if available
    if (typeof player.skipAd === "function") {
      try {
        player.skipAd();
      } catch {}
    }

    // Speed up and mute the ad
    const video = player.querySelector("video") || document.querySelector("video");
    if (video) {
      try {
        video.muted = true;
        video.playbackRate = 16;
      } catch {}
    }

    // Click skip buttons
    const skipButtons = player.querySelectorAll(
      ".ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, [class*='ytp-ad-skip'], button[id^='skip-button']"
    );
    for (const btn of skipButtons) {
      try {
        btn.click();
      } catch {}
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
