export function isNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

export function isMissedAttack(attack) {
  return attack.opponentTownhallLevel === null;
}

export function calculateAttackScore(attack) {
  if (isMissedAttack(attack)) return 0;
  if (!isNumber(attack.stars) || !isNumber(attack.townhallLevel) || !isNumber(attack.opponentTownhallLevel)) {
    return null;
  }
  return (10 + (attack.opponentTownhallLevel - attack.townhallLevel) + (2 * attack.stars)) / 2;
}

export function calculatePlayerStatistics(attacks) {
  const performed = attacks.filter((attack) => !isMissedAttack(attack) && isNumber(attack.stars));
  const allScored = attacks.map((attack) => calculateAttackScore(attack)).filter(isNumber);
  const performedScores = performed.map((attack) => calculateAttackScore(attack)).filter(isNumber);
  const averagePerformedScore = average(performedScores);
  const stars = performed.map((attack) => attack.stars);
  const totalStars = stars.reduce((sum, value) => sum + value, 0);
  const destruction = performed.map((attack) => attack.destructionPercentage).filter(isNumber);
  const threeStars = stars.filter((value) => value === 3).length;
  const twoStars = stars.filter((value) => value === 2).length;
  const oneStar = stars.filter((value) => value === 1).length;
  const zeroStars = stars.filter((value) => value === 0).length;
  const deviation = average(stars.map((value) => Math.abs(value - (average(stars) ?? 0))));
  const recordedDays = new Set(attacks
    .map((attack) => attack.day)
    .filter((day) => Number.isInteger(day) && day >= 1 && day <= 7));
  const absentDays = recordedDays.size ? 7 - recordedDays.size : 0;
  const recordedScore = allScored.length ? sum(allScored) : null;

  return {
    attacks: performed.length,
    misses: attacks.filter(isMissedAttack).length,
    totalStars,
    averageStars: average(stars),
    totalDestruction: destruction.length ? sum(destruction) : null,
    averageDestruction: average(destruction),
    threeStars,
    twoStars,
    oneStar,
    zeroStars,
    threeStarPercentage: performed.length ? (threeStars / performed.length) * 100 : null,
    consistency: stars.length ? Math.max(0, (1 - (deviation / 1.5)) * 100) : null,
    performanceScore: recordedScore,
    rectifiedScore: recordedScore === null
      ? null
      : recordedScore + (averagePerformedScore === null ? 0 : absentDays * averagePerformedScore * 0.8),
  };
}

export function calculateDailyPerformanceScores(attacks) {
  const scoreRows = Array.from({ length: 7 }, () => []);
  for (const attack of attacks) {
    if (!Number.isInteger(attack.day) || attack.day < 1 || attack.day > 7) continue;
    const score = calculateAttackScore(attack);
    if (isNumber(score)) scoreRows[attack.day - 1].push(score);
  }
  const days = scoreRows.map((scores) => scores.length ? sum(scores) : null);
  const stats = calculatePlayerStatistics(attacks);
  return {
    days,
    totalPerformanceScore: stats.performanceScore,
    standardScore: stats.performanceScore,
    rectifiedScore: stats.rectifiedScore,
  };
}

export function calculateClanStatistics(attacks) {
  const days = new Set(attacks.map((attack) => attack.day).filter(isNumber));
  const players = new Set(attacks.map((attack) => attack.playerTag || attack.playerName).filter(Boolean));
  const stats = calculatePlayerStatistics(attacks);
  return {
    recordedWarDays: days.size,
    players: players.size,
    attacks: stats.attacks,
    misses: stats.misses,
    stars: stats.totalStars,
  };
}

export function groupPlayerAttacks(attacks) {
  const players = new Map();
  for (const attack of attacks) {
    const identity = attack.playerTag || `${attack.clanTag || ""}:${(attack.playerName || "unknown").toLowerCase()}`;
    if (!players.has(identity)) {
      players.set(identity, {
        id: identity,
        name: attack.playerName || "Unknown player",
        tag: attack.playerTag,
        attacks: [],
      });
    }
    players.get(identity).attacks.push(attack);
  }
  return [...players.values()];
}

export function sortLeaderboard(rows, key, direction = "desc") {
  const multiplier = direction === "asc" ? 1 : -1;
  return [...rows].sort((left, right) => {
    const a = left[key];
    const b = right[key];
    if (!isNumber(a) && !isNumber(b)) return left.playerName.localeCompare(right.playerName);
    if (!isNumber(a)) return 1;
    if (!isNumber(b)) return -1;
    return ((a - b) * multiplier) || left.playerName.localeCompare(right.playerName);
  });
}

export function formatPercent(value) {
  return isNumber(value) ? `${value.toFixed(1)}%` : "—";
}

export function formatNumber(value, digits = 2) {
  return isNumber(value) ? value.toFixed(digits) : "—";
}

export function formatMissing(value) {
  return value === null || value === undefined || value === "" ? "—" : String(value);
}

function average(values) {
  return values.length ? sum(values) / values.length : null;
}

function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}
