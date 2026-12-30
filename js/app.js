import {
  latestSeason,
  loadAllKnownData,
  loadCatalog,
  loadSeasonData,
  seasonsForClan,
} from "./data-loader.js";
import {
  calculateClanStatistics,
  calculateDailyPerformanceScores,
  calculatePlayerStatistics,
  formatMissing,
  formatNumber,
  groupPlayerAttacks,
  isMissedAttack,
  sortLeaderboard,
} from "./statistics.js";

const app = document.querySelector("#app");
const nav = document.querySelector("#primary-nav");
const menuToggle = document.querySelector(".menu-toggle");
const state = {
  catalog: null,
  page: "home",
  leaderboardSeason: "",
  leaderboardClan: "all",
  leaderboardMetric: "totalStars",
  leaderboardDirection: "desc",
  breakdownClan: "",
  breakdownSeason: "",
  breakdownDay: "all",
  breakdownQuery: "",
  performanceClan: "",
  performanceSeason: "",
  performancePlayer: "all",
  historyQuery: "",
  historyMode: "breakdown",
};
let renderVersion = 0;

const pageNames = {
  home: "Home",
  leaderboards: "Leaderboards",
  status: "Clan Status",
  breakdown: "Breakdown",
  performance: "Performance",
  history: "Player History",
};

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function selected(value, expected) {
  return value === expected ? " selected" : "";
}

function getClan(folder) {
  return state.catalog.clans.find((clan) => clan.folder === folder) || null;
}

function getSeason(id) {
  return state.catalog.seasons.find((season) => season.id === id) || null;
}

function getAvailableSeasons(clanFolder) {
  const clan = getClan(clanFolder);
  return clan ? seasonsForClan(state.catalog, clan) : state.catalog.seasons;
}

function selectMarkup(id, label, options, current, allLabel = null) {
  const optionHtml = options.map((option) => (
    `<option value="${escapeHtml(option.value)}"${selected(current, option.value)}>${escapeHtml(option.label)}</option>`
  )).join("");
  const allOption = allLabel === null ? "" : `<option value="all"${selected(current, "all")}>${escapeHtml(allLabel)}</option>`;
  return `<div class="control"><label for="${id}">${escapeHtml(label)}</label><select id="${id}" data-control="${id}">${allOption}${optionHtml}</select></div>`;
}

function seasonOptions(seasons) {
  return seasons.map((season) => ({ value: season.id, label: season.label }));
}

function clanOptions(clans = state.catalog.clans) {
  return clans.map((clan) => ({ value: clan.folder, label: clan.name }));
}

function heading(kicker, title, description) {
  return `<div class="page-heading"><div><div class="eyebrow">${escapeHtml(kicker)}</div><h1>${escapeHtml(title)}</h1><p class="lede">${escapeHtml(description)}</p></div></div>`;
}

function statCard(label, value, foot = "") {
  return `<article class="stat-card"><span class="stat-label">${escapeHtml(label)}</span><strong class="stat-value">${escapeHtml(value)}</strong>${foot ? `<div class="stat-foot">${escapeHtml(foot)}</div>` : ""}</article>`;
}

function notice(text, type = "") {
  return `<div class="notice ${type}">${escapeHtml(text)}</div>`;
}

function tableMessage(text, columns) {
  return `<tr><td class="muted" colspan="${columns}">${escapeHtml(text)}</td></tr>`;
}

function currentSeasonSelection(field, options) {
  if (!options.length) return "";
  const current = state[field];
  if (!options.some((season) => season.id === current)) state[field] = options[options.length - 1].id;
  return state[field];
}

function handlePageFromHash() {
  const page = location.hash.slice(1);
  state.page = Object.hasOwn(pageNames, page) ? page : "home";
  renderPage();
}

