import { get, save, safe, sleep } from "./lib.mjs";
await safe(async () => {
  const tables = {};
  for (const name of [
    "ix?depth=0",
    "ixlan",
    "ixpfx",
    "ixfac",
    "fac?fields=id,name,latitude,longitude,city,country",
  ]) {
    if (Object.keys(tables).length) await sleep(3100);
    tables[name.split("?")[0]] = (
      await get(`https://www.peeringdb.com/api/${name}`, {}, 1)
    ).data;
  }
  const grouped = (rows, key) => {
    const map = new Map();
    for (const row of rows) {
      if (!map.has(row[key])) map.set(row[key], []);
      map.get(row[key]).push(row);
    }
    return map;
  };
  const ixfac = grouped(tables.ixfac, "ix_id"),
    fac = new Map(tables.fac.map(f => [f.id, f])),
    ixlan = grouped(tables.ixlan, "ix_id"),
    ixpfx = grouped(tables.ixpfx, "ixlan_id");
  const valid = (n, limit) => n != null && String(n).trim() !== "" && Number.isFinite(+n) && Math.abs(+n) <= limit;
  const items = tables.ix.map(ix => {
    const ids = new Set((ixfac.get(ix.id) || []).map(f => f.fac_id));
    const facilities = [...ids].map(id => fac.get(id)).filter(f => f && valid(f.latitude, 90) && valid(f.longitude, 180));
    const mean = key => facilities.length ? Math.round(facilities.reduce((sum, f) => sum + +f[key], 0) / facilities.length * 1e5) / 1e5 : null;
    return {
      id: ix.id, name: ix.name, city: ix.city, country: ix.country,
      lat: mean("latitude"), lon: mean("longitude"), facilityCount: ids.size,
      prefixes: (ixlan.get(ix.id) || []).flatMap(l => (ixpfx.get(l.id) || []).map(p => p.prefix)),
    };
  });
  if (!items.length) throw Error("Empty IX response");
  await save("ix", {
    fetchedAt: new Date().toISOString(),
    source: "https://www.peeringdb.com/api/",
    attribution: "Data from PeeringDB, https://www.peeringdb.com/",
    aup: "https://www.peeringdb.com/aup",
    items,
  });
  console.log(`PeeringDB OK: ${items.length} IXs`);
});
