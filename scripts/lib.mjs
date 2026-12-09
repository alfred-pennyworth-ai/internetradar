import { mkdir, writeFile, rename } from "node:fs/promises";
export const agent =
  "internetradar-bot (+https://github.com/alfred-pennyworth-ai/internetradar)";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function get(url, options = {}, attempts = 3) {
  for (let n = 0; n < attempts; n++) {
    const r = await fetch(url, {
      ...options,
      headers: { "User-Agent": agent, ...options.headers },
      signal: AbortSignal.timeout(330000),
    });
    if (r.ok) return r.json();
    if ((r.status === 429 || r.status >= 500) && n < attempts - 1) {
      const retry = r.headers.get("retry-after");
      const retryMs = retry
        ? Number.isFinite(Number(retry))
          ? Number(retry) * 1000
          : Date.parse(retry) - Date.now()
        : 0;
      if (retryMs > 60000) throw Error("Retry-After exceeds 60 seconds");
      await sleep(
        Math.max(3000, Number.isFinite(retryMs) ? retryMs : 0, 3000 * 2 ** n),
      );
      continue;
    }
    throw Error(`${url}: HTTP ${r.status}`);
  }
}
export async function save(name, value) {
  await mkdir("data", { recursive: true });
  const temporary = `data/${name}.json.tmp`;
  await writeFile(temporary, JSON.stringify(value));
  await rename(temporary, `data/${name}.json`);
}
export async function safe(fn) {
  try {
    await fn();
  } catch (e) {
    console.warn(`Source unavailable; previous data preserved: ${e.message}`);
    process.exitCode = 1;
  }
}
export function simplify(points, tolerance = 0.05) {
  if (points.length <= 2) return points;
  const [a, b] = [points[0], points.at(-1)];
  let max = 0,
    index = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      t = Math.max(
        0,
        Math.min(
          1,
          ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1),
        ),
      ),
      d = Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
    if (d > max) {
      max = d;
      index = i;
    }
  }
  const result = max > tolerance
    ? [
        ...simplify(points.slice(0, index + 1), tolerance).slice(0, -1),
        ...simplify(points.slice(index), tolerance),
      ]
    : [a, b];
  const closed = a[0] === b[0] && a[1] === b[1];
  return closed && result.length < 4 ? points : result;
}
export const round = (points) =>
  points.map((p) => p.map((n) => Math.round(n * 1000) / 1000));
