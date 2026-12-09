import { get, save, safe, simplify, round } from "./lib.mjs";
await safe(async () => {
  const source =
    "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_land.geojson";
  const data = await get(source);
  const features = data.features.map((f) => ({
    type: "Feature",
    properties: {},
    geometry: {
      type: f.geometry.type,
      coordinates:
        f.geometry.type === "Polygon"
          ? f.geometry.coordinates.map((r) => round(simplify(r, 0.04)))
          : f.geometry.coordinates.map((p) =>
              p.map((r) => round(simplify(r, 0.04))),
            ),
    },
  }));
  if (!features.length) throw Error("Empty land response");
  await save("land", {
    type: "FeatureCollection",
    fetchedAt: new Date().toISOString(),
    source,
    licence: "Public domain — Natural Earth",
    features,
  });
  console.log(`Natural Earth OK: ${features.length} features`);
});
