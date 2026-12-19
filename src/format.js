import { SITE } from './fcapi.js';

const MAX = 1800; // keep every message well under the platform limit

export const fmtPts = (n) => (n === null || n === undefined ? '-' : (Math.round(n * 100) / 100).toFixed(2));
export const fmtScore = (n) => (n === null || n === undefined ? 'no score yet' : (Math.round(n * 100) / 100).toFixed(2));

export function fmtDate(game) {
  const d = game.releaseDate || game.estimatedReleaseDate;
  if (!d) return 'TBA';
  const m = String(d).match(/^(\d{4})-(\d\d)-(\d\d)/);
  if (!m) return String(d);
  const dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

/** Cut a list of lines into messages that each fit under the length limit, with an overflow note. */
export function fit(lines, { max = MAX, more = (n) => `…and ${n} more.` } = {}) {
  const out = [];
  let len = 0;
  for (let i = 0; i < lines.length; i++) {
    if (len + lines[i].length + 1 > max) { out.push(more(lines.length - i)); break; }
    out.push(lines[i]); len += lines[i].length + 1;
  }
  return out.join('\n');
}

export const leagueLink = (id, year) => `${SITE}/league/${id}/${year}`;
export const conferenceLink = (id, year) => `${SITE}/conference/${id}/${year}`;

export const rankedPublishers = (ly) =>
  [...(ly.publishers || [])].sort((a, b) => (b.totalFantasyPoints ?? 0) - (a.totalFantasyPoints ?? 0));

export const yearFinished = (ly, now = new Date()) => Number(ly.year) < now.getUTCFullYear();

export function formatLeague(ly, now = new Date()) {
  const name = ly.league?.leagueName || 'League';
  const pubs = rankedPublishers(ly);
  const medal = ['1.', '2.', '3.'];
  const lines = [`**${name} - ${ly.year}**`];
  pubs.forEach((p, i) => {
    const games = (p.games || []).length;
    lines.push(`${medal[i] || `${i + 1}.`} **${p.publisherName}** (${p.playerName}) - ${fmtPts(p.totalFantasyPoints)} pts, projected ${fmtPts(p.totalProjectedPoints)}, ${games} game${games === 1 ? '' : 's'}`);
  });
  if (!pubs.length) lines.push('No publishers have joined this league year yet.');
  if (ly.winningPublisherID && yearFinished(ly, now)) {
    const w = pubs.find((p) => p.publisherID === ly.winningPublisherID);
    if (w) lines.push(`Winner: **${w.publisherName}**`);
  }
  lines.push(leagueLink(ly.leagueID, ly.year));
  return fit(lines);
}

const SYSTEMS = {
  SecretBidding: 'Secret bidding', PublicBidding: 'Public bidding', Standard: 'Standard',
  LowestProjectedPoints: 'Lowest projected points', EarliestBid: 'Earliest bid', OnlyNeedsScore: 'Only needs a score',
  MustBeReleased: 'Must be released', CaseByCase: 'Case by case', NoTrades: 'No trades',
};
const sys = (v) => SYSTEMS[v] || String(v ?? '-').replace(/([a-z])([A-Z])/g, '$1 $2');

export function formatOptions(ly) {
  const s = ly.settings || {};
  const drop = (n, unlimited) => (unlimited ? 'unlimited' : n);
  const lines = [
    `**${ly.league?.leagueName || 'League'} options - ${ly.year}**`,
    `Games per publisher: ${s.standardGames} (${s.counterPicks} counter pick${s.counterPicks === 1 ? '' : 's'})`,
    `Drops: any unreleased ${drop(s.unrestrictedReleaseStatusDroppableGames, s.unlimitedUnrestrictedReleaseStatusDroppableGames)}, will not release ${drop(s.willNotReleaseDroppableGames, s.unlimitedWillNotReleaseDroppableGames)}, will release ${drop(s.willReleaseDroppableGames, s.unlimitedWillReleaseDroppableGames)}`,
    `Bidding: ${s.enableBids ? `${sys(s.pickupSystem)}, minimum bid ${s.minimumBidAmount}` : 'disabled'}`,
    `Scoring: ${sys(s.scoringSystem)} - Trades: ${sys(s.tradingSystem)} - Tiebreak: ${sys(s.tiebreakSystem)}`,
    `Release rule: ${sys(s.releaseSystem)} - Ineligible games: ${sys(s.ineligibleGameSystem)}`,
  ];
  if (s.counterPickDeadline) lines.push(`Counter pick deadline: ${s.counterPickDeadline}`);
  const banned = s.tags?.banned || [];
  const req = s.tags?.required || [];
  lines.push(`Banned tags: ${banned.length ? banned.map(sys).join(', ') : 'none'}`);
  if (req.length) lines.push(`Required tags: ${req.map(sys).join(', ')}`);
  return fit(lines);
}

export function findPublisher(ly, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return null;
  const pubs = ly.publishers || [];
  return pubs.find((p) => p.publisherName?.toLowerCase() === q || p.playerName?.toLowerCase() === q)
    || pubs.find((p) => p.publisherName?.toLowerCase().includes(q) || p.playerName?.toLowerCase().includes(q))
    || null;
}

export function formatPublisher(p, ly) {
  const lines = [`**${p.publisherName}** (${p.playerName}) - ${p.year}`];
  lines.push(`Score: ${fmtPts(p.totalFantasyPoints)} pts - projected ${fmtPts(p.totalProjectedPoints)} - budget $${p.budget ?? 0}`);
  const games = [...(p.games || [])].sort((a, b) => Number(a.counterPick) - Number(b.counterPick));
  const picks = games.filter((g) => !g.counterPick);
  const counters = games.filter((g) => g.counterPick);
  const row = (g) => `- ${g.gameName} - ${g.criticScore != null ? `${fmtScore(g.criticScore)} critic, ${fmtPts(g.fantasyPoints)} pts` : `${fmtDate(g)}`}`;
  lines.push(`Picks (${picks.length}):`, ...(picks.length ? picks.map(row) : ['- none yet']));
  if (counters.length) lines.push(`Counter picks (${counters.length}):`, ...counters.map(row));
  const dropped = [(p.unrestrictedReleaseStatusGamesDropped || 0), (p.willNotReleaseGamesDropped || 0), (p.willReleaseGamesDropped || 0)];
  lines.push(`Drops used: ${dropped.join(' / ')} (any / will not release / will release)`);
  return fit(lines);
}

export function leagueGameRows(ly) {
  const rows = [];
  for (const p of ly.publishers || []) for (const g of p.games || []) rows.push({ ...g, publisherName: p.publisherName });
  return rows;
}

export function formatGame(g, { rosterRows = [], league = null } = {}) {
  const mg = g.masterGame || g;
  const lines = [`**${mg.gameName}**`];
  lines.push(`Release: ${fmtDate(mg)}${mg.isReleased ? ' (released)' : ''}`);
  lines.push(`Critic score: ${fmtScore(mg.criticScore)}${mg.criticScore != null ? ` - ${fmtPts(mg.fantasyPoints)} fantasy pts` : ''}`);
  if (mg.readableTags?.length) lines.push(`Tags: ${mg.readableTags.join(', ')}`);
  for (const r of rosterRows) lines.push(`${r.counterPick ? 'Counter-picked' : 'Picked'} by **${r.publisherName}**${r.fantasyPoints ? ` (${fmtPts(r.fantasyPoints)} pts)` : ''}`);
  if (league && !rosterRows.length) lines.push('Not on any roster in this league.');
  if (mg.openCriticSlug && mg.openCriticID) lines.push(`https://opencritic.com/game/${mg.openCriticID}/${mg.openCriticSlug}`);
  return fit(lines);
}

const startOfDayUTC = (d) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
export function inRange(dateStr, range, now = new Date()) {
  const m = String(dateStr || '').match(/^(\d{4})-(\d\d)-(\d\d)/);
  if (!m) return range === 'all';
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const today = startOfDayUTC(new Date(now.getTime() - 5 * 3600_000)); // US Eastern-ish "today"
  const day = 86400_000;
  if (range === 'today') return t === today;
  if (range === 'week') return Math.abs(t - today) < 7 * day;
  if (range === 'month') return Math.abs(t - today) < 31 * day;
  return true;
}

/** Releases grouped by date, mirroring the official /game-news command. */
export function formatReleases(items, { kind, range, now = new Date() }) {
  const picked = items.filter((i) => inRange(i.releaseDate || i.estimatedReleaseDate, range, now));
  const title = `**${kind === 'recent' ? 'Recent' : 'Upcoming'} releases${range === 'all' ? '' : ` (${range === 'week' ? 'this week' : range === 'month' ? 'this month' : 'today'})`}**`;
  if (!picked.length) return `${title}\nNothing to show.`;
  const byDate = new Map();
  for (const i of picked) {
    const k = fmtDate(i);
    if (!byDate.has(k)) byDate.set(k, []);
    byDate.get(k).push(i);
  }
  const lines = [title];
  for (const [date, games] of byDate) {
    lines.push(`__${date}__`);
    for (const g of games) {
      const sets = (g.leaguePublisherSets || []).map((s) => `${s.counterPick ? 'CP ' : ''}${s.publisherName}`);
      const score = g.masterGame?.criticScore != null ? ` - ${fmtScore(g.masterGame.criticScore)}` : '';
      lines.push(`- ${g.gameName}${score}${sets.length ? ` (${sets.join(', ')})` : ''}`);
    }
  }
  return fit(lines);
}

export function formatBids(ly) {
  const games = ly.publicBiddingGames || [];
  if (!games.length) return `**Public bids - ${ly.league?.leagueName || ''}**\nNo public bids right now. This only applies to leagues with public bidding during the public window.`;
  const lines = [`**Public bids this week - ${ly.league?.leagueName || ''}**`];
  for (const g of games) {
    const bids = (g.bids || g.publisherBids || []).map((b) => `${b.publisherName || b.publisher || '?'}${b.bidAmount != null ? ` $${b.bidAmount}` : ''}`);
    lines.push(`- ${g.gameName || g.masterGame?.gameName}${bids.length ? ` - ${bids.join(', ')}` : ''}`);
  }
  return fit(lines);
}

export function formatAuctions(ly) {
  const a = ly.activeSpecialAuctions || [];
  if (!a.length) return `**Special auctions - ${ly.league?.leagueName || ''}**\nNo special auctions are running.`;
  const lines = [`**Special auctions - ${ly.league?.leagueName || ''}**`];
  for (const x of a) lines.push(`- ${x.masterGameYear?.gameName || x.gameName || 'Game'}${x.scheduledEndTime ? ` - ends ${String(x.scheduledEndTime).slice(0, 16).replace('T', ' ')} UTC` : ''}`);
  return fit(lines);
}

export function formatAction(a) {
  const when = String(a.timestamp || '').slice(0, 10);
  return `${a.managerAction ? '[Manager] ' : ''}**${a.publisherName}** - ${a.actionType}: ${a.description} (${when})`;
}

/** Top available games: not released, not already a standard pick in the league, no banned tags, ranked by projected points. */
export function topAvailable(ly, masterGames, { limit = 10, now = new Date() } = {}) {
  const s = ly.settings || {};
  const banned = new Set(s.tags?.banned || []);
  const required = s.tags?.required || [];
  const taken = new Set();
  for (const r of leagueGameRows(ly)) {
    if (!r.counterPick && !r.removedTimestamp && r.masterGame?.masterGameID) taken.add(r.masterGame.masterGameID);
  }
  const today = now.toISOString().slice(0, 10);
  return (masterGames || [])
    .filter((g) => !g.isReleased && g.willRelease !== false && g.criticScore == null)
    .filter((g) => !(g.releaseDate && String(g.releaseDate).slice(0, 10) <= today))
    .filter((g) => !taken.has(g.masterGameID))
    .filter((g) => !(g.tags || []).some((t) => banned.has(t)))
    .filter((g) => required.every((t) => (g.tags || []).includes(t)))
    .sort((a, b) => (b.projectedFantasyPoints ?? -Infinity) - (a.projectedFantasyPoints ?? -Infinity))
    .slice(0, limit);
}

export function formatTopAvailable(ly, masterGames, opts = {}) {
  const limit = opts.limit || 10;
  const list = topAvailable(ly, masterGames, opts);
  if (!list.length) return 'No available games found.';
  const lines = [`**Top available games - ${ly.league?.leagueName || 'League'} ${ly.year}** (by projected points; checks tags and picks, not every custom rule)`];
  list.forEach((g, i) => {
    const proj = g.projectedFantasyPoints == null ? '-' : fmtPts(g.projectedFantasyPoints);
    lines.push(`${i + 1}. **${g.gameName}** - proj ${proj} pts - ${fmtDate(g)}${g.openCriticSlug ? '' : ''}`);
  });
  return fit(lines);
}
