import { showDataset } from "./presentation.mjs";
const container = document.getElementById("freshness");
container.replaceChildren();
await Promise.all(["land", "ix", "cables"].map(async (name) => {
  const p = document.createElement("p");
  container.append(p);
  try {
    const response = await fetch(`data/${name}.json`);
    if (!response.ok) throw Error();
    const data = await response.json();
    showDataset(name, data);
    p.textContent = `${name}: fetched ${data.fetchedAt} · ${data.items?.length ?? data.features.length} records`;
  } catch {
    p.textContent = `${name}: unavailable`;
  }
}));
