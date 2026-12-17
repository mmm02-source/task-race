// Public connection settings (project URL + publishable key only — both are designed to be public;
// all protection is done by the database's security rules). Never put a service-role key, secret key or password here.
// The same code serves two sites:
//   live game   https://mmm02-source.github.io/task-race/          → LIVE project
//   test copy   https://mmm02-source.github.io/task-race/preview/  → TEST project (and local copies on this computer)
(() => {
  const LIVE = { url: "https://pwklvegccbcutaypnesd.supabase.co", key: "sb_publishable_nXqIVBOIP7KoIT3vH5CsSw_f-OhpxUE" };
  const TEST = { url: "https://njkpchddozlrcpujrjkh.supabase.co", key: "sb_publishable_3SZ2eRD8h_-yFXfZmJqOeA_4GbAvkMe" };
  const test = /\/preview\//.test(location.pathname) || ["localhost", "127.0.0.1"].includes(location.hostname);
  window.RACE_CONFIG = { ...(test ? TEST : LIVE), env: test ? "test" : "live" };
})();
