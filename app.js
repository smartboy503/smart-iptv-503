const DEFAULT_PLAYLISTS = [
  {
    name: "Lista Principal 503",
    url: "https://raw.githubusercontent.com/smartboy503/iptv/refs/heads/main/lista.m3u"
  }
];

const STORAGE_KEY = "smart_iptv_503_playlists_v1";
const LAST_KEY = "smart_iptv_503_last_v1";

const video = document.getElementById("video");
const statusBadge = document.getElementById("status-badge");
const nowTitle = document.getElementById("now-title");
const nowGroup = document.getElementById("now-group");
const nowLogo = document.getElementById("now-logo");

const playlistSelect = document.getElementById("playlist-select");
const playlistNameInput = document.getElementById("playlist-name");
const m3uUrlInput = document.getElementById("m3u-url");
const btnAddPlaylist = document.getElementById("btn-add-playlist");
const btnDeletePlaylist = document.getElementById("btn-delete-playlist");

const searchInput = document.getElementById("search-input");
const categoriesEl = document.getElementById("categories");
const channelsEl = document.getElementById("channels");
const currentCategoryEl = document.getElementById("current-category");
const channelCountEl = document.getElementById("channel-count");

const sidebar = document.getElementById("sidebar");
const btnToggleMenu = document.getElementById("btn-toggle-menu");
const btnFs = document.getElementById("btn-fs");

let hls = null;
let playlists = [];
let channels = [];
let activeCategory = "Todos";
let activeChannelUrl = "";

function setStatus(text) {
  if (!text) {
    statusBadge.style.display = "none";
    statusBadge.textContent = "";
    return;
  }
  statusBadge.style.display = "block";
  statusBadge.textContent = text;
}

function loadPlaylists() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (Array.isArray(saved) && saved.length > 0) {
      playlists = saved;
    } else {
      playlists = [...DEFAULT_PLAYLISTS];
    }
  } catch {
    playlists = [...DEFAULT_PLAYLISTS];
  }
}

function savePlaylists() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(playlists));
}

function renderPlaylistSelect(selectedIndex = 0) {
  playlistSelect.innerHTML = "";
  playlists.forEach((p, idx) => {
    const opt = document.createElement("option");
    opt.value = String(idx);
    opt.textContent = p.name;
    if (idx === selectedIndex) opt.selected = true;
    playlistSelect.appendChild(opt);
  });
}

function parseM3U(content) {
  const lines = content.split(/\r?\n/);
  const list = [];
  let current = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith("#EXTINF:")) {
      const logoMatch = line.match(/tvg-logo="([^"]*)"/i);
      const groupMatch = line.match(/group-title="([^"]*)"/i);
      const commaIdx = line.lastIndexOf(",");
      const name = commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : "Canal";

      current = {
        name: name || "Canal",
        logo: logoMatch ? logoMatch[1].trim() : "",
        group: groupMatch && groupMatch[1].trim() ? groupMatch[1].trim() : "General",
        url: ""
      };
    } else if (!line.startsWith("#") && current) {
      current.url = line;
      list.push(current);
      current = null;
    }
  }
  return list;
}

function renderCategories() {
  const groups = ["Todos", ...new Set(channels.map((c) => c.group))];
  categoriesEl.innerHTML = "";

  groups.forEach((group) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cat-btn" + (group === activeCategory ? " active" : "");
    btn.textContent = group;
    btn.addEventListener("click", () => {
      activeCategory = group;
      renderCategories();
      renderChannels();
    });
    categoriesEl.appendChild(btn);
  });
}

function renderChannels() {
  const q = searchInput.value.trim().toLowerCase();
  const filtered = channels.filter((ch) => {
    const matchCat = activeCategory === "Todos" || ch.group === activeCategory;
    const matchQuery = !q || ch.name.toLowerCase().includes(q) || ch.group.toLowerCase().includes(q);
    return matchCat && matchQuery;
  });

  currentCategoryEl.textContent = activeCategory;
  channelCountEl.textContent = `${filtered.length} canales`;
  channelsEl.innerHTML = "";

  if (filtered.length === 0) {
    channelsEl.innerHTML = '<div class="empty">No hay canales para mostrar.</div>';
    return;
  }

  filtered.forEach((ch) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "ch-item" + (ch.url === activeChannelUrl ? " active" : "");

    if (ch.logo) {
      const img = document.createElement("img");
      img.src = ch.logo;
      img.alt = ch.name;
      img.loading = "lazy";
      img.onerror = () => { img.style.display = "none"; };
      item.appendChild(img);
    }

    const span = document.createElement("span");
    span.textContent = ch.name;
    item.appendChild(span);

    item.addEventListener("click", () => playChannel(ch));
    channelsEl.appendChild(item);
  });
}

