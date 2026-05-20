import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronsUpDown,
  CircleAlert,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";
import { getCards, getHeroes, getServers } from "./api.js";

const PAGE_SIZE = 20;

const platforms = [
  { label: "不限", value: "" },
  { label: "安卓", value: "安卓" },
  { label: "苹果", value: "苹果" },
];

const sortOptions = [
  { label: "默认", value: "" },
  { label: "等级", value: "等级" },
  { label: "SSR数量", value: "SSR数量" },
  { label: "剩余抽数", value: "剩余抽数" },
  { label: "汉堡数量", value: "汉堡数量" },
  { label: "皮肤礼包", value: "皮肤礼包" },
  { label: "皮肤卷", value: "皮肤卷" },
  { label: "新手助力", value: "新手助力" },
];

const countOptions = Array.from({ length: 19 }, (_, index) => String(index + 1));
const defaultPinnedServers = ["乘风破浪"];

const initialFilters = {
  keyword: "",
  platform: "",
  server: defaultPinnedServers[0] || "",
  count: "",
  sort: "",
  heroes: [],
};

const heroGroupsKey = "mz.heroGroups";
const legacyFavoriteHeroesKey = "mz.favoriteHeroes";
const pinnedServersKey = "mz.pinnedServers";

function createHeroGroup(name, heroes = []) {
  return {
    id: `group-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name,
    heroes,
  };
}

function cleanHeroNames(names) {
  return Array.from(
    new Set(
      names
        .filter((name) => typeof name === "string")
        .map((name) => name.trim())
        .filter(Boolean),
    ),
  );
}

function readPinnedServers() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(pinnedServersKey) || "[]");
    return Array.isArray(parsed) ? cleanHeroNames([...defaultPinnedServers, ...parsed]) : defaultPinnedServers;
  } catch {
    return defaultPinnedServers;
  }
}

function readHeroGroups() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(heroGroupsKey) || "[]");
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed
        .map((group) => ({
          id: typeof group.id === "string" ? group.id : createHeroGroup("英雄组").id,
          name: typeof group.name === "string" && group.name.trim() ? group.name.trim() : "英雄组",
          heroes: cleanHeroNames(Array.isArray(group.heroes) ? group.heroes : []),
        }))
        .filter((group) => group.heroes.length > 0 || group.name);
    }

    const legacy = JSON.parse(window.localStorage.getItem(legacyFavoriteHeroesKey) || "[]");
    const legacyHeroes = Array.isArray(legacy) ? cleanHeroNames(legacy) : [];
    return legacyHeroes.length > 0 ? [createHeroGroup("默认组", legacyHeroes)] : [createHeroGroup("默认组")];
  } catch {
    return [createHeroGroup("默认组")];
  }
}

function normalizeHeroInput(value, heroes) {
  const input = value.trim();
  if (!input) return "";
  const matchedHero = heroes.find((hero) => hero.name === input);
  return matchedHero ? matchedHero.name : input;
}

function displayExpire(value) {
  return Number(value) === 1 ? "已过期" : value || "无";
}

async function notifyDataAvailable(total, filters) {
  if (!window.__TAURI_INTERNALS__) return;

  try {
    let permissionGranted = await isPermissionGranted();
    if (!permissionGranted) {
      const permission = await requestPermission();
      permissionGranted = permission === "granted";
    }

    if (!permissionGranted) return;

    const serverText = filters.server ? `区服：${filters.server}` : "不限区服";
    const heroText = filters.heroes?.length ? `，SSR：${filters.heroes.slice(0, 3).join("、")}` : "";
    sendNotification({
      title: "发现新数据",
      body: `${serverText}${heroText}，现在有 ${total} 条结果。`,
    });
  } catch (notificationError) {
    console.warn("notification failed", notificationError);
  }
}

async function notifyGroupDataAvailable(group, total, filters) {
  if (!window.__TAURI_INTERNALS__) return;

  try {
    let permissionGranted = await isPermissionGranted();
    if (!permissionGranted) {
      const permission = await requestPermission();
      permissionGranted = permission === "granted";
    }

    if (!permissionGranted) return;

    const serverText = filters.server ? `区服：${filters.server}` : "不限区服";
    sendNotification({
      title: `英雄组有新数据：${group.name}`,
      body: `${serverText}，${group.heroes.join("、")}，现在有 ${total} 条结果。`,
    });
  } catch (notificationError) {
    console.warn("notification failed", notificationError);
  }
}

function Stat({ label, value, tone = "plain" }) {
  return (
    <div className={`stat stat-${tone}`}>
      <span>{label}</span>
      <strong>{value || "无"}</strong>
    </div>
  );
}

function HeroChips({ heroes, dense = false }) {
  const visible = dense ? heroes.slice(0, 7) : heroes;
  const extra = heroes.length - visible.length;

  return (
    <div className="chip-row">
      {visible.map((hero) => (
        <span className="hero-chip" key={hero}>
          {hero}
        </span>
      ))}
      {extra > 0 ? <span className="hero-chip more-chip">+{extra}</span> : null}
    </div>
  );
}

function AccountCard({ card }) {
  return (
    <article className="account-card">
      <div className="card-head">
        <div>
          <div className="card-id">#{card.Id}</div>
          <h3>{card.qf}</h3>
        </div>
        <span className={`platform-badge ${card.pt === "苹果" ? "ios" : "android"}`}>
          {card.pt}
        </span>
      </div>

      <div className="metrics">
        <Stat label="SSR" value={card.sl} tone="hot" />
        <Stat label="抽数" value={card.cs} tone="cool" />
        <Stat label="等级" value={card.dj} />
        <Stat label="汉堡" value={card.jb} />
      </div>

      <HeroChips heroes={card.heroes} dense />

      <div className="card-grid">
        <span>主线</span>
        <strong>{card.zjjd || "无"}</strong>
        <span>许愿池</span>
        <strong>{displayExpire(card.xyc)}</strong>
        <span>新手助力</span>
        <strong>{displayExpire(card.xszl)}</strong>
        <span>皮肤卷</span>
        <strong>{card.j1 ?? "无"}</strong>
      </div>

      {card.extras.length > 0 ? (
        <div className="extra-line">
          <span>其他</span>
          <HeroChips heroes={card.extras} dense />
        </div>
      ) : null}
    </article>
  );
}

function SelectField({ label, value, onChange, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      <div className="select-wrap">
        <select value={value} onChange={(event) => onChange(event.target.value)}>
          {children}
        </select>
        <ChevronDown size={16} aria-hidden="true" />
      </div>
    </label>
  );
}

function getPageItems(currentPage, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  if (currentPage <= 4) {
    return [1, 2, 3, 4, 5, "...", totalPages];
  }

  if (currentPage >= totalPages - 3) {
    return [1, "...", totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
  }

  return [1, "...", currentPage - 1, currentPage, currentPage + 1, "...", totalPages];
}

function formatClockTime(date = new Date()) {
  return new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(date);
}

function getGroupMonitorFilters(group, baseFilters) {
  return {
    ...baseFilters,
    keyword: "",
    count: "",
    sort: "",
    heroes: cleanHeroNames(group.heroes),
    limit: 1,
    offset: 0,
  };
}

function getGroupMonitorKey(group, monitorFilters) {
  return JSON.stringify({
    groupId: group.id,
    server: monitorFilters.server || "",
    platform: monitorFilters.platform || "",
    heroes: cleanHeroNames(monitorFilters.heroes || []),
  });
}

function isGroupMonitorKeyForGroup(key, groupId) {
  try {
    return JSON.parse(key).groupId === groupId;
  } catch {
    return false;
  }
}

function App() {
  const [filters, setFilters] = useState(initialFilters);
  const [servers, setServers] = useState([]);
  const [heroes, setHeroes] = useState([]);
  const [serverDraft, setServerDraft] = useState("");
  const [pinnedServers, setPinnedServers] = useState(readPinnedServers);
  const [groupDraft, setGroupDraft] = useState("");
  const [heroDraft, setHeroDraft] = useState("");
  const [heroGroups, setHeroGroups] = useState(readHeroGroups);
  const [activeGroupId, setActiveGroupId] = useState("");
  const [cards, setCards] = useState([]);
  const [total, setTotal] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState("");
  const [groupCheckedAt, setGroupCheckedAt] = useState({});
  const [groupUpdateMarkers, setGroupUpdateMarkers] = useState({});
  const [autoRefresh, setAutoRefresh] = useState(true);
  const filtersRef = useRef(filters);
  const emptyResultWatchRef = useRef(false);
  const heroGroupsRef = useRef(heroGroups);
  const groupMonitorTotalsRef = useRef(new Map());
  const groupExpectationTotalsRef = useRef(new Map());
  const resultsRef = useRef(null);

  useEffect(() => {
    filtersRef.current = filters;
  }, [filters]);

  useEffect(() => {
    heroGroupsRef.current = heroGroups;
  }, [heroGroups]);

  useEffect(() => {
    window.localStorage.setItem(heroGroupsKey, JSON.stringify(heroGroups));
  }, [heroGroups]);

  useEffect(() => {
    window.localStorage.setItem(pinnedServersKey, JSON.stringify(pinnedServers));
  }, [pinnedServers]);

  useEffect(() => {
    setPinnedServers((current) => cleanHeroNames([...defaultPinnedServers, ...current]));
  }, []);

  useEffect(() => {
    if (heroGroups.length === 0) return;
    if (activeGroupId && !heroGroups.some((group) => group.id === activeGroupId)) {
      setActiveGroupId("");
    }
  }, [activeGroupId, heroGroups]);

  useEffect(() => {
    let ignore = false;

    async function loadMeta() {
      try {
        const [serverPayload, heroPayload] = await Promise.all([getServers(), getHeroes()]);
        if (ignore) return;
        setServers(serverPayload.rows);
        setHeroes(heroPayload);
        setFilters((current) => {
          if (current.server) return current;

          return {
            ...current,
            server: defaultPinnedServers[0] || pinnedServers[0] || serverPayload.rows[0]?.server || "",
          };
        });
      } catch (loadError) {
        if (!ignore) {
          setError(loadError.message || "筛选项加载失败");
        }
      }
    }

    loadMeta();
    return () => {
      ignore = true;
    };
  }, []);

  async function loadCards(nextFilters = filtersRef.current, page = currentPage, source = "query") {
    const offset = (page - 1) * PAGE_SIZE;
    setStatus("loading");
    setError("");

    try {
      const payload = await getCards({
        ...nextFilters,
        limit: PAGE_SIZE,
        offset,
      });

      setTotal(payload.total);
      setCards(payload.rows);
      setCurrentPage(page);

      if (offset === 0) {
        const wasWatchingEmptyResult = emptyResultWatchRef.current;
        if (payload.total === 0) {
          emptyResultWatchRef.current = true;
        } else {
          if (source === "auto" && wasWatchingEmptyResult) {
            void notifyDataAvailable(payload.total, nextFilters);
          }
          emptyResultWatchRef.current = false;
        }
      }

      setLastUpdated(formatClockTime());
    } catch (loadError) {
      setError(loadError.message || "数据加载失败");
    } finally {
      setStatus("idle");
    }
  }

  function scrollResultsToTop() {
    if (resultsRef.current) {
      resultsRef.current.scrollTop = 0;
    }
  }

  function changePage(page) {
    if (isLoading || page === currentPage) return;

    scrollResultsToTop();
    loadCards(filtersRef.current, page, "pagination");
  }

  function clearGroupExpectation(groupId) {
    for (const key of groupMonitorTotalsRef.current.keys()) {
      if (isGroupMonitorKeyForGroup(key, groupId)) {
        groupMonitorTotalsRef.current.delete(key);
      }
    }

    for (const key of groupExpectationTotalsRef.current.keys()) {
      if (isGroupMonitorKeyForGroup(key, groupId)) {
        groupExpectationTotalsRef.current.delete(key);
      }
    }

    setGroupUpdateMarkers((current) => {
      const next = {};
      Object.entries(current).forEach(([key, marker]) => {
        if (marker.groupId !== groupId) {
          next[key] = marker;
        }
      });
      return next;
    });
  }

  async function resetGroupExpectation(group, baseFilters = filtersRef.current) {
    if (group.heroes.length < 2) {
      clearGroupExpectation(group.id);
      return;
    }

    const monitorFilters = getGroupMonitorFilters(group, baseFilters);
    const monitorKey = getGroupMonitorKey(group, monitorFilters);
    const knownTotal = groupMonitorTotalsRef.current.get(monitorKey);

    if (knownTotal !== undefined) {
      groupExpectationTotalsRef.current.set(monitorKey, knownTotal);
    }

    setGroupUpdateMarkers((current) => {
      if (!current[monitorKey]) return current;
      const next = { ...current };
      delete next[monitorKey];
      return next;
    });

    try {
      const payload = await getCards(monitorFilters);
      groupExpectationTotalsRef.current.set(monitorKey, payload.total);
      groupMonitorTotalsRef.current.set(monitorKey, payload.total);
    } catch (baselineError) {
      console.warn("group expectation baseline failed", baselineError);
    }
  }

  async function monitorHeroGroups(nextFilters = filtersRef.current) {
    const eligibleGroups = heroGroupsRef.current.filter((group) => group.heroes.length >= 2);

    if (eligibleGroups.length === 0) {
      groupMonitorTotalsRef.current.clear();
      return;
    }

    const activeKeys = new Set();
    const checkedAt = formatClockTime();

    const monitorResults = await Promise.allSettled(
      eligibleGroups.map(async (group) => {
        const monitorFilters = getGroupMonitorFilters(group, nextFilters);
        const monitorKey = getGroupMonitorKey(group, monitorFilters);

        activeKeys.add(monitorKey);
        const payload = await getCards(monitorFilters);
        const previousTotal = groupMonitorTotalsRef.current.get(monitorKey);
        const expectationTotal = groupExpectationTotalsRef.current.get(monitorKey);

        if (previousTotal !== undefined && payload.total > previousTotal) {
          void notifyGroupDataAvailable(group, payload.total, monitorFilters);
        }

        if (expectationTotal !== undefined && payload.total > expectationTotal) {
          setGroupUpdateMarkers((current) => ({
            ...current,
            [monitorKey]: {
              groupId: group.id,
              baseline: expectationTotal,
              total: payload.total,
              checkedAt,
            },
          }));
        } else if (expectationTotal !== undefined) {
          setGroupUpdateMarkers((current) => {
            if (!current[monitorKey]) return current;
            const next = { ...current };
            delete next[monitorKey];
            return next;
          });
        }

        groupMonitorTotalsRef.current.set(monitorKey, payload.total);
        return group.id;
      }),
    );

    const checkedGroupIds = monitorResults
      .filter((result) => result.status === "fulfilled")
      .map((result) => result.value);

    if (checkedGroupIds.length > 0) {
      setGroupCheckedAt((current) => {
        const next = { ...current };
        checkedGroupIds.forEach((groupId) => {
          next[groupId] = checkedAt;
        });
        return next;
      });
    }

    for (const key of groupMonitorTotalsRef.current.keys()) {
      if (!activeKeys.has(key)) {
        groupMonitorTotalsRef.current.delete(key);
      }
    }
  }

  useEffect(() => {
    loadCards(filters, 1, "query");
  }, [filters]);

  useEffect(() => {
    if (!autoRefresh) return undefined;

    const runAutoRefresh = () => {
      const currentFilters = filtersRef.current;
      loadCards(currentFilters, currentPage, "auto");
      void monitorHeroGroups(currentFilters);
    };

    void monitorHeroGroups(filtersRef.current);
    const timer = window.setInterval(runAutoRefresh, 60000);

    return () => window.clearInterval(timer);
  }, [autoRefresh, currentPage]);

  function updateFilter(key, value) {
    setFilters((current) => ({
      ...current,
      [key]: value,
    }));
  }

  function addPinnedServer() {
    const serverName = serverDraft.trim();
    if (!serverName) return;

    const existsInApi = servers.some((server) => server.server === serverName);
    const isBuiltInServer = defaultPinnedServers.includes(serverName);
    setPinnedServers((current) =>
      current.includes(serverName) || existsInApi || isBuiltInServer ? current : [serverName, ...current],
    );
    updateFilter("server", serverName);
    setServerDraft("");
  }

  function removePinnedServer(serverName) {
    if (defaultPinnedServers.includes(serverName)) return;

    setPinnedServers((current) => current.filter((server) => server !== serverName));
    if (filters.server === serverName) {
      updateFilter("server", "");
    }
  }

  function getActiveGroup() {
    return heroGroups.find((group) => group.id === activeGroupId) || null;
  }

  function addHeroGroup() {
    const group = createHeroGroup(groupDraft.trim() || `组合 ${heroGroups.length + 1}`);
    setHeroGroups((current) => [...current, group]);
    setActiveGroupId(group.id);
    setGroupDraft("");
  }

  function deleteHeroGroup(groupId) {
    clearGroupExpectation(groupId);
    if (activeGroupId === groupId) {
      setActiveGroupId("");
    }
    setHeroGroups((current) => {
      const nextGroups = current.filter((group) => group.id !== groupId);
      return nextGroups.length > 0 ? nextGroups : [createHeroGroup("默认组")];
    });
  }

  function addHeroToActiveGroup() {
    const heroName = normalizeHeroInput(heroDraft, heroes);
    if (!heroName) return;
    const activeGroup = getActiveGroup();

    if (activeGroup) {
      clearGroupExpectation(activeGroup.id);
      setHeroGroups((current) =>
        current.map((group) =>
          group.id === activeGroup.id
            ? { ...group, heroes: cleanHeroNames([...group.heroes, heroName]) }
            : group,
        ),
      );
    }

    setFilters((current) => ({
      ...current,
      heroes: current.heroes.includes(heroName) ? current.heroes : [...current.heroes, heroName],
    }));
    setHeroDraft("");
  }

  function removeHero(hero) {
    setFilters((current) => ({
      ...current,
      heroes: current.heroes.filter((item) => item !== hero),
    }));
  }

  function toggleGroupHero(hero) {
    setFilters((current) => ({
      ...current,
      heroes: current.heroes.includes(hero)
        ? current.heroes.filter((item) => item !== hero)
        : [...current.heroes, hero],
    }));
  }

  function deleteHeroFromActiveGroup(hero) {
    const activeGroup = getActiveGroup();
    if (!activeGroup) return;

    clearGroupExpectation(activeGroup.id);
    setHeroGroups((current) =>
      current.map((group) =>
        group.id === activeGroup.id
          ? { ...group, heroes: group.heroes.filter((item) => item !== hero) }
          : group,
      ),
    );
    removeHero(hero);
  }

  function selectHeroGroup(group) {
    setActiveGroupId(group.id);
    setFilters((current) => ({
      ...current,
      heroes: group.heroes,
    }));
    void resetGroupExpectation(group);
  }

  function enterTemporaryQueryMode() {
    setActiveGroupId("");
  }

  function clearHeroFilters() {
    setFilters((current) => ({
      ...current,
      heroes: [],
    }));
  }

  function resetFilters() {
    setFilters({
      ...initialFilters,
      server: defaultPinnedServers[0] || pinnedServers[0] || servers[0]?.server || "",
    });
    setServerDraft("");
    setHeroDraft("");
    setGroupDraft("");
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const pageItems = getPageItems(currentPage, totalPages);
  const isLoading = status === "loading";
  const activeGroup = getActiveGroup();
  const latestServers = servers.slice(0, Math.max(0, 3 - defaultPinnedServers.length));
  const customPinnedServers = pinnedServers.filter((serverName) => !defaultPinnedServers.includes(serverName));
  const pinnedServerNames = [...defaultPinnedServers, ...customPinnedServers];
  const serverShortcuts = [
    ...defaultPinnedServers.map((serverName) => ({ id: `built-in-${serverName}`, server: serverName, custom: false })),
    ...customPinnedServers.map((serverName) => ({ id: `custom-${serverName}`, server: serverName, custom: true })),
    ...latestServers
      .filter((server) => !pinnedServerNames.includes(server.server))
      .map((server) => ({ id: server.Id, server: server.server, custom: false })),
  ];

  return (
    <main className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">梦幻模拟战</p>
          <h1>初始号查询</h1>
        </div>
        <div className="top-actions">
          <span className="sync-label">{lastUpdated ? `更新 ${lastUpdated}` : "等待数据"}</span>
          <button
            className={`icon-button ${autoRefresh ? "active" : ""}`}
            type="button"
            onClick={() => setAutoRefresh((value) => !value)}
            title="自动刷新"
            aria-label="自动刷新"
          >
            <ChevronsUpDown size={18} />
          </button>
          <button
            className="command-button"
            type="button"
            onClick={() => loadCards(filtersRef.current, currentPage)}
            disabled={isLoading}
          >
            <RefreshCw size={18} className={isLoading ? "spin" : ""} />
            刷新
          </button>
        </div>
      </header>

      <section className="workspace">
        <aside className="filters">
          <label className="field">
            <span>编号 / 英雄</span>
            <div className="search-wrap">
              <Search size={17} aria-hidden="true" />
              <input
                value={filters.keyword}
                onChange={(event) => updateFilter("keyword", event.target.value)}
                placeholder="多个英雄用空格隔开"
              />
            </div>
          </label>

          <div className="segmented">
            {platforms.map((platform) => (
              <button
                type="button"
                key={platform.value || "all"}
                className={filters.platform === platform.value ? "selected" : ""}
                onClick={() => updateFilter("platform", platform.value)}
              >
                {platform.label}
              </button>
            ))}
          </div>

          <section className="hero-manager">
            <div className="section-title">
              <span>英雄组</span>
            </div>

            <div className="group-creator">
              <div className="search-wrap">
                <input
                  value={groupDraft}
                  onChange={(event) => setGroupDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addHeroGroup();
                    }
                  }}
                  placeholder="新建组合名"
                />
              </div>
              <button type="button" className="square-button" onClick={addHeroGroup} title="新建英雄组" aria-label="新建英雄组">
                <Plus size={18} />
              </button>
            </div>

            <div className="hero-groups">
              {heroGroups.map((group) => {
                const monitorFilters = getGroupMonitorFilters(group, filters);
                const monitorKey = getGroupMonitorKey(group, monitorFilters);
                const updateMarker = groupUpdateMarkers[monitorKey];
                const groupStatusText = updateMarker
                  ? `有新数据 ${updateMarker.baseline} → ${updateMarker.total}`
                  : group.heroes.length >= 2
                    ? `最后查询 ${groupCheckedAt[group.id] || "等待自动查询"}`
                    : "未监控";

                return (
                  <span
                    className={`hero-group ${group.id === activeGroup?.id ? "active" : ""} ${updateMarker ? "updated" : ""}`}
                    key={group.id}
                  >
                    <button type="button" onClick={() => selectHeroGroup(group)}>
                      <span className="hero-group-info">
                        <strong>{group.name}</strong>
                        <em>{groupStatusText}</em>
                      </span>
                      {updateMarker ? <b className="group-update-badge">新</b> : <small>{group.heroes.length}</small>}
                    </button>
                    <button type="button" onClick={() => deleteHeroGroup(group.id)} aria-label={`删除${group.name}`}>
                      <X size={14} />
                    </button>
                  </span>
                );
              })}
            </div>

            <div className={`temporary-query-row ${activeGroup ? "" : "idle"}`}>
              <span>
                <strong>{activeGroup ? "分组模式" : "临时查询中"}</strong>
                {activeGroup ? `当前会添加到 ${activeGroup.name}` : "添加英雄只用于本次查询"}
              </span>
              {activeGroup ? (
                <button type="button" onClick={enterTemporaryQueryMode}>
                  临时查询
                </button>
              ) : null}
            </div>

            <label className="field compact-field">
              <span>{activeGroup ? `添加到 ${activeGroup.name}` : "临时添加 SSR 条件"}</span>
              <div className="hero-picker">
                <div className="search-wrap">
                  <Search size={17} aria-hidden="true" />
                  <input
                    list="hero-options"
                    value={heroDraft}
                    onChange={(event) => setHeroDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        addHeroToActiveGroup();
                      }
                    }}
                    placeholder={activeGroup ? "英雄名" : "英雄名，只临时查询"}
                  />
                  <datalist id="hero-options">
                    {heroes.map((hero) => (
                      <option key={hero.Id} value={hero.name} />
                    ))}
                  </datalist>
                </div>
                <button type="button" className="square-button" onClick={addHeroToActiveGroup} title="添加英雄" aria-label="添加英雄">
                  <Plus size={18} />
                </button>
              </div>
            </label>

            {activeGroup && activeGroup.heroes.length > 0 ? (
              <div className="favorite-heroes">
                {activeGroup.heroes.map((hero) => {
                  const active = filters.heroes.includes(hero);
                  return (
                    <span className={`favorite-hero ${active ? "active" : ""}`} key={hero}>
                      <button type="button" onClick={() => toggleGroupHero(hero)}>
                        {hero}
                      </button>
                      <button type="button" onClick={() => deleteHeroFromActiveGroup(hero)} aria-label={`删除${hero}`}>
                        <X size={14} />
                      </button>
                    </span>
                  );
                })}
              </div>
            ) : (
              <div className="hero-empty">{activeGroup ? "暂无常用英雄" : "未选中英雄组，添加英雄只会用于本次查询"}</div>
            )}
          </section>

          {filters.heroes.length > 0 ? (
            <div className="active-filter-block">
              <div className="section-title slim-title">
                <span>当前 SSR 条件</span>
                <button type="button" onClick={clearHeroFilters}>
                  清空
                </button>
              </div>
              <div className="selected-heroes">
                {filters.heroes.map((hero) => (
                  <button type="button" key={hero} onClick={() => removeHero(hero)}>
                    {hero}
                    <X size={14} />
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <section className="server-manager">
            <div className="section-title">
              <span>新区关注</span>
              <button type="button" onClick={() => updateFilter("server", "")} disabled={!filters.server}>
                不限区服
              </button>
            </div>

            <div className="server-picker">
              <div className="search-wrap">
                <input
                  value={serverDraft}
                  onChange={(event) => setServerDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addPinnedServer();
                    }
                  }}
                  placeholder="自定义新区名"
                />
              </div>
              <button type="button" className="square-button" onClick={addPinnedServer} title="关注区服" aria-label="关注区服">
                <Plus size={18} />
              </button>
            </div>

            {serverShortcuts.length > 0 ? (
              <div className="latest-servers">
                <span>接口新区</span>
                <div className="server-chip-row">
                  {serverShortcuts.map((server) =>
                    server.custom ? (
                      <span className={`server-pin ${filters.server === server.server ? "active" : ""}`} key={server.id}>
                        <button type="button" onClick={() => updateFilter("server", server.server)}>
                          {server.server}
                        </button>
                        <button type="button" onClick={() => removePinnedServer(server.server)} aria-label={`取消关注${server.server}`}>
                          <X size={14} />
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        key={server.id}
                        className={filters.server === server.server ? "active" : ""}
                        onClick={() => updateFilter("server", server.server)}
                      >
                        {server.server}
                      </button>
                    ),
                  )}
                </div>
              </div>
            ) : null}
          </section>

          <SelectField label="SSR 数量" value={filters.count} onChange={(value) => updateFilter("count", value)}>
            <option value="">不限数量</option>
            {countOptions.map((count) => (
              <option key={count} value={count}>
                {count}
              </option>
            ))}
          </SelectField>

          <SelectField label="排序" value={filters.sort} onChange={(value) => updateFilter("sort", value)}>
            {sortOptions.map((option) => (
              <option key={option.value || "default"} value={option.value}>
                {option.label}
              </option>
            ))}
          </SelectField>

          <button className="ghost-button" type="button" onClick={resetFilters}>
            清空筛选
          </button>
        </aside>

        <section className="results" ref={resultsRef}>
          <div className="result-head">
            <div>
              <span className="result-count">{total.toLocaleString("zh-CN")}</span>
              <span>条结果</span>
            </div>
            <span>
              第 {currentPage.toLocaleString("zh-CN")} / {totalPages.toLocaleString("zh-CN")} 页
            </span>
          </div>

          {error ? (
            <div className="notice error">
              <CircleAlert size={18} />
              <span>{error}</span>
            </div>
          ) : null}

          {isLoading ? (
            <div className="notice loading">
              <Loader2 size={20} className="spin" />
              <span>加载中</span>
            </div>
          ) : null}

          {!isLoading && !error && cards.length === 0 ? (
            <div className="empty-state">没有匹配数据</div>
          ) : null}

          <div className="card-list">
            {cards.map((card) => (
              <AccountCard key={card.Id} card={card} />
            ))}
          </div>

          {totalPages > 1 ? (
            <nav className="pagination" aria-label="结果分页">
              <button
                className="page-command"
                type="button"
                onClick={() => changePage(Math.max(1, currentPage - 1))}
                disabled={isLoading || currentPage === 1}
              >
                上一页
              </button>
              <div className="page-numbers">
                {pageItems.map((item, index) =>
                  item === "..." ? (
                    <span className="page-ellipsis" key={`ellipsis-${index}`}>
                      ...
                    </span>
                  ) : (
                    <button
                      type="button"
                      key={item}
                      className={item === currentPage ? "active" : ""}
                      onClick={() => changePage(item)}
                      disabled={isLoading || item === currentPage}
                    >
                      {item.toLocaleString("zh-CN")}
                    </button>
                  ),
                )}
              </div>
              <button
                className="page-command"
                type="button"
                onClick={() => changePage(Math.min(totalPages, currentPage + 1))}
                disabled={isLoading || currentPage >= totalPages}
              >
                下一页
              </button>
            </nav>
          ) : null}
        </section>
      </section>
    </main>
  );
}

export default App;
