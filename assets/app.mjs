import { showDataset } from "./presentation.mjs";
import {
  normalizeTarget,
  inPrefix,
  publicIP,
  project,
  arc,
  readState,
  stateURL,
  parseMeasurement,
} from "./core.mjs";
const $ = (id) => document.getElementById(id),
  svgNS = "http://www.w3.org/2000/svg",
  api = "https://api.globalping.io/v1/";
let ix = [],
  busy = false;
const state = readState(location.search);
for (const key of ["target", "from", "proto"]) $(key).value = state[key];
function node(tag, attrs = {}, text) {
  const e = document.createElementNS(svgNS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text != null) e.textContent = text;
  return e;
}
function path(points) {
  let previous;
  return points
    .map((p) => {
      const xy = project(p),
        move = !previous || Math.abs(previous[0] - xy[0]) > 500;
      previous = xy;
      return `${move ? "M" : "L"}${xy.join(",")}`;
    })
    .join(" ");
}
function color(rtt) {
  return rtt == null
    ? "#98adbf"
    : rtt < 50
      ? "var(--ds-chart-2)"
      : rtt <= 150
        ? "var(--ds-chart-5)"
        : "var(--ds-chart-4)";
}
function resetTime(value) {
  return value && Number.isFinite(Number(value))
    ? new Date(Date.now() + Number(value) * 1000).toLocaleString()
    : value;
}
function quota(r) {
  const remaining = r.headers.get("x-ratelimit-remaining"),
    reset = resetTime(r.headers.get("x-ratelimit-reset"));
  if (remaining !== null)
    $("quota").textContent =
      `Globalping anonymous quota remaining: ${remaining}${reset ? ` · reset: ${reset}` : ""}`;
}
async function request(url, options = {}) {
  let r;
  try { r = await fetch(url, {
    signal: AbortSignal.timeout(30000),
    ...options,
  });
  } catch { throw Error("Globalping is unavailable. Check your connection or try again later."); }
  quota(r);
  if (!r.ok) {
    const retry = r.headers.get("retry-after"),
      reset = resetTime(r.headers.get("x-ratelimit-reset"));
    throw Error(
      r.status === 429
        ? `Globalping rate limit reached. Retry ${retry ? `after ${retry} seconds` : reset ? `at reset ${reset}` : "later"}.`
        : `Request failed (HTTP ${r.status}).${r.status === 404 ? " Shared result expired; use Trace route to re-run." : ""}`,
    );
  }
  return { data: await r.json(), retry: r.headers.get("retry-after") };
}
function retryDelay(value) {
  if (!value) return 500;
  const number = Number(value);
  return Number.isFinite(number)
    ? Math.max(500, number * 1000)
    : Math.max(500, Date.parse(value) - Date.now() || 500);
}
async function measurement(id) {
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) throw Error("Invalid measurement ID");
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    const { data, retry } = await request(api + "measurements/" + id, {
      signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
    });
    if (data.status === "finished") return data;
    if (data.status === "failed")
      throw Error("Measurement failed; try another probe.");
    const delay = retryDelay(retry);
    if (Date.now() + delay >= deadline) break;
    await new Promise((r) => setTimeout(r, delay));
  }
  throw Error(
    "Measurement still running after 30 seconds. Reload this URL later or re-run.",
  );
}
const datasets = await Promise.all(
  ["land", "ix", "cables"].map(async (name) => {
    try {
      const r = await fetch(`data/${name}.json`);
      if (!r.ok) throw Error(`HTTP ${r.status}`);
      const data = await r.json();
      return { name, data };
    } catch {
      return { name, data: null };
    }
  }),
);
for (const { name, data } of datasets) {
  showDataset(name, data);
  const line = document.createElement("p");
  line.textContent = `${{ land: "Natural Earth", ix: "PeeringDB", cables: "OpenStreetMap cables" }[name]}: ${data ? `fetched ${data.fetchedAt} · ${data.items?.length ?? data.features.length} records` : "unavailable"}`;
  $("data-status").append(line);
  if (!data) continue;
  if (name === "land")
    for (const f of data.features) {
      const polys =
        f.geometry.type === "Polygon"
          ? [f.geometry.coordinates]
          : f.geometry.coordinates;
      for (const poly of polys)
        $("land").append(
          node("path", { d: poly.map((r) => path(r) + " Z").join(" ") }),
        );
    }
  if (name === "ix") {
    ix = data.items;
    for (const item of ix)
      if (item.lat != null && item.lon != null) {
        const [cx, cy] = project([item.lon, item.lat]),
          dot = node("circle", { cx, cy, r: 1.6 });
        dot.append(node("title", {}, `${item.name} · ${item.city}`));
        $("exchanges").append(dot);
      }
  }
  if (name === "cables")
    for (const item of data.items) {
      const line = node("path", { d: path(item.coordinates) });
      line.append(
        node(
          "title",
          {},
          [item.name || "Unnamed OSM cable", item.operator]
            .filter(Boolean)
            .join(" · "),
        ),
      );
      $("cables").append(line);
    }
}
for (let lon = -180; lon <= 180; lon += 30)
  $("grid").append(
    node("path", {
      d: path([
        [lon, -90],
        [lon, 90],
      ]),
    }),
  );
