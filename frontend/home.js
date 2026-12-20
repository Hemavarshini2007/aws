/* Andaaz Se: the home page (language chips, and a peek at the community cookbook). */
(() => {
  const { API, $, esc, api, reveal } = window.AS;
  const { card, sampleCard } = window.CARDS;
  const t = (...a) => window.I18N.t(...a);
  let recipes = null;

  function langs() {
    const L = window.I18N.LANGS, now = window.I18N.lang;
    const pick = [...new Set([now, "en", "hi", "te", "ta"])].slice(0, 4);
    $("#homeLangs").innerHTML = pick.map((c) => `<button type="button" class="chip ${c === now ? "on" : ""}" lang="${c}" data-lang="${c}">${esc(L[c].native)}</button>`).join("")
      + `<button type="button" class="chip chip-more" data-more="1">${esc(t("home.moreLangs", { n: Object.keys(L).length - pick.length }))}</button>`;
  }
  $("#homeLangs").addEventListener("click", (e) => {
    const b = e.target.closest(".chip"); if (!b) return;
    if (b.dataset.more) window.I18N.openPicker(false); else window.I18N.setLang(b.dataset.lang);
  });

  function book() {
    const list = (recipes || []).filter((r) => r.status === "ready").slice(0, 4);
    $("#homeBook").innerHTML = list.map((r) => card(r, { mode: "home" })).join("") + (list.length < 4 ? card(sampleCard(), { mode: "home", sample: true }) : "");
    reveal($("#homeBook"));
    window.CARDS.fillWiki($("#homeBook"));
  }
  // "Coming up": the next festival in the next 3 weeks, with a link to its dishes
  function comingUp() {
    const box = $("#comingUp"), F = window.FEST; if (!box || !F) return;
    const f = F.upcoming(21);
    if (!f) { box.classList.add("hidden"); return; }
    const d = F.daysTo(f);
    box.innerHTML = `<a class="coming card" href="festivals.html?f=${f.id}">
      <span class="coming-emoji" aria-hidden="true">${f.emoji}</span>
      <span class="coming-text"><small>${esc(t("fest.coming"))}</small><b>${esc(F.name(f.id))} · ${esc(d === 0 ? t("fest.today") : t("fest.inDays", { n: d }))}</b>
        <span class="muted">${esc(t("fest.comingSub", { f: F.name(f.id) }))}</span></span>
      <span class="coming-go" aria-hidden="true">→</span></a>`;
    box.classList.remove("hidden");
  }
  function draw() { langs(); book(); comingUp(); }
  document.addEventListener("langchange", draw);
  document.addEventListener("uitext", draw);
  draw();
  if (API) api("/community").then((d) => { recipes = d.recipes || []; book(); }).catch(() => {});
})();
