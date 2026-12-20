/* Andaaz Se: the Festivals page. Every festival with its date, and the dishes tagged with it
   (from your recipes and the Community). festivals.html?f=diwali opens one festival. */
(() => {
  const { API, $, esc, api, reveal, toast, icon } = window.AS;
  const { card, fillWiki, sampleCard } = window.CARDS;
  const F = window.FEST;
  const t = (...a) => window.I18N.t(...a);
  let recipes = [], loaded = false;
  let pick = new URLSearchParams(location.search).get("f");
  if (pick && !F.byId[pick]) pick = null;

  async function load() {
    if (!API) { recipes = [{ ...sampleCard(), id: "", sample: true, festivals: ["diwali", "lohri"] }]; loaded = true; return render(); }
    try {
      const [mine, com] = await Promise.all([api("/me/recipes"), api("/community")]);
      const seen = new Set();
      recipes = [...(mine.recipes || []).map((r) => ({ ...r, isOwner: true })), ...(com.recipes || [])]
        .filter((r) => r.status === "ready" && !seen.has(r.id) && seen.add(r.id));
    } catch (e) { toast(t("t.wrong", { e: e.message })); }
    loaded = true; render();
  }
  const count = (id) => recipes.filter((r) => (r.festivals || []).includes(id)).length;

  function render() {
    $("#festGrid").innerHTML = F.sorted().map((f) => {
      const d = F.daysTo(f), n = count(f.id);
      return `<button type="button" class="fest-tile card ${pick === f.id ? "on" : ""} ${d !== null && d <= 14 ? "soon" : ""}" data-f="${f.id}" aria-pressed="${pick === f.id}">
        <span class="fest-emoji" aria-hidden="true">${f.emoji}</span>
        <b>${esc(F.name(f.id))}</b>
        <small>${esc(F.dateLabel(f))}${d !== null && d <= 30 ? ` · ${esc(d === 0 ? t("fest.today") : t("fest.inDays", { n: d }))}` : ""}</small>
        <span class="fest-count">${loaded ? esc(t("fest.dishes", { n })) : "…"}</span>
      </button>`;
    }).join("");
    const box = $("#festRecipes");
    if (!pick) { box.classList.add("hidden"); return; }
    const list = recipes.filter((r) => (r.festivals || []).includes(pick));
    box.classList.remove("hidden");
    $("#festTitle").textContent = F.label(pick);
    $("#festDate").textContent = F.dateLabel(F.byId[pick]) + (F.byId[pick].exact || !F.byId[pick].dates.length ? "" : ` · ${t("fest.approx")}`);
    $("#festBook").innerHTML = list.length
      ? list.map((r) => card(r, { mode: r.isOwner ? "mine" : "community", sample: !!r.sample })).join("")
      : `<p class="muted none">${icon("sparkle")} ${esc(t("fest.none", { f: F.name(pick) }))}</p>`;
    reveal(box); fillWiki(box);
  }

  $("#festGrid").addEventListener("click", (e) => {
    const b = e.target.closest(".fest-tile"); if (!b) return;
    pick = pick === b.dataset.f ? null : b.dataset.f;
    history.replaceState(null, "", pick ? `?f=${pick}` : location.pathname);
    render();
    if (pick) $("#festRecipes").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  document.addEventListener("langchange", render);
  document.addEventListener("uitext", render);
  render(); load();
})();
