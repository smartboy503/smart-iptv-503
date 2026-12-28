(function () {
  if (window.__smart503PlayerInit) return;
  window.__smart503PlayerInit = true;

  const css = document.createElement("style");
  css.textContent = `
    #s503-player-shell {
      position: relative;
      width: 100%;
      aspect-ratio: 16 / 9;
      background: #000;
      overflow: hidden;
      border-radius: 10px;
      user-select: none;
    }
    #s503-player-shell.is-full,
    #s503-player-shell:fullscreen,
    #s503-player-shell:-webkit-full-screen {
      position: fixed !important;
      inset: 0 !important;
      width: 100vw !important;
      height: 100dvh !important;
      aspect-ratio: auto !important;
      border-radius: 0 !important;
      z-index: 999999 !important;
    }
    #s503-video {
      width: 100%;
      height: 100%;
      display: block;
      object-fit: cover;
      background: #000;
    }
    #s503-player-shell.fit-contain #s503-video {
      object-fit: contain;
    }
    #s503-controls {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      justify-content: center;
      padding: 10px;
      background: linear-gradient(transparent, rgba(0, 0, 0, 0.88));
      z-index: 20;
      transition: opacity 0.2s ease;
    }
    #s503-player-shell.hide-ui #s503-controls {
      opacity: 0;
      pointer-events: none;
    }
    #s503-controls button {
      background: rgba(18, 24, 38, 0.92);
      color: #fff;
      border: 1px solid rgba(255, 255, 255, 0.25);
      border-radius: 7px;
      padding: 7px 10px;
      font-size: 12px;
      font-weight: 700;
    }
    #s503-drawer {
      position: absolute;
      top: 0;
      right: 0;
      width: min(310px, 82%);
      height: 100%;
      background: rgba(10, 14, 22, 0.96);
      border-left: 1px solid rgba(255, 255, 255, 0.18);
      padding: 10px;
      overflow-y: auto;
      z-index: 30;
    }
    #s503-drawer.hidden { display: none; }
    .s503-ch {
      display: block;
      width: 100%;
      text-align: left;
      padding: 9px;
      margin-bottom: 6px;
      border: 0;
      border-radius: 6px;
      background: #1b2436;
      color: #fff;
      font-size: 12px;
    }
  `;
  document.head.appendChild(css);

  let currentIdx = 0;
  let currentUrl = "";
  let hlsInstance = null;
  let hideTimer = null;

  function getList() {
    if (Array.isArray(window.channels) && window.channels.length) return window.channels;
    if (Array.isArray(window.filteredChannels) && window.filteredChannels.length) return window.filteredChannels;
    return [];
  }

  function buildShell() {
    if (document.getElementById("s503-player-shell")) return;

    const oldVideo = document.querySelector("video");
    const shell = document.createElement("div");
    shell.id = "s503-player-shell";

    const video = document.createElement("video");
    video.id = "s503-video";
    video.playsInline = true;
    video.autoplay = true;
    video.controls = false;
    video.setAttribute("webkit-playsinline", "");

    const controls = document.createElement("div");
    controls.id = "s503-controls";
    controls.innerHTML = `
      <button id="s503Play" type="button">▶ / ❚❚</button>
      <button id="s503Prev" type="button">◀ Ant</button>
      <button id="s503Channels" type="button">Canales</button>
      <button id="s503Next" type="button">Sig ▶</button>
      <button id="s503WVC" type="button">Cast / WVC</button>
      <button id="s503DLNA" type="button">DLNA</button>
      <button id="s503Fit" type="button">Ajuste</button>
      <button id="s503Full" type="button">Full</button>
    `;

    const drawer = document.createElement("aside");
    drawer.id = "s503-drawer";
    drawer.className = "hidden";
    drawer.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;color:#fff;">
        <strong>Canales</strong>
        <button id="s503CloseDrawer" type="button">Cerrar</button>
      </div>
      <div id="s503DrawerList"></div>
    `;

    shell.appendChild(video);
    shell.appendChild(controls);
    shell.appendChild(drawer);

    if (oldVideo && oldVideo.parentElement) {
      oldVideo.parentElement.replaceChild(shell, oldVideo);
    } else {
      document.body.prepend(shell);
    }

    const wake = () => {
      shell.classList.remove("hide-ui");
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => shell.classList.add("hide-ui"), 4000);
    };
    shell.addEventListener("click", wake);
    shell.addEventListener("touchstart", wake, { passive: true });
    wake();

    document.getElementById("s503Play").onclick = (e) => {
      e.stopPropagation();
      video.paused ? video.play().catch(() => {}) : video.pause();
    };
    document.getElementById("s503Prev").onclick = (e) => { e.stopPropagation(); playIndex(currentIdx - 1); };
    document.getElementById("s503Next").onclick = (e) => { e.stopPropagation(); playIndex(currentIdx + 1); };
    document.getElementById("s503Channels").onclick = (e) => { e.stopPropagation(); toggleDrawer(); };
    document.getElementById("s503CloseDrawer").onclick = (e) => { e.stopPropagation(); toggleDrawer(); };
    document.getElementById("s503WVC").onclick = (e) => { e.stopPropagation(); launchWVC(); };
    document.getElementById("s503DLNA").onclick = (e) => { e.stopPropagation(); shareStream(); };
    document.getElementById("s503Fit").onclick = (e) => {
      e.stopPropagation();
      shell.classList.toggle("fit-contain");
    };
    document.getElementById("s503Full").onclick = (e) => {
      e.stopPropagation();
      toggleFullscreen(shell);
    };
  }

  function loadStream(url) {
    const video = document.getElementById("s503-video");
    if (!video || !url) return;
    currentUrl = url;
    window.currentStreamUrl = url;

    if (hlsInstance) {
      hlsInstance.destroy();
      hlsInstance = null;
    }

    if (url.includes(".m3u8") && window.Hls && window.Hls.isSupported()) {
      hlsInstance = new window.Hls();
      hlsInstance.loadSource(url);
      hlsInstance.attachMedia(video);
      hlsInstance.on(window.Hls.Events.MANIFEST_PARSED, () => video.play().catch(() => {}));
    } else {
      video.src = url;
      video.play().catch(() => {});
    }
  }

  function playIndex(idx) {
    const list = getList();
    if (!list.length) return;
    currentIdx = (idx + list.length) % list.length;
    const ch = list[currentIdx];
    const url = ch.url || ch.stream || ch.src || "";
    loadStream(url);
  }

  function toggleDrawer() {
    const drawer = document.getElementById("s503-drawer");
    const box = document.getElementById("s503DrawerList");
    if (!drawer || !box) return;
    drawer.classList.toggle("hidden");
    if (drawer.classList.contains("hidden")) return;

    const list = getList();
    box.innerHTML = "";
    if (!list.length) {
      box.innerHTML = '<div style="color:#cbd5e1;font-size:12px;">Carga una lista primero.</div>';
      return;
    }
    list.forEach((ch, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "s503-ch";
      btn.textContent = ch.name || ch.title || `Canal ${i + 1}`;
      btn.onclick = () => {
        playIndex(i);
        drawer.classList.add("hidden");
      };
      box.appendChild(btn);
    });
  }

  function toggleFullscreen(shell) {
    const isFull = document.fullscreenElement || document.webkitFullscreenElement || shell.classList.contains("is-full");
    if (!isFull) {
      shell.classList.add("is-full");
      const req = shell.requestFullscreen || shell.webkitRequestFullscreen;
      if (req) req.call(shell).catch(() => {});
      if (screen.orientation && screen.orientation.lock) {
        screen.orientation.lock("landscape").catch(() => {});
      }
    } else {
      shell.classList.remove("is-full");
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) exit.call(document).catch(() => {});
    }
  }

  function getActiveUrl() {
    const video = document.getElementById("s503-video");
    return currentUrl || window.currentStreamUrl || (video && (video.currentSrc || video.src)) || "";
  }

  function shareStream() {
    const url = getActiveUrl();
    if (!url) return alert("Primero reproduce un canal.");
    if (navigator.share) {
      navigator.share({ title: "Smart IPTV 503", url }).catch(() => {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(url);
      alert("Enlace copiado.");
    }
  }

  function launchWVC() {
    const url = getActiveUrl();
    if (!url) return alert("Primero reproduce un canal.");
    const scheme = /^https:\/\//i.test(url) ? "https" : "http";
    const clean = url.replace(/^https?:\/\//i, "");
    window.location.href = `intent://${clean}#Intent;scheme=${scheme};package=com.instantbits.cast.webvideo;type=video/*;end`;
    setTimeout(() => shareStream(), 1300);
  }

  window.Smart503Player = { playUrl: loadStream, playIndex };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", buildShell);
  } else {
    buildShell();
  }
})();
