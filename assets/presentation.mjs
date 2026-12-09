// Reuse existing dataset responses; presentation adds no network requests.
const dates = new Map();
export function showDataset(name, data) {
  const count = Array.isArray(data?.items) ? data.items.length
    : Array.isArray(data?.features) ? data.features.length : undefined;
  const element = document.getElementById(`ds-${name}`);
  if (element) element.textContent = Number.isInteger(count) ? String(count) : 'Unavailable';
  if (Number.isInteger(count) && typeof data?.fetchedAt === 'string' && Number.isFinite(Date.parse(data.fetchedAt))) {
    dates.set(name, new Date(data.fetchedAt).toISOString().slice(0, 10));
  } else {
    dates.delete(name);
  }
  const freshness = document.getElementById('ds-freshness');
  if (freshness) freshness.textContent = ['land', 'ix', 'cables'].map(key => `${key}: ${dates.get(key) || 'Unavailable'}`).join(' · ');
}
