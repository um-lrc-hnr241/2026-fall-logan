// js/data.js (P3-02): loadData(name, fallback) = fetch data/<name>.json with cache:"no-cache" (Pages sends max-age=600; main.js does the same for
// town.json). Any failure returns `fallback` (default null).
export async function loadData(name, fallback = null, env = {}) {
  const f = env.fetch || (typeof fetch === "function" ? fetch : null);
  try {
    const r = f && (await f(`data/${String(name).replace(/\.json$/, "")}.json`, { cache: "no-cache" }));
    return r && r.ok ? await r.json() : fallback;
  } catch {
    return fallback;
  }
}
