/* Andaaz Se: sign-in with Amazon Cognito (email + password, email code to verify).
   Talks to Cognito directly from the browser; the API tells us which user pool app to use (GET /config).
   Load right after config.js: pages other than login.html send you to sign in first. */
window.AUTH = (() => {
  const API = (window.ANDAAZ_CONFIG?.API_URL || "").replace(/\/$/, "");
  const KEY = `andaaz.auth.v2:${API}`;
  const CFG = `andaaz.cfg.v2:${API}`; // per backend, so a new deployment never uses an old sign-in setup

  /* ---- who is signed in ---- */
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
  const save = (s) => localStorage.setItem(KEY, JSON.stringify(s));
  function claims(token) {
    try {
      const b64 = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch { return {}; }
  }
  function user() {
    const s = load(); if (!s?.idToken) return null;
    const c = claims(s.idToken);
    return { sub: c.sub, email: c.email, name: c.name || (c.email || "").split("@")[0] };
  }

  /* ---- talking to Cognito ---- */
  async function config() {
    try { const c = JSON.parse(localStorage.getItem(CFG)); if (c?.userPoolClientId) return c; } catch {}
    const r = await fetch(`${API}/config`);
    if (!r.ok) throw Object.assign(new Error("config"), { code: "Network" });
    const c = await r.json();
    localStorage.setItem(CFG, JSON.stringify(c));
    return c;
  }
  async function call(action, body) {
    let c, r;
    try {
      c = await config();
      r = await fetch(`https://cognito-idp.${c.region}.amazonaws.com/`, {
        method: "POST",
        headers: { "content-type": "application/x-amz-json-1.1", "x-amz-target": `AWSCognitoIdentityProviderService.${action}` },
        body: JSON.stringify({ ClientId: c.userPoolClientId, ...body }),
      });
    } catch { throw Object.assign(new Error("network"), { code: "Network" }); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.message || action), { code: String(j.__type || "").split("#").pop() });
    return j;
  }
  function keep(res, refreshToken) {
    const a = res.AuthenticationResult;
    save({ idToken: a.IdToken, refreshToken: a.RefreshToken || refreshToken, exp: claims(a.IdToken).exp });
  }

  const signIn = async (email, password) =>
    keep(await call("InitiateAuth", { AuthFlow: "USER_PASSWORD_AUTH", AuthParameters: { USERNAME: email.trim().toLowerCase(), PASSWORD: password } }));
  const signUp = (name, email, password) =>
    call("SignUp", { Username: email.trim().toLowerCase(), Password: password, UserAttributes: [{ Name: "email", Value: email.trim().toLowerCase() }, { Name: "name", Value: name.trim() }] });
  const confirm = (email, code) => call("ConfirmSignUp", { Username: email.trim().toLowerCase(), ConfirmationCode: code.trim() });
  const resend = (email) => call("ResendConfirmationCode", { Username: email.trim().toLowerCase() });
  const forgot = (email) => call("ForgotPassword", { Username: email.trim().toLowerCase() });
  const reset = (email, code, password) => call("ConfirmForgotPassword", { Username: email.trim().toLowerCase(), ConfirmationCode: code.trim(), Password: password });

  function signOut(expired = false) {
    localStorage.removeItem(KEY);
    location.href = `login.html${expired ? "?expired=1" : ""}`;
  }

  /* A fresh id token for the API (refreshed quietly when it is about to expire). */
  async function idToken() {
    const s = load(); if (!s) return null;
    if (s.exp * 1000 - Date.now() > 60_000) return s.idToken;
    try {
      keep(await call("InitiateAuth", { AuthFlow: "REFRESH_TOKEN_AUTH", AuthParameters: { REFRESH_TOKEN: s.refreshToken } }), s.refreshToken);
      return load().idToken;
    } catch { signOut(true); return null; }
  }

  /* ---- every page except the sign-in page needs you signed in (unless there is no backend yet: demo mode) ---- */
  const page = location.pathname.split("/").pop() || "index.html";
  if (API && page !== "login.html" && !load()) {
    location.replace(`login.html?next=${encodeURIComponent(page + location.search)}`);
  }

  return { enabled: !!API, user, idToken, signIn, signUp, confirm, resend, forgot, reset, signOut };
})();
