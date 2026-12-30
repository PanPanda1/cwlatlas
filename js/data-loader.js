const catalogUrl = new URL("../data/catalog.json", import.meta.url);
const seasonRoot = new URL("../CWL%20Data/", import.meta.url);
const cache = new Map();
let catalogPromise;

async function fetchJson(url, label, missingIsEmpty = false) {
  let response;
  try {
    response = await fetch(url);
  } catch (error) {
    throw new Error(`Could not load ${label}: ${error.message}`);
  }

  if (response.status === 404 && missingIsEmpty) return null;
  if (!response.ok) throw new Error(`Could not load ${label} (HTTP ${response.status}).`);

  try {
    return await response.json();
  } catch (error) {
    throw new Error(`${label} contains invalid JSON: ${error.message}`);
  }
}

export async function loadCatalog() {
  if (!catalogPromise) {
    catalogPromise = fetchJson(catalogUrl, "the CWL catalog").then((value) => {
      if (!value || !Array.isArray(value.clans) || !Array.isArray(value.seasons)) {
        throw new Error("The CWL catalog must define clans and seasons arrays.");
      }
      return value;
    }).catch((error) => {
      catalogPromise = undefined;
      throw error;
    });
  }
  return catalogPromise;
}

export function seasonsForClan(catalog, clan) {
  return catalog.seasons.filter((season) => season.clans.includes(clan.folder));
}

export function latestSeason(catalog) {
  return catalog.seasons[catalog.seasons.length - 1] || null;
}

export async function loadSeasonData(season, clan) {
  if (!season.clans.includes(clan.folder)) return null;
  const key = `${season.id}/${clan.folder}`;
  if (!cache.has(key)) {
    const url = new URL(
      `${encodeURIComponent(season.folder)}/${encodeURIComponent(`${clan.folder}.json`)}`,
      seasonRoot,
    );
    const request = fetchJson(url, `${clan.name} in ${season.label}`, true).then((value) => {
      if (value === null) return null;
      if (!Array.isArray(value)) {
        throw new Error(`${clan.name} in ${season.label} must contain a JSON array.`);
      }
      return value.map(normalizeAttack);
    }).catch((error) => {
      cache.delete(key);
      throw error;
    });
    cache.set(key, request);
  }
  return cache.get(key);
}

export async function loadAllKnownData(catalog) {
  const requests = [];
  for (const season of catalog.seasons) {
    for (const clan of catalog.clans) {
      if (season.clans.includes(clan.folder)) {
        requests.push({ season, clan, promise: loadSeasonData(season, clan) });
      }
    }
  }
  const results = await Promise.all(requests.map(async ({ season, clan, promise }) => {
    try {
      return { season, clan, attacks: await promise, error: null };
    } catch (error) {
      return { season, clan, attacks: null, error };
    }
  }));
  return results;
}

function numberOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function normalizeAttack(record) {
  if (!record || typeof record !== "object" || Array.isArray(record)) return {};
  return {
    clanTag: typeof record.clanTag === "string" ? record.clanTag : null,
    clanName: typeof record.clanName === "string" ? record.clanName : null,
    playerTag: typeof record.playerTag === "string" ? record.playerTag : null,
    playerName: typeof record.playerName === "string" ? record.playerName : null,
    day: numberOrNull(record.day),
    destructionPercentage: numberOrNull(record.destructionPercentage),
    missedAttack: record.missedAttack === true,
    stars: numberOrNull(record.stars),
    townhallLevel: numberOrNull(record.townhallLevel),
    opponentTownhallLevel: record.opponentTownhallLevel === undefined
      ? undefined
      : numberOrNull(record.opponentTownhallLevel),
  };
}
