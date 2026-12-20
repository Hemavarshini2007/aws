/* Andaaz Se: shared helpers used by every page. Load after config.js, auth.js and i18n.js. */
window.AS = (() => {
  const API = (window.ANDAAZ_CONFIG?.API_URL || "").replace(/\/$/, "");
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (t) => { t = Math.max(0, Math.floor(t || 0)); return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const t = (...a) => window.I18N.t(...a);

  /* ---- thin line icons (drawn in the colour of the text around them) ---- */
  const P = {
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
    cart: '<path d="M3 4h2.5l2.2 10.2a1.5 1.5 0 0 0 1.5 1.2h8.6a1.5 1.5 0 0 0 1.5-1.1L21 8H6.3"/><circle cx="9.5" cy="19.5" r="1.3"/><circle cx="17" cy="19.5" r="1.3"/>',
    lantern: '<path d="M12 2v2M9 4h6l1 3H8zM8 7c-1.5 2-1.5 9 0 11h8c1.5-2 1.5-9 0-11M9 18l-1 3h8l-1-3M12 10v5"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
    pause: '<path d="M8.5 5v14M15.5 5v14"/>',
    play: '<path d="M7.5 5.5v13l11-6.5z" fill="currentColor"/>',
    book: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3M9 7h6"/>',
    users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6"/><circle cx="17" cy="9" r="2.5"/><path d="M15.8 14.2c2.9.3 5.2 2.5 5.2 5.8"/>',
    userPlus: '<circle cx="10" cy="8" r="3.5"/><path d="M3 20c0-3.8 3-6.5 7-6.5s7 2.7 7 6.5M19 7.5v6M16 10.5h6"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    logout: '<path d="M9.5 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3.5M15.5 16l4-4-4-4M19.5 12H10"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.3-4.3"/>',
    camera: '<path d="M4 8h3.2l1.8-3h6l1.8 3H20v11H4z"/><circle cx="12" cy="13" r="3.4"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.2 10.9l7.6-3.8M8.2 13.1l7.6 3.8"/>',
    print: '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
    chef: '<path d="M7 14v6h10v-6M7 14a4 4 0 0 1-1-7.8A5 5 0 0 1 12 3a5 5 0 0 1 6 3.2A4 4 0 0 1 17 14zM7 17h10"/>',
    headphones: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="6.5" rx="1.5"/><rect x="17" y="14" width="4" height="6.5" rx="1.5"/>',
    timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/>',
    cc: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10.5 10.2a2.4 2.4 0 1 0 0 3.6M17.5 10.2a2.4 2.4 0 1 0 0 3.6"/>',
    shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
    heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
    alert: '<path d="M12 3.5l9 15.5H3z"/><path d="M12 10v4M12 16.8v.1"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M3 3l18 18"/>',
    ear: '<path d="M7 9.5a5 5 0 0 1 10 0c0 3.2-3 4-3 7a3 3 0 0 1-6 0"/><path d="M10 9.5a2 2 0 0 1 4 0"/>',
    pot: '<path d="M4 10h16v3a7 7 0 0 1-7 7h-2a7 7 0 0 1-7-7zM2 10h20M9 6.5c0-1.2 1.2-1.2 1.2-2.5M12.2 6.5c0-1.2 1.2-1.2 1.2-2.5M15.4 6.5c0-1.2 1.2-1.2 1.2-2.5"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
    download: '<path d="M12 4v12M7 11l5 5 5-5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
    sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 7l8.5 6 8.5-6"/>',
    pin: '<path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/>',
    home: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    volume: '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4.5V11h-6.5"/>',
    leaf: '<path d="M5 19c0-8 5-14 15-15-1 10-7 15-15 15zM5 19l8-8"/>',
  };
  const icon = (name, cls = "") => `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${P[name] || ""}</svg>`;
  const icons = (root = document) => $$("i[data-icon]", root).forEach((el) => { if (!el.firstChild) el.innerHTML = icon(el.dataset.icon); });

  function toast(msg, ms = 3200) {
    const el = $("#toast"); if (!el) return;
    el.textContent = msg; el.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove("show"), ms);
  }

  async function api(path, opts = {}) {
    const headers = { "content-type": "application/json" };
    const token = window.AUTH?.enabled ? await window.AUTH.idToken() : null;
    if (token) headers.authorization = `Bearer ${token}`;
    const r = await fetch(API + path, { ...opts, headers });
    if (r.status === 401 && window.AUTH?.enabled) { window.AUTH.signOut(true); throw new Error(t("auth.expired")); }
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(body.error || `Request failed (${r.status})`), { status: r.status, code: body.error });
    return body;
  }

  /* ---- recipes seen in this browser (titles in the language you last read them in) ---- */
  const KEY = "andaaz.recipes.v1";
  const store = {
    all() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } },
    save(list) { try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 300))); } catch {} },
    get(id) { return store.all().find((r) => r.id === id); },
    upsert(item) {
      const list = store.all(), i = list.findIndex((r) => r.id === item.id);
      if (i >= 0) list[i] = { ...list[i], ...item }; else list.unshift(item);
      store.save(list);
    },
    remove(id) { store.save(store.all().filter((r) => r.id !== id)); },
    getFavs() { try { return JSON.parse(localStorage.getItem("andaaz.favs.v1")) || []; } catch { return []; } },
    setFavs(ids) { try { localStorage.setItem("andaaz.favs.v1", JSON.stringify(ids)); } catch {} },
  };

  /* ---- night kitchen (dark mode) ---- */
  const root = document.documentElement;
  const isDark = () => root.dataset.theme === "dark";
  function setTheme(dark) {
    root.dataset.theme = dark ? "dark" : "light";
    try { localStorage.setItem("andaaz.theme", root.dataset.theme); } catch {}
    $('meta[name="theme-color"]')?.setAttribute("content", dark ? "#17110d" : "#f6ecdc");
    drawTools();
  }

  /* ---- nav: language, theme, avatar menu, and the side menu on phones ---- */
  const who = window.AUTH?.user();
  const tools = $("#navTools");
  const initials = (n) => (n || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const LINKS = [["index.html", "home", "nav.home"], ["how.html", "compass", "nav.how"], ["recipes.html", "book", "nav.recipes"],
    ["community.html", "users", "nav.community"], ["friends.html", "userPlus", "nav.friends"], ["festivals.html", "lantern", "nav.fest"], ["ideas.html", "sparkle", "nav.ask"], ["record.html", "mic", "nav.rec"]];
  const page = location.pathname.split("/").pop() || "index.html";
  const fromCommunity = location.search.includes("from=community"), fromFriend = location.search.includes("from=friend");
  const current = (href) => href === page
    || (page === "recipe.html" && ((href === "community.html" && fromCommunity) || (href === "friends.html" && fromFriend) || (href === "recipes.html" && !fromCommunity && !fromFriend)));

  let drawer, scrim;
  function drawTools() {
    if (!tools) return;
    $$(".tool:not(#langBtn)", tools).forEach((el) => el.remove());
    const theme = document.createElement("button");
    theme.type = "button"; theme.className = "tool icon-btn"; theme.id = "themeBtn";
    theme.title = t(isDark() ? "nav.light" : "nav.dark"); theme.setAttribute("aria-label", theme.title);
    theme.innerHTML = icon(isDark() ? "sun" : "moon");
    theme.addEventListener("click", () => setTheme(!isDark()));
    tools.prepend(theme);
    const lb = $("#langBtn"); if (lb) tools.prepend(lb);
    if (who) {
      const me = document.createElement("div");
      me.className = "tool me";
      me.innerHTML = `
        <button type="button" class="avatar" aria-haspopup="true" aria-expanded="false" title="${esc(who.name)}">${esc(initials(who.name))}</button>
        <div class="me-menu" role="menu">
          <p class="me-name">${esc(who.name)}<small>${esc(who.email || "")}</small></p>
          <a href="recipes.html" role="menuitem">${icon("book")} ${esc(t("nav.recipes"))}</a>
          <a href="friends.html" role="menuitem">${icon("userPlus")} ${esc(t("nav.friends"))}</a>
          <a href="shopping.html" role="menuitem">${icon("cart")} ${esc(t("shop.h"))}</a>
          <a href="cookbook.html" role="menuitem">${icon("book")} ${esc(t("cb.btn"))}</a>
          <button type="button" class="me-out" role="menuitem">${icon("logout")} ${esc(t("nav.signout"))}</button>
        </div>`;
      const av = $(".avatar", me);
      av.addEventListener("click", (e) => { e.stopPropagation(); const open = me.classList.toggle("open"); av.setAttribute("aria-expanded", open); });
      $(".me-out", me).addEventListener("click", () => window.AUTH.signOut());
      tools.insertBefore(me, $("#burger"));
    }
    drawDrawer();
  }
  document.addEventListener("click", () => $(".me.open")?.classList.remove("open"));

  function drawDrawer() {
    if (!$("#burger")) return;
    if (!drawer) {
      drawer = document.createElement("aside");
      drawer.id = "drawer"; drawer.className = "drawer"; drawer.setAttribute("aria-hidden", "true");
      scrim = document.createElement("div"); scrim.className = "scrim";
      document.body.append(scrim, drawer);
      scrim.addEventListener("click", closeDrawer);
      $("#burger").addEventListener("click", () => (drawer.classList.contains("open") ? closeDrawer() : openDrawer()));
      document.addEventListener("keydown", (e) => e.key === "Escape" && closeDrawer());
    }
    drawer.innerHTML = `
      <div class="drawer-head">
        ${who ? `<span class="avatar">${esc(initials(who.name))}</span><p class="me-name">${esc(who.name)}<small>${esc(who.email || "")}</small></p>` : `<span class="brand-en">Andaaz Se</span>`}
        <button type="button" class="icon-btn drawer-x" aria-label="Close">${icon("x")}</button>
      </div>
      <nav class="drawer-links">
        ${LINKS.map(([href, ic, key]) => `<a href="${href}" class="${current(href) ? "active" : ""}">${icon(ic)}<span>${esc(t(key))}</span></a>`).join("")}
      </nav>
      <div class="drawer-tools">
        <button type="button" class="drawer-row" data-act="lang">${icon("globe")}<span>${esc(t("nav.lang"))}</span><b>${esc(window.I18N.LANGS[window.I18N.lang].native)}</b></button>
        <button type="button" class="drawer-row" data-act="theme">${icon(isDark() ? "sun" : "moon")}<span>${esc(t(isDark() ? "nav.light" : "nav.dark"))}</span></button>
        ${who ? `<button type="button" class="drawer-row drawer-out" data-act="out">${icon("logout")}<span>${esc(t("nav.signout"))}</span></button>` : ""}
      </div>`;
    $(".drawer-x", drawer).addEventListener("click", closeDrawer);
    $$("[data-act]", drawer).forEach((b) => b.addEventListener("click", () => {
      if (b.dataset.act === "lang") { closeDrawer(); window.I18N.openPicker(false); }
      if (b.dataset.act === "theme") setTheme(!isDark());
      if (b.dataset.act === "out") window.AUTH.signOut();
    }));
  }
  function openDrawer() { drawer.classList.add("open"); scrim.classList.add("show"); drawer.setAttribute("aria-hidden", "false"); $("#burger").setAttribute("aria-expanded", "true"); document.body.classList.add("no-scroll"); $(".drawer-x", drawer).focus(); }
  function closeDrawer() { if (!drawer) return; drawer.classList.remove("open"); scrim.classList.remove("show"); drawer.setAttribute("aria-hidden", "true"); $("#burger")?.setAttribute("aria-expanded", "false"); document.body.classList.remove("no-scroll"); }

  $$(".nav-links a").forEach((a) => a.classList.toggle("active", current(a.getAttribute("href"))));
  if (fromCommunity || fromFriend) { /* handled by current() */ }

  /* ---- sections fade in as you scroll (A4) ---- */
  const io = "IntersectionObserver" in window && !matchMedia("(prefers-reduced-motion: reduce)").matches
    ? new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.12, rootMargin: "0px 0px -40px 0px" })
    : null;
  function reveal(root = document) {
    $$(".reveal:not(.in)", root).forEach((el, i) => {
      if (!io) return el.classList.add("in");
      el.style.setProperty("--d", `${(i % 6) * 70}ms`);
      io.observe(el);
    });
  }


  /* ---- soft kitchen borders: one style per page (from the team's six frames) ---- */
  const D = {
    gingham: (flip) => `<defs><pattern id="gh${flip}" width="16" height="16" patternUnits="userSpaceOnUse"><rect width="16" height="16" fill="#fbe7d2"/><rect width="8" height="16" fill="#f2c9a4" opacity=".55"/><rect width="16" height="8" fill="#f2c9a4" opacity=".55"/></pattern></defs><path d="M0 0h210c-10 40-40 60-80 70S50 120 0 150z" fill="url(#gh${flip})" opacity=".9"/>`,
    leaves: (x, y, r = 0, s = 1) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})" fill="#8fae6b" stroke="#6f8f4c" stroke-width="1"><path d="M0 0c20-14 40-40 46-74" fill="none" stroke-width="2"/>${[[8, -10, -40], [18, -24, 30], [26, -38, -35], [34, -52, 28], [40, -64, -30]].map(([a, b, c]) => `<ellipse cx="${a}" cy="${b}" rx="9" ry="4.5" transform="rotate(${c} ${a} ${b})"/>`).join("")}</g>`,
    hat: (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})" fill="none" stroke="#e2b893" stroke-width="2.4" stroke-linecap="round"><path d="M10 40c-10 0-14-14-6-20 0-12 14-18 22-10 6-10 22-8 24 4 10-2 16 10 10 18-2 4-6 8-10 8z"/><path d="M14 40v12h34V40M14 46h34"/></g>`,
    spoon: (x, y, r = 0) => `<g transform="translate(${x} ${y}) rotate(${r})"><ellipse cx="0" cy="0" rx="13" ry="20" fill="#d9a46a"/><ellipse cx="-2" cy="-3" rx="8" ry="13" fill="#c98f52"/><rect x="-3.5" y="18" width="7" height="95" rx="3.5" fill="#d9a46a"/></g>`,
    spatula: (x, y, r = 0) => `<g transform="translate(${x} ${y}) rotate(${r})" fill="none" stroke="#e0bf9c" stroke-width="2.4"><rect x="-12" y="-26" width="24" height="30" rx="4"/><path d="M-5-20v20M0-20v20M5-20v20M0 4v90"/></g>`,
    pot: (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M8 30c0 30 14 40 40 40s40-10 40-40z" fill="#e8a37a"/><rect x="2" y="24" width="92" height="9" rx="4" fill="#d98a5f"/><path d="M0 40c-8 0-10 8-6 12M96 40c8 0 10 8 6 12" stroke="#d98a5f" stroke-width="4" fill="none"/><path d="M34 16c-6-8 6-12 0-20M50 14c-6-8 6-12 0-20M66 16c-6-8 6-12 0-20" stroke="#e8c8b0" stroke-width="3" fill="none" stroke-linecap="round"/></g>`,
    bowl: (x, y, c) => `<g transform="translate(${x} ${y})"><circle r="22" fill="#f6efe2" stroke="#e5d6bf" stroke-width="2"/><circle r="16" fill="${c}"/><circle cx="-5" cy="-4" r="2" fill="#fff" opacity=".4"/></g>`,
    board: (x, y) => `<g transform="translate(${x} ${y}) rotate(-28)"><rect x="-26" y="-50" width="52" height="96" rx="12" fill="#d9a46a"/><rect x="-7" y="-72" width="14" height="26" rx="6" fill="#d9a46a"/><circle cx="0" cy="-62" r="4" fill="#fbf3e6"/></g><g transform="translate(${x - 38} ${y + 44})"><circle r="13" fill="#e2553d"/><path d="M-5-12c3 2 7 2 10 0" stroke="#5f8a3c" stroke-width="3" fill="none"/></g>`,
    dots: (x, y) => `<g fill="#e7b48a">${[[0, 0, 2.5], [14, -8, 2], [26, 4, 1.6], [8, 14, 1.8]].map(([a, b, r]) => `<circle cx="${x + a}" cy="${y + b}" r="${r}"/>`).join("")}</g><path d="M${x + 40} ${y - 20}l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#f0cfa8"/>`,
    wave: `<path d="M0 120c40-30 90-30 130-10s80 20 110 0v30H0z" fill="#f3dcc4" opacity=".7"/>`,
  };
  const FRAMES = [
    // 1: gingham + chef hat (top) · spoon + leaves (bottom)
    { tl: D.gingham(1) + D.leaves(60, 210, -20, .8), tr: D.hat(130, 20, 1.2) + D.dots(70, 90), bl: D.spoon(50, 80, 20) + D.leaves(110, 230, 10, .9), br: D.wave },
    // 2: leaves (top) · pot (bottom)
    { tl: D.leaves(10, 140, 60, 1.1) + D.dots(140, 40), tr: "", bl: D.leaves(30, 230, 10, 1), br: D.pot(120, 140, 1.1) + D.wave },
    // 3: spice bowls (top right) · chef hat (bottom right)
    { tl: D.dots(40, 60), tr: D.bowl(170, 40, "#d0532f") + D.bowl(205, 95, "#6f7f3a") + D.leaves(90, 60, -60, .9) + `<g fill="#d69a5a">${[[120, 120], [140, 135], [150, 112]].map(([a, b]) => `<circle cx="${a}" cy="${b}" r="2.4"/>`).join("")}</g>`, bl: D.leaves(30, 220, 15, .8), br: D.hat(130, 140, 1.1) + D.wave },
    // 4: leaves (top) · steaming pot (bottom left)
    { tl: D.leaves(20, 130, 50, 1) + D.dots(100, 50), tr: "", bl: D.pot(20, 150, 1.25) + D.leaves(150, 230, -10, .7), br: D.wave },
    // 5: gingham (top right) · spatula + spoon (left) · leaves (bottom right)
    { tl: D.dots(50, 50), tr: `<g transform="translate(240 0) scale(-1 1)">${D.gingham(5)}</g>`, bl: D.spatula(40, 70, 10) + D.spoon(80, 90, 18), br: D.leaves(180, 230, -20, 1.1) + D.wave },
    // 6: chef hat + leaves (top) · board + tomato (bottom right)
    { tl: D.hat(20, 30, 1.1) + D.dots(110, 60), tr: D.leaves(220, 20, -120, 1), bl: D.leaves(30, 230, 5, .9), br: D.board(185, 160) + D.wave },
  ];
  const FRAME_FOR = { home: 0, how: 1, record: 3, recipes: 2, community: 4, friends: 5, recipe: 1, login: 0, festivals: 4, shopping: 3, cookbook: 2, ideas: 5 };
  function decor() {
    const slug = [...document.body.classList].find((c) => c.startsWith("page-"))?.slice(5);
    const f = FRAMES[FRAME_FOR[slug] ?? 0];
    if (!f || $(".decor")) return;
    const box = document.createElement("div");
    box.className = "decor"; box.setAttribute("aria-hidden", "true");
    box.innerHTML = ["tl", "tr", "bl", "br"].filter((k) => f[k]).map((k) => `<svg class="decor-${k}" viewBox="0 0 240 240">${f[k]}</svg>`).join("");
    document.body.prepend(box);
  }

  decor();
  icons();
  drawTools();
  reveal();
  document.addEventListener("langchange", () => { drawTools(); icons(); });
  /* If the menu doesn't fit on one line in this language (Telugu and Tamil words are long), use the side menu instead. */
  function fitNav() {
    const root = document.documentElement, links = $(".nav-links"), bar = $(".nav"), tools = $("#navTools");
    if (!links || !bar || !tools || !$("#burger")) return;
    root.classList.remove("nav-tight");
    if (getComputedStyle(links).display === "none") return;
    const over = bar.scrollWidth > bar.clientWidth + 1 || tools.getBoundingClientRect().right > window.innerWidth - 4
      || links.getBoundingClientRect().right > tools.getBoundingClientRect().left;
    root.classList.toggle("nav-tight", over);
  }
  let fitT;
  const fitSoon = () => { clearTimeout(fitT); fitT = setTimeout(fitNav, 60); };
  ["resize"].forEach((e) => window.addEventListener(e, fitSoon));
  ["langchange", "uitext"].forEach((e) => document.addEventListener(e, fitSoon));
  document.fonts?.ready.then(fitNav);
  fitNav();
  document.addEventListener("uitext", () => { drawTools(); icons(); });

  return { API, $, $$, esc, fmt, sleep, toast, api, store, icon, icons, reveal, initials, isDark };
})();
