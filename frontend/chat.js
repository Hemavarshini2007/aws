/* Andaaz Se: "Ask Dadi", a chatbot on every page.
   It answers from your own recipes and the Community (retrieval-augmented generation): the backend finds the
   recipes that match the question and the AI answers using only those, with links to the recipes it used. */
(() => {
  const { API, esc, api, icon } = window.AS;
  const t = (...a) => window.I18N.t(...a);
  if (document.body.classList.contains("page-login")) return;

  const params = new URLSearchParams(location.search);
  const jobId = document.body.classList.contains("page-recipe") ? params.get("id") : null;
  const KEY = "andaaz.chat.v1";
  let history = [];
  try { history = JSON.parse(sessionStorage.getItem(KEY)) || []; } catch {}
  let busy = false;

  const fab = document.createElement("button");
  fab.type = "button"; fab.className = "chat-fab"; fab.id = "chatFab";
  fab.setAttribute("aria-haspopup", "dialog"); fab.setAttribute("aria-controls", "chatPanel");
  const panel = document.createElement("aside");
  panel.className = "chat-panel"; panel.id = "chatPanel";
  panel.setAttribute("role", "dialog"); panel.setAttribute("aria-modal", "false"); panel.setAttribute("aria-labelledby", "chatTitle");
  panel.hidden = true;
  document.body.append(fab, panel);

  function draw() {
    fab.innerHTML = `<span class="chat-fab-dadi" aria-hidden="true">👵🏽</span><span class="chat-fab-label">${esc(t("chat.open"))}</span>`;
    fab.title = t("chat.open");
    const sugg = jobId ? ["chat.r1", "chat.r2", "chat.r3"] : ["chat.s1", "chat.s2", "chat.s3"];
    panel.innerHTML = `
      <header class="chat-head">
        <span class="chat-avatar" aria-hidden="true">👵🏽</span>
        <div><h2 id="chatTitle">${esc(t("chat.title"))}</h2><p>${esc(t("chat.sub"))}</p></div>
        <button type="button" class="chat-icon-btn" id="chatClear" title="${esc(t("chat.clear"))}" aria-label="${esc(t("chat.clear"))}">${icon("refresh")}</button>
        <button type="button" class="chat-icon-btn" id="chatClose" title="${esc(t("chat.close"))}" aria-label="${esc(t("chat.close"))}">${icon("x")}</button>
      </header>
      <div class="chat-log" id="chatLog" aria-live="polite"></div>
      <div class="chat-sugg" id="chatSugg">${sugg.map((k) => `<button type="button" class="chat-chip">${esc(t(k))}</button>`).join("")}</div>
      <form class="chat-form" id="chatForm">
        <button type="button" class="chat-icon-btn chat-mic" id="chatMic" title="${esc(t("chat.mic"))}" aria-label="${esc(t("chat.mic"))}">${icon("mic")}</button>
        <label class="sr-only" for="chatInput">${esc(t("chat.ph"))}</label>
        <input id="chatInput" autocomplete="off" maxlength="600" placeholder="${esc(t("chat.ph"))}" />
        <button type="submit" class="chat-send" id="chatSend" aria-label="${esc(t("chat.send"))}">${icon("arrow")}</button>
      </form>`;
    drawLog();
    panel.querySelector("#chatClose").onclick = close;
    panel.querySelector("#chatClear").onclick = () => { history = []; save(); drawLog(); };
    panel.querySelector("#chatForm").onsubmit = (e) => { e.preventDefault(); send(panel.querySelector("#chatInput").value); };
    panel.querySelectorAll(".chat-chip").forEach((b) => (b.onclick = () => send(b.textContent)));
    panel.querySelector("#chatMic").onclick = listen;
  }

  function bubble(m) {
    if (m.role === "user") return `<div class="msg msg-user"><p>${esc(m.text)}</p></div>`;
    const src = (m.sources || []).map((s) => `<a href="recipe.html?id=${esc(s.id)}">${esc(s.title)}</a>`).join("");
    return `<div class="msg msg-dadi ${m.error ? "msg-err" : ""}"><p>${esc(m.text).replace(/\n/g, "<br>")}</p>
      ${src ? `<p class="msg-src"><span>${esc(t("chat.sources"))}</span>${src}</p>` : ""}
      ${m.dish ? `<a class="msg-full" href="ideas.html?q=${encodeURIComponent(m.dish)}">${icon("sparkle")} ${esc(t("chat.fullRecipe", { d: m.dish }))} →</a>` : ""}
      ${m.error ? "" : `<button type="button" class="msg-say" data-say="${esc(m.text)}" title="${esc(t("chat.speak"))}" aria-label="${esc(t("chat.speak"))}">${icon("volume")}</button>`}</div>`;
  }
  function drawLog() {
    const log = panel.querySelector("#chatLog"); if (!log) return;
    const hello = { role: "dadi", text: !API ? t("chat.demo") : window.AUTH?.enabled && !window.AUTH.user() ? t("chat.signin") : t("chat.hello"), error: !API };
    log.innerHTML = bubble(hello) + history.map(bubble).join("") + (busy ? `<div class="msg msg-dadi msg-typing"><span></span><span></span><span></span><small>${esc(t("chat.thinking"))}</small></div>` : "");
    log.querySelectorAll(".msg-say").forEach((b) => (b.onclick = () => say(b.dataset.say)));
    log.scrollTop = log.scrollHeight;
    panel.querySelector("#chatSugg").hidden = history.length > 0;
  }
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(history.slice(-20))); } catch {} };

  async function send(text) {
    text = String(text || "").trim();
    if (!text || busy || !API) return;
    const input = panel.querySelector("#chatInput"); input.value = "";
    const past = history.slice(-6).map((m) => ({ role: m.role === "user" ? "user" : "assistant", text: m.text }));
    history.push({ role: "user", text }); busy = true; drawLog();
    let reply;
    try {
      const d = await api("/chat", { method: "POST", body: JSON.stringify({ message: text, history: past, jobId, lang: window.I18N.lang }) });
      reply = d.answer ? { role: "dadi", text: d.answer, sources: d.sources || [], dish: d.dish || "" } : { role: "dadi", text: d.error && d.error !== "busy" ? d.error : t("chat.busy"), error: true };
    } catch (err) { reply = { role: "dadi", text: err.message || t("chat.busy"), error: true }; }
    busy = false; history.push(reply); save(); drawLog();
    input.focus();
  }

  // speak a question (Web Speech API, in the website's language)
  function listen() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const input = panel.querySelector("#chatInput"), mic = panel.querySelector("#chatMic");
    if (!SR) { input.focus(); return; }
    const rec = new SR(); rec.lang = `${window.I18N.lang}-IN`; rec.interimResults = true;
    mic.classList.add("on"); input.placeholder = t("chat.listen");
    rec.onresult = (e) => { input.value = [...e.results].map((r) => r[0].transcript).join(" "); if (e.results[e.results.length - 1].isFinal) send(input.value); };
    rec.onend = rec.onerror = () => { mic.classList.remove("on"); input.placeholder = t("chat.ph"); };
    rec.start();
  }
  function say(text) {
    if (!("speechSynthesis" in window)) return;
    speechSynthesis.cancel();
    const l = window.I18N.lang, u = new SpeechSynthesisUtterance(text);
    const v = speechSynthesis.getVoices().find((x) => x.lang.toLowerCase().replace("_", "-") === `${l}-in`);
    u.lang = v?.lang || `${l}-IN`; if (v) u.voice = v; u.rate = 0.92;
    speechSynthesis.speak(u);
  }

  function open() { panel.hidden = false; requestAnimationFrame(() => panel.classList.add("open")); fab.classList.add("hide"); fab.setAttribute("aria-expanded", "true"); drawLog(); setTimeout(() => panel.querySelector("#chatInput")?.focus(), 250); }
  function close() { panel.classList.remove("open"); fab.classList.remove("hide"); fab.setAttribute("aria-expanded", "false"); setTimeout(() => { if (!panel.classList.contains("open")) panel.hidden = true; }, 300); fab.focus(); }
  fab.addEventListener("click", open);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden) close(); });
  document.addEventListener("langchange", draw);
  document.addEventListener("uitext", draw);
  draw();
})();
