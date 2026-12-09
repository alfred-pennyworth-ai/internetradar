import { get, save, safe, simplify, round } from "./lib.mjs";
await safe(async () => {
  const query =
    '[out:json][timeout:300];(way["communication"="line"]["location"="underwater"];way["communication"="line"]["submarine"="yes"];way["telecom"="line"]["location"="underwater"];);out geom tags;';
  const data = await get("https://overpass-api.de/api/interpreter", {
    method: "POST",
    body: new URLSearchParams({ data: query }),
  });
  if (data.remark) throw Error(`Overpass: ${data.remark}`);
  const items = data.elements
    .filter((w) => w.geometry?.length > 1)
    .map((w) => ({
      id: w.id,
      name: w.tags?.name || null,
      operator: w.tags?.operator || null,
      coordinates: round(simplify(w.geometry.map((p) => [p.lon, p.lat]))),
    }));
  if (!items.length) throw Error("Empty cable response");
  await save("cables", {
    fetchedAt: new Date().toISOString(),
    source: "https://overpass-api.de/api/interpreter",
    attribution: "© OpenStreetMap contributors",
    licence: "https://opendatacommons.org/licenses/odbl/1-0/",
    items,
  });
  console.log(`OSM OK: ${items.length} ways`);
});