for (let lat = -60; lat <= 60; lat += 30)
  $("grid").append(
    node("path", {
      d: path(Array.from({ length: 13 }, (_, i) => [-180 + i * 30, lat])),
    }),
  );
for (const [toggle, layer] of [
  ["ix-toggle", "exchanges"],
  ["cable-toggle", "cables"],
])
  $(toggle).onchange = () =>
    ($(layer).style.display = $(toggle).checked ? "" : "none");
fetch(api + "probes", { signal: AbortSignal.timeout(15000) })
  .then((r) => {
    if (!r.ok) throw Error();
    return r.json();
  })
  .then((probes) => {
    const cities = new Map();
    for (const p of probes) {
      const l = p.location;
      if (!l?.city) continue;
      const key = `${l.city}, ${l.country}`;
      cities.set(key, (cities.get(key) || 0) + 1);
    }
    for (const [city, count] of [...cities].sort(
      (a, b) =>
        a[0].split(", ").at(-1).localeCompare(b[0].split(", ").at(-1)) ||
        a[0].localeCompare(b[0]),
    )) {
      const o = document.createElement("option");
      o.value = city.replace(/, ([^,]+)$/, "+$1");
      o.label = `${city} · ${count} probes`;
      $("cities").append(o);
    }
    $("probe-status").textContent =
      `${probes.length} volunteer probes · cities grouped by country in suggestions. Free text accepts cities or AS numbers.`;
  })
  .catch(
    () =>
      ($("probe-status").textContent =
        "Probe list unavailable. Enter a city or AS number as a magic location."),
  );
async function locate(ip) {
  if (!publicIP(ip)) return null;
  try {
    const key = "ipmap:" + ip;
    try {
      const cached = sessionStorage.getItem(key);
      if (cached) return JSON.parse(cached);
    } catch {
      /* Storage can be disabled; fresh lookups still work. */
    }
    const r = await fetch(
      `https://ipmap-api.ripe.net/v1/locate/${encodeURIComponent(ip)}/best`,
      { signal: AbortSignal.timeout(8000) },
    );
    if (!r.ok) return null;
    const data = await r.json(),
      l = data.location;
    if (
      !l ||
      l.latitude == null ||
      l.longitude == null ||
      !Number.isFinite(+l.latitude) ||
      !Number.isFinite(+l.longitude) ||
      Math.abs(+l.latitude) > 90 ||
      Math.abs(+l.longitude) > 180
    )
      return null;
    const result = {
      lat: +l.latitude,
      lon: +l.longitude,
      city: l.cityName,
      country: l.countryCodeAlpha2,
      score: l.score,
      via: "RIPE IPmap",
    };
    try {
      sessionStorage.setItem(key, JSON.stringify(result));
    } catch {
      /* Cache is optional. */
    }
    return result;
  } catch {
    return null;
  }
}
const format = (n) =>
  typeof n === "number" && Number.isFinite(n) ? n.toFixed(1) : "—";
