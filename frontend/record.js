/* Andaaz Se: the Record page (record or upload, mark moments, send to AWS). */
(() => {
  const { API, $, $$, esc, fmt, toast, api, store } = window.AS;
  const { t } = window.I18N;

  const state = {
    recorder: null, stream: null, chunks: [], startedAt: 0, timer: null,
    audioBlob: null, audioExt: "webm", moments: [], photoFor: null,
    audioCtx: null, analyser: null, raf: null, pausedTotal: 0, pausedAt: 0, cover: null,
  };
  const live = () => ["recording", "paused"].includes(state.recorder?.state);
  const { icon } = window.AS;

  let statusKey = "rec.idle";
  const touched = { recipeLang: false, speaksLang: false };
  const setStatus = (key) => { statusKey = key; $("#recStatus").textContent = t(key); };

  // Both language menus list all 11 languages, in their own script.
  const options = Object.entries(window.I18N.LANGS)
    .map(([code, l]) => `<option value="${code}" lang="${code}">${esc(l.native)}${code === "en" ? "" : ` · ${esc(l.name)}`}</option>`).join("");
  ["speaksLang", "recipeLang"].forEach((id) => {
    $(`#${id}`).innerHTML = options;
    $(`#${id}`).addEventListener("change", () => (touched[id] = true));
  });
  // Remember what dadi speaks for next time.
  $("#speaksLang").addEventListener("change", () => localStorage.setItem("andaaz.speaks", $("#speaksLang").value));

  function renderStatic() {
    $("#apiNote").textContent = t(API ? "api.live" : "api.demo");
    setStatus(statusKey);
    // By default the recipe is written in the website's language, and dadi speaks what she spoke last time (or that language).
    if (!touched.recipeLang) $("#recipeLang").value = window.I18N.lang;
    if (!touched.speaksLang) $("#speaksLang").value = localStorage.getItem("andaaz.speaks") || window.I18N.lang;
    renderMoments();
    drawCover();
    if (state.recorder) drawPause();
  }
  document.addEventListener("langchange", renderStatic);
  document.addEventListener("uitext", renderStatic);

  /* ---------------- tabs ---------------- */
  $$(".tab").forEach((tab) => tab.addEventListener("click", () => {
    if (live()) return toast(t("t.stopFirst"));
    $$(".tab").forEach((t) => t.classList.toggle("active", t === tab));
    $("#panel-record").classList.toggle("hidden", tab.dataset.tab !== "record");
    $("#panel-upload").classList.toggle("hidden", tab.dataset.tab !== "upload");
    $("#panel-write").classList.toggle("hidden", tab.dataset.tab !== "write");
    $("#panel-youtube").classList.toggle("hidden", tab.dataset.tab !== "youtube");
    $("#panel-photo").classList.toggle("hidden", tab.dataset.tab !== "photo");
    state.mode = tab.dataset.tab;
    $(".studio-card").classList.toggle("mode-write", state.mode === "write" || state.mode === "youtube" || state.mode === "photo");
    canSubmit();
  }));
  // a written recipe: no recording needed
  function canSubmit() {
    if (state.mode === "write") $("#submitBtn").disabled = $("#writtenText").value.trim().length < 20;
    else if (state.mode === "youtube") $("#submitBtn").disabled = !YT.test($("#ytUrl").value.trim());
    else if (state.mode === "photo") $("#submitBtn").disabled = !state.pages.length;
    else $("#submitBtn").disabled = !state.audioBlob;
  }
  const YT = /^https?:\/\/(www\.|m\.)?(youtube\.com\/(watch\?(.*&)?v=|shorts\/|live\/)|youtu\.be\/)[\w-]{6,}/;
  $("#ytUrl").addEventListener("input", canSubmit);
  $("#writtenText").addEventListener("input", (e) => { $("#writtenCount").textContent = e.target.value.length; canSubmit(); });

  /* ---------------- recording ---------------- */
  function idleWave() { // resting bars so the recorder never looks empty
    const c = $("#wave"), ctx = c.getContext("2d"), dpr = window.devicePixelRatio || 1;
    c.width = c.clientWidth * dpr; c.height = c.clientHeight * dpr;
    const bars = 64, w = c.width / bars;
    for (let i = 0; i < bars; i++) {
      const h = (6 + 10 * Math.abs(Math.sin(i * .45)) * Math.abs(Math.cos(i * .13))) * dpr;
      ctx.fillStyle = "rgba(201,138,43,.35)"; ctx.fillRect(i * w + w * .2, (c.height - h) / 2, w * .6, h);
    }
  }
  idleWave();

  function pickMime() {
    if (state.video) {
      const v = [["video/webm;codecs=vp8,opus", "webm"], ["video/webm", "webm"], ["video/mp4", "mp4"]];
      for (const [m, ext] of v) if (window.MediaRecorder && MediaRecorder.isTypeSupported(m)) return { mime: m, ext };
    }
    const options = [["audio/webm;codecs=opus", "webm"], ["audio/webm", "webm"], ["audio/mp4", "mp4"], ["audio/ogg;codecs=opus", "ogg"]];
    for (const [m, ext] of options) if (window.MediaRecorder && MediaRecorder.isTypeSupported(m)) return { mime: m, ext };
    return { mime: "", ext: "webm" };
  }

  async function startRecording() {
    try {
      state.video = $("#videoCheck").checked;
      state.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: true },
        video: state.video ? { facingMode: "environment", width: { ideal: 640 }, height: { ideal: 480 } } : false,
      });
    } catch {
      return toast(t(state.video ? "vid.denied" : "t.mic"));
    }
    if (state.video) startFrames();
    const { mime, ext } = pickMime();
    state.audioExt = ext;
    state.chunks = [];
    state.recorder = new MediaRecorder(state.stream, { ...(mime ? { mimeType: mime } : {}), ...(state.video ? { videoBitsPerSecond: 900000 } : {}) });
    state.recorder.ondataavailable = (e) => e.data.size && state.chunks.push(e.data);
    state.recorder.onstop = () => {
      const blob = new Blob(state.chunks, { type: state.recorder.mimeType || (state.video ? "video/webm" : "audio/webm") });
      stopFrames();
      setAudio(blob, ext);
      state.stream.getTracks().forEach((t) => t.stop());
    };
    state.recorder.start(1000);
    state.startedAt = performance.now(); state.pausedTotal = 0; state.pausedAt = 0;
    $("#recBtn").classList.add("recording");
    $("#pauseBtn").classList.remove("hidden"); drawPause();
    setStatus("rec.on");
    $("#markBtn").disabled = false;
    state.timer = setInterval(() => ($("#recTime").textContent = fmt(elapsed())), 250);
    drawWave(state.stream);
  }

  function drawPause() {
    const paused = state.recorder?.state === "paused";
    $("#pauseBtn").innerHTML = `${icon(paused ? "play" : "pause")} <span>${esc(t(paused ? "rec.resume" : "rec.pause"))}</span>`;
    $("#pauseBtn").classList.toggle("is-paused", paused);
  }
  function togglePause() {
    if (state.recorder?.state === "recording") {
      state.recorder.pause(); state.pausedAt = performance.now();
      $("#recBtn").classList.add("paused"); setStatus("rec.paused");
    } else if (state.recorder?.state === "paused") {
      state.recorder.resume(); state.pausedTotal += performance.now() - state.pausedAt; state.pausedAt = 0;
      $("#recBtn").classList.remove("paused"); setStatus("rec.on");
    }
    drawPause();
  }
  $("#pauseBtn").addEventListener("click", togglePause);

  function stopRecording() {
    if (state.recorder.state === "paused") { state.pausedTotal += performance.now() - state.pausedAt; state.pausedAt = 0; }
    state.recorder.stop();
    $("#pauseBtn").classList.add("hidden");
    $("#recBtn").classList.remove("paused");
    clearInterval(state.timer);
    cancelAnimationFrame(state.raf);
    state.audioCtx?.close();
    $("#recBtn").classList.remove("recording");
    setStatus("rec.saved");
    idleWave();
  }

  /* video: show the camera and keep a small picture every few seconds (at most 60), for the AI to look at her hands */
  function startFrames() {
    state.frames = []; state.frameGap = 3;
    const v = $("#camView"); v.srcObject = state.stream; $("#cam").classList.remove("hidden");
    const canvas = document.createElement("canvas");
    const grab = () => {
      if (state.recorder?.state !== "recording" || !v.videoWidth) return;
      const tt = elapsed();
      if (state.frames.length && tt - state.frames[state.frames.length - 1].t < state.frameGap - 0.2) return;
      const w = 480, h = Math.round(w * v.videoHeight / v.videoWidth);
      canvas.width = w; canvas.height = h; canvas.getContext("2d").drawImage(v, 0, 0, w, h);
      canvas.toBlob((b) => {
        if (!b) return;
        state.frames.push({ t: Math.round(tt * 10) / 10, blob: b });
        if (state.frames.length > 60) { state.frames = state.frames.filter((_, i) => i % 2 === 0); state.frameGap *= 2; } // long recording: keep them spread out
        $("#camFrames").textContent = t("vid.frames", { n: state.frames.length });
      }, "image/jpeg", 0.72);
    };
    state.frameTimer = setInterval(grab, 1000);
  }
  function stopFrames() {
    clearInterval(state.frameTimer);
    $("#cam").classList.add("hidden"); $("#camView").srcObject = null;
  }

  const elapsed = () => (performance.now() - state.startedAt - state.pausedTotal - (state.pausedAt ? performance.now() - state.pausedAt : 0)) / 1000;

  function drawWave(stream) {
    const canvas = $("#wave"), ctx = canvas.getContext("2d");
    state.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    state.analyser = state.audioCtx.createAnalyser();
    state.analyser.fftSize = 256;
    state.audioCtx.createMediaStreamSource(stream).connect(state.analyser);
    const data = new Uint8Array(state.analyser.frequencyBinCount);
    const dpr = window.devicePixelRatio || 1;
    canvas.width = canvas.clientWidth * dpr; canvas.height = canvas.clientHeight * dpr;
    const loop = () => {
      state.analyser.getByteFrequencyData(data);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const bars = 64, w = canvas.width / bars;
      for (let i = 0; i < bars; i++) {
        const v = data[Math.floor(i * data.length / bars / 1.4)] / 255;
        const h = Math.max(4 * dpr, v * canvas.height * .95);
        const g = ctx.createLinearGradient(0, canvas.height, 0, canvas.height - h);
        g.addColorStop(0, "#b4532a"); g.addColorStop(1, "#e3a23a");
        ctx.fillStyle = g;
        const x = i * w + w * .2, y = (canvas.height - h) / 2;
        ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w * .6, h, 3 * dpr) : ctx.rect(x, y, w * .6, h); ctx.fill();
      }
      state.raf = requestAnimationFrame(loop);
    };
    loop();
  }

  $("#recBtn").addEventListener("click", () => {
    if (live()) stopRecording();
    else if (state.audioBlob) toast(t("t.startOver"));
    else startRecording();
  });

  /* ---------------- upload ---------------- */
  const fileInput = $("#fileInput"), drop = $("#drop");
  fileInput.addEventListener("change", () => fileInput.files[0] && useFile(fileInput.files[0]));
  ["dragenter", "dragover"].forEach((e) => drop.addEventListener(e, (ev) => { ev.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((e) => drop.addEventListener(e, (ev) => { ev.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (ev) => ev.dataTransfer.files[0] && useFile(ev.dataTransfer.files[0]));

  function useFile(file) {
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    const ok = ["webm", "mp4", "m4a", "mp3", "wav", "ogg", "flac", "amr"];
    if (!ok.includes(ext)) return toast(t("t.badExt", { ext }));
    if (file.size > 500 * 1024 * 1024) return toast(t("t.tooBig"));
    setAudio(file, ext);
  }

  function setAudio(blob, ext) {
    state.audioBlob = blob; state.audioExt = ext;
    $("#previewAudio").src = URL.createObjectURL(blob);
    // A copy on the phone, so the recording is never lost if the upload fails.
    $("#saveBtn").href = $("#previewAudio").src;
    $("#saveBtn").download = `andaaz-${($("#dishTitle").value.trim() || "recording").replace(/[^\w\u0900-\u0DFF -]/g, "")}-${new Date().toISOString().slice(0, 10)}.${state.audioExt}`;
    $("#preview").classList.remove("hidden");
    $("#markBtn").disabled = false;
    $("#submitBtn").disabled = false;
  }

  $("#resetBtn").addEventListener("click", () => {
    state.recorder = null; $("#pauseBtn").classList.add("hidden");
    state.audioBlob = null; state.moments = []; state.frames = []; state.video = false; renderMoments();
    $("#preview").classList.add("hidden"); $("#previewAudio").removeAttribute("src");
    $("#recTime").textContent = "00:00"; $("#markBtn").disabled = true; $("#submitBtn").disabled = true;
    setStatus("rec.idle");
    fileInput.value = "";
  });

  /* ---------------- moments ---------------- */
  const NOTE_CHIPS = () => ["chip1", "chip2", "chip3", "chip4", "chip5", "chip6"].map((k) => t(k));

  $("#markBtn").addEventListener("click", () => {
    const recording = live();
    const at = recording ? elapsed() : $("#previewAudio").currentTime || 0;
    state.moments.push({ t: at, note: "", photo: null, photoUrl: null });
    state.moments.sort((a, b) => a.t - b.t);
    renderMoments();
    toast(t("t.moment", { t: fmt(at) }) + (recording ? "" : t("t.fromPlayer")), 1800);
  });

  function renderMoments() {
    const ul = $("#momentList");
    if (!state.moments.length) { ul.innerHTML = `<li class="empty">${esc(t("mom.empty"))}</li>`; return; }
    ul.innerHTML = state.moments.map((m, i) => `
      <li class="moment" data-i="${i}">
        <span class="moment-time">${fmt(m.t)}</span>
        <input class="moment-note" placeholder="${esc(t("mom.ph"))}" value="${esc(m.note)}" maxlength="200" />
        <button class="moment-photo" title="${esc(t("mom.photo"))}" aria-label="${esc(t("mom.photo"))}" style="${m.photoUrl ? `background-image:url(${m.photoUrl})` : ""}">${m.photoUrl ? "" : icon("camera")}</button>
        <button class="moment-del" title="${esc(t("mom.del"))}" aria-label="${esc(t("mom.del"))}">${icon("x")}</button>
        <div class="note-chips">${NOTE_CHIPS().map((c) => `<button type="button">${esc(c)}</button>`).join("")}</div>
      </li>`).join("");
  }

  $("#momentList").addEventListener("input", (e) => {
    const li = e.target.closest(".moment"); if (li && e.target.matches(".moment-note")) state.moments[li.dataset.i].note = e.target.value;
  });
  $("#momentList").addEventListener("click", (e) => {
    const li = e.target.closest(".moment"); if (!li) return;
    const m = state.moments[li.dataset.i];
    if (e.target.closest(".moment-del")) { state.moments.splice(li.dataset.i, 1); renderMoments(); }
    else if (e.target.closest(".moment-photo")) { state.photoFor = m; $("#photoInput").click(); }
    else if (e.target.closest(".note-chips button")) { m.note = m.note ? `${m.note}; ${e.target.textContent}` : e.target.textContent; renderMoments(); }
  });
  $("#photoInput").addEventListener("change", async (e) => {
    const f = e.target.files[0]; e.target.value = "";
    if (!f || !state.photoFor) return;
    state.photoFor.photo = await compressImage(f);
    state.photoFor.photoUrl = URL.createObjectURL(state.photoFor.photo);
    renderMoments();
  });

  function compressImage(file, max = 1280) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas"); c.width = img.width * s; c.height = img.height * s;
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        c.toBlob((b) => resolve(b || file), "image/jpeg", .82);
      };
      img.onerror = () => resolve(file);
      img.src = URL.createObjectURL(file);
    });
  }

  /* ---------------- photos of a handwritten recipe page ---------------- */
  state.pages = [];
  function drawPages() {
    $("#pages").innerHTML = state.pages.map((p, i) => `<figure class="page-thumb"><img src="${p.url}" alt="" /><figcaption>${i + 1}</figcaption>
      <button type="button" class="icon-btn page-del" data-i="${i}" aria-label="${esc(t("pg.remove"))}" title="${esc(t("pg.remove"))}">${icon("x")}</button></figure>`).join("");
    $("#pageCam").disabled = $("#pagePick").disabled = state.pages.length >= 6;
    canSubmit();
  }
  async function addPages(files) {
    for (const f of [...files].slice(0, 6 - state.pages.length)) {
      const blob = await compressImage(f, 1800); // big enough for the AI to read small handwriting
      state.pages.push({ blob, url: URL.createObjectURL(blob) });
    }
    drawPages();
  }
  $("#pageCam").addEventListener("click", () => $("#pageCamInput").click());
  $("#pagePick").addEventListener("click", () => $("#pagePickInput").click());
  ["#pageCamInput", "#pagePickInput"].forEach((s) => $(s).addEventListener("change", async (e) => { await addPages(e.target.files); e.target.value = ""; }));
  $("#pages").addEventListener("click", (e) => { const d = e.target.closest(".page-del"); if (d) { state.pages.splice(Number(d.dataset.i), 1); drawPages(); } });

  async function submitPhoto() {
    const btn = $("#submitBtn"); btn.disabled = true; btn.textContent = t("rec.busy");
    try {
      const job = await api("/jobs", { method: "POST", body: JSON.stringify({ photoCount: 0, pageCount: state.pages.length, cover: !!state.cover }) });
      const keys = [];
      for (let i = 0; i < state.pages.length; i++) { await put(job.pageUploads[i].url, state.pages[i].blob, "image/jpeg"); keys.push(job.pageUploads[i].key); }
      if (state.cover && job.coverUpload) await put(job.coverUpload.url, state.cover.blob, "image/jpeg").catch(() => (job.coverUpload = null));
      const title = $("#dishTitle").value.trim(), cook = $("#cookName").value.trim() || "Dadi";
      await api(`/jobs/${job.jobId}/photo`, { method: "POST", body: JSON.stringify({
        pages: keys, title, cook, lang: $("#recipeLang").value, place: $("#placeName").value.trim(), words: $("#familyWords").value,
        shared: audience() === "community", audience: audience() === "close" ? "close" : "friends",
        coverKey: job.coverUpload?.key || "", ownerName: window.AUTH?.user()?.name || "" }) });
      store.upsert({ id: job.jobId, title: title || "…", cook, lang: $("#recipeLang").value, createdAt: Date.now(), status: "cooking" });
      location.href = `recipe.html?id=${job.jobId}`;
    } catch (err) {
      toast(t("t.wrong", { e: err.message }), 9000);
      btn.disabled = false; btn.textContent = t("rec.submit");
    }
  }

  /* ---------------- photo of the finished dish (shown on the recipe card) ---------------- */
  function drawCover() {
    const b = $("#coverBtn");
    if (state.cover) { b.classList.add("has"); b.style.backgroundImage = `url(${state.cover.url})`; b.innerHTML = `<span>${icon("refresh")} ${esc(t("f.coverChange"))}</span>`; }
    else { b.classList.remove("has"); b.style.backgroundImage = ""; b.innerHTML = `${icon("camera")} <span>${esc(t("f.coverBtn"))}</span>`; }
  }
  $("#coverBtn").addEventListener("click", () => $("#coverInput").click());
  $("#coverInput").addEventListener("change", async (e) => {
    const f = e.target.files[0]; e.target.value = "";
    if (!f) return;
    const blob = await compressImage(f, 1400);
    state.cover = { blob, url: URL.createObjectURL(blob) };
    drawCover();
  });

  /* ---------------- send it, then open the recipe page ---------------- */
  async function put(url, blob, type) {
    const r = await fetch(url, { method: "PUT", body: blob, headers: type ? { "content-type": type } : {} });
    if (!r.ok) throw new Error(`Upload failed (${r.status})`);
  }

  const audience = () => $("#audience").value;
  async function submitYoutube() {
    const btn = $("#submitBtn"); btn.disabled = true; btn.textContent = t("rec.busy");
    try {
      const job = await api("/jobs", { method: "POST", body: JSON.stringify({ photoCount: 0, cover: !!state.cover }) });
      if (state.cover && job.coverUpload) await put(job.coverUpload.url, state.cover.blob, "image/jpeg").catch(() => (job.coverUpload = null));
      const title = $("#dishTitle").value.trim(), cook = $("#cookName").value.trim() || "Dadi";
      await api(`/jobs/${job.jobId}/youtube`, { method: "POST", body: JSON.stringify({
        url: $("#ytUrl").value.trim(), title, cook, lang: $("#recipeLang").value, place: $("#placeName").value.trim(), words: $("#familyWords").value,
        shared: audience() === "community", audience: audience() === "close" ? "close" : "friends",
        coverKey: job.coverUpload?.key || "", ownerName: window.AUTH?.user()?.name || "" }) });
      store.upsert({ id: job.jobId, title: title || "…", cook, lang: $("#recipeLang").value, createdAt: Date.now(), status: "cooking" });
      location.href = `recipe.html?id=${job.jobId}`;
    } catch (err) {
      toast(err.code === "bad_url" ? t("yt.bad") : t("t.wrong", { e: err.message }), 9000);
      btn.disabled = false; btn.textContent = t("rec.submit");
    }
  }

  async function submitWritten() {
    const btn = $("#submitBtn"); btn.disabled = true; btn.textContent = t("rec.busy");
    try {
      const job = await api("/jobs", { method: "POST", body: JSON.stringify({ photoCount: 0, cover: !!state.cover }) });
      if (state.cover && job.coverUpload) await put(job.coverUpload.url, state.cover.blob, "image/jpeg").catch(() => (job.coverUpload = null));
      const title = $("#dishTitle").value.trim(), cook = $("#cookName").value.trim() || "Dadi";
      await api(`/jobs/${job.jobId}/text`, { method: "POST", body: JSON.stringify({
        text: $("#writtenText").value, title, cook, lang: $("#recipeLang").value, place: $("#placeName").value.trim(), words: $("#familyWords").value,
        shared: audience() === "community", audience: audience() === "close" ? "close" : "friends",
        coverKey: job.coverUpload?.key || "", ownerName: window.AUTH?.user()?.name || "" }) });
      store.upsert({ id: job.jobId, title: title || "…", cook, lang: $("#recipeLang").value, createdAt: Date.now(), status: "cooking" });
      location.href = `recipe.html?id=${job.jobId}`;
    } catch (err) {
      toast(t("t.wrong", { e: err.message }), 9000);
      btn.disabled = false; btn.textContent = t("rec.submit");
    }
  }

  $("#submitBtn").addEventListener("click", async () => {
    if (live()) stopRecording();
    if (!API) { location.href = "recipe.html?sample"; return; }
    if (state.mode === "write") return submitWritten();
    if (state.mode === "youtube") return submitYoutube();
    if (state.mode === "photo") return submitPhoto();
    if (!state.audioBlob) return toast(t("t.needAudio"));
    const btn = $("#submitBtn"); btn.disabled = true;
    btn.textContent = t("rec.busy");
    try {
      const withPhotos = state.moments.filter((m) => m.photo);
      const frames = state.video ? (state.frames || []) : [];
      const job = await api("/jobs", { method: "POST", body: JSON.stringify({ audioExt: state.audioExt, photoCount: withPhotos.length, frameCount: frames.length, cover: !!state.cover }) });
      await Promise.all(frames.map((f, i) => { f.key = job.frameUploads[i].key; return put(job.frameUploads[i].url, f.blob, "image/jpeg").catch(() => (f.key = null)); }));
      await put(job.audioUploadUrl, state.audioBlob, state.audioBlob.type);
      if (state.cover && job.coverUpload) await put(job.coverUpload.url, state.cover.blob, "image/jpeg").catch(() => (job.coverUpload = null));
      await Promise.all(withPhotos.map((m, i) => { m.photoKey = job.photoUploads[i].key; return put(job.photoUploads[i].url, m.photo, "image/jpeg"); }));
      const title = $("#dishTitle").value.trim(), cook = $("#cookName").value.trim() || "Dadi";
      await api(`/jobs/${job.jobId}/start`, {
        method: "POST",
        body: JSON.stringify({
          audioExt: state.audioExt, title, cook, lang: $("#recipeLang").value,
          speaks: $("#speaksLang").value, shared: audience() === "community", audience: audience() === "close" ? "close" : "friends", place: $("#placeName").value.trim(), words: $("#familyWords").value,
          coverKey: job.coverUpload?.key || "",
          ownerName: window.AUTH?.user()?.name || "",
          video: !!state.video, frames: frames.filter((f) => f.key).map((f) => ({ t: f.t, key: f.key })),
          moments: state.moments.map((m) => ({ t: m.t, note: m.note, photoKey: m.photoKey || null })),
        }),
      });
      store.upsert({ id: job.jobId, title: title || "…", cook, lang: $("#recipeLang").value, speaks: $("#speaksLang").value, createdAt: Date.now(), status: "transcribing" });
      location.href = `recipe.html?id=${job.jobId}`;
    } catch (err) {
      toast(t("t.wrong", { e: err.message }) + " " + t("t.saveHint"), 9000);
      btn.disabled = false; btn.textContent = t("rec.submit");
    }
  });

  renderStatic();
})();
