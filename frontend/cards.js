/* Andaaz Se: recipe cards (photo or a hand-drawn dish), stars, and tags. Used by every list of recipes. */
window.CARDS = (() => {
  const { esc, icon, store } = window.AS;
  const t = (...a) => window.I18N.t(...a);
  const native = (code) => window.I18N.LANGS[code]?.native;
  const CATS = ["breakfast", "main", "side", "snack", "sweet", "drink", "pickle", "other"];

  /* A little drawing of the dish when there's no photo, in kitchen colours. */
  const ART = {
    main: { bg: "#f3dcc0", food: ["#e8862e", "#c4501f"], top: "leaves" },
    breakfast: { bg: "#e6ead6", food: ["#fbf6ea", "#efe4cc"], top: "idli" },
    side: { bg: "#efe2c8", food: ["#d9a640", "#b07a1c"], top: "seeds" },
    snack: { bg: "#f5e1c9", food: ["#e0a24a", "#b8762a"], top: "samosa" },
    sweet: { bg: "#f6dfd6", food: ["#f0a63a", "#d9862a"], top: "laddoo" },
    drink: { bg: "#ece0cf", food: ["#c98b52", "#a5683a"], top: "glass" },
    pickle: { bg: "#f1e2c4", food: ["#c9471f", "#8f2b12"], top: "jar" },
    other: { bg: "#efe4d3", food: ["#d77a37", "#a94e22"], top: "leaves" },
  };
  function dishArt(cat, seed = 0) {
    const a = ART[cat] || ART.other;
    const tilt = (seed % 7) - 3;
    let top = "";
    if (a.top === "idli") top = `<ellipse cx="88" cy="88" rx="22" ry="12" fill="#fffdf6" stroke="#e2d6bc"/><ellipse cx="128" cy="84" rx="22" ry="12" fill="#fffdf6" stroke="#e2d6bc"/><ellipse cx="110" cy="100" rx="22" ry="12" fill="#fffdf6" stroke="#e2d6bc"/><circle cx="150" cy="104" r="10" fill="#7fa64a"/>`;
    else if (a.top === "laddoo") top = [[86, 90], [112, 84], [138, 92], [100, 104], [126, 106]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="15" fill="${a.food[0]}"/><circle cx="${x - 4}" cy="${y - 5}" r="3" fill="#fff3c9" opacity=".7"/>`).join("");
    else if (a.top === "samosa") top = [[92, 98, -8], [128, 96, 10], [110, 82, 0]].map(([x, y, r]) => `<path transform="rotate(${r} ${x} ${y})" d="M${x - 20} ${y + 12}L${x} ${y - 20}L${x + 20} ${y + 12}z" fill="${a.food[0]}" stroke="${a.food[1]}" stroke-width="2"/>`).join("") + `<circle cx="150" cy="104" r="9" fill="#6f9a3e"/>`;
    else if (a.top === "seeds") top = `<g fill="#3b2a20">${[[90, 92], [104, 86], [120, 96], [132, 88], [112, 102], [98, 100]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.4"/>`).join("")}</g><path d="M124 80c8-8 18-6 22 0-8 6-16 6-22 0z" fill="#6f9a3e"/>`;
    else top = `<path d="M96 86c7-7 17-7 22 0-7 6-15 6-22 0z" fill="#6f9a3e"/><path d="M118 96c7-7 17-7 22 0-7 6-15 6-22 0z" fill="#6f9a3e"/><circle cx="92" cy="100" r="3" fill="#fff2d6"/><circle cx="132" cy="84" r="3" fill="#fff2d6"/><circle cx="150" cy="96" r="5" fill="#c0301c"/>`;
    const vessel = a.top === "glass"
      ? `<path d="M90 50h40l-5 80H95z" fill="#d6d6d0" stroke="#a9a9a2" stroke-width="2"/><path d="M93 70h34l-3 56H96z" fill="${a.food[0]}"/><ellipse cx="110" cy="70" rx="17" ry="4" fill="#e9c19a"/><path d="M100 40c-6-8 6-10 0-18M116 40c-6-8 6-10 0-18" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" opacity=".8"/>`
      : a.top === "jar"
        ? `<rect x="80" y="44" width="60" height="86" rx="16" fill="#f4efe2" stroke="#b9ad92" stroke-width="2"/><rect x="84" y="62" width="52" height="64" rx="12" fill="${a.food[0]}"/><rect x="78" y="36" width="64" height="12" rx="4" fill="#b0582a"/>${[[96, 80], [116, 92], [104, 106], [124, 112]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5" fill="${a.food[1]}"/>`).join("")}`
        : `<ellipse cx="110" cy="128" rx="74" ry="12" fill="#000" opacity=".12"/><path d="M42 92c0 26 30 40 68 40s68-14 68-40z" fill="#b0582a"/><path d="M42 92c0 26 30 40 68 40s68-14 68-40" fill="none" stroke="#7a3a1c" stroke-width="2"/><ellipse cx="110" cy="92" rx="68" ry="20" fill="#8a4321"/><ellipse cx="110" cy="92" rx="60" ry="15" fill="url(#f${seed})"/>${top}`;
    return `<svg class="dish-art" viewBox="0 0 220 150" role="img" aria-label="${esc(t(`cat.${cat}`))}" style="--tilt:${tilt}deg">
      <defs><radialGradient id="f${seed}" cx="45%" cy="40%" r="70%"><stop offset="0" stop-color="${a.food[0]}"/><stop offset="1" stop-color="${a.food[1]}"/></radialGradient></defs>
      <rect width="220" height="150" fill="${a.bg}"/><path d="M0 120h220v30H0z" fill="#000" opacity=".05"/>
      <g class="dish-tilt">${vessel}</g></svg>`;
  }
  const hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 997;

  function stars(avg, count, { small = true } = {}) {
    if (!count) return "";
    const full = Math.round(avg * 2) / 2;
    return `<span class="stars ${small ? "stars-sm" : ""}" title="${esc(t("rv.avg", { avg, n: count }))}" aria-label="${esc(t("rv.avg", { avg, n: count }))}">
      ${[1, 2, 3, 4, 5].map((i) => `<span class="star ${i <= full ? "on" : i - 0.5 === full ? "half" : ""}">${icon("star")}</span>`).join("")}
      <b>${avg}</b><small>(${count})</small></span>`;
  }

  /* A real photo from Wikipedia, found by the dish name. Until it arrives (or if there is none) the drawing shows. */
  const WIKI_KEY = "andaaz.wiki.v4"; // v3: old "no photo" answers are forgotten
  const wikiCache = (() => { try { return JSON.parse(localStorage.getItem(WIKI_KEY)) || {}; } catch { return {}; } })();
  const FILLER = /\b(quick|easy|simple|instant|homemade|home made|style|recipe|dadi'?s?|nani'?s?|amma'?s?|ammamma'?s?|grandma'?s?|my|our|special|traditional|how to|make|making|the|a|with|and|in|of)\b/gi;
  const wikiQueries = (r) => {
    const names = [r.dish_en, /^[\x00-\x7F]+$/.test(r.title || "") ? r.title : "", r.title_native].filter(Boolean);
    const out = [];
    for (const n of names) {
      out.push(n);
      const short = n.replace(FILLER, " ").replace(/\s+/g, " ").trim();
      if (short && short !== n) out.push(short);
    }
    return [...new Set(out)].slice(0, 4);
  };
  const ytId = (u) => (String(u || "").match(/(?:[?&]v=|youtu\.be\/|shorts\/|embed\/)([\w-]{11})/) || [])[1] || "";
  const ytUrl = (id, size) => `https://i.ytimg.com/vi/${id}/${size}.jpg`;
  const credit = (e) => `<small class="photo-credit">${esc(t(e?.from === "yt" ? "photo.yt" : "photo.wiki"))}</small>`;
  function artSlot(r, seed) {
    const cat = CATS.includes(r.category) ? r.category : "other";
    const q = wikiQueries(r);
    const yt = ytId(r.youtube);
    // a recipe made from a YouTube video: its own video picture
    if (yt) return `<span class="art-slot" data-yt="${esc(yt)}">${dishArt(cat, seed)}</span>`;
    const e = q.map((x) => wikiCache[x]).find((x) => x?.url); // already found before: show it straight away, no fade
    if (e) return `<span class="art-slot has-photo" data-done="1">${dishArt(cat, seed)}<img class="wiki-photo shown ${e.bars ? "yt-bars" : ""}" src="${esc(e.url)}" alt="" decoding="async" referrerpolicy="no-referrer" />${credit(e)}</span>`;
    return `<span class="art-slot" ${q.length ? `data-q="${esc(JSON.stringify(q))}"` : ""}>${dishArt(cat, seed)}</span>`;
  }
  const FOODY = /\b(dish|food|cuisine|sweet|dessert|snack|curry|bread|rice|noodle|soup|drink|beverage|tea|coffee|pudding|cake|pickle|chutney|sauce|dal|lentil|stew|fried|flatbread|pancake|confection|candy|biscuit|salad|porridge|condiment|spice|vegetable|fruit|meat|chicken|fish|egg|milk|breakfast|halwa|ladoo|laddu|kheer|biryani|dosa|idli|paratha|roti|samosa|chai)/i;
  const NOT_FOOD = /\b(film|album|song|band|television|tv series|episode|company|person|actor|actress|politician|village|town|city|district|clan|instrument|river|temple|school|cricketer|singer|novel|magazine)\b/i;
  const norm = (x) => String(x || "").toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
  async function fromWikipedia(q) {
    const u = "https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=0&gsrlimit=6"
      + `&gsrsearch=${encodeURIComponent(q)}&prop=pageimages|description&piprop=thumbnail&pithumbsize=640`;
    const res = await fetch(u); if (!res.ok) throw new Error("busy");
    const d = await res.json(); if (!d || d.error) throw new Error("busy");
    const pages = Object.values(d.query?.pages || {}).sort((a, b) => a.index - b.index).filter((p) => p.thumbnail?.source && !NOT_FOOD.test(p.description || ""));
    // a food article first; else an article whose title is exactly the dish name (some food pages have no description)
    const page = pages.find((p) => FOODY.test(`${p.description || ""} ${p.title}`)) || pages.find((p) => norm(p.title) === norm(q));
    return page?.thumbnail.source || "";
  }
  // Wikimedia Commons: the free photo library behind Wikipedia. It has photos of many home dishes that have no article.
  async function fromCommons(q) {
    const u = "https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=8"
      + `&gsrsearch=${encodeURIComponent(q + " food")}&prop=imageinfo&iiprop=url|mime&iiurlwidth=640`;
    const res = await fetch(u); if (!res.ok) throw new Error("busy");
    const d = await res.json(); if (!d || d.error) throw new Error("busy");
    const words = norm(q).split(" ").filter((w) => w.length > 2);
    const files = Object.values(d.query?.pages || {}).sort((a, b) => a.index - b.index)
      .filter((p) => /image\/(jpeg|png|webp)/.test(p.imageinfo?.[0]?.mime || "") && p.imageinfo[0].thumburl)
      .filter((p) => !/\b(logo|map|flag|icon|diagram|svg|portrait|stamp|poster)\b/i.test(p.title));
    // the file name must mention the dish, so we never show a random picture
    const f = files.find((p) => words.length && words.every((w) => norm(p.title).includes(w))) || files.find((p) => words.some((w) => w.length > 4 && norm(p.title).includes(w)));
    return f?.imageinfo[0].thumburl || "";
  }
  // YouTube: the backend searches YouTube with your YouTube key (kept secret on the server) and remembers the answer
  async function fromYouTube(q) {
    if (!window.AUTH?.enabled || !(await window.AUTH.idToken())) return null; // only when signed in
    const d = await window.AS.api(`/photo?q=${encodeURIComponent(q)}`);
    return d?.video ? d.video : "";
  }
  async function wikiPhoto(q, tryYouTube = false) {
    const hit = wikiCache[q];
    if (hit && (hit.url || Date.now() - hit.at < 6 * 36e5)) return hit; // misses are re-checked after 6 hours
    let e = { url: "", at: Date.now() };
    if (tryYouTube) {
      try { const id = await fromYouTube(q); if (id) e = { url: ytUrl(id, "maxresdefault"), yt: id, from: "yt", at: Date.now() }; } catch {}
    }
    if (!e.url) {
      try { e.url = await fromWikipedia(q); } catch { return null; } // offline or busy: try again next time
      if (!e.url) { try { e.url = await fromCommons(q); } catch { e.url = ""; } }
      if (e.url) e.from = "wiki";
    }
    wikiCache[q] = e; saveCache();
    return e;
  }
  const saveCache = () => { try { localStorage.setItem(WIKI_KEY, JSON.stringify(wikiCache)); } catch {} };
  // lay the photo over the drawing and gently cross-fade it in (nothing jumps or gets replaced)
  function showPhoto(slot, e, q) {
    const img = new Image();
    img.alt = ""; img.decoding = "async"; img.className = "wiki-photo"; img.referrerPolicy = "no-referrer";
    const done = () => { slot.append(img); slot.insertAdjacentHTML("beforeend", credit(e)); slot.classList.add("has-photo"); requestAnimationFrame(() => requestAnimationFrame(() => img.classList.add("shown"))); };
    const smaller = () => { // not every video has the big picture: use the normal one (it has black bars, which we crop)
      img.onerror = null; img.classList.add("yt-bars"); img.src = ytUrl(e.yt, "hqdefault");
      if (q && wikiCache[q]) { wikiCache[q].url = img.src; wikiCache[q].bars = true; saveCache(); }
    };
    img.onload = () => { if (e.yt && img.naturalWidth <= 120 && !img.classList.contains("yt-bars")) return smaller(); done(); };
    img.onerror = () => { if (e.yt) smaller(); };
    img.src = e.url;
  }
  async function fillWiki(root = document) {
    for (const slot of root.querySelectorAll(".art-slot[data-yt]:not([data-done])")) {
      slot.dataset.done = "1";
      const id = slot.dataset.yt;
      showPhoto(slot, { url: ytUrl(id, "maxresdefault"), yt: id, from: "yt" });
    }
    for (const slot of root.querySelectorAll(".art-slot[data-q]:not([data-done])")) {
      slot.dataset.done = "1";
      let qs; try { qs = JSON.parse(slot.dataset.q); } catch { continue; }
      for (const [i, q] of qs.entries()) {
        const e = await wikiPhoto(q, i === 0);
        if (!e?.url) continue;
        showPhoto(slot, e, q);
        break;
      }
    }
  }

  /* Favourites (heart on each card). The ids come from the server and are kept here for every list. */
  const favs = new Set(store.getFavs?.() || []);
  const isFav = (id) => favs.has(id);
  function setFavs(ids) { favs.clear(); ids.forEach((i) => favs.add(i)); store.setFavs?.(ids); document.querySelectorAll(".fav-btn").forEach(drawFav); }
  function drawFav(b) { const on = favs.has(b.dataset.id); b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); b.title = t(on ? "fav.remove" : "fav.add"); b.setAttribute("aria-label", b.title); }
  document.addEventListener("click", async (e) => {
    const b = e.target.closest(".fav-btn"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const id = b.dataset.id, on = !favs.has(id);
    on ? favs.add(id) : favs.delete(id); drawFav(b); b.classList.add("pop"); setTimeout(() => b.classList.remove("pop"), 400);
    try { const d = await window.AS.api("/favs", { method: "POST", body: JSON.stringify({ id, on }) }); setFavs(d.ids || []); document.dispatchEvent(new CustomEvent("favchange")); }
    catch (err) { on ? favs.delete(id) : favs.add(id); drawFav(b); window.AS.toast(t("t.wrong", { e: err.message })); }
  });
  const favBtn = (id) => `<button type="button" class="fav-btn ${favs.has(id) ? "on" : ""}" data-id="${esc(id)}" aria-pressed="${favs.has(id)}" title="${esc(t(favs.has(id) ? "fav.remove" : "fav.add"))}" aria-label="${esc(t(favs.has(id) ? "fav.remove" : "fav.add"))}">${icon("heart")}</button>`;

  const KIND = { transcribing: "pending", cooking: "pending", ready: "ready", failed: "failed" };
  const titleFor = (r) => store.get(r.id)?.titles?.[window.I18N.lang] || r.title || "…";

  /* opts: { mode: "mine" | "community" | "friend" | "home", sample } */
  function card(r, opts = {}) {
    const { mode = "mine", sample = false } = opts;
    const status = sample ? "sample" : (KIND[r.status] ? r.status : "transcribing");
    const kind = sample ? "sample" : KIND[status];
    const from = mode === "community" || mode === "home" ? "&from=community" : mode === "friend" ? "&from=friend" : "";
    const href = sample ? "recipe.html?sample&from=community" : `recipe.html?id=${r.id}${from}`;
    const title = sample ? r.title : titleFor(r);
    const cat = CATS.includes(r.category) ? r.category : "other";
    const pic = r.coverUrl
      ? `<img src="${esc(r.coverUrl)}" alt="" loading="lazy" onerror="this.replaceWith(document.createRange().createContextualFragment(window.CARDS.dishArt('${cat}', ${hash(r.id || title)})))" />`
      : kind === "ready" || sample ? artSlot({ ...r, title }, hash(r.id || title)) : dishArt(cat, hash(r.id || title));
    const person = mode === "mine" ? "" : (r.ownerName || r.cook || "");
    return `
      <article class="rcard card reveal ${sample ? "rcard-sample" : ""}" data-lang="${esc(r.lang || "")}" data-cat="${cat}">
        <a class="rcard-link" href="${href}" aria-label="${esc(title)}"></a>
        <div class="rcard-pic">${pic}
          ${kind !== "ready" ? `<span class="badge badge-${kind}">${esc(t(`st.${status}`))}</span>` : ""}
          ${r.ratingCount ? `<span class="pic-rating">${icon("star")} ${r.rating}</span>` : ""}
          ${!sample && kind === "ready" && window.AS.API ? favBtn(r.id) : ""}
          ${mode === "mine" && kind !== "ready" && !sample && window.AS.API ? `<button type="button" class="card-del" data-id="${esc(r.id)}" title="${esc(t("rc.delete"))}" aria-label="${esc(t("rc.delete"))}">${icon("trash")}</button>` : ""}
          ${r.source === "ai" ? `<span class="pic-ai">${icon("sparkle")} ${esc(t("ai.badge"))}</span>` : ""}
          ${mode === "mine" && !r.shared && r.audience === "close" ? `<span class="pic-shared pic-close" title="${esc(t("aud.close"))}">${icon("star")}</span>` : ""}
          ${mode === "mine" && r.shared ? `<span class="pic-shared" title="${esc(t("card.shared"))}">${icon("users")}</span>` : ""}
        </div>
        <div class="rcard-body">
          ${person ? `<p class="rcard-who"><span class="avatar avatar-sm">${esc(window.AS.initials(person))}</span><span><b>${esc(person)}</b>${r.place ? `<small>${icon("pin")} ${esc(r.place)}</small>` : ""}</span></p>` : ""}
          ${r.title_native && r.title_native !== title ? `<p class="rcard-native">${esc(r.title_native)}</p>` : ""}
          <h3>${esc(title)}</h3>
          <p class="rcard-by">${esc(r.story ? r.story : t("card.by", { cook: r.cook || "Dadi" }))}</p>
          <div class="rcard-tags">
            ${r.lang && native(r.lang) ? `<span class="tag">${esc(native(r.lang))}</span>` : ""}
            ${r.category ? `<span class="tag tag-cat tag-${cat}">${esc(t(`cat.${cat}`))}</span>` : ""}
            ${r.time ? `<span class="tag tag-plain">${icon("timer")} ${esc(r.time)}</span>` : ""}
          </div>
        </div>
      </article>`;
  }

  const sampleCard = () => {
    const s = window.ANDAAZ_SAMPLE;
    return { title: s.title, dish_en: "Gajar ka halwa", title_native: s.title_native, cook: window.ANDAAZ_SAMPLE_META.cook, story: s.story, steps: s.steps.length, time: s.total_time, lang: "en", category: "sweet", place: "Lucknow, UP", ownerName: "Andaaz Se" };
  };

  return { wikiPhoto, card, dishArt, artSlot, fillWiki, stars, CATS, KIND, sampleCard, hash, setFavs, isFav };
})();
