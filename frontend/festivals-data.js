/* Andaaz Se: festivals and occasions. Fixed-date festivals are exact; festivals that follow the moon move every
   year and by region, so they are shown as "≈" (check your local calendar). */
window.FEST = (() => {
  const LIST = [
    { id: "christmas", emoji: "🎄", dates: ["2026-12-25", "2027-12-25"], exact: true },
    { id: "lohri", emoji: "🔥", dates: ["2027-01-13"], exact: true },
    { id: "sankranti", emoji: "🪁", dates: ["2027-01-14"], exact: true },
    { id: "pongal", emoji: "🍚", dates: ["2027-01-15"], exact: true },
    { id: "eid", emoji: "🌙", dates: ["2027-03-10"] },
    { id: "holi", emoji: "🎨", dates: ["2027-03-22"] },
    { id: "ugadi", emoji: "🌿", dates: ["2027-04-07"] },
    { id: "raksha_bandhan", emoji: "🧵", dates: ["2027-08-17"] },
    { id: "janmashtami", emoji: "🦚", dates: ["2027-08-25"] },
    { id: "ganesh_chaturthi", emoji: "🐘", dates: ["2027-09-04"] },
    { id: "onam", emoji: "🌼", dates: ["2027-09-12"] },
    { id: "navratri", emoji: "💃", dates: ["2027-09-30"] },
    { id: "durga_puja", emoji: "🌺", dates: ["2027-10-07"] },
    { id: "diwali", emoji: "🪔", dates: ["2027-10-29"] },
    { id: "birthday", emoji: "🎂", dates: [] },
    { id: "wedding", emoji: "💍", dates: [] },
  ];
  const t = (...a) => window.I18N.t(...a);
  const byId = Object.fromEntries(LIST.map((f) => [f.id, f]));
  const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  const next = (f) => f.dates.map((x) => new Date(`${x}T00:00:00`)).find((d) => d >= today()) || null;
  const daysTo = (f) => { const d = next(f); return d ? Math.round((d - today()) / 864e5) : null; };
  const name = (id) => t(`fest.${id}`);
  const label = (id) => `${byId[id]?.emoji || "🎉"} ${name(id)}`;
  function dateLabel(f) {
    const d = next(f);
    if (!d) return t("fest.anytime");
    const s = d.toLocaleDateString(window.I18N.lang === "en" ? "en-IN" : `${window.I18N.lang}-IN`, { day: "numeric", month: "short", year: "numeric" });
    return f.exact ? s : `≈ ${s}`;
  }
  const sorted = () => [...LIST].sort((a, b) => (daysTo(a) ?? 9999) - (daysTo(b) ?? 9999));
  // the next festival within `days` days (for the "Coming up" card on the home page)
  const upcoming = (days = 21) => sorted().find((f) => daysTo(f) !== null && daysTo(f) <= days) || null;
  return { LIST, byId, name, label, dateLabel, daysTo, sorted, upcoming, ids: LIST.map((f) => f.id) };
})();
