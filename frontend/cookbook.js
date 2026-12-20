/* Andaaz Se: the family cookbook. Pick recipes, give the book a name, and print it (or "Save as PDF") as a real book:
   a cover, a contents page, and one recipe per page with her words and tips. */
(() => {
  const { API, $, $$, esc, api, toast, icon, store } = window.AS;
  const t = (...a) => window.I18N.t(...a);
  let mine = [];

  async function load() {
    if (!API) { mine = [{ id: "", title: window.ANDAAZ_SAMPLE.title, sample: true }]; return drawPicker(); }
    try {
      const [a, b] = await Promise.all([api("/me/recipes"), api("/me/favs").catch(() => ({ recipes: [] }))]);
      const seen = new Set();
      mine = [...(a.recipes || []), ...(b.recipes || [])].filter((r) => r.status === "ready" && !seen.has(r.id) && seen.add(r.id));
    } catch (e) { toast(t("t.wrong", { e: e.message })); }
    drawPicker();
  }

  function drawPicker() {
    $("#cbList").innerHTML = mine.length ? mine.map((r, i) => `
      <li><label><input type="checkbox" data-i="${i}" checked /> <span>${esc(store.get(r.id)?.titles?.[window.I18N.lang] || r.title || "…")}</span>
        ${r.cook ? `<small class="muted">${esc(t("card.by", { cook: r.cook }))}</small>` : ""}</label></li>`).join("")
      : `<li class="muted">${esc(t("cb.none"))}</li>`;
    $("#cbMake").disabled = !mine.length;
    if (!$("#cbName").value) $("#cbName").value = t("cb.defaultName", { n: (window.AUTH?.user()?.name || "").split(" ").slice(-1)[0] || t("cb.our") });
  }
  $("#cbAll").addEventListener("click", () => { const boxes = $$("#cbList input"); const on = !boxes.every((b) => b.checked); boxes.forEach((b) => (b.checked = on)); });

  async function fetchRecipe(r, lang) {
    if (r.sample) return window.ANDAAZ_SAMPLE;
    const d = await api(`/jobs/${r.id}?lang=${lang}`);
    return d.recipe ? { ...d.recipe, cook: d.meta?.cook, coverUrl: d.coverUrl } : null;
  }

  const page = (inner, cls = "") => `<section class="cb-page ${cls}">${inner}</section>`;
  function recipePage(r, n) {
    return page(`
      <p class="cb-num">${n}</p>
      ${r.title_native && r.title_native !== r.title ? `<p class="cb-native">${esc(r.title_native)}</p>` : ""}
      <h2>${esc(r.title)}</h2>
      <p class="cb-by">${esc(t("card.by", { cook: r.cook || "Dadi" }))}${r.serves ? ` · ${esc(t("r.serves"))} ${esc(r.serves)}` : ""}${r.total_time ? ` · ${esc(r.total_time)}` : ""}</p>
      ${r.coverUrl ? `<img class="cb-photo" src="${esc(r.coverUrl)}" alt="" />` : ""}
      ${r.story ? `<p class="cb-story">${esc(r.story)}</p>` : ""}
      <div class="cb-cols">
        <div><h3>${esc(t("r.ingredients"))}</h3><ul class="cb-ing">${(r.ingredients || []).map((g) => `<li><b>${esc(g.measure || "")}</b> ${esc(g.name)}${g.andaaz ? ` <i>“${esc(g.andaaz)}”</i>` : ""}</li>`).join("")}</ul>
          ${r.allergens?.length ? `<p class="cb-small">⚠ ${esc(r.allergens.join(", "))}</p>` : ""}</div>
        <div><h3>${esc(t("r.method"))}</h3><ol class="cb-steps">${(r.steps || []).map((s) => `<li><b>${esc(s.title)}.</b> ${esc(s.instruction)}${s.dadi_quote ? `<span class="cb-quote">“${esc(s.dadi_quote)}”</span>` : ""}</li>`).join("")}</ol></div>
      </div>
      ${r.dadi_tips?.length ? `<div class="cb-tips"><h3>${esc(t("r.secrets", { cook: r.cook || "Dadi" }))}</h3>${r.dadi_tips.map((x) => `<p>❦ ${esc(x)}</p>`).join("")}</div>` : ""}`);
  }

  $("#cbMake").addEventListener("click", async () => {
    const picked = $$("#cbList input:checked").map((b) => mine[b.dataset.i]);
    if (!picked.length) return toast(t("cb.pickOne"));
    const btn = $("#cbMake"); btn.disabled = true; btn.textContent = t("cb.making");
    const lang = window.I18N.lang;
    const got = [];
    for (const r of picked) { try { const x = await fetchRecipe(r, lang); if (x) got.push(x); } catch {} }
    btn.disabled = false; btn.innerHTML = `${icon("book")} ${esc(t("cb.make"))}`;
    if (!got.length) return toast(t("cb.failed"));
    const name = $("#cbName").value.trim() || t("cb.defaultName", { n: t("cb.our") });
    const note = $("#cbNote").value.trim();
    $("#cbBook").innerHTML =
      page(`<div class="cb-cover-in"><p class="cb-leaf" aria-hidden="true">🌿</p><h1>${esc(name)}</h1>
        <p class="cb-sub">${esc(t("cb.coverSub"))}</p>${note ? `<p class="cb-note">${esc(note)}</p>` : ""}
        <p class="cb-year">${new Date().getFullYear()} · Andaaz Se</p></div>`, "cb-cover")
      + page(`<h2 class="cb-toc-h">${esc(t("cb.contents"))}</h2><ol class="cb-toc">${got.map((r, i) => `<li><span>${esc(r.title)}</span><b>${i + 1}</b></li>`).join("")}</ol>`, "cb-toc-page")
      + got.map((r, i) => recipePage(r, i + 1)).join("");
    $("#cbPreview").classList.remove("hidden");
    $("#cbPreview").scrollIntoView({ behavior: "smooth" });
  });
  $("#cbPrint").addEventListener("click", () => { document.body.classList.add("printing-book"); window.print(); });
  window.addEventListener("afterprint", () => document.body.classList.remove("printing-book"));
  document.addEventListener("langchange", () => { $("#cbName").value = ""; drawPicker(); });
  load();
})();
