// Apply the homepage's reporting groups after validation. Keep the original
// network codes for registration, deduplication and retries.
const chinaCodes = new Set(['CN', 'HK', 'MO', 'TW']);

/** @param {import('./visitor-stats').VisitorSnapshot} snapshot */
export function groupVisitorCountries({ total, locations }) {
  const rows = [];
  let china = 0;
  for (const row of locations) {
    if (chinaCodes.has(row.countryCode.trim().toUpperCase())) china += row.visits;
    else rows.push(row);
  }
  if (china > 0) {
    rows.push({ countryCode: 'CN', country: 'China', visits: china, city: '', latitude: null, longitude: null });
  }
  rows.sort((a, b) => b.visits - a.visits || a.country.localeCompare(b.country, 'en'));
  return { total, locations: rows };
}
