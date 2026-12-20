/* Andaaz Se: friend-request notifications on every page.
   A red number on every "Friends" link, and a message when a new request arrives or someone accepts yours. */
(() => {
  const { API, api, toast } = window.AS;
  const t = (...a) => window.I18N.t(...a);
  if (!API || document.body.classList.contains("page-login") || (window.AUTH?.enabled && !window.AUTH.user())) return;
  const KEY = "andaaz.friendsSeen.v1";
  let seen = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } })();

  function badge(n) {
    const root = document.documentElement;
    root.style.setProperty("--freq", n);
    root.classList.toggle("has-freq", n > 0);
    root.dataset.freqLabel = n ? t("nt.badge", { n }) : "";
    document.querySelectorAll('a[href="friends.html"]').forEach((a) => (n ? a.setAttribute("data-freq", n) : a.removeAttribute("data-freq")));
  }

  function use(d) {
    const inc = d.in || [], friends = d.friends || [];
    badge(inc.length);
    const before = seen || { in: inc.map((p) => p.sub), out: (d.out || []).map((p) => p.sub) }; // first visit: nothing is "new"
    const onFriends = document.body.classList.contains("page-friends"); // the list is right there: no need for a message
    const fresh = onFriends ? [] : inc.filter((p) => !before.in.includes(p.sub));
    const accepted = onFriends ? [] : friends.filter((p) => before.out.includes(p.sub));
    if (fresh.length === 1) toast(t("nt.request", { name: fresh[0].name || fresh[0].email }), 7000);
    else if (fresh.length > 1) toast(t("nt.requests", { n: fresh.length }), 7000);
    if (accepted.length) setTimeout(() => toast(t("nt.accepted", { name: accepted.map((p) => p.name || p.email).join(", ") }), 7000), fresh.length ? 7500 : 0);
    const next = { in: inc.map((p) => p.sub), out: (d.out || []).map((p) => p.sub) };
    seen = next;
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
  }

  async function check() {
    if (document.hidden) return;
    try { use(await api("/friends")); } catch {}
  }
  document.addEventListener("friendsdata", (e) => use(e.detail)); // the Friends page already has fresh data
  if (!document.body.classList.contains("page-friends")) check();
  setInterval(check, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
  // the phone menu is drawn later: put the number on its Friends link too
  new MutationObserver(() => {
    const n = Number(getComputedStyle(document.documentElement).getPropertyValue("--freq")) || 0;
    document.querySelectorAll('a[href="friends.html"]:not([data-freq])').forEach((a) => n && a.setAttribute("data-freq", n));
  }).observe(document.body, { childList: true });
})();
