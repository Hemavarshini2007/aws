/* Andaaz Se: one recipe (recipe.html?id=... or recipe.html?sample), readable in any of the 11 languages.
   Also: fixing it by hand, star reviews, hands-free cook mode, captions on her voice, and flashing timers. */
(() => {
  const { API, $, $$, esc, fmt, sleep, toast, api, store, icon, icons, initials, reveal } = window.AS;
  const { LANGS } = window.I18N;
  const t = (...a) => window.I18N.t(...a);
  const state = { recipe: null, media: {}, cookIdx: 0, wakeLock: null, viewLang: window.I18N.lang, origLang: null, token: 0, banner: "", editing: false, reviews: null, captions: [] };
  const SENSE = { look: "eye", smell: "leaf", sound: "ear", touch: "sparkle", taste: "heart", time: "timer" };
  const SENSE_CLS = { look: "ic-turmeric", smell: "ic-cardamom", sound: "ic-clove", touch: "ic-saffron", taste: "ic-chilli", time: "ic-indigo" };

  const params = new URLSearchParams(location.search);
  const id = params.get("id");
  const isSample = params.has("sample") || !id;
  const from = params.get("from");
  if (from === "community" || from === "friend") {
    const b = $(".back a");
    b.href = from === "community" ? "community.html" : "friends.html";
    b.innerHTML = `${icon("back")} <span>${esc(t(from === "community" ? "nav.community" : "nav.friends"))}</span>`;
  }

  /* ---------------- progress while the recipe is being written ---------------- */
  function setStage(stage) {
    const order = ["uploading", "transcribing", "cooking", "ready"];
    const idx = order.indexOf(stage);
    $$("#stepper li").forEach((li, i) => { li.classList.toggle("done", i < idx || stage === "ready"); li.classList.toggle("active", i === idx && stage !== "ready"); });
    const k = order.includes(stage) ? stage : "default";
    $("#progressTitle").textContent = t(`p.${k}`);
    $("#progressText").textContent = stage === "ready" ? "" : t(`p.${k}S2`);
  }

  function remember(s) {
    const rl = s.recipe.lang || "en";
    const prev = store.get(id) || {};
    store.upsert({ id, status: "ready", cook: s.meta?.cook, title_native: s.recipe.title_native, lang: state.origLang || prev.lang || rl,
      titles: { ...(prev.titles || {}), [rl]: s.recipe.title } });
  }

  /* Load the recipe in state.viewLang. Waits for the agent if it's still being written,
     and asks for a translation if this language doesn't exist yet. */
  async function load() {
    const token = ++state.token;
    const lang = state.viewLang;
    let asked = false;
    if (!state.recipe) { $("#progress").classList.remove("hidden"); setStage(store.get(id)?.status || "transcribing"); }
    for (let tries = 0; tries < 300; tries++) {
      if (token !== state.token) return; // a newer load is running
      try {
        const s = await api(`/jobs/${id}?lang=${lang}`);
        if (token !== state.token) return;
        const media = { audioUrl: s.audioUrl, photoUrls: s.photoUrls, coverUrl: s.coverUrl, meta: s.meta };
        if (s.status === "ready") {
          state.origLang = s.meta?.lang || (s.translation ? null : s.recipe.lang) || state.origLang;
          if (!s.translation) {
            state.banner = "";
            $("#progress").classList.add("hidden");
            remember(s);
            return renderRecipe(s.recipe, media);
          }
          state.origLang = state.origLang || s.recipe.lang;
          if (s.translation === "failed" && asked) {
            state.banner = t("r.trFailed", { lang: LANGS[lang].native });
            $("#progress").classList.add("hidden");
            return renderRecipe(s.recipe, media);
          }
          // This language doesn't exist yet: show the original meanwhile, and ask for a translation.
          state.banner = t("r.translating", { lang: LANGS[lang].native });
          $("#progress").classList.add("hidden");
          if (!state.recipe || !asked) renderRecipe(s.recipe, media);
          if (!asked) { asked = true; await api(`/jobs/${id}/translate`, { method: "POST", body: JSON.stringify({ lang }) }); }
        } else if (s.status === "failed") {
          store.upsert({ id, status: "failed" });
          return showError(t("e.failed", { e: s.error }), s.canRetry);
        } else if (s.status === "cooking" && s.stuck) {
          store.upsert({ id, status: "failed" });
          return showError(t("e.stuck"), s.canRetry);
        } else {
          store.upsert({ id, status: s.status });
          setStage(s.status);
        }
      } catch (e) {
        if (String(e.message).includes("No such")) return showError(t("e.notFound"));
      }
      await sleep(3500);
    }
    toast(t("t.slow"), 8000);
  }

  // Delete works at any time, even while the recipe is still being written or after it failed.
  async function deleteJob(btn) {
    if (!confirm(t("card.confirm"))) return;
    if (btn) btn.disabled = true;
    try { await api(`/jobs/${id}/delete`, { method: "POST", body: "{}" }); state.token++; store.remove(id); location.href = "recipes.html"; }
    catch (err) { toast(t("t.wrong", { e: err.message })); if (btn) btn.disabled = false; }
  }
  if (id && API && !from) {
    $("#progressDel")?.classList.remove("hidden");
    $("#progressDelBtn")?.addEventListener("click", (e) => deleteJob(e.currentTarget));
  }

  function showError(msg, canRetry) {
    $("#progress").classList.add("hidden");
    const el = $("#recipe");
    el.innerHTML = `<div class="card progress-card"><h2>${esc(t("e.title"))}</h2><p class="muted">${esc(msg)}</p>
      <p class="err-actions">${canRetry ? `<button class="btn btn-primary" id="retryBtn" type="button">${icon("refresh")} ${esc(t("e.retry"))}</button>` : ""}
      <a class="btn ${canRetry ? "btn-ghost" : "btn-primary"}" href="record.html">${esc(t("e.again"))}</a>
      ${canRetry ? `<button class="btn btn-ghost btn-danger" id="errDelBtn" type="button">${icon("trash")} ${esc(t("r.del"))}</button>` : ""}</p></div>`;
    el.classList.remove("hidden");
    $("#errDelBtn")?.addEventListener("click", (e) => deleteJob(e.currentTarget));
    $("#retryBtn")?.addEventListener("click", async (e) => {
      e.currentTarget.disabled = true;
      try {
        await api(`/jobs/${id}/retry`, { method: "POST", body: "{}" });
        el.classList.add("hidden"); el.innerHTML = "";
        store.upsert({ id, status: "cooking" });
        load();
      } catch (err) { toast(t("t.wrong", { e: err.message })); e.currentTarget.disabled = false; }
    });
  }

  /* ---------------- pieces of the page ---------------- */
  function langSwitch() {
    if (isSample) return window.I18N.lang !== "en" ? `<div class="banner">${icon("globe")} ${esc(t("r.sampleLang"))}</div>` : "";
    return `
      <label class="read-in">${icon("globe")}<span>${esc(t("r.readIn"))}</span>
        <select id="readIn" class="lang-select">
          ${Object.entries(LANGS).map(([code, l]) => `
            <option value="${code}" lang="${code}" ${code === state.viewLang ? "selected" : ""}>${esc(l.native)}${code === "en" ? "" : ` · ${esc(l.name)}`}${code === state.origLang ? ` (${esc(t("r.original"))})` : ""}</option>`).join("")}
        </select>
      </label>`;
  }

  function ownerBar(meta) {
    if (isSample || !meta || !meta.isOwner) return "";
    const aud = meta.shared ? "community" : meta.audience === "close" ? "close" : "friends";
    const ic = { community: "users", friends: "userPlus", close: "star" }[aud];
    return `
      <div class="owner-bar ${meta.shared ? "is-shared" : ""}">
        <label class="aud-pick">${icon(ic)} <span>${esc(t("aud.label"))}</span>
          <select id="audienceSel">${["friends", "close", "community"].map((a) => `<option value="${a}" ${a === aud ? "selected" : ""}>${esc(t(`aud.${a}`))}</option>`).join("")}</select></label>
        <span class="owner-actions">
          <button class="btn btn-small btn-ghost" id="editBtn">${icon("edit")} ${esc(t("ed.edit"))}</button>
          <button class="btn btn-small btn-ghost btn-danger" id="delBtn">${icon("trash")} ${esc(t("r.del"))}</button>
        </span>
      </div>`;
  }

  const noTime = (line) => String(line).replace(/^\s*\[[^\]]*\]\s*(\([a-z]{2}-[A-Z]{2}\)\s*)?/, ""); // "[00:42 = 42s] (hi-IN) text" -> "text"
  const minutesIn = (txt) => {
    const m = String(txt || "").match(/(\d+(?:\.\d+)?)/);
    if (!m) return 0;
    const n = parseFloat(m[1]);
    return /hr|hour|घंट|గంట|மணி|ঘণ্টা|કલાક|ಗಂಟೆ|മണിക്കൂ|ਘੰਟ|ଘଣ୍ଟା|तास/i.test(txt) ? n * 60 : /sec|सेकंड|సెకన|வினாடி/i.test(txt) ? n / 60 : n;
  };

  function hero(r, media, rl) {
    const meta = media.meta || {};
    const cook = meta.cook || "Dadi";
    const by = meta.ownerName && !meta.isOwner ? meta.ownerName : "";
    const art = media.coverUrl ? `<img src="${esc(media.coverUrl)}" alt="${esc(r.title)}" />` : window.CARDS.artSlot(r, window.CARDS.hash(id || r.title));
    const rv = state.reviews;
    return `
      <div class="r-hero">
        <div class="r-paper">
          ${r.title_native && r.title_native !== r.title ? `<p class="recipe-native">${esc(r.title_native)}</p>` : ""}
          <h1 lang="${rl}">${esc(r.title)}</h1>
          <p class="byline">${esc(t("r.byline", { cook }))}</p>
          ${by || meta.place ? `<p class="r-who"><span class="avatar">${esc(initials(by || cook))}</span><span><b>${esc(by || cook)}</b>${meta.place ? `<small>${icon("pin")} ${esc(meta.place)}</small>` : ""}</span></p>` : ""}
          <p class="story" lang="${rl}">${esc(r.story)}</p>
          ${rv?.count ? `<a href="#reviews" class="r-stars">${window.CARDS.stars(rv.avg, rv.count, { small: false })}</a>` : ""}
          ${r.youtube || meta.youtube ? `<a class="listen-story yt-link" href="${esc(r.youtube || meta.youtube)}" target="_blank" rel="noopener">${icon("play")}<span>${esc(t("yt.watch"))}</span></a>` : ""}
          ${r.source === "ai" || meta.source === "ai" ? `<p class="gesture-note ai-note">${icon("sparkle")} ${esc(t("ai.badge"))} · ${esc(t("idea.noteSaved"))}</p>` : ""}
          ${r.gestures?.length ? `<p class="gesture-note">${icon("eye")} ${esc(t("vid.seen", { n: r.gestures.length }))}</p>` : ""}
          ${media.audioUrl ? `<button class="listen-story" id="storyBtn">${icon("play")}<span>${esc(t("r.listen"))}</span><span class="mini-wave" aria-hidden="true">${"<i></i>".repeat(14)}</span></button>` : ""}
        </div>
        <figure class="polaroid">
          <div class="polaroid-pic">${art}</div>
          ${meta.isOwner && !isSample ? `<button class="btn btn-small btn-ghost photo-btn" id="photoBtn">${icon("camera")} ${esc(t(media.coverUrl ? "f.coverChange" : "f.coverBtn"))}</button>` : ""}
        </figure>
      </div>`;
  }

  function festRow(r, meta) {
    const F = window.FEST, mineNow = (r.festivals || []).filter((f) => F.byId[f]);
    const owner = !isSample && meta?.isOwner;
    if (!mineNow.length && !owner) return "";
    return `<div class="fest-row" id="festRow">
      ${mineNow.map((f) => `<a class="fest-tag" href="festivals.html?f=${f}">${esc(F.label(f))}</a>`).join("")}
      ${owner ? `<button type="button" class="btn btn-small btn-ghost" id="festEdit">${icon("lantern")} ${esc(t(mineNow.length ? "fest.edit" : "fest.add"))}</button>` : ""}
      <div class="fest-pick hidden" id="festPick">${F.ids.map((f) => `<button type="button" class="chip ${mineNow.includes(f) ? "on" : ""}" data-f="${f}" aria-pressed="${mineNow.includes(f)}">${esc(F.label(f))}</button>`).join("")}
        <button type="button" class="btn btn-small btn-primary" id="festSave">${esc(t("ed.save"))}</button></div>
    </div>`;
  }

  function goodToKnow(r) {
    if (!r.healthier?.length) return "";
    return `
      <div class="good card">
        <div><h3>${icon("heart")} ${esc(t("gk.healthier"))}</h3><ul>${r.healthier.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
        <p class="fine">${esc(t("gk.note"))}</p>
      </div>`;
  }

  function allergyBox(r) {
    if (!r.allergens?.length) return "";
    return `
      <div class="allergy-box" role="note">
        <p class="allergy-h">${icon("alert")} <b>${esc(t("gk.allergens"))}</b></p>
        <p class="allergens">${r.allergens.map((a) => `<span class="tag tag-warn">${esc(a)}</span>`).join("")}</p>
      </div>`;
  }

  function nutritionCard(r) {
    const n = r.nutrition || {};
    const rows = ["calories", "protein", "carbs", "fat", "fiber", "sugar"].filter((k) => n[k]);
    if (!rows.length) return "";
    return `
      <div class="nutri card">
        <h2>${icon("leaf")} ${esc(t("nu.h"))}</h2>
        <dl class="nutri-grid">${rows.map((k) => `<div class="nutri-${k}"><dt>${esc(t(`nu.${k}`))}</dt><dd>${esc(n[k])}</dd></div>`).join("")}</dl>
        ${n.highlights?.length ? `<ul class="nutri-notes">${n.highlights.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
        <p class="fine">${esc(t("nu.note"))}</p>
      </div>`;
  }

  /* ---------------- the recipe ---------------- */
  function renderRecipe(r, media) {
    state.recipe = r; state.media = media; state.editing = false;
    document.title = `${r.title} — Andaaz Se`;
    const moments = media.meta?.moments || [];
    const cook = media.meta?.cook || "Dadi";
    const photoFor = (step) => {
      const m = step.moment_index != null ? moments[step.moment_index] : null;
      return m?.photoKey && media.photoUrls?.[m.photoKey] ? media.photoUrls[m.photoKey] : null;
    };
    const canListen = !!media.audioUrl;
    const conf = (c) => (["said", "estimated", "guess"].includes(c) ? t(`c.${c}`) : c);
    const rl = r.lang || (isSample ? "en" : state.origLang) || "en";
    state.captions = parseCaptions(r.transcript);

    const el = $("#recipe");
    el.innerHTML = `
      ${media.demo ? `<div class="banner">${icon("sparkle")} <span>${t("r.demo")}</span></div>` : ""}
      ${ownerBar(media.meta)}
      ${state.banner ? `<div class="banner translating">${state.banner.includes("…") ? '<span class="spin"></span>' : ""}${esc(state.banner)}</div>` : ""}
      ${hero(r, media, rl)}
      ${festRow(r, media.meta)}
      <div class="r-toolbar">
        <button class="btn btn-saffron" id="cookBtn">${icon("chef")} ${esc(t("r.cook2"))}</button>
        <button class="btn btn-ghost" id="handsFreeBtn">${icon("headphones")} ${esc(t("ck.hands"))}</button>
        <button class="btn btn-ghost btn-small" id="shareBtn">${icon("share")} ${esc(t("r.share"))}</button>
        <button class="btn btn-ghost btn-small" id="shopBtn">${icon("cart")} ${esc(t("shop.h"))}</button>
        <button class="btn btn-ghost btn-small" id="printBtn">${icon("print")} ${esc(t("r.print"))}</button>
        ${langSwitch()}
      </div>
      <h2 class="flourish">${esc(t("r.theRecipe"))}</h2>
      <div class="meta-row">
        <span class="meta">${icon("users")} ${esc(t("r.serves"))} <b lang="${rl}">${esc(r.serves)}</b></span>
        <span class="meta">${icon("timer")} ${esc(t("r.time"))} <b lang="${rl}">${esc(r.total_time)}</b></span>
        <span class="meta"><b>${r.steps.length}</b> ${esc(t("r.steps"))}</span>
        <span class="meta"><b>${r.steps.reduce((n, s) => n + (s.cues?.length || 0), 0)}</b> ${esc(t("r.cues"))}</span>
      </div>

      <div class="recipe-grid" lang="${rl}">
        <div class="ing-col">
        <div class="ing-card card">
          <h2>${esc(t("r.ingredients"))}</h2>
          ${allergyBox(r)}
          <ul class="ingredients">
            ${r.ingredients.map((g) => `
              <li class="ing">
                <div class="ing-row"><span class="ing-name">${esc(g.name)}</span><span class="ing-measure">${esc(g.measure)}</span></div>
                <div class="ing-sub">
                  ${g.andaaz ? `<span class="ing-andaaz">“${esc(g.andaaz)}”</span>${g.andaaz_tr ? `<span class="tr">= ${esc(g.andaaz_tr)}</span>` : ""}` : ""}
                  <span class="conf conf-${esc(g.confidence)}">${esc(conf(g.confidence))}</span>
                  ${g.note ? `<span>${esc(g.note)}</span>` : ""}
                </div>
              </li>`).join("")}
          </ul>
        </div>
        ${nutritionCard(r)}
        </div>
        <div>
          <h2>${esc(t("r.method"))}</h2>
          <ol class="steps">
            ${r.steps.map((s, i) => `
              <li class="step reveal">
                <div class="step-head">
                  <div><h3>${esc(s.title)}</h3>${s.duration ? `<span class="duration">${icon("timer")} ${esc(s.duration)}</span>` : ""}</div>
                  <div class="step-btns">
                    ${minutesIn(s.duration) ? `<button class="chip-btn timer-btn" data-i="${i}">${icon("timer")} ${esc(t("tm.start"))}</button>` : ""}
                    ${canListen ? `<button class="chip-btn listen" data-t="${Number(s.start_seconds) || 0}" data-i="${i}">${icon("play")} ${esc(t("r.hear2"))} · ${fmt(s.start_seconds)}</button>` : ""}
                  </div>
                </div>
                <p>${esc(s.instruction)}</p>
                ${s.dadi_quote ? `<p class="quote">“${esc(s.dadi_quote)}”${s.dadi_quote_tr ? `<span class="tr">${esc(s.dadi_quote_tr)}</span>` : ""}</p>` : ""}
                ${s.cues?.length ? `<div class="cues">${s.cues.map((c) => `<span class="cue"><i class="ic ic-sm ${SENSE_CLS[c.sense] || ""}">${icon(SENSE[c.sense] || "sparkle")}</i>${esc(c.text)}</span>`).join("")}</div>` : ""}
                ${photoFor(s) ? `<img class="step-photo" src="${esc(photoFor(s))}" alt="${esc(s.title)}" loading="lazy" />` : ""}
              </li>`).join("")}
          </ol>
        </div>
      </div>

      ${goodToKnow(r)}

      <div class="extras" lang="${rl}">
        ${r.dadi_tips?.length ? `<div class="tips card"><h2>${esc(t("r.secrets", { cook }))}</h2><ul>${r.dadi_tips.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
        ${r.ask_dadi?.length ? `<div class="ask card"><h2>${esc(t("r.ask", { cook }))}</h2><ul>${r.ask_dadi.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
      </div>

      <section class="reviews" id="reviews"></section>

      ${r.transcript?.length ? `
        <details class="transcript card" id="transcript">
          <summary>${icon("cc")} ${esc(t(r.source === "text" || r.source === "photo" ? "wr.section" : "r.transcript"))}</summary>
          <pre>${esc(r.transcript.map(noTime).join("\n"))}</pre>
          ${media.meta?.isOwner && !isSample ? `
            <div class="fix-words">
              <p class="fine">${esc(t("ed.wordsHint"))}</p>
              <button class="btn btn-small btn-ghost" id="fixWordsBtn">${icon("edit")} ${esc(t("ed.words"))}</button>
            </div>` : ""}
        </details>` : ""}`;
    el.classList.remove("hidden");
    wire(el, r);
    window.CARDS.fillWiki(el);
    drawReviews();
    reveal(el);
    if (!isSample && !state.reviews && API) loadReviews();
    if (!isSample && API) more();
  }

  function wire(el, r) {
    $$(".listen", el).forEach((b) => b.addEventListener("click", () => playAt(+b.dataset.t, r.steps[b.dataset.i].title)));
    $$(".timer-btn", el).forEach((b) => b.addEventListener("click", () => startTimer(r.steps[b.dataset.i])));
    $("#storyBtn", el)?.addEventListener("click", () => playAt(0, r.title));
    $("#readIn", el)?.addEventListener("change", (e) => { state.viewLang = e.target.value; state.banner = ""; load(); });
    $("#audienceSel", el)?.addEventListener("change", async (e) => {
      const a = e.target.value, sel = e.target;
      sel.disabled = true;
      try {
        const d = await api(`/jobs/${id}/share`, { method: "POST", body: JSON.stringify({ shared: a === "community", audience: a === "close" ? "close" : "friends" }) });
        Object.assign(state.media.meta, { shared: d.shared, audience: d.audience });
        toast(t(`aud.done.${a}`));
        renderRecipe(state.recipe, state.media);
      } catch (err) { sel.disabled = false; toast(t("t.wrong", { e: err.message })); }
    });
    $("#delBtn", el)?.addEventListener("click", (e) => deleteJob(e.currentTarget));
    $("#editBtn", el)?.addEventListener("click", () => renderEdit(state.recipe));
    $("#fixWordsBtn", el)?.addEventListener("click", fixWords);
    $("#photoBtn", el)?.addEventListener("click", () => $("#coverInput").click());
    $("#cookBtn", el).addEventListener("click", () => openCook(false));
    $("#shopBtn", el)?.addEventListener("click", () => { window.SHOP.add(id, r); location.href = "shopping.html"; });
    $("#festEdit", el)?.addEventListener("click", () => $("#festPick", el).classList.toggle("hidden"));
    $("#festPick", el)?.addEventListener("click", (e) => { const c = e.target.closest(".chip"); if (c) { c.classList.toggle("on"); c.setAttribute("aria-pressed", c.classList.contains("on")); } });
    $("#festSave", el)?.addEventListener("click", async (e) => {
      const festivals = $$("#festPick .chip.on", el).map((c) => c.dataset.f);
      e.currentTarget.disabled = true;
      try {
        const d = await api(`/jobs/${id}/festivals`, { method: "POST", body: JSON.stringify({ festivals }) });
        state.recipe.festivals = d.festivals; toast(t("fest.saved"));
        renderRecipe(state.recipe, state.media);
      } catch (err) { e.currentTarget.disabled = false; toast(t("t.wrong", { e: err.message })); }
    });
    $("#handsFreeBtn", el).addEventListener("click", () => openCook(true));
    $("#printBtn", el).addEventListener("click", () => window.print());
    $("#shareBtn", el).addEventListener("click", async () => {
      const url = location.href.replace(/&?from=\w+/, "");
      if (navigator.share) navigator.share({ title: r.title, text: r.title, url }).catch(() => {});
      else { await navigator.clipboard?.writeText(url); toast(t("t.copied")); }
    });
  }

  /* ---------------- dish photo (owner) ---------------- */
  $("#coverInput").addEventListener("change", async (e) => {
    const f = e.target.files[0]; e.target.value = "";
    if (!f) return;
    try {
      const blob = await squash(f);
      const up = await api(`/jobs/${id}/cover`, { method: "POST", body: "{}" });
      const res = await fetch(up.url, { method: "PUT", body: blob, headers: { "content-type": "image/jpeg" } });
      if (!res.ok) throw new Error(`Upload failed (${res.status})`);
      state.media.coverUrl = URL.createObjectURL(blob);
      renderRecipe(state.recipe, state.media);
      toast(t("t.photoSaved"));
    } catch (err) { toast(t("t.wrong", { e: err.message })); }
  });
  function squash(file, max = 1400) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas"); c.width = img.width * s; c.height = img.height * s;
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        c.toBlob((b) => resolve(b || file), "image/jpeg", .84);
      };
      img.onerror = () => resolve(file);
      img.src = URL.createObjectURL(file);
    });
  }

  /* ---------------- fix the recipe by hand (owner) ---------------- */
  function renderEdit(r) {
    state.editing = true;
    const row = (g) => `<div class="ed-row ed-ing"><input class="ed-name" value="${esc(g.name)}" placeholder="${esc(t("ed.ingName"))}" aria-label="${esc(t("ed.ingName"))}" /><input class="ed-measure" value="${esc(g.measure)}" placeholder="${esc(t("ed.measure"))}" aria-label="${esc(t("ed.measure"))}" /><button type="button" class="icon-btn ed-del" aria-label="${esc(t("mom.del"))}">${icon("x")}</button></div>`;
    const step = (s, i) => `<div class="ed-row ed-step"><span class="ed-num">${i + 1}</span><div><input class="ed-stitle" value="${esc(s.title)}" placeholder="${esc(t("ed.stepTitle"))}" aria-label="${esc(t("ed.stepTitle"))}" /><textarea class="ed-instr" rows="3" placeholder="${esc(t("ed.instr"))}" aria-label="${esc(t("ed.instr"))}">${esc(s.instruction)}</textarea><input class="ed-dur" value="${esc(s.duration || "")}" placeholder="${esc(t("ed.dur"))}" aria-label="${esc(t("ed.dur"))}" /></div><button type="button" class="icon-btn ed-del" aria-label="${esc(t("mom.del"))}">${icon("x")}</button></div>`;
    const lines = (a) => esc((a || []).join("\n"));
    const translated = state.origLang && state.viewLang !== state.origLang;
    const el = $("#recipe");
    el.innerHTML = `
      <form class="card editor" id="editor">
        <div class="editor-head"><h2>${icon("edit")} ${esc(t("ed.h"))}</h2><p class="muted">${esc(t(translated ? "ed.subTr" : "ed.subOrig", { lang: LANGS[state.viewLang]?.native || "" }))}</p></div>
        <div class="ed-grid">
          <label>${esc(t("ed.title"))}<input name="title" value="${esc(r.title)}" required /></label>
          <label>${esc(t("r.serves"))}<input name="serves" value="${esc(r.serves)}" /></label>
          <label>${esc(t("r.time"))}<input name="total_time" value="${esc(r.total_time)}" /></label>
        </div>
        <label>${esc(t("ed.story"))}<textarea name="story" rows="3">${esc(r.story)}</textarea></label>
        <h3>${esc(t("r.ingredients"))}</h3>
        <div id="edIng">${r.ingredients.map(row).join("")}</div>
        <button type="button" class="btn btn-small btn-ghost" id="addIng">${icon("plus")} ${esc(t("ed.addIng"))}</button>
        <h3>${esc(t("r.method"))}</h3>
        <div id="edSteps">${r.steps.map(step).join("")}</div>
        <button type="button" class="btn btn-small btn-ghost" id="addStep">${icon("plus")} ${esc(t("ed.addStep"))}</button>
        <div class="ed-grid ed-two">
          <label>${esc(t("r.secrets", { cook: state.media.meta?.cook || "Dadi" }))} <small class="muted">${esc(t("ed.oneLine"))}</small><textarea name="dadi_tips" rows="4">${lines(r.dadi_tips)}</textarea></label>
          <label>${esc(t("gk.allergens"))} <small class="muted">${esc(t("ed.oneLine"))}</small><textarea name="allergens" rows="4">${lines(r.allergens)}</textarea></label>
        </div>
        <label>${esc(t("gk.healthier"))} <small class="muted">${esc(t("ed.oneLine"))}</small><textarea name="healthier" rows="3">${lines(r.healthier)}</textarea></label>
        <div class="editor-foot">
          <button type="button" class="btn btn-ghost" id="edCancel">${esc(t("ed.cancel"))}</button>
          <button type="submit" class="btn btn-primary">${icon("check")} ${esc(t("ed.save"))}</button>
        </div>
      </form>`;
    const f = $("#editor");
    const renumber = () => $$(".ed-step .ed-num", f).forEach((n, i) => (n.textContent = i + 1));
    f.addEventListener("click", (e) => { const d = e.target.closest(".ed-del"); if (d) { d.parentElement.remove(); renumber(); } });
    $("#addIng").addEventListener("click", () => { $("#edIng").insertAdjacentHTML("beforeend", row({ name: "", measure: "" })); $("#edIng .ed-row:last-child input").focus(); });
    $("#addStep").addEventListener("click", () => { $("#edSteps").insertAdjacentHTML("beforeend", step({ title: "", instruction: "" }, $$(".ed-step", f).length)); $("#edSteps .ed-row:last-child input").focus(); });
    $("#edCancel").addEventListener("click", () => renderRecipe(state.recipe, state.media));
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const split = (v) => v.split("\n").map((x) => x.trim()).filter(Boolean);
      const recipe = {
        title: f.title.value.trim(), serves: f.serves.value, total_time: f.total_time.value, story: f.story.value,
        ingredients: $$(".ed-ing", f).map((x) => ({ name: $(".ed-name", x).value, measure: $(".ed-measure", x).value })),
        steps: $$(".ed-step", f).map((x) => ({ title: $(".ed-stitle", x).value, instruction: $(".ed-instr", x).value, duration: $(".ed-dur", x).value })),
        dadi_tips: split(f.dadi_tips.value), allergens: split(f.allergens.value), healthier: split(f.healthier.value),
      };
      const btn = $("button[type=submit]", f); btn.disabled = true;
      try {
        const res = await api(`/jobs/${id}/edit`, { method: "POST", body: JSON.stringify({ recipe, lang: state.viewLang }) });
        toast(t("ed.saved"));
        renderRecipe(res.recipe, state.media);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } catch (err) { toast(t("t.wrong", { e: err.message })); btn.disabled = false; }
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------------- fix what she said, and write the recipe again (owner) ---------------- */
  function fixWords() {
    const box = $("#transcript");
    box.innerHTML = `
      <summary>${icon("cc")} ${esc(t("r.transcript"))}</summary>
      <p class="fine">${esc(t("ed.wordsHint2"))}</p>
      <textarea class="words" id="words" rows="12" aria-label="${esc(t("r.transcript"))}">${esc(state.recipe.transcript.map(noTime).join("\n"))}</textarea>
      <div class="editor-foot">
        <button type="button" class="btn btn-ghost" id="wordsCancel">${esc(t("ed.cancel"))}</button>
        <button type="button" class="btn btn-primary" id="wordsGo">${icon("refresh")} ${esc(t("ed.rewrite"))}</button>
      </div>`;
    box.open = true;
    $("#wordsCancel").addEventListener("click", () => renderRecipe(state.recipe, state.media));
    $("#wordsGo").addEventListener("click", async (e) => {
      if (!confirm(t("ed.rewriteConfirm"))) return;
      const btn = e.currentTarget; btn.disabled = true;
      try {
        await api(`/jobs/${id}/rewrite`, { method: "POST", body: JSON.stringify({ transcript: $("#words").value }) });
        state.recipe = null; state.reviews = null; state.viewLang = state.origLang || state.viewLang;
        $("#recipe").classList.add("hidden"); $("#more").classList.add("hidden");
        window.scrollTo({ top: 0 });
        load();
      } catch (err) { toast(t("t.wrong", { e: err.message })); btn.disabled = false; }
    });
  }

  /* ---------------- ratings and reviews ---------------- */
  async function loadReviews() {
    try { state.reviews = await api(`/jobs/${id}/reviews`); } catch { state.reviews = null; return; }
    if (state.recipe && !state.editing) renderRecipe(state.recipe, state.media);
  }
  function drawReviews() {
    const box = $("#reviews"); if (!box) return;
    if (isSample || !API) return box.remove();
    const rv = state.reviews;
    if (!rv) { box.innerHTML = ""; return; }
    const mine = rv.mine || {};
    const when = (v) => new Date(v).toLocaleDateString(`${window.I18N.lang}-IN`, { day: "numeric", month: "short", year: "numeric" });
    const starRow = (n) => `<span class="stars stars-sm" aria-label="${n}/5">${[1, 2, 3, 4, 5].map((i) => `<span class="star ${i <= n ? "on" : ""}">${icon("star")}</span>`).join("")}</span>`;
    box.innerHTML = `
      <h2 class="flourish">${esc(t("rv.h"))}</h2>
      <div class="rv-wrap">
        <div class="rv-summary card">
          <p class="rv-big">${rv.count ? rv.avg : "–"}</p>
          ${rv.count ? window.CARDS.stars(rv.avg, rv.count, { small: false }) : `<p class="muted">${esc(t("rv.none"))}</p>`}
          ${rv.canReview ? `
            <form class="rv-form" id="rvForm">
              <p class="rv-ask">${esc(t(rv.mine ? "rv.yours" : "rv.ask"))}</p>
              <div class="star-input" role="radiogroup" aria-label="${esc(t("rv.ask"))}">
                ${[1, 2, 3, 4, 5].map((i) => `<button type="button" role="radio" aria-checked="${mine.stars === i}" aria-label="${i}" data-s="${i}" class="${i <= (mine.stars || 0) ? "on" : ""}">${icon("star")}</button>`).join("")}
              </div>
              <textarea name="text" rows="3" maxlength="600" placeholder="${esc(t("rv.ph"))}" aria-label="${esc(t("rv.ph"))}">${esc(mine.text || "")}</textarea>
              <button class="btn btn-primary btn-small" type="submit">${esc(t(rv.mine ? "rv.update" : "rv.post"))}</button>
            </form>` : `<p class="fine">${esc(t("rv.own"))}</p>`}
        </div>
        <ul class="rv-list">
          ${rv.reviews.length ? rv.reviews.map((x) => `
            <li class="card rv-item">
              <p class="rv-who"><span class="avatar avatar-sm">${esc(initials(x.name))}</span><b>${esc(x.name)}${x.mine ? ` · ${esc(t("rv.you"))}` : ""}</b><small>${when(x.at)}</small></p>
              ${starRow(x.stars)}
              ${x.text ? `<p>${esc(x.text)}</p>` : ""}
            </li>`).join("") : `<li class="muted rv-empty">${esc(t("rv.first"))}</li>`}
        </ul>
      </div>`;
    const form = $("#rvForm"); if (!form) return;
    let stars = mine.stars || 0;
    $$(".star-input button", form).forEach((b) => b.addEventListener("click", () => {
      stars = +b.dataset.s;
      $$(".star-input button", form).forEach((x) => { x.classList.toggle("on", +x.dataset.s <= stars); x.setAttribute("aria-checked", +x.dataset.s === stars); });
    }));
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!stars) return toast(t("rv.pick"));
      try {
        state.reviews = await api(`/jobs/${id}/review`, { method: "POST", body: JSON.stringify({ stars, text: form.text.value }) });
        toast(t("rv.thanks"));
        renderRecipe(state.recipe, state.media);
        $("#reviews").scrollIntoView({ behavior: "smooth" });
      } catch (err) { toast(t("t.wrong", { e: err.message })); }
    });
  }

  /* ---------------- more from the community ---------------- */
  let moreList = null;
  async function more() {
    if (moreList === null) { try { moreList = (await api("/community")).recipes || []; } catch { moreList = []; } }
    const list = moreList.filter((x) => x.id !== id && x.status === "ready").slice(0, 4);
    const box = $("#more");
    if (!list.length) return box.classList.add("hidden");
    box.innerHTML = `<div class="more-head"><h2>${esc(t("r.more"))}</h2><a href="community.html">${esc(t("home.comAll"))} ${icon("arrow")}</a></div>
      <div class="book book-4">${list.map((x) => window.CARDS.card(x, { mode: "community" })).join("")}</div>`;
    box.classList.remove("hidden");
    reveal(box);
  }

  /* ---------------- her voice, with captions ---------------- */
  function parseCaptions(lines) {
    return (lines || []).map((l) => {
      const m = String(l).match(/^\[(\d+):(\d+)(?:\s*=\s*(\d+)s)?\]\s*(?:\(([\w-]+)\)\s*)?(.*)$/);
      return m ? { t: m[3] != null ? +m[3] : +m[1] * 60 + +m[2], text: m[5] } : null;
    }).filter(Boolean).sort((a, b) => a.t - b.t);
  }
  const audio = new Audio();
  let cc = localStorage.getItem("andaaz.cc") !== "off";
  function drawCc() { $("#ccBtn").classList.toggle("on", cc); $("#ccBtn").setAttribute("aria-pressed", cc); $("#caption").classList.toggle("hidden", !cc); }
  function playAt(sec, label) {
    if (!state.media.audioUrl) return;
    if (audio.src !== state.media.audioUrl) audio.src = state.media.audioUrl;
    const go = () => { audio.currentTime = Math.max(0, sec - 1); audio.play(); };
    audio.readyState >= 1 ? go() : audio.addEventListener("loadedmetadata", go, { once: true });
    $("#playerLabel").textContent = label;
    $("#player").classList.remove("hidden");
    drawCc();
  }
  audio.addEventListener("timeupdate", () => {
    $("#playerTime").textContent = fmt(audio.currentTime);
    let line = null;
    for (const c of state.captions) { if (c.t <= audio.currentTime + 0.5) line = c; else break; }
    const txt = line && audio.currentTime - line.t < 25 ? line.text : "";
    if ($("#caption").textContent !== txt) $("#caption").textContent = txt;
  });
  const drawToggle = () => ($("#playerToggle").innerHTML = icon(audio.paused ? "play" : "pause"));
  audio.addEventListener("play", drawToggle);
  audio.addEventListener("pause", drawToggle);
  $("#playerToggle").addEventListener("click", () => (audio.paused ? audio.play() : audio.pause()));
  $("#playerClose").addEventListener("click", () => { audio.pause(); $("#player").classList.add("hidden"); });
  $("#ccBtn").addEventListener("click", () => { cc = !cc; localStorage.setItem("andaaz.cc", cc ? "on" : "off"); drawCc(); });

  /* ---------------- flashing kitchen timers ---------------- */
  const timers = [];
  let tick = null;
  function startTimer(step) {
    const mins = minutesIn(step.duration);
    if (!mins) return;
    const n = (state.recipe?.steps || []).indexOf(step) + 1;
    timers.push({ label: step.title, n, end: Date.now() + mins * 60000, total: mins * 60 });
    toast(t("tm.started", { m: Math.round(mins * 10) / 10, s: step.title }));
    drawTimers();
    if (!tick) tick = setInterval(drawTimers, 1000);
  }
  function drawTimers() {
    let box = $("#timers");
    if (!box) {
      box = document.createElement("div"); box.id = "timers"; box.className = "timers"; document.body.appendChild(box);
      box.addEventListener("click", (e) => { const b = e.target.closest("button[data-i]"); if (b) { timers[b.dataset.i].rang = true; drawTimers(); } });
    }
    const now = Date.now();
    for (const tm of timers.filter((x) => x.end <= now && !x.rang)) { tm.rang = true; ring(tm); }
    const live = timers.filter((x) => !x.rang);
    const key = live.map((x) => timers.indexOf(x)).join(",");
    if (box.dataset.key !== key) { // only rebuild when a timer is added or removed, so nothing jumps
      box.dataset.key = key;
      box.innerHTML = live.map((x) => `<div class="timer" data-t="${timers.indexOf(x)}"><span class="timer-ring"></span><b></b><span>${esc(x.label)}</span><button class="icon-btn" data-i="${timers.indexOf(x)}" aria-label="${esc(t("tm.cancel"))}">${icon("x")}</button></div>`).join("");
    }
    for (const x of live) {
      const row = box.querySelector(`.timer[data-t="${timers.indexOf(x)}"]`); if (!row) continue;
      row.querySelector(".timer-ring").style.setProperty("--p", (1 - (x.end - now) / 1000 / x.total).toFixed(3));
      row.querySelector("b").textContent = fmt(Math.max(0, (x.end - now) / 1000));
    }
    if (!live.length) { clearInterval(tick); tick = null; }
  }
  /* The kitchen alarm keeps ringing (and saying the step is done) until someone presses Stop or says "stop". */
  const alarm = { on: false, beep: null, voice: null, ctx: null, queue: [] };
  function siren() {
    try {
      const ctx = alarm.ctx || (alarm.ctx = new (window.AudioContext || window.webkitAudioContext)());
      ctx.resume?.();
      const now = ctx.currentTime;
      [0, 0.32, 0.64].forEach((d, i) => { // a rising "dee-doo-dee", loud and clear over a pressure cooker
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "square"; o.frequency.setValueAtTime(i === 1 ? 660 : 990, now + d);
        o.connect(g); g.connect(ctx.destination);
        g.gain.setValueAtTime(0.0001, now + d); g.gain.exponentialRampToValueAtTime(0.22, now + d + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + d + 0.28);
        o.start(now + d); o.stop(now + d + 0.3);
      });
    } catch {}
    navigator.vibrate?.([300, 120, 300]);
  }
  const doneText = (tm) => (tm.n ? t("al.done", { n: tm.n, s: tm.label }) : t("al.doneNoNum", { s: tm.label }));
  function ring(tm) {
    if (alarm.on) { alarm.queue.push(tm); return; } // one alarm at a time; the next rings after this one is stopped
    alarm.on = true;
    $("#flashText").textContent = doneText(tm);
    $("#flash").classList.remove("hidden");
    $("#flashOk").innerHTML = `${icon("x")} ${esc(t("al.stop"))}`;
    $("#flashOk").focus();
    siren(); alarm.beep = setInterval(siren, 1500);
    const speak = () => { if (alarm.on) say(doneText(tm)); };
    speak(); alarm.voice = setInterval(speak, 9000);
  }
  function stopAlarm() {
    if (!alarm.on) return false;
    alarm.on = false;
    clearInterval(alarm.beep); clearInterval(alarm.voice);
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    navigator.vibrate?.(0);
    $("#flash").classList.add("hidden");
    if (alarm.queue.length) setTimeout(() => ring(alarm.queue.shift()), 400);
    else toast(t("al.next"));
    return true;
  }
  $("#flashOk").addEventListener("click", stopAlarm);

  /* ---------------- cook mode, with hands-free (reads steps aloud, listens for "next") ---------------- */
  const WORDS = {
    next: ["next", "aage", "agla", "आगे", "अगला", "తరువాత", "తర్వాత", "ముందుకు", "அடுத்து", "அடுத்தது", "পরের", "पुढे", "આગળ", "ಮುಂದೆ", "ಮುಂದಿನ", "അടുത്തത്", "ਅੱਗੇ", "ପରବର୍ତ୍ତୀ", "ଆଗକୁ"],
    back: ["back", "previous", "peeche", "पीछे", "पिछला", "వెనక్కి", "వెనుక", "முந்தைய", "பின்னால்", "আগের", "मागे", "પાછળ", "ಹಿಂದೆ", "പിന്നോട്ട്", "ਪਿੱਛੇ", "ପଛକୁ"],
    repeat: ["repeat", "again", "phir se", "फिर से", "दोबारा", "మళ్ళీ", "మళ్లీ", "மீண்டும்", "திரும்ப", "আবার", "पुन्हा", "ફરી", "ಮತ್ತೆ", "വീണ്ടും", "ਦੁਬਾਰਾ", "ପୁଣି"],
    timer: ["timer", "टाइमर", "టైమర్", "டைமர்", "টাইমার", "ટાઈમર", "ಟೈಮರ್", "ടൈമർ", "ਟਾਈਮਰ", "ଟାଇମର"],
    stop: ["stop", "exit", "बंद", "ఆపు", "நிறுத்து", "থামো", "थांब", "બંધ", "ನಿಲ್ಲಿಸು", "നിർത്ത്", "ਬੰਦ", "ବନ୍ଦ"],
  };
  const hands = { on: false, rec: null };
  const recipeLang = () => state.recipe?.lang || state.origLang || "en";
  /* Pick an Indian voice: the exact language from India first (en-IN, te-IN…), and never a foreign voice for an
     Indian language (an American voice reading Telugu sounds wrong). Better-sounding "natural/Google" voices win. */
  function pickVoice(l) {
    const all = speechSynthesis.getVoices().map((v) => ({ v, lang: v.lang.replace("_", "-").toLowerCase() }));
    const rank = ({ v }) => (/natural|neural|google|online|enhanced|premium/i.test(v.name) ? 0 : 1) + (/female|heera|kalpana|swara|aditi|raveena|kajal|lekha|neerja|shruti|pallavi/i.test(v.name) ? 0 : 0.5);
    const pick = (list) => list.sort((a, b) => rank(a) - rank(b))[0]?.v || null;
    return pick(all.filter((x) => x.lang === `${l}-in`))
      || pick(all.filter((x) => x.lang.startsWith(`${l}-`) || x.lang === l))
      || (l === "en" ? pick(all.filter((x) => x.lang === "hi-in")) : null);
  }
  let voiceWarned = false;
  function say(text) {
    if (!("speechSynthesis" in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const l = recipeLang();
    u.lang = `${l}-IN`;
    const v = pickVoice(l);
    if (v) { u.voice = v; u.lang = v.lang; }
    else if (!voiceWarned && l !== "en") { voiceWarned = true; toast(t("ck.noLangVoice", { lang: LANGS[l]?.native || l }), 9000); }
    u.rate = 0.9; u.pitch = 1.02;
    speechSynthesis.speak(u);
  }
  const stepText = (s) => [s.title, s.instruction, ...(s.cues || []).map((c) => c.text)].filter(Boolean).join(". ");
  function listen() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { status(t("ck.noVoice")); return; }
    const rec = new SR();
    rec.lang = `${window.I18N.lang}-IN`; rec.continuous = true; rec.interimResults = false;
    rec.onresult = (e) => {
      const heard = e.results[e.results.length - 1][0].transcript.toLowerCase().trim();
      const is = (k) => WORDS[k].some((w) => heard.includes(w));
      if (alarm.on && (is("stop") || is("next"))) stopAlarm();
      else if (is("next")) $("#cookNext").click();
      else if (is("back")) { if (state.cookIdx > 0) $("#cookPrev").click(); }
      else if (is("repeat")) say(stepText(state.recipe.steps[state.cookIdx]));
      else if (is("timer")) startTimer(state.recipe.steps[state.cookIdx]);
      else if (is("stop")) { if (!stopAlarm()) closeCook(); }
    };
    rec.onend = () => { if (hands.on && hands.rec === rec) { try { rec.start(); } catch {} } };
    rec.onerror = (e) => { if (e.error === "not-allowed") { status(t("t.mic")); hands.rec = null; } };
    hands.rec = rec;
    try { rec.start(); status(t("ck.listening")); } catch {}
  }
  function status(msg) { const el = $("#handsStatus"); el.textContent = msg; el.classList.toggle("hidden", !msg); }
  function setHands(on) {
    hands.on = on;
    $("#handsBtn").classList.toggle("on", on); $("#handsBtn").setAttribute("aria-pressed", on);
    if (on) { listen(); say(stepText(state.recipe.steps[state.cookIdx])); }
    else { const r = hands.rec; hands.rec = null; try { r?.stop(); } catch {} if ("speechSynthesis" in window) speechSynthesis.cancel(); status(""); }
  }
  async function openCook(handsFree) {
    state.cookIdx = 0; renderCook(); $("#cook").classList.remove("hidden"); document.body.classList.add("no-scroll");
    try { state.wakeLock = await navigator.wakeLock?.request("screen"); } catch {}
    if (handsFree) setHands(true);
  }
  function closeCook() { setHands(false); $("#cook").classList.add("hidden"); document.body.classList.remove("no-scroll"); state.wakeLock?.release?.(); }
  function renderCook() {
    const steps = state.recipe.steps, s = steps[state.cookIdx];
    $("#cookCount").textContent = t("ck.step", { i: state.cookIdx + 1, n: steps.length });
    $("#cookBody").innerHTML = `
      <div class="cook-page" lang="${recipeLang()}">
        <h2>${esc(s.title)}</h2>
        <p>${esc(s.instruction)}</p>
        ${s.dadi_quote ? `<p class="quote">“${esc(s.dadi_quote)}”${s.dadi_quote_tr ? `<span class="tr">${esc(s.dadi_quote_tr)}</span>` : ""}</p>` : ""}
        ${s.cues?.length ? `<div class="cues">${s.cues.map((c) => `<span class="cue"><i class="ic ic-sm ${SENSE_CLS[c.sense] || ""}">${icon(SENSE[c.sense] || "sparkle")}</i>${esc(c.text)}</span>`).join("")}</div>` : ""}
        <p class="cook-extra">
          ${minutesIn(s.duration) ? `<button class="btn btn-ghost-light btn-small" id="cookTimer">${icon("timer")} ${esc(t("tm.start"))} · ${esc(s.duration)}</button>` : ""}
          ${state.media.audioUrl ? `<button class="btn btn-ghost-light btn-small" id="cookListen">${icon("play")} ${esc(t("ck.hear2"))}</button>` : ""}
          <button class="btn btn-ghost-light btn-small" id="cookSay">${icon("volume")} ${esc(t("ck.read"))}</button>
        </p>
      </div>`;
    $("#cookListen")?.addEventListener("click", () => playAt(s.start_seconds, s.title));
    $("#cookTimer")?.addEventListener("click", () => startTimer(s));
    $("#cookSay").addEventListener("click", () => say(stepText(s)));
    $("#cookDots").innerHTML = steps.map((_, i) => `<i class="${i === state.cookIdx ? "on" : ""}"></i>`).join("");
    $("#cookPrev").disabled = state.cookIdx === 0;
    $("#cookNext").textContent = state.cookIdx === steps.length - 1 ? t("ck.done") : t("ck.next");
    if (hands.on) say(stepText(s));
  }
  $("#cookPrev").addEventListener("click", () => { state.cookIdx--; renderCook(); });
  $("#cookNext").addEventListener("click", () => {
    if (state.cookIdx === state.recipe.steps.length - 1) { closeCook(); return toast(t("ck.enjoy", { cook: state.media.meta?.cook || "Dadi" })); }
    state.cookIdx++; renderCook();
  });
  $("#cookClose").addEventListener("click", closeCook);
  $("#handsBtn").addEventListener("click", () => setHands(!hands.on));
  document.addEventListener("keydown", (e) => {
    if ($("#cook").classList.contains("hidden")) return;
    if (e.key === "Escape") closeCook();
    if (e.key === "ArrowRight") $("#cookNext").click();
    if (e.key === "ArrowLeft" && state.cookIdx > 0) $("#cookPrev").click();
  });
  if ("speechSynthesis" in window) speechSynthesis.getVoices();

  /* ---------------- start ---------------- */
  const showSample = () => renderRecipe(window.ANDAAZ_SAMPLE, { audioUrl: null, photoUrls: {}, meta: window.ANDAAZ_SAMPLE_META, demo: true });

  // Changing the website language also switches the recipe to that language.
  document.addEventListener("langchange", (e) => {
    if (isSample) return showSample();
    if (!state.recipe && $("#recipe").innerHTML) return; // an error is showing
    if (state.editing) return;
    state.viewLang = e.detail; state.banner = "";
    load();
  });
  document.addEventListener("uitext", () => { if (state.editing) return; if (isSample) showSample(); else if (state.recipe) renderRecipe(state.recipe, state.media); });

  if (isSample) showSample();
  else if (!/^[a-f0-9]{32}$/.test(id)) showError(t("e.badLink"));
  else if (!API) showError(t("e.noApi"));
  else load();
  icons();
})();
