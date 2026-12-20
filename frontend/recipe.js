/* Andaaz Se: the My recipes page and the Community page (same cards; Community adds filters and search). */
(() => {
  const { API, $, $$, esc, api, toast, sleep, reveal, icon, store } = window.AS;
  const { card, CATS, KIND, sampleCard, setFavs, isFav, fillWiki } = window.CARDS;
  const t = (...a) => window.I18N.t(...a);
  const community = document.body.classList.contains("page-community");
  const mode = community ? "community" : "mine";
  let list = [], favList = [];
  const filter = { fav: false, cat: "", q: "" };

  function chips() {
    const chip = (kind, value, label, extra = "") => {
      const on = kind === "fav" ? filter.fav === value : filter[kind] === value && !filter.fav;
      return `<button type="button" class="chip ${extra} ${on ? "on" : ""}" data-kind="${kind}" data-value="${value}" aria-pressed="${on}">${label}</button>`;
    };
    const favChip = API ? chip("fav", true, `${icon("heart")}${esc(t("fav.tab"))}`, "chip-fav") : "";
    if (!community) {
      $("#chips").innerHTML = chip("fav", false, `${icon("book")}${esc(t("fav.mine"))}`) + favChip;
      return;
    }
    const cats = CATS.filter((c) => list.some((r) => r.category === c));
    $("#chips").innerHTML = chip("cat", "", esc(t("com.all"))) + favChip
      + (cats.length ? `<span class="chip-sep" aria-hidden="true"></span>` + cats.map((c) => chip("cat", c, esc(t(`cat.${c}`)))).join("") : "");
  }

  function visible() {
    const q = filter.q.trim().toLowerCase();
    const base = filter.fav ? (community ? list.filter((r) => isFav(r.id)) : favList) : list;
    return base.filter((r) => (!filter.cat || r.category === filter.cat)
      && (!q || [r.title, r.title_native, r.dish_en, r.cook, r.ownerName, r.place, r.story].some((v) => String(v || "").toLowerCase().includes(q))));
  }

  let lastSig = "";
  function render(quiet = false) {
    const sig = JSON.stringify([list, favList, filter, window.I18N.lang]);
    if (quiet && sig === lastSig) return; // nothing changed while we were checking: leave the cards alone
    lastSig = sig;
    chips();
    const shown = visible();
    const showSample = community && !filter.fav && !filter.q && !filter.cat; // the sample lives in the Community, not in My recipes
    const empty = filter.fav ? `<p class="muted none fav-none">${icon("heart")} ${esc(t("fav.none"))}</p>`
      : community && list.length && !shown.length ? `<p class="muted none">${esc(t("com.none"))}</p>` : "";
    $("#book").innerHTML = shown.map((r) => card(r, { mode: filter.fav && !community && !r.isOwner ? "community" : mode })).join("")
      + (showSample ? card(sampleCard(), { mode, sample: true }) : "") + (shown.length ? "" : empty);
    $("#emptyBook").classList.toggle("hidden", community || filter.fav || list.length > 0);
    if (quiet) $$(".reveal", $("#book")).forEach((c) => c.classList.add("in")); // a background update: no rise animation
    reveal($("#book"));
    fillWiki($("#book"));
  }

  // delete a recipe that is still being written (or failed) straight from its card
  $("#book").addEventListener("click", async (e) => {
    const b = e.target.closest(".card-del"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    if (!confirm(t("card.confirm"))) return;
    b.disabled = true;
    try {
      await api(`/jobs/${b.dataset.id}/delete`, { method: "POST", body: "{}" });
      store.remove(b.dataset.id); list = list.filter((r) => r.id !== b.dataset.id); render();
    } catch (err) { b.disabled = false; toast(t("t.wrong", { e: err.message })); }
  });

  $("#chips").addEventListener("click", (e) => {
    const b = e.target.closest(".chip"); if (!b) return;
    if (b.dataset.kind === "fav") { filter.fav = community ? !filter.fav : b.dataset.value === "true"; if (filter.fav && !community) loadFavs(); }
    else { filter.fav = false; filter.cat = filter.cat === b.dataset.value ? "" : b.dataset.value; }
    render();
  });
  if (community) $("#search").addEventListener("input", (e) => { filter.q = e.target.value; render(); });

  async function loadFavs() {
    if (!API) return;
    try { const d = await api("/me/favs"); favList = d.recipes || []; setFavs(d.ids || []); render(); } catch {}
  }
  document.addEventListener("favchange", () => { if (!community) loadFavs(); else if (filter.fav) render(); });

  // Load the list from the server (the same on every device), and keep checking recipes still being written.
  async function refresh() {
    if (!API) { list = []; return render(); }
    for (let round = 0; round < 60; round++) {
      const data = await api(community ? "/community" : "/me/recipes");
      list = data.recipes || [];
      render(round > 0);
      if (!list.some((r) => KIND[r.status] === "pending")) return;
      await sleep(8000);
    }
  }

  document.addEventListener("langchange", render);
  document.addEventListener("uitext", render);
  render();
  refresh().catch(() => toast(t("t.refresh")));
  loadFavs();
})();
