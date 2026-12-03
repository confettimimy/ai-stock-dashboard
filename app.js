/* 🤖 AI 대표주 대시보드 — 프런트엔드 로직 (의존성 없음) */
(() => {
  "use strict";

  const DATA_URL = "./data/stocks.json";
  const SECTORS = ["전체", "AI 칩", "클라우드·빅테크", "AI 소프트웨어", "한국 반도체", "ETF"];

  const state = {
    stocks: [],
    news: [],
    sector: "전체",
    query: "",
    sort: "default",
    updatedAt: "",
  };

  const $ = (sel) => document.querySelector(sel);
  const gridEl = $("#grid");
  const tabsEl = $("#tabs");
  const newsEl = $("#newsList");
  const emptyEl = $("#empty");
  const summaryEl = $("#summary");
  const updatedEl = $("#updated");
  const countEl = $("#resultCount");
  const searchEl = $("#search");
  const clearEl = $("#clear");
  const refreshEl = $("#refresh");

  /* ---------- formatting ---------- */
  function fmtPrice(value, currency) {
    if (value === null || value === undefined || Number.isNaN(value)) return "—";
    if (currency === "KRW") {
      return `₩${Math.round(value).toLocaleString("ko-KR")}`;
    }
    const digits = value < 10 ? 3 : 2;
    return `$${value.toLocaleString("en-US", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })}`;
  }

  function normPct(pct) {
    if (pct === null || pct === undefined || Number.isNaN(pct)) return null;
    const v = Math.abs(pct) < 0.005 ? 0 : pct;
    return v;
  }

  function dirClass(pct) {
    if (pct === null) return "flat";
    if (pct > 0) return "up";
    if (pct < 0) return "down";
    return "flat";
  }

  function fmtPct(pct) {
    if (pct === null) return "—";
    const arrow = pct > 0 ? "▲" : pct < 0 ? "▼" : "–";
    const sign = pct > 0 ? "+" : "";
    return `${arrow} ${sign}${pct.toFixed(2)}%`;
  }

  function relTime(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const diff = Date.now() - d.getTime();
    const min = Math.floor(diff / 60000);
    if (min < 1) return "방금 전";
    if (min < 60) return `${min}분 전`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr}시간 전`;
    const day = Math.floor(hr / 24);
    if (day < 7) return `${day}일 전`;
    return `${d.getMonth() + 1}월 ${d.getDate()}일`;
  }

  /* ---------- sparkline ---------- */
  function sparkline(values, cls) {
    const pts = (values || []).filter((v) => typeof v === "number" && Number.isFinite(v));
    if (pts.length < 2) {
      return '<svg viewBox="0 0 108 42" aria-hidden="true"></svg>';
    }
    const W = 108;
    const H = 42;
    const pad = 3;
    const min = Math.min(...pts);
    const max = Math.max(...pts);
    const span = max - min || 1;
    const stepX = (W - pad * 2) / (pts.length - 1);
    const coords = pts.map((v, i) => {
      const x = pad + i * stepX;
      const y = pad + (H - pad * 2) * (1 - (v - min) / span);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const color = cls === "up" ? "var(--up)" : cls === "down" ? "var(--down)" : "var(--flat)";
    const gid = `g${Math.random().toString(36).slice(2, 8)}`;
    const line = coords.join(" ");
    const area = `${pad},${H - pad} ${line} ${(W - pad).toFixed(1)},${H - pad}`;
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${color}" stop-opacity=".26"/>
        <stop offset="100%" stop-color="${color}" stop-opacity="0"/>
      </linearGradient></defs>
      <polygon points="${area}" fill="url(#${gid})"/>
      <polyline points="${line}" fill="none" stroke="${color}" stroke-width="1.9"
        stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;
  }

  function monthTrend(s) {
    const pts = (s.spark || []).filter((v) => typeof v === "number" && Number.isFinite(v));
    if (pts.length < 2 || !pts[0]) return "";
    const pct = ((pts[pts.length - 1] - pts[0]) / pts[0]) * 100;
    const sign = pct > 0 ? "+" : "";
    return `1개월 ${sign}${pct.toFixed(1)}%`;
  }

  /* ---------- render ---------- */
  function sectorCounts() {
    const counts = { 전체: state.stocks.length };
    SECTORS.slice(1).forEach((s) => {
      counts[s] = state.stocks.filter((x) => x.sector === s).length;
    });
    return counts;
  }

  function renderTabs() {
    const counts = sectorCounts();
    tabsEl.innerHTML = "";
    SECTORS.forEach((sector) => {
      const n = counts[sector] || 0;
      if (sector !== "전체" && n === 0) return;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tab" + (state.sector === sector ? " is-active" : "");
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(state.sector === sector));
      btn.dataset.sector = sector;
      btn.innerHTML = `${sector}<span class="cnt">${n}</span>`;
      tabsEl.appendChild(btn);
    });
  }

  function visibleStocks() {
    const q = state.query.trim().toLowerCase();
    let list = state.stocks.filter((s) => {
      const sectorOk = state.sector === "전체" || s.sector === state.sector;
      if (!sectorOk) return false;
      if (!q) return true;
      const hay = [s.symbol, s.name_ko, s.name_en, s.sector].join(" ").toLowerCase();
      return hay.includes(q);
    });
    if (state.sort === "change") {
      list = [...list].sort((a, b) => {
        const av = a.change_pct === null ? -999 : a.change_pct;
        const bv = b.change_pct === null ? -999 : b.change_pct;
        return bv - av;
      });
    }
    return list;
  }

  function cardHTML(s) {
    const pct = normPct(s.change_pct);
    const cls = dirClass(pct);
    const prev = s.prev_close !== null && s.prev_close !== undefined
      ? `<span class="prev">전일 ${fmtPrice(s.prev_close, s.currency)}</span>`
      : "";
    return `<a class="card" href="${s.yahoo_url}" target="_blank" rel="noopener"
        aria-label="${s.name_ko} ${s.symbol} 시세 상세 보기 (Yahoo Finance)">
      <div class="card-top">
        <div class="ident">
          <span class="ticker">${s.symbol}</span>
          <span class="name">${s.name_ko}</span>
          <span class="name-en">${s.name_en || ""}</span>
        </div>
        <span class="tag">${s.sector}</span>
      </div>
      <div class="card-body">
        <div class="price-block">
          <div class="price">${fmtPrice(s.price, s.currency)}</div>
          <div class="change ${cls}">
            <span>${fmtPct(pct)}</span>
          </div>
          ${prev}
        </div>
        <div class="spark">
          ${sparkline(s.spark, cls)}
          <span class="month">${monthTrend(s)}</span>
        </div>
      </div>
    </a>`;
  }

  function renderStocks() {
    const list = visibleStocks();
    gridEl.innerHTML = list.map(cardHTML).join("");
    emptyEl.hidden = list.length > 0;
    countEl.textContent = `${list.length}개 종목`;
  }

  function renderSummary() {
    const withPct = state.stocks.filter((s) => s.change_pct !== null && s.change_pct !== undefined);
    const up = withPct.filter((s) => s.change_pct > 0).length;
    const down = withPct.filter((s) => s.change_pct < 0).length;
    const flat = withPct.length - up - down;
    if (!withPct.length) {
      summaryEl.innerHTML = "";
      return;
    }
    summaryEl.innerHTML = `
      <span class="chip up">상승 <b>${up}</b></span>
      <span class="chip down">하락 <b>${down}</b></span>
      <span class="chip">보합 <b>${flat}</b></span>`;
  }

  function renderNews() {
    if (!state.news.length) {
      newsEl.innerHTML = `<li class="empty">표시할 뉴스가 없습니다.</li>`;
      return;
    }
    newsEl.innerHTML = state.news
      .map((n) => {
        const when = relTime(n.pub_date);
        return `<li class="news-item">
          <a href="${n.link}" target="_blank" rel="noopener">
            <div class="news-title">${escapeHTML(n.title)}</div>
            <div class="news-meta">
              ${n.source ? `<span class="src">${escapeHTML(n.source)}</span>` : ""}
              ${n.source && when ? "<span>·</span>" : ""}
              ${when ? `<span>${when}</span>` : ""}
            </div>
          </a>
        </li>`;
      })
      .join("");
  }

  function escapeHTML(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[c]));
  }

  function renderAll() {
    renderTabs();
    renderSummary();
    renderStocks();
    renderNews();
  }

  /* ---------- data ---------- */
  async function load() {
    refreshEl.classList.add("spin");
    try {
      const res = await fetch(`${DATA_URL}?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      state.stocks = Array.isArray(data.stocks) ? data.stocks : [];
      state.news = Array.isArray(data.news) ? data.news : [];
      state.updatedAt = data.updated_at || "";

      updatedEl.textContent = state.updatedAt
        ? `업데이트 ${state.updatedAt} KST`
        : "업데이트 시각 정보 없음";
      if (data.market_note) $("#marketNote").textContent = data.market_note;
      renderAll();
    } catch (err) {
      updatedEl.textContent = "데이터를 불러오지 못했습니다";
      gridEl.innerHTML = "";
      emptyEl.hidden = false;
      emptyEl.textContent = "시세 데이터를 불러오지 못했습니다. 잠시 후 새로고침해 주세요.";
      newsEl.innerHTML = `<li class="empty">뉴스를 불러오지 못했습니다.</li>`;
      console.error(err);
    } finally {
      refreshEl.classList.remove("spin");
    }
  }

  /* ---------- events ---------- */
  tabsEl.addEventListener("click", (e) => {
    const btn = e.target.closest(".tab");
    if (!btn) return;
    state.sector = btn.dataset.sector;
    renderTabs();
    renderStocks();
  });

  document.querySelectorAll(".sort-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.sort = btn.dataset.sort;
      document.querySelectorAll(".sort-btn").forEach((b) => {
        b.classList.toggle("is-active", b === btn);
      });
      renderStocks();
    });
  });

  let debounce;
  searchEl.addEventListener("input", () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      state.query = searchEl.value;
      clearEl.hidden = !searchEl.value;
      renderStocks();
    }, 90);
  });

  clearEl.addEventListener("click", () => {
    searchEl.value = "";
    state.query = "";
    clearEl.hidden = true;
    searchEl.focus();
    renderStocks();
  });

  refreshEl.addEventListener("click", load);

  load();
  setInterval(load, 5 * 60 * 1000);
})();