function playChannel(ch) {
  activeChannelUrl = ch.url;
  nowTitle.textContent = ch.name;
  nowGroup.textContent = ch.group;

  if (ch.logo) {
    nowLogo.src = ch.logo;
    nowLogo.style.display = "block";
    nowLogo.onerror = () => { nowLogo.style.display = "none"; };
  } else {
    nowLogo.style.display = "none";
  }

  localStorage.setItem(LAST_KEY, JSON.stringify({
    playlistIdx: Number(playlistSelect.value) || 0,
    channel: ch
  }));

  renderChannels();
  setStatus("Cargando señal...");

  if (hls) {
    hls.destroy();
    hls = null;
  }

  const isHls = ch.url.includes(".m3u8");
  if (isHls && window.Hls && window.Hls.isSupported()) {
    hls = new window.Hls({ enableWorker: true, lowLatencyMode: true });
    hls.loadSource(ch.url);
    hls.attachMedia(video);
    hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
      setStatus("");
      video.play().catch(() => {});
    });
    hls.on(window.Hls.Events.ERROR, (_, data) => {
      if (data.fatal) {
        setStatus("Error de señal o CORS");
      }
    });
  } else {
    video.src = ch.url;
    video.play().then(() => setStatus("")).catch(() => setStatus("Toca play para iniciar"));
  }
}

async function loadPlaylistAt(index, restoreChannel = null) {
  const target = playlists[index];
  if (!target) return;

  renderPlaylistSelect(index);
  setStatus("Cargando lista M3U...");
  activeCategory = "Todos";

  try {
    const res = await fetch(target.url, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    channels = parseM3U(text);
    renderCategories();
    renderChannels();
    setStatus(channels.length ? "" : "Lista vacía");

    if (restoreChannel && restoreChannel.url) {
      const found = channels.find((c) => c.url === restoreChannel.url) || restoreChannel;
      playChannel(found);
    }
  } catch (err) {
    channels = [];
    renderCategories();
    renderChannels();
    setStatus(`No se pudo cargar la lista (${err.message})`);
  }
}

btnAddPlaylist.addEventListener("click", () => {
  const url = m3uUrlInput.value.trim();
  const name = playlistNameInput.value.trim() || `Lista ${playlists.length + 1}`;
  if (!url) return;

  playlists.push({ name, url });
  savePlaylists();
  const newIdx = playlists.length - 1;
  playlistNameInput.value = "";
  m3uUrlInput.value = "";
  loadPlaylistAt(newIdx);
});

btnDeletePlaylist.addEventListener("click", () => {
  if (playlists.length <= 1) {
    setStatus("Deja al menos una lista");
    return;
  }
  const idx = Number(playlistSelect.value) || 0;
  playlists.splice(idx, 1);
  savePlaylists();
  loadPlaylistAt(0);
});

playlistSelect.addEventListener("change", () => {
  loadPlaylistAt(Number(playlistSelect.value) || 0);
});

searchInput.addEventListener("input", renderChannels);

btnToggleMenu.addEventListener("click", () => {
  sidebar.classList.toggle("hidden");
});

btnFs.addEventListener("click", async () => {
  const wrap = document.querySelector(".video-wrap");
  try {
    if (!document.fullscreenElement) {
      await (wrap.requestFullscreen || video.requestFullscreen).call(wrap);
    } else {
      await document.exitFullscreen();
    }
  } catch {}
});

video.addEventListener("playing", () => setStatus(""));
video.addEventListener("waiting", () => setStatus("Búfer..."));

loadPlaylists();
let lastSaved = null;
try {
  lastSaved = JSON.parse(localStorage.getItem(LAST_KEY));
} catch {}

const startIdx = lastSaved && typeof lastSaved.playlistIdx === "number" && playlists[lastSaved.playlistIdx]
  ? lastSaved.playlistIdx
  : 0;

loadPlaylistAt(startIdx, lastSaved ? lastSaved.channel : null);