async function renderPage() {
  if (!state.catalog) return;
  const version = ++renderVersion;
  const currentPage = state.page;
  document.title = `${pageNames[currentPage]} — CWL Atlas`;
  for (const link of nav.querySelectorAll("[data-page-link]")) {
    if (link.dataset.pageLink === currentPage) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  nav.classList.remove("open");
  menuToggle.setAttribute("aria-expanded", "false");
  app.innerHTML = `<div class="loading-state"><span class="spinner" aria-hidden="true"></span> Loading ${escapeHtml(pageNames[currentPage])}…</div>`;

  try {
    const markup = await ({
      home: renderHome,
      leaderboards: renderLeaderboards,
      status: renderStatus,
      breakdown: renderBreakdown,
      performance: renderPerformance,
      history: renderHistory,
    })[currentPage]();
    if (version === renderVersion) app.innerHTML = markup;
  } catch (error) {
    if (version === renderVersion) {
      app.innerHTML = `${heading("CWL ATLAS", pageNames[currentPage], "This view could not be loaded.")}${notice(error.message, "error")}`;
    }
  }
}

async function loadSeasonForClan(season, clan) {
  try {
    return { attacks: await loadSeasonData(season, clan), error: null };
  } catch (error) {
    return { attacks: null, error };
  }
}

async function renderHome() {
  const season = latestSeason(state.catalog);
  const seasonData = season ? await Promise.all(state.catalog.clans.map(async (clan) => {
    const result = await loadSeasonForClan(season, clan);
    return { clan, ...result };
  })) : [];
  const available = seasonData.filter((entry) => Array.isArray(entry.attacks));
  const errors = seasonData.filter((entry) => entry.error);
  const rows = seasonData.map(({ clan, attacks, error }) => ({
    clan,
    error,
    stats: Array.isArray(attacks) ? calculateClanStatistics(attacks) : null,
  })).sort((a, b) => Number(Boolean(b.stats)) - Number(Boolean(a.stats))
    || (b.stats?.stars ?? -1) - (a.stats?.stars ?? -1)
    || a.clan.name.localeCompare(b.clan.name));
  const uniquePlayers = new Set();
  for (const { clan, attacks } of available) {
    for (const attack of attacks) {
      if (attack.playerTag) uniquePlayers.add(attack.playerTag);
      else if (attack.playerName) uniquePlayers.add(`${clan.folder}:${attack.playerName.toLowerCase()}`);
    }
  }
  const totals = rows.reduce((accumulator, row) => ({
    players: accumulator.players,
    attacks: accumulator.attacks + (row.stats?.attacks ?? 0),
    stars: accumulator.stars + (row.stats?.stars ?? 0),
  }), { players: uniquePlayers.size, attacks: 0, stars: 0 });

  return `<section class="page">
    ${heading("CLAN WAR LEAGUE ARCHIVE", "Panda's CWL Archive & Atlas", "A living archive of tracked CWL clans, player attacks, and season-by-season performance.")}
    <div class="stat-grid">
      ${statCard("Tracked clans", state.catalog.clans.length, "Listed in the data catalog")}
      ${statCard("Recorded seasons", state.catalog.seasons.length, "Historical datasets available")}
      ${statCard("Latest archive", season ? season.label : "Unavailable", "Newest season with a catalog entry")}
      ${statCard("Live activity", "Not reported", "War state is not in the source files")}
    </div>
    ${!available.length ? notice("No usable data was found for the latest catalog season. Historical pages may still contain earlier records.", "info") : ""}
    ${errors.length ? notice(`${errors.length} clan dataset${errors.length === 1 ? "" : "s"} could not be loaded. Their statistics are omitted rather than shown as zero.`, "error") : ""}
    <div class="section-title"><div><h2>Latest season snapshot</h2><p>${season ? escapeHtml(season.label) : "No season catalogued"} · ${totals.players} unique players · ${totals.attacks} completed attacks · ${totals.stars} stars</p></div><span class="badge">${available.length} / ${state.catalog.clans.length} clan datasets</span></div>
    <div class="table-wrap"><table><thead><tr><th>Clan</th><th>Tag</th><th>Catalog status</th><th>Latest season data</th><th class="number">Players</th><th class="number">Recorded attacks</th><th class="number">Stars</th><th class="number">War days with data</th></tr></thead><tbody>
      ${rows.length ? rows.map((row) => `<tr><td>${escapeHtml(row.clan.name)}</td><td class="mono">${escapeHtml(row.clan.tag)}</td><td><span class="badge ${row.clan.active ? "active" : "inactive"}">${row.clan.active ? "Active" : "Inactive"}</span></td><td>${row.error ? "Load error" : row.stats ? "Available" : "Not recorded"}</td><td class="number">${row.stats ? row.stats.players : "—"}</td><td class="number">${row.stats ? row.stats.attacks : "—"}</td><td class="number">${row.stats ? row.stats.stars : "—"}</td><td class="number">${row.stats ? `${row.stats.recordedWarDays} / 7` : "—"}</td></tr>`).join("") : tableMessage("No clans are listed in the data catalog.", 8)}
    </tbody></table></div>
  </section>`;
}

async function renderLeaderboards() {
  const seasons = state.catalog.seasons;
  const seasonId = currentSeasonSelection("leaderboardSeason", seasons);
  const season = getSeason(seasonId);
  const clans = state.leaderboardClan === "all" ? state.catalog.clans : [getClan(state.leaderboardClan)].filter(Boolean);
  const results = await Promise.all(clans.map(async (clan) => ({
    clan,
    ...(await loadSeasonForClan(season, clan)),
  })));
  const errors = results.filter((result) => result.error);
  const entries = [];
  for (const { clan, attacks } of results) {
    if (!Array.isArray(attacks)) continue;
    for (const player of groupPlayerAttacks(attacks)) {
      const stats = calculatePlayerStatistics(player.attacks);
      entries.push({
        ...stats,
        playerName: player.name,
        playerTag: player.tag,
        clanName: clan.name,
        clanTag: clan.tag,
        totalStars: stats.totalStars,
        starsPerAttack: stats.averageStars,
      });
    }
  }
  const metrics = [
    { value: "totalStars", label: "Total stars" },
    { value: "starsPerAttack", label: "Stars per attack" },
    { value: "performanceScore", label: "Performance score" },
    { value: "rectifiedScore", label: "Rectified score" },
  ];
  const metricLabel = metrics.find((metric) => metric.value === state.leaderboardMetric)?.label || "Total stars";
  const ranked = sortLeaderboard(entries, state.leaderboardMetric, state.leaderboardDirection);
  const output = ranked.map((entry, index) => {
    const value = state.leaderboardMetric === "starsPerAttack"
      ? formatNumber(entry[state.leaderboardMetric])
      : formatNumber(entry[state.leaderboardMetric], 1);
    return `<tr><td class="rank">${String(index + 1).padStart(2, "0")}</td><td><strong>${escapeHtml(entry.playerName)}</strong><div class="mono">${escapeHtml(entry.playerTag || "Tag unavailable")}</div></td><td>${escapeHtml(entry.clanName)}<div class="mono">${escapeHtml(entry.clanTag)}</div></td><td class="number">${entry.attacks}</td><td class="number">${entry.totalStars}</td><td class="number">${formatNumber(entry.averageStars)}</td><td class="number score">${value}</td></tr>`;
  }).join("");

  return `<section class="page">
    ${heading("RANK THE PERFORMANCE", "Leaderboards", "Compare one statistic at a time across the selected archive season. Filter to a single clan for its private leaderboard.")}
    ${errors.length ? notice(`${errors.length} dataset${errors.length === 1 ? "" : "s"} failed to load; unavailable players are excluded from the ranking.`, "error") : ""}
    <div class="controls">
      ${selectMarkup("lb-season", "Season", seasonOptions(seasons), seasonId)}
      ${selectMarkup("lb-clan", "Clan", clanOptions(), state.leaderboardClan, "All tracked clans")}
      ${selectMarkup("lb-metric", "Ranking category", metrics, state.leaderboardMetric)}
      <button class="button secondary" type="button" data-action="toggle-sort">Sort: ${state.leaderboardDirection === "desc" ? "high to low" : "low to high"}</button>
      <p class="control-help">${escapeHtml(season?.label || "No season selected")} · ${escapeHtml(metricLabel)} is ranked on its own; scores are not blended with stars or attack counts. Misses are included in score totals when explicitly recorded, but not in stars-per-attack averages.</p>
    </div>
    <div class="table-wrap"><table><thead><tr><th>#</th><th>Player</th><th>Clan</th><th class="number">Attacks</th><th class="number">Stars</th><th class="number">Stars / attack</th><th class="number">${escapeHtml(metricLabel)}</th></tr></thead><tbody>
      ${output || tableMessage("No player records are available for this season and clan filter.", 7)}
    </tbody></table></div>
  </section>`;
}

async function renderStatus() {
  const season = latestSeason(state.catalog);
  if (!season) return `<section class="page">${heading("LATEST ARCHIVE", "Clan Status", "No seasons have been added to the data catalog.")}${notice("Season progress is unavailable until a season dataset is catalogued.", "info")}</section>`;
  const results = await Promise.all(state.catalog.clans.map(async (clan) => ({
    clan,
    ...(await loadSeasonForClan(season, clan)),
  })));
  const errorCount = results.filter((result) => result.error).length;
  const content = results.map(({ clan, attacks, error }) => {
    if (error || !Array.isArray(attacks)) {
      const status = error ? "Dataset could not be loaded" : "No dataset in this season";
      return `<details class="clan-card"><summary><span class="clan-ident"><span class="clan-name">${escapeHtml(clan.name)}</span><span class="clan-tag">${escapeHtml(clan.tag)}</span></span><span class="badge inactive">${status}</span></summary><div class="clan-details">${error ? notice(error.message, "error") : notice("No clan data was catalogued for this season.", "info")}</div></details>`;
    }
    const days = [...new Set(attacks.map((attack) => attack.day).filter(Number.isFinite))].sort((a, b) => a - b);
    const lastDay = days[days.length - 1];
    const latestWar = lastDay === undefined ? [] : attacks.filter((attack) => attack.day === lastDay);
    const made = latestWar.filter((attack) => !isMissedAttack(attack) && Number.isFinite(attack.stars)).length;
    const misses = latestWar.filter(isMissedAttack).length;
    const coverage = Math.min(days.length / 7, 1) * 100;
    const summary = lastDay === undefined ? "No day records" : `Day ${lastDay} · ${made} attacks`;
    return `<details class="clan-card"><summary><span class="clan-ident"><span class="clan-name">${escapeHtml(clan.name)}</span><span class="clan-tag">${escapeHtml(clan.tag)}</span></span><span class="clan-summary">${escapeHtml(summary)}</span></summary>
      <div class="clan-details">
        <div class="status-row"><span>War days with records</span><strong>${days.length} / 7</strong></div>
        <div class="progress-track" role="progressbar" aria-label="${escapeHtml(clan.name)} recorded war-day coverage" aria-valuemin="0" aria-valuemax="7" aria-valuenow="${days.length}"><div class="progress-fill" style="width:${coverage}%"></div></div>
        <div class="status-row"><span>Latest recorded day</span><strong>${lastDay === undefined ? "—" : `Day ${lastDay}`}</strong></div>
        <div class="status-row"><span>Attacks recorded on latest day</span><strong>${made}</strong></div>
        <div class="status-row"><span>Misses recorded on latest day</span><strong>${misses}</strong></div>
        <p class="status-note">The source archive has no war-state field. This indicates days with records, not confirmed completed wars. Live current-war progress is unavailable.</p>
      </div></details>`;
  }).join("");

  return `<section class="page">
    ${heading("SEASON CHECK-IN", "Clan Status", `Data coverage from the latest catalogued season, ${season.label}. Clans may have different coverage.`)}
    ${errorCount ? notice(`${errorCount} dataset${errorCount === 1 ? "" : "s"} could not be read; those clans are shown as unavailable.`, "error") : ""}
    ${notice("This archive does not contain current war status or a war-ended indicator. Progress bars show the number of distinct war days with records out of seven, not confirmed completed wars.", "info")}
    <div class="clan-grid">${content}</div>
  </section>`;
}

async function renderBreakdown() {
  const clans = state.catalog.clans;
  if (!clans.length) return `<section class="page">${heading("ATTACK BY ATTACK", "Breakdown", "Add clan records to the data catalog to get started.")}</section>`;
  if (!clans.some((clan) => clan.folder === state.breakdownClan)) state.breakdownClan = clans[0].folder;
  const clan = getClan(state.breakdownClan);
  const seasons = getAvailableSeasons(clan.folder);
  const seasonId = currentSeasonSelection("breakdownSeason", seasons);
  const season = getSeason(seasonId);
  const result = season ? await loadSeasonForClan(season, clan) : { attacks: null, error: null };
  const attacks = Array.isArray(result.attacks) ? result.attacks : [];
  const days = Array.from({ length: 7 }, (_, index) => index + 1);
  const players = groupPlayerAttacks(attacks).sort((a, b) => a.name.localeCompare(b.name));
  const filtered = players.filter((player) => {
    const text = `${player.name} ${player.tag || ""}`.toLowerCase();
    return (!state.breakdownQuery || text.includes(state.breakdownQuery.toLowerCase()))
      && player.attacks.some((attack) => state.breakdownDay === "all" || attack.day === Number(state.breakdownDay));
  });
  const header = `<thead><tr><th rowspan="2">Player</th>${days.map((day) => `<th class="day-head" colspan="3">Day ${day}</th>`).join("")}</tr><tr class="table-subhead">${days.map(() => "<th>Stars</th><th>PTH</th><th>ETH</th>").join("")}</tr></thead>`;
  const body = filtered.map((player) => {
    const cells = days.map((day) => {
      const daily = player.attacks.filter((attack) => attack.day === day);
      const shown = state.breakdownDay === "all" || Number(state.breakdownDay) === day;
      if (!shown || !daily.length) return '<td class="muted">—</td><td class="muted">—</td><td class="muted">—</td>';
      const stars = daily.map((attack) => {
        if (isMissedAttack(attack)) return '<span class="star-pill miss" title="Missed attack (enemy Town Hall unavailable)">M</span>';
        const value = formatMissing(attack.stars);
        const type = attack.stars === 3 ? "" : attack.stars === 0 ? " zero" : " low";
        return `<span class="star-pill${type}">${escapeHtml(value)}</span>`;
      }).join("");
      return `<td>${stars}</td><td>${daily.map((attack) => escapeHtml(formatMissing(attack.townhallLevel))).join(", ")}</td><td>${daily.map((attack) => escapeHtml(formatMissing(attack.opponentTownhallLevel))).join(", ")}</td>`;
    }).join("");
    return `<tr><td class="player-cell"><strong>${escapeHtml(player.name)}</strong><span>${escapeHtml(player.tag || "Player tag unavailable")}</span></td>${cells}</tr>`;
  }).join("");

  return `<section class="page">
    ${heading("WAR-BY-WAR DETAILS", "Breakdown", "Inspect recorded outcomes by clan, season, player, and war day. A dash means the source has no value—not a zero-star attack.")}
    ${result.error ? notice(result.error.message, "error") : ""}
    <div class="controls">
      ${selectMarkup("bd-clan", "Clan", clanOptions(), clan.folder)}
      ${selectMarkup("bd-season", "Season", seasonOptions(seasons), seasonId)}
      ${selectMarkup("bd-day", "War day", [{ value: "all", label: "All recorded days" }, ...days.map((day) => ({ value: String(day), label: `Day ${day}` }))], state.breakdownDay)}
      <div class="control"><label for="bd-search">Search player</label><input id="bd-search" data-input="breakdown-search" type="search" value="${escapeHtml(state.breakdownQuery)}" placeholder="Name or player tag"></div>
      <div class="control"><label for="bd-opponent">Opponent filter</label><input id="bd-opponent" type="text" value="" placeholder="Not in source data" disabled></div>
      <p class="control-help">Each day is split into stars, player Town Hall (PTH), and enemy Town Hall (ETH). The files do not include opponent clan names. Multiple entries for one player/day are retained and shown in source order.</p>
    </div>
    ${result.attacks === null && !result.error ? notice("This clan has no dataset for the selected season.", "info") : ""}
    <div class="table-wrap"><table>${header}<tbody>${body || tableMessage("No player attacks match these filters.", 22)}</tbody></table></div>
  </section>`;
}

async function renderPerformance() {
  const clans = state.catalog.clans;
  if (!clans.length) return `<section class="page">${heading("PLAYER TRACKER", "Performance", "Add clan records to the data catalog to begin.")}</section>`;
  if (!clans.some((clan) => clan.folder === state.performanceClan)) state.performanceClan = clans[0].folder;
  const clan = getClan(state.performanceClan);
  const seasons = getAvailableSeasons(clan.folder);
  const seasonId = currentSeasonSelection("performanceSeason", seasons);
  const season = getSeason(seasonId);
  const result = season ? await loadSeasonForClan(season, clan) : { attacks: null, error: null };
  const attacks = Array.isArray(result.attacks) ? result.attacks : [];
  const players = groupPlayerAttacks(attacks).sort((a, b) => a.name.localeCompare(b.name));
  const playerOptions = players.map((player) => ({
    value: player.id,
    label: `${player.name}${player.tag ? ` (${player.tag})` : ""}`,
  }));
  if (!playerOptions.some((option) => option.value === state.performancePlayer)) state.performancePlayer = "all";
  const visiblePlayers = state.performancePlayer === "all"
    ? players
    : players.filter((player) => player.id === state.performancePlayer);
  const days = Array.from({ length: 7 }, (_, index) => index + 1);
  const scoreRows = visiblePlayers.map((player) => ({
    player,
    scores: calculateDailyPerformanceScores(player.attacks),
  }));
  const header = `<thead><tr><th rowspan="2">Player</th>${days.map((day) => `<th class="day-head">Day ${day}</th>`).join("")}<th rowspan="2" title="Sum of the available daily scores">Total performance</th><th rowspan="2" title="Standard score includes 2 points for each recorded miss">Standard score</th><th rowspan="2">Rectified score</th></tr><tr class="table-subhead">${days.map(() => "<th>Score</th>").join("")}</tr></thead>`;
  const body = scoreRows.map(({ player, scores }) => `<tr>
    <td class="player-cell"><strong>${escapeHtml(player.name)}</strong><span>${escapeHtml(player.tag || "Player tag unavailable")}</span></td>
    ${scores.days.map((score) => `<td class="number ${score === null ? "muted" : "score"}">${formatNumber(score, 1)}</td>`).join("")}
    <td class="number score">${formatNumber(scores.totalPerformanceScore, 1)}</td>
    <td class="number score">${formatNumber(scores.standardScore, 1)}</td>
    <td class="number score">${formatNumber(scores.rectifiedScore, 1)}</td>
  </tr>`).join("");

  return `<section class="page">
    ${heading("PLAYER SCORECARD", "Performance", "See each player's score by war day, alongside their season total and rectified total.")}
    ${result.error ? notice(result.error.message, "error") : ""}
    <div class="controls">
      ${selectMarkup("pf-clan", "Clan", clanOptions(), clan.folder)}
      ${selectMarkup("pf-season", "Season", seasonOptions(seasons), seasonId)}
      ${selectMarkup("pf-player", "Player", playerOptions, state.performancePlayer, "All players")}
      <p class="control-help">Each day is the sum of its recorded attack scores. Attacks with a null enemy Town Hall (ETH) are misses worth 0 points; otherwise the score is (10 + ETH − PTH + 2 × stars) / 2. Rectified score adds 80% of the player's average performed-attack score for each day with no attack record. A dash marks a day with no recorded attack.</p>
    </div>
    ${result.attacks === null && !result.error ? notice("This clan has no dataset for the selected season.", "info") : ""}
    <div class="table-wrap"><table>${header}<tbody>
      ${body || tableMessage("No player score records are available for this filter.", 11)}
    </tbody></table></div>
  </section>`;
}

async function findHistoryMatches(query) {
  const data = await loadAllKnownData(state.catalog);
  const normalized = query.trim().toLowerCase();
  const matches = [];
  let failed = 0;
  for (const entry of data) {
    if (entry.error) {
      failed += 1;
      continue;
    }
    if (!Array.isArray(entry.attacks)) continue;
    const grouped = groupPlayerAttacks(entry.attacks);
    for (const player of grouped) {
      if (`${player.name} ${player.tag || ""}`.toLowerCase().includes(normalized)) {
        matches.push({
          player,
          clan: entry.clan,
          season: entry.season,
          attacks: player.attacks,
        });
      }
    }
  }
  matches.sort((a, b) => b.season.id.localeCompare(a.season.id)
    || a.clan.name.localeCompare(b.clan.name)
    || a.player.name.localeCompare(b.player.name));
  return { matches, failed };
}

function renderHistoryTable(matches) {
  const days = Array.from({ length: 7 }, (_, index) => index + 1);
  if (state.historyMode === "performance") {
    const header = `<thead><tr><th rowspan="2">Player</th><th rowspan="2">Clan</th><th rowspan="2">Season</th>${days.map((day) => `<th class="day-head">Day ${day}</th>`).join("")}<th rowspan="2">Total performance</th><th rowspan="2">Standard score</th><th rowspan="2">Rectified score</th></tr><tr class="table-subhead">${days.map(() => "<th>Score</th>").join("")}</tr></thead>`;
    const body = matches.map(({ player, clan, season, attacks }) => {
      const scores = calculateDailyPerformanceScores(attacks);
      return `<tr>
        <td class="player-cell"><strong>${escapeHtml(player.name)}</strong><span>${escapeHtml(player.tag || "Player tag unavailable")}</span></td>
        <td>${escapeHtml(clan.name)}<div class="mono">${escapeHtml(clan.tag)}</div></td>
        <td>${escapeHtml(season.label)}</td>
        ${scores.days.map((score) => `<td class="number ${score === null ? "muted" : "score"}">${formatNumber(score, 1)}</td>`).join("")}
        <td class="number score">${formatNumber(scores.totalPerformanceScore, 1)}</td>
        <td class="number score">${formatNumber(scores.standardScore, 1)}</td>
        <td class="number score">${formatNumber(scores.rectifiedScore, 1)}</td>
      </tr>`;
    }).join("");
    return `<div class="table-wrap"><table>${header}<tbody>${body || tableMessage("No player history matches this search.", 13)}</tbody></table></div>`;
  }

  const header = `<thead><tr><th rowspan="2">Player</th><th rowspan="2">Clan</th><th rowspan="2">Season</th>${days.map((day) => `<th class="day-head" colspan="3">Day ${day}</th>`).join("")}</tr><tr class="table-subhead">${days.map(() => "<th>Stars</th><th>PTH</th><th>ETH</th>").join("")}</tr></thead>`;
  const body = matches.map(({ player, clan, season, attacks }) => {
    const cells = days.map((day) => {
      const daily = attacks.filter((attack) => attack.day === day);
      if (!daily.length) return '<td class="muted">—</td><td class="muted">—</td><td class="muted">—</td>';
      const stars = daily.map((attack) => {
        if (isMissedAttack(attack)) return '<span class="star-pill miss" title="Missed attack (enemy Town Hall unavailable)">M</span>';
        const type = attack.stars === 3 ? "" : attack.stars === 0 ? " zero" : " low";
        return `<span class="star-pill${type}">${escapeHtml(formatMissing(attack.stars))}</span>`;
      }).join("");
      return `<td>${stars}</td><td>${daily.map((attack) => escapeHtml(formatMissing(attack.townhallLevel))).join(", ")}</td><td>${daily.map((attack) => escapeHtml(formatMissing(attack.opponentTownhallLevel))).join(", ")}</td>`;
    }).join("");
    return `<tr><td class="player-cell"><strong>${escapeHtml(player.name)}</strong><span>${escapeHtml(player.tag || "Player tag unavailable")}</span></td><td>${escapeHtml(clan.name)}<div class="mono">${escapeHtml(clan.tag)}</div></td><td>${escapeHtml(season.label)}</td>${cells}</tr>`;
  }).join("");
  return `<div class="table-wrap"><table>${header}<tbody>${body || tableMessage("No player history matches this search.", 24)}</tbody></table></div>`;
}

async function renderHistory() {
  const query = state.historyQuery.trim();
  const result = query ? await findHistoryMatches(query) : { matches: [], failed: 0 };
  const modeButtons = ["breakdown", "performance"].map((mode) => (
    `<button class="button ${state.historyMode === mode ? "is-selected" : "secondary"}" type="button" data-action="history-mode" data-mode="${mode}" aria-pressed="${state.historyMode === mode}">${mode === "breakdown" ? "Breakdown view" : "Performance view"}</button>`
  )).join("");
  let results;
  if (!query) {
    results = `<div class="empty-state">Search by player name or tag to see their CWL history across clans and seasons.</div>`;
  } else if (!result.matches.length) {
    results = `<div class="empty-state">No matching player records were found.</div>`;
  } else {
    results = renderHistoryTable(result.matches);
  }
  return `<section class="page">
    ${heading("PLAYER ARCHIVE", "Player History", "Search a player across every tracked clan and season, then switch between attack details and score summaries.")}
    <form class="controls" data-form="history-search">
      <div class="control"><label for="history-query">Player name or tag</label><input id="history-query" name="query" type="search" value="${escapeHtml(state.historyQuery)}" placeholder="e.g. player name or #TAG"></div>
      <button class="button" type="submit">Search archive</button>
      <p class="control-help">Player tags are used to identify accounts across clans whenever the source provides them.</p>
    </form>
    <div class="controls view-toggle" role="group" aria-label="Player history table view">${modeButtons}</div>
    ${result.failed ? notice(`${result.failed} data files could not be searched; results may be incomplete.`, "error") : ""}
    ${query && !result.matches.length ? notice("Try a shorter name or a complete/partial player tag.", "info") : ""}
    ${results}
  </section>`;
}

function updateControl(control) {
  switch (control.dataset.control) {
    case "lb-season":
      state.leaderboardSeason = control.value;
      break;
    case "lb-clan":
      state.leaderboardClan = control.value;
      break;
    case "lb-metric":
      state.leaderboardMetric = control.value;
      break;
    case "bd-clan":
      state.breakdownClan = control.value;
      state.breakdownSeason = "";
      state.breakdownQuery = "";
      break;
    case "bd-season":
      state.breakdownSeason = control.value;
      break;
    case "bd-day":
      state.breakdownDay = control.value;
      break;
    case "pf-clan":
      state.performanceClan = control.value;
      state.performanceSeason = "";
      state.performancePlayer = "all";
      break;
    case "pf-season":
      state.performanceSeason = control.value;
      state.performancePlayer = "all";
      break;
    case "pf-player":
      state.performancePlayer = control.value;
      break;
    default:
      return;
  }
  renderPage();
}

app.addEventListener("change", (event) => {
  if (event.target instanceof HTMLSelectElement && event.target.dataset.control) updateControl(event.target);
});

app.addEventListener("click", (event) => {
  const action = event.target.closest("[data-action]");
  if (!action) return;
  if (action.dataset.action === "toggle-sort") {
    state.leaderboardDirection = state.leaderboardDirection === "desc" ? "asc" : "desc";
    renderPage();
  } else if (action.dataset.action === "history-mode") {
    state.historyMode = action.dataset.mode;
    renderPage();
  }
});

app.addEventListener("input", (event) => {
  if (event.target.dataset.input === "breakdown-search") {
    state.breakdownQuery = event.target.value;
    const query = state.breakdownQuery.toLowerCase();
    for (const row of app.querySelectorAll(".table-wrap tbody tr")) {
      const rowText = row.textContent.toLowerCase();
      row.hidden = Boolean(query) && !rowText.includes(query);
    }
  }
});

app.addEventListener("submit", (event) => {
  if (event.target.dataset.form !== "history-search") return;
  event.preventDefault();
  state.historyQuery = new FormData(event.target).get("query").trim();
  renderPage();
});

menuToggle.addEventListener("click", () => {
  const open = nav.classList.toggle("open");
  menuToggle.setAttribute("aria-expanded", String(open));
});
nav.addEventListener("click", (event) => {
  if (event.target.closest("a")) {
    nav.classList.remove("open");
    menuToggle.setAttribute("aria-expanded", "false");
  }
});
window.addEventListener("hashchange", handlePageFromHash);

try {
  state.catalog = await loadCatalog();
  handlePageFromHash();
} catch (error) {
  app.innerHTML = `${heading("CWL ATLAS", "Archive unavailable", "The website could not read its data catalog.")}${notice(error.message, "error")}`;
}
