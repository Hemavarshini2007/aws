/* Andaaz Se: the shopping list. Recipes are added from their page ("Shopping list"); here you choose how many people,
   tick items as you buy them, copy the list for WhatsApp, or open an item on Amazon Grocery. Kept on this device. */
window.SHOP = (() => {
  const KEY = "andaaz.shop.v1";
  const all = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
  const save = (l) => { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch {} };
  const firstNum = (s) => { const m = String(s || "").match(/\d+(?:\.\d+)?/); return m ? Number(m[0]) : 0; };
  function add(id, r) {
    const base = firstNum(r.serves) || 4;
    const entry = { id: id || "sample", title: r.title, base, people: base, done: [],
      items: (r.ingredients || []).map((g) => ({ name: g.name, en: g.name_en || "", measure: g.measure || "" })) };
    save([entry, ...all().filter((x) => x.id !== entry.id)].slice(0, 12));
  }

  // "1/2 tsp" for 2 people -> "1 tsp" for 4 people. Works with 1/2, ½, 1.5, 2-3 and digits in any Indian script.
  const VULGAR = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 0.125 };
  const toAscii = (s) => String(s).replace(/[\u0966-\u096F\u09E6-\u09EF\u0A66-\u0A6F\u0AE6-\u0AEF\u0B66-\u0B6F\u0BE6-\u0BEF\u0C66-\u0C6F\u0CE6-\u0CEF\u0D66-\u0D6F]/g,
    (c) => String((c.charCodeAt(0) & 0xf) - 6)); // every Indian digit block starts at ...6 (e.g. ० is U+0966)
  function nice(x) {
    if (x >= 10) return String(Math.round(x));
    const whole = Math.floor(x), frac = x - whole;
    const parts = [[0, ""], [0.125, "1/8"], [0.25, "1/4"], [1 / 3, "1/3"], [0.5, "1/2"], [2 / 3, "2/3"], [0.75, "3/4"], [1, ""]];
    const [v, f] = parts.reduce((a, b) => (Math.abs(b[0] - frac) < Math.abs(a[0] - frac) ? b : a));
    const w = whole + (v === 1 ? 1 : 0);
    return w && f ? `${w} ${f}` : f || String(w || "1/8");
  }
  function scale(measure, k) {
    if (k === 1 || !measure) return measure;
    let s = toAscii(measure).replace(/(\d+)?\s*([½¼¾⅓⅔⅛])/g, (_, w, v) => String((Number(w) || 0) + VULGAR[v]));
    return s.replace(/(\d+(?:\.\d+)?)(?:\s+(\d+)\s*\/\s*(\d+)|\s*\/\s*(\d+))?/g, (_, a, n, d, b) =>
      nice((n ? Number(a) + Number(n) / Number(d) : b ? Number(a) / Number(b) : Number(a)) * k));
  }
  const fresh = (q) => `https://www.amazon.in/s?k=${encodeURIComponent(q)}&i=grocery`;
  const plainName = (it) => it.en || String(it.name).replace(/\(.*?\)/g, "").trim();
  return { all, save, add, scale, fresh, plainName, KEY };
})();

if (document.body.classList.contains("page-shopping")) (() => {
  const { $, esc, toast, icon, reveal } = window.AS;
  const { all, save, scale, fresh, plainName } = window.SHOP;
  const t = (...a) => window.I18N.t(...a);

  function render() {
    const list = all();
    $("#shopEmpty").classList.toggle("hidden", list.length > 0);
    $("#shopTools").classList.toggle("hidden", !list.length);
    $("#shopList").innerHTML = list.map((r, ri) => {
      const k = r.people / r.base;
      const left = r.items.length - r.done.length;
      return `<section class="card shop-card reveal in" data-r="${ri}">
        <header class="shop-head">
          <div><h2>${esc(r.title)}</h2><small class="muted">${esc(t("shop.left", { n: left }))}</small></div>
          <div class="people" role="group" aria-label="${esc(t("shop.people"))}">
            <button type="button" class="icon-btn" data-act="less" aria-label="−">−</button>
            <span><b>${r.people}</b> ${esc(t("shop.ppl"))}</span>
            <button type="button" class="icon-btn" data-act="more" aria-label="+">+</button>
          </div>
          <button type="button" class="icon-btn" data-act="remove" title="${esc(t("shop.remove"))}" aria-label="${esc(t("shop.remove"))}">${icon("trash")}</button>
        </header>
        <ul class="shop-items">${r.items.map((it, i) => {
          const done = r.done.includes(i);
          return `<li class="${done ? "done" : ""}">
            <label><input type="checkbox" data-i="${i}" ${done ? "checked" : ""} /><span class="shop-name">${esc(it.name)}</span></label>
            <span class="shop-measure">${esc(scale(it.measure, k))}</span>
            <a class="fresh" href="${esc(fresh(plainName(it)))}" target="_blank" rel="noopener" title="${esc(t("shop.fresh", { x: plainName(it) }))}" aria-label="${esc(t("shop.fresh", { x: plainName(it) }))}">${icon("cart")}<span>${esc(t("shop.buy"))}</span></a>
          </li>`;
        }).join("")}</ul>
      </section>`;
    }).join("");
    reveal($("#shopList"));
  }

  $("#shopList").addEventListener("change", (e) => {
    const box = e.target.closest("input[data-i]"); if (!box) return;
    const list = all(), r = list[box.closest("[data-r]").dataset.r], i = Number(box.dataset.i);
    r.done = box.checked ? [...new Set([...r.done, i])] : r.done.filter((x) => x !== i);
    save(list); render();
  });
  $("#shopList").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-act]"); if (!b) return;
    const list = all(), ri = Number(b.closest("[data-r]").dataset.r), r = list[ri];
    if (b.dataset.act === "more") r.people = Math.min(50, r.people + 1);
    if (b.dataset.act === "less") r.people = Math.max(1, r.people - 1);
    if (b.dataset.act === "remove") list.splice(ri, 1);
    save(list); render();
  });
  $("#shopCopy").addEventListener("click", async () => {
    const text = all().map((r) => `*${r.title}* (${r.people} ${t("shop.ppl")})\n` + r.items.map((it, i) =>
      `${r.done.includes(i) ? "✅" : "▫️"} ${it.name} — ${scale(it.measure, r.people / r.base)}`).join("\n")).join("\n\n");
    try { await navigator.clipboard.writeText(`🛒 ${t("shop.h")}\n\n${text}`); toast(t("shop.copied")); }
    catch { toast(t("t.wrong", { e: "clipboard" })); }
  });
  $("#shopWa").addEventListener("click", () => {
    const text = all().map((r) => `*${r.title}*\n` + r.items.filter((_, i) => !r.done.includes(i)).map((it) => `▫️ ${it.name} — ${scale(it.measure, r.people / r.base)}`).join("\n")).join("\n\n");
    window.open(`https://wa.me/?text=${encodeURIComponent(`🛒 ${t("shop.h")}\n\n${text}`)}`, "_blank", "noopener");
  });
  $("#shopClear").addEventListener("click", () => { if (confirm(t("shop.clearAsk"))) { save([]); render(); } });
  document.addEventListener("langchange", render);
  document.addEventListener("uitext", render);
  render();
})();