async function render(data) {
  const { probe, hops, status } = parseMeasurement(data);
  $("status").textContent = "Locating public hops with RIPE IPmap…";
  let cursor = 0,
    lookups = 0;
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      while (cursor < hops.length) {
        const h = hops[cursor++];
        h.ix = publicIP(h.ip || "")
          ? ix.find((i) => i.prefixes.some((p) => inPrefix(h.ip, p)))
          : null;
        h.location =
          publicIP(h.ip || "") && lookups++ < 30 ? await locate(h.ip) : null;
        if (!h.location && h.ix?.lat != null && h.ix?.lon != null)
          h.location = {
            lat: h.ix.lat,
            lon: h.ix.lon,
            city: h.ix.city,
            country: h.ix.country,
            via: "via IXP prefix",
          };
      }
    }),
  );
  $("route").replaceChildren();
  $("hops").replaceChildren();
  $("chart").replaceChildren();
  let previous =
    Number.isFinite(probe.longitude) && Number.isFinite(probe.latitude)
      ? [probe.longitude, probe.latitude]
      : null;
  if (previous) {
    const [cx, cy] = project(previous),
      dot = node("circle", { cx, cy, r: 4, fill: "#fff" });
    dot.append(
      node(
        "title",
        {},
        `Probe: ${probe.city}, ${probe.country} · AS${probe.asn} ${probe.network}`,
      ),
    );
    $("route").append(dot);
  }
  const max = Math.max(1, ...hops.map((h) => h.stats.avg || 0));
  for (const h of hops) {
    const s = h.stats,
      l = h.location,
      locationText = l
        ? `${l.city || "Unknown city"}, ${l.country || ""} (${l.via}${l.score != null ? `, score ${l.score}` : ""})`
        : "location unknown";
    const network = h.network || "network unavailable";
    const info = `Hop ${h.number} · ${h.ip || "*"} · ${h.hostname || "rDNS unavailable"} · ${h.asn.map((n) => "AS" + n).join(", ") || "ASN unavailable"} · ${network} · ${locationText}${h.ix ? ` · at IXP ${h.ix.name}` : ""} · RTT avg/min/max ${format(s.avg)}/${format(s.min)}/${format(s.max)} ms · loss ${format(s.loss)}%`;
    const tr = document.createElement("tr");
    for (const value of [
      h.number,
      `${h.ip || "*"}\n${h.hostname || "rDNS unavailable"}`,
      `${h.asn.map((n) => "AS" + n).join(", ") || "—"}\n${network}`,
      `${locationText}${h.ix ? ` · at IXP ${h.ix.name}` : ""}`,
      `${format(s.avg)} / ${format(s.min)} / ${format(s.max)}`,
      `${format(s.loss)}${s.loss != null ? "%" : ""}`,
    ]) {
      const td = document.createElement("td");
      td.textContent = value;
      td.style.whiteSpace = "pre-line";
      tr.append(td);
    }
    $("hops").append(tr);
    if (l) {
      const point = [l.lon, l.lat];
      if (previous)
        $("route").append(
          node("path", {
            d: path(arc(previous, point)),
            stroke: color(s.avg),
            class: "flight",
          }),
        );
      const [cx, cy] = project(point),
        dot = node("circle", {
          cx,
          cy,
          r: 3.5,
          fill: color(s.avg),
          tabindex: 0,
        });
      dot.append(node("title", {}, info));
      $("route").append(dot);
      previous = point;
    } else previous = null;
    const x = 20 + ((h.number - 1) * 960) / Math.max(1, hops.length);
    if (s.avg != null) {
      const bar = node("rect", {
        x,
        y: 120 - (s.avg / max) * 100,
        width: Math.max(2, 900 / hops.length),
        height: Math.max(1, (s.avg / max) * 100),
        fill: color(s.avg),
        class: `latency-bar ds-series-${s.avg < 50 ? 2 : s.avg <= 150 ? 5 : 4}`,
      });
      bar.append(node("title", {}, `Hop ${h.number}: ${s.avg} ms`));
      $("chart").append(bar);
    }
    $("chart").append(
      node("text", { x, y: 140, class: "ds-axis", "font-size": 11 }, h.number),
    );
  }
  $("ds-hops").textContent = String(hops.length);
  $("ds-scale").textContent = format(max);
  $("ds-located").textContent = String(hops.filter((h) => h.location).length);
  $("result-summary").textContent =
    `${data.target} · ${data.type.toUpperCase()} · ${hops.length} hops · ${hops.filter((h) => h.location).length} located · chart scale 0–${format(max)} ms · probe ${probe.city}, ${probe.country} · AS${probe.asn} ${probe.network}`;
  $("status").textContent =
    status === "failed"
      ? "Probe failed. Try a different city."
      : `Measurement ${data.id} · ${status}. This URL shares this exact result while Globalping retains it.`;
}
async function run(existing) {
  if (busy) return;
  busy = true;
  $("run").disabled = true;
  try {
    const s = {
      target: normalizeTarget($("target").value),
      from: $("from").value.trim(),
      proto: $("proto").value,
    };
    if (!s.from || s.from.length > 150)
      throw Error("Enter a city or AS number");
    $("target").value = s.target;
    s.m = existing || "";
    history.replaceState(null, "", stateURL(s));
    let id = existing;
    if (!id) {
      $("status").textContent = "Starting a real Globalping MTR…";
      const { data } = await request(api + "measurements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "mtr",
          target: s.target,
          locations: [{ magic: s.from }],
          limit: 1,
          measurementOptions: { protocol: s.proto, packets: 3 },
        }),
      });
      id = data.id;
      s.m = id;
      history.replaceState(null, "", stateURL(s));
    }
    $("status").textContent = "Waiting for the probe (up to 30 seconds)…";
    await render(await measurement(id));
  } catch (e) {
    $("status").textContent = e.message;
  } finally {
    busy = false;
    $("run").disabled = false;
  }
}
$("trace").onsubmit = (e) => {
  e.preventDefault();
  run();
};
if (state.m) run(state.m);
