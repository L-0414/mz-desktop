import { invoke } from "@tauri-apps/api/core";

const BASE_URL = "http://43.143.14.78";
const GAME_TYPE = "梦幻模拟战";

function isTauri() {
  return Boolean(window.__TAURI_INTERNALS__);
}

function buildUrl(pathname, params = {}) {
  const url = new URL(pathname, BASE_URL);
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null) return;
    url.searchParams.set(key, String(value));
  });
  url.searchParams.set("_", String(Date.now()));
  return url.toString();
}

async function fetchJson(pathname, params) {
  const response = await fetch(buildUrl(pathname, params), {
    headers: {
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${response.statusText}`);
  }

  return response.json();
}

function normalizeCard(card) {
  const src = String(card.src || "").replaceAll("\\", "/");
  const imageUrl = src ? `${BASE_URL}${src.startsWith("/") ? "" : "/"}${src}` : "";

  return {
    ...card,
    imageUrl,
    heroes: String(card.zh || "")
      .split("-")
      .map((name) => name.trim())
      .filter(Boolean),
    extras: String(card.ck || "")
      .split("|")
      .map((name) => name.trim())
      .filter(Boolean),
  };
}

export async function getCards(filters) {
  const request = {
    limit: filters.limit ?? 20,
    offset: filters.offset ?? 0,
    heroes: filters.heroes ?? [],
    server: filters.server ?? "",
    platform: filters.platform ?? "",
    count: filters.count ?? "",
    keyword: filters.keyword ?? "",
    sort: filters.sort ?? "",
  };

  const payload = isTauri()
    ? await invoke("get_cards", { filters: request })
    : await fetchJson("/getCardList", {
        limit: request.limit,
        offset: request.offset,
        ssr: request.heroes.length ? JSON.stringify(request.heroes) : "",
        server: request.server,
        terrace: request.platform,
        type: GAME_TYPE,
        number: request.count,
        bh: request.keyword,
        sort: request.sort,
      });

  return {
    total: Number(payload.total || 0),
    rows: Array.isArray(payload.rows) ? payload.rows.map(normalizeCard) : [],
  };
}

export async function getServers() {
  const payload = isTauri()
    ? await invoke("get_servers")
    : await fetchJson("/getServer", { type: GAME_TYPE });

  return {
    defaultServer: payload.Default || "",
    rows: Array.isArray(payload.rows) ? payload.rows : [],
  };
}

export async function getHeroes() {
  const payload = isTauri()
    ? await invoke("get_heroes")
    : await fetchJson("/getSsr", { type: GAME_TYPE });

  return Array.isArray(payload.rows) ? payload.rows : [];
}
