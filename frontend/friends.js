/* Andaaz Se: friends. Add someone by email; friends can open each other's recipes, even private ones. */
(() => {
  const { API, $, $$, esc, api, toast, icon, initials, reveal } = window.AS;
  const { card } = window.CARDS;
  const t = (...a) => window.I18N.t(...a);
  let data = { friends: [], in: [], out: [] };
  const params = new URLSearchParams(location.search);

  const person = (p, actions) => `
    <li class="fr-item">
      <span class="avatar">${esc(initials(p.name))}</span>
      <span class="fr-who"><b>${esc(p.name)}</b><small>${esc(p.email)}</small></span>
      <span class="fr-act">${actions}</span>
    </li>`;

  function render() {
    document.dispatchEvent(new CustomEvent("friendsdata", { detail: data })); // keeps the red dot on "Friends" up to date
    const friends = [...data.friends].sort((a, b) => (b.close ? 1 : 0) - (a.close ? 1 : 0));
    $("#closeCount").textContent = t("cf.count", { n: friends.filter((p) => p.close).length });
    $("#inList").innerHTML = data.in.map((p) => person(p, `
      <button class="btn btn-small btn-primary" data-act="accept" data-sub="${esc(p.sub)}">${icon("check")} ${esc(t("fr.accept"))}</button>
      <button class="btn btn-small btn-ghost" data-act="decline" data-sub="${esc(p.sub)}">${esc(t("fr.decline"))}</button>`)).join("");
    $("#inBox").classList.toggle("hidden", !data.in.length);
    $("#outList").innerHTML = data.out.map((p) => person(p, `<button class="btn btn-small btn-ghost" data-act="remove" data-sub="${esc(p.sub)}">${esc(t("fr.cancel"))}</button>`)).join("");
    $("#outBox").classList.toggle("hidden", !data.out.length);
    $("#friendList").innerHTML = friends.length ? friends.map((p) => `
      <li class="card fr-card reveal in ${p.close ? "is-close" : ""}">
        <span class="avatar avatar-lg">${esc(initials(p.name))}</span>
        <b>${esc(p.name)}</b><small>${esc(p.email)}</small>
        <span class="fr-card-act">
          <button class="btn btn-small ${p.close ? "btn-saffron" : "btn-ghost"} close-btn" data-act="close" data-on="${p.close ? 1 : 0}" data-sub="${esc(p.sub)}" aria-pressed="${!!p.close}"
            title="${esc(t(p.close ? "cf.remove" : "cf.add"))}">${icon("star")} ${esc(t(p.close ? "cf.isClose" : "cf.add"))}</button>
          <a class="btn btn-small btn-primary" href="friends.html?f=${esc(p.sub)}">${icon("book")} ${esc(t("fr.view"))}</a>
          <button class="btn btn-small btn-ghost" data-act="unfriend" data-sub="${esc(p.sub)}" title="${esc(t("fr.remove"))}" aria-label="${esc(t("fr.remove"))}">${icon("trash")}</button>
        </span>
      </li>`).join("") : `<li class="card fr-empty">${icon("users")}<p>${esc(t("fr.none"))}</p></li>`;
    reveal();
  }

  async function load() {
    if (!API) return render();
    try { data = await api("/friends"); render(); } catch (e) { toast(t("t.wrong", { e: e.message })); }
  }

  $("#addFriend").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target, email = f.email.value.trim();
    if (!API) return toast(t("api.demoShort"));
    f.querySelector("button").disabled = true;
    try {
      data = await api("/friends/request", { method: "POST", body: JSON.stringify({ email }) });
      const now = data.friends.some((p) => p.email === email.toLowerCase());
      toast(t(now ? "fr.nowFriends" : "fr.sent", { email }));
      f.reset(); render();
    } catch (err) {
      const k = { not_found: "fr.notFound", self: "fr.self", bad_email: "auth.err.email" }[err.code];
      toast(k ? t(k, { email }) : t("t.wrong", { e: err.message }), 6000);
    } finally { f.querySelector("button").disabled = false; }
  });

  document.body.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]"); if (!b || !b.dataset.sub) return;
    const act = b.dataset.act;
    if (act === "unfriend" && !confirm(t("fr.confirm"))) return;
    b.disabled = true;
    try {
      if (act === "close") {
        const on = b.dataset.on !== "1";
        data = await api("/friends/close", { method: "POST", body: JSON.stringify({ sub: b.dataset.sub, close: on }) });
        toast(t(on ? "cf.added" : "cf.removed"));
        return render();
      }
      data = act === "accept" || act === "decline"
        ? await api("/friends/respond", { method: "POST", body: JSON.stringify({ sub: b.dataset.sub, accept: act === "accept" }) })
        : await api("/friends/remove", { method: "POST", body: JSON.stringify({ sub: b.dataset.sub }) });
      if (act === "accept") toast(t("fr.accepted"));
      render();
    } catch (err) { toast(t("t.wrong", { e: err.message })); b.disabled = false; }
  });

  /* One friend's recipes: friends.html?f=<id> */
  async function showFriend(sub) {
    $("#frRecipes").classList.remove("hidden");
    $("#friendList").classList.add("hidden");
    $$(".fr-title, .close-hint").forEach((x) => x.classList.add("hidden"));
    $("#book").innerHTML = `<p class="muted">${esc(t("fr.loading"))}</p>`;
    try {
      const d = await api(`/friends/${encodeURIComponent(sub)}/recipes`);
      $("#frName").textContent = t("fr.whose", { name: d.friend.name });
      const list = d.recipes || [];
      $("#book").innerHTML = list.map((r) => card({ ...r, ownerName: d.friend.name }, { mode: "friend" })).join("");
      $("#frEmpty").classList.toggle("hidden", list.length > 0);
      reveal($("#book"));
      window.CARDS.fillWiki($("#book"));
    } catch (err) {
      $("#book").innerHTML = "";
      toast(err.code === "not_friends" ? t("fr.notFriends") : t("t.wrong", { e: err.message }), 6000);
    }
  }
  $("#frBack").addEventListener("click", () => (location.href = "friends.html"));

  document.addEventListener("langchange", render);
  document.addEventListener("uitext", render);
  load();
  if (params.get("f") && API) showFriend(params.get("f"));
})();
