/* Andaaz Se: the sign-in page (sign in, create account, verify email code, reset password). */
(() => {
  const { $, $$, toast } = window.AS;
  const { t } = window.I18N;
  const A = window.AUTH;
  const params = new URLSearchParams(location.search);
  const next = (() => { const n = params.get("next") || "index.html"; return /^[a-z]+\.html(\?[\w=&%.-]*)?$/.test(n) ? n : "index.html"; })();
  let email = "";

  if (!A.enabled) { $("#demoNote").classList.remove("hidden"); }
  else if (A.user()) location.replace(next);
  if (params.get("expired")) setTimeout(() => toast(t("auth.expired")), 300);

  function show(step) {
    $$(".auth-step").forEach((f) => f.classList.toggle("hidden", f.id !== `step${step}`));
    $$(".auth-err").forEach((e) => (e.hidden = true));
    if (step === "Verify") $("#verifySub").textContent = t("auth.verifySub", { email });
    const f = $(`#step${step}`);
    const em = f.querySelector('input[name="email"]'); if (em && email && !em.value) em.value = email;
    (f.querySelector("input:not([value]):not([type=hidden])") || f.querySelector("input"))?.focus();
  }
  $$("[data-go]").forEach((a) => a.addEventListener("click", (e) => {
    e.preventDefault();
    show({ signin: "Signin", signup: "Signup", forgot: "Forgot" }[a.dataset.go]);
  }));
  document.addEventListener("langchange", () => { if (!$("#stepVerify").classList.contains("hidden")) $("#verifySub").textContent = t("auth.verifySub", { email }); });

  const MSG = {
    NotAuthorizedException: "auth.err.badLogin", UserNotFoundException: "auth.err.badLogin",
    UsernameExistsException: "auth.err.exists", CodeMismatchException: "auth.err.code", ExpiredCodeException: "auth.err.expired",
    InvalidPasswordException: "auth.err.pw", LimitExceededException: "auth.err.limit", TooManyRequestsException: "auth.err.limit",
    TooManyFailedAttemptsException: "auth.err.limit", Network: "auth.err.net",
  };
  const errText = (e) => (MSG[e.code] ? t(MSG[e.code]) : e.message);

  // Run a form's action with a busy button and a friendly error.
  function handle(form, fn) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!A.enabled) return;
      const btn = $(".auth-go", form), err = $(".auth-err", form), label = btn.textContent;
      err.hidden = true; btn.disabled = true; btn.textContent = t("auth.busy");
      try { await fn(Object.fromEntries(new FormData(form))); }
      catch (ex) { err.textContent = errText(ex); err.hidden = false; }
      finally { btn.disabled = false; btn.textContent = label; }
    });
  }
  const done = () => location.replace(next);

  handle($("#stepSignin"), async ({ email: em, password }) => {
    email = em.trim().toLowerCase();
    try { await A.signIn(email, password); done(); }
    catch (e) {
      if (e.code !== "UserNotConfirmedException") throw e;
      await A.resend(email).catch(() => {});
      $("#stepVerify").dataset.password = password;
      show("Verify");
    }
  });

  handle($("#stepSignup"), async ({ name, email: em, password }) => {
    email = em.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) throw Object.assign(new Error(t("auth.err.email")), { code: "" });
    if (password.length < 8 || !/\d/.test(password)) throw Object.assign(new Error(t("auth.err.pw")), { code: "" });
    try { await A.signUp(name, email, password); }
    catch (e) {
      if (e.code !== "UsernameExistsException") throw e;
      // Signed up before but never typed the code? Send a fresh code instead of failing.
      try { await A.resend(email); } catch { throw e; }
    }
    $("#stepVerify").dataset.password = password;
    show("Verify");
  });

  handle($("#stepVerify"), async ({ code }) => {
    await A.confirm(email, code);
    const pw = $("#stepVerify").dataset.password;
    if (pw) { await A.signIn(email, pw); delete $("#stepVerify").dataset.password; return done(); }
    toast(t("auth.signinSub")); show("Signin");
  });
  $("#resendBtn").addEventListener("click", async (e) => {
    e.preventDefault();
    try { await A.resend(email); toast(t("auth.resent")); } catch (ex) { toast(errText(ex)); }
  });

  handle($("#stepForgot"), async ({ email: em, code, password }) => {
    const more = $("#stepForgot .reset-more");
    email = em.trim().toLowerCase();
    if (more.classList.contains("hidden")) {
      try { await A.forgot(email); }
      catch (e) {
        // The email was never verified: send the sign-up code first, then they can sign in.
        if (e.code !== "InvalidParameterException") throw e;
        await A.resend(email);
        toast(t("auth.resent"));
        return show("Verify");
      }
      more.classList.remove("hidden");
      $("#stepForgot .auth-go").dataset.i18n = "auth.setPw";
      setTimeout(() => { $("#stepForgot .auth-go").textContent = t("auth.setPw"); $('#stepForgot input[name="code"]').focus(); });
      toast(t("auth.resent"));
      return;
    }
    if (password.length < 8 || !/\d/.test(password)) throw Object.assign(new Error(t("auth.err.pw")), { code: "" });
    await A.reset(email, code, password);
    toast(t("auth.pwChanged"));
    show("Signin");
  });

  /* Show / hide password (the eye button next to each password box). */
  document.querySelectorAll(".pw .eye").forEach((b) => b.addEventListener("click", () => {
    const input = b.parentElement.querySelector("input");
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    b.innerHTML = window.AS.icon(show ? "eyeOff" : "eye");
    b.setAttribute("aria-pressed", show);
    b.title = window.I18N.t(show ? "auth.hide" : "auth.show");
    b.setAttribute("aria-label", b.title);
    input.focus();
  }));
})();
