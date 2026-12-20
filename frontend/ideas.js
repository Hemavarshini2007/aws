/* Andaaz Se: "Ask for a recipe". Type any dish (or what is in your kitchen) and the AI writes a recipe right now.
   It is shown once and never saved to My recipes, so it never mixes with your family's own recipes.
   The last answer stays in this browser tab only (sessionStorage), so a refresh doesn't lose it. */
(() => {
  const { API, $, $$, esc, api, toast, icon, fmt, sleep, store } = window.AS;
  const t = (...a) => window.I18N.t(...a);
  const KEY = "andaaz.idea.v1";
  let cur = null; // { recipe, family, ask }

  function sampleIdea() { // demo mode (no API): the sample recipe, in the same shape the AI returns
    const s = window.ANDAAZ_SAMPLE;
    return { lang: "en", title: s.title, dish_en: s.title, intro: s.story, serves: s.serves, total_time: s.total_time,
      ingredients: s.ingredients.map((g) => ({ name: g.name, measure: g.measure })),
      steps: s.steps.map((x) => ({ title: x.title, instruction: x.instruction, minutes: parseFloat(x.duration) || 0 })),
      tips: s.dadi_tips || [], allergens: s.allergens || [], other_ideas: ["Suji halwa", "Kheer", "Rava laddu"] };
  }

  async function ask(q) {
    q = (q || "").trim();
    if (q.length < 2) { $("#ideaAsk").focus(); return; }
    $("#ideaAsk").value = q;
    const btn = $("#ideaGo"); btn.disabled = true;
    $("#ideaOut").innerHTML = `<div class="card idea-wait"><span class="spin"></span><div><b>${esc(t("idea.writing", { d: q }))}</b><p class="muted">${esc(t("idea.wait"))}</p></div></div>`;
    $("#ideaOut").scrollIntoView({ behavior: "smooth", block: "start" });
    try {
      let d;
      if (!API) { await sleep(900); d = { recipe: sampleIdea(), family: [] }; }
      else d = await api("/ideas", { method: "POST", body: JSON.stringify({ ask: q, lang: window.I18N.lang }) });
      if (!d.recipe) {
        $("#ideaOut").innerHTML = `<div class="card idea-wait"><div><b>${esc(t(d.error === "not_food" ? "idea.notFood" : "idea.busy"))}</b></div></div>`;
        return;
      }
      cur = { recipe: d.recipe, family: d.family || [], ask: q };
      try { sessionStorage.setItem(KEY, JSON.stringify(cur)); } catch {}
      render();
    } catch (err) {
      $("#ideaOut").innerHTML = `<div class="card idea-wait"><div><b>${esc(t("t.wrong", { e: err.message }))}</b></div></div>`;
    } finally { btn.disabled = false; }
  }

  async function save(btn) {
    if (!API) return toast(t("idea.saveDemo"));
    btn.disabled = true;
    try {
      const d = await api("/ideas/save", { method: "POST", body: JSON.stringify({ recipe: cur.recipe, lang: cur.recipe.lang || window.I18N.lang,
        cook: t("idea.cook"), ownerName: window.AUTH?.user()?.name || "" }) });
      cur.savedId = d.jobId;
      try { sessionStorage.setItem(KEY, JSON.stringify(cur)); } catch {}
      store.upsert({ id: d.jobId, title: cur.recipe.title, cook: t("idea.cook"), lang: cur.recipe.lang, createdAt: Date.now(), status: "ready" });
      toast(t("idea.savedToast"));
      render();
    } catch (err) { btn.disabled = false; toast(t("t.wrong", { e: err.message })); }
  }

  function render() {
    if (!cur) return;
    const r = cur.recipe;
    $("#ideaOut").innerHTML = `<article class="card idea-card">
      <p class="idea-badge">${icon("sparkle")} ${esc(t("idea.badge"))}</p>
      <h2>${esc(r.title)}</h2>
      ${r.intro ? `<p class="idea-intro">${esc(r.intro)}</p>` : ""}
      <p class="idea-meta">${r.serves ? `<span>${icon("users")} ${esc(t("r.serves"))} ${esc(r.serves)}</span>` : ""}${r.total_time ? `<span>${icon("timer")} ${esc(r.total_time)}</span>` : ""}</p>
      <div class="idea-actions">
        ${cur.savedId ? `<a class="btn btn-small btn-primary" href="recipe.html?id=${esc(cur.savedId)}">${icon("check")} ${esc(t("idea.saved"))}</a>`
          : `<button type="button" class="btn btn-small btn-primary" id="ideaSave">${icon("heart")} <span>${esc(t("idea.save"))}</span></button>`}
        <button type="button" class="btn btn-small btn-ghost" id="ideaRead">${icon("play")} <span>${esc(t("idea.read"))}</span></button>
        <button type="button" class="btn btn-small btn-ghost" id="ideaShop">${icon("cart")} ${esc(t("shop.h"))}</button>
        <button type="button" class="btn btn-small btn-ghost" id="ideaPrint">${icon("book")} ${esc(t("idea.print"))}</button>
      </div>
      ${cur.family.length ? `<div class="idea-family">${icon("heart")} <span>${esc(t("idea.family"))}</span>
        ${cur.family.map((f) => `<a href="recipe.html?id=${esc(f.id)}&from=community">${esc(f.title)} →</a>`).join("")}</div>` : ""}
      <div class="idea-grid">
        <section><h3>${esc(t("r.ingredients"))}</h3>
          <ul class="idea-ing">${(r.ingredients || []).map((g) => `<li><b>${esc(g.measure)}</b> <span>${esc(g.name)}</span></li>`).join("")}</ul>
          ${r.allergens?.length ? `<p class="idea-allergy">⚠ ${esc(r.allergens.join(", "))}</p>` : ""}</section>
        <section><h3>${esc(t("r.method"))}</h3>
          <ol class="idea-steps">${(r.steps || []).map((s, i) => `<li><b>${esc(s.title)}</b><p>${esc(s.instruction)}</p>
            ${s.minutes > 0 ? `<button type="button" class="chip-btn idea-timer" data-i="${i}">${icon("timer")} <span>${esc(t("idea.timer", { m: Math.round(s.minutes * 10) / 10 }))}</span></button>` : ""}</li>`).join("")}</ol></section>
      </div>
      ${r.tips?.length ? `<div class="idea-tips"><h3>${esc(t("idea.tips"))}</h3>${r.tips.map((x) => `<p>❦ ${esc(x)}</p>`).join("")}</div>` : ""}
      ${r.other_ideas?.length ? `<div class="idea-more"><span class="muted">${esc(t("idea.more"))}</span>${r.other_ideas.slice(0, 4).map((x) => `<button type="button" class="chip" data-ask="${esc(x)}">${esc(x)}</button>`).join("")}</div>` : ""}
      <p class="fine">${esc(t(cur.savedId ? "idea.noteSaved" : "idea.note"))}</p>
    </article>`;
    window.AS.icons?.($("#ideaOut"));
  }

  /* ---- step timers: ring until Stop, like the recipe page ---- */
  const alarm = { on: false, beep: null, voice: null, ctx: null };
  function siren() {
    try {
      const ctx = alarm.ctx || (alarm.ctx = new (window.AudioContext || window.webkitAudioContext)());
      ctx.resume?.(); const now = ctx.currentTime;
      [0, 0.32, 0.64].forEach((d, i) => {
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
  function speak(text) {
    if (!("speechSynthesis" in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); u.lang = `${cur?.recipe?.lang || "en"}-IN`; u.rate = 0.92;
    speechSynthesis.speak(u);
  }
  function ring(n, title) {
    const text = t("al.done", { n, s: title });
    if (alarm.on) return;
    alarm.on = true;
    $("#flashText").textContent = text;
    $("#flash").classList.remove("hidden");
    $("#flashOk").innerHTML = `${icon("x")} ${esc(t("al.stop"))}`; $("#flashOk").focus();
    siren(); alarm.beep = setInterval(siren, 1500);
    speak(text); alarm.voice = setInterval(() => speak(text), 9000);
  }
  $("#flashOk").addEventListener("click", () => {
    alarm.on = false; clearInterval(alarm.beep); clearInterval(alarm.voice);
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    navigator.vibrate?.(0);
    $("#flash").classList.add("hidden"); toast(t("al.next"));
  });
  function startTimer(btn) {
    const i = Number(btn.dataset.i), s = cur.recipe.steps[i];
    if (btn.dataset.end) return;
    const end = Date.now() + s.minutes * 60000;
    btn.dataset.end = end; btn.classList.add("on");
    const label = $("span", btn);
    const tick = setInterval(() => {
      const left = (end - Date.now()) / 1000;
      if (!document.body.contains(btn)) return clearInterval(tick);
      if (left <= 0) { clearInterval(tick); label.textContent = t("idea.timerDone"); btn.classList.remove("on"); ring(i + 1, s.title); return; }
      label.textContent = fmt(left);
    }, 500);
  }

  $("#ideaOut").addEventListener("click", (e) => {
    const tm = e.target.closest(".idea-timer"); if (tm) return startTimer(tm);
    const more = e.target.closest("[data-ask]"); if (more) return ask(more.dataset.ask);
    if (e.target.closest("#ideaRead")) {
      const r = cur.recipe;
      return speak([r.title, r.intro, ...(r.steps || []).map((s, i) => `${i + 1}. ${s.title}. ${s.instruction}`)].filter(Boolean).join(". "));
    }
    if (e.target.closest("#ideaShop")) {
      window.SHOP.add(`idea-${(cur.recipe.dish_en || cur.recipe.title).toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)}`, cur.recipe);
      location.href = "shopping.html"; return;
    }
    if (e.target.closest("#ideaPrint")) return window.print();
    const sv = e.target.closest("#ideaSave");
    if (sv) return save(sv);
  });
  $("#ideaForm").addEventListener("submit", (e) => { e.preventDefault(); ask($("#ideaAsk").value); });
  $("#ideaChips").addEventListener("click", (e) => { const c = e.target.closest("[data-ask]"); if (c) ask(c.dataset.ask); });

  try { cur = JSON.parse(sessionStorage.getItem(KEY)); } catch {}
  if (cur?.recipe) { $("#ideaAsk").value = cur.ask || ""; render(); }
  const q = new URLSearchParams(location.search).get("q");
  if (q && (!cur || cur.ask !== q)) ask(q); // opened from the chatbot's "full recipe" button
  document.addEventListener("langchange", render);
})();
