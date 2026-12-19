// Thin client for the public Fantasy Critic API (https://www.fantasycritic.games/api).
// Only anonymous, read-only endpoints are used, so private leagues are not supported.
const BASE = process.env.FC_API_BASE || 'https://www.fantasycritic.games/api';
export const SITE = 'https://www.fantasycritic.games';

const GUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** Accepts a league URL (…/league/<id>/<year>) or a bare id. Returns { id, year } or null. */
export function parseLeagueRef(input) {
  const m = String(input || '').match(GUID);
  if (!m) return null;
  const yr = String(input).match(/\/(20\d\d)(?:[/?#]|$)/);
  return { id: m[0].toLowerCase(), year: yr ? Number(yr[1]) : null };
}

const cache = new Map();
export function clearCache() { cache.clear(); }

async function get(path, { ttl = 60_000, fetchImpl = fetch } = {}) {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < ttl) return hit.data;
  const res = await fetchImpl(`${BASE}/${path}`, {
    headers: { accept: 'application/json', 'user-agent': 'FantasyCriticFluxerBot/1.0' },
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 400 || res.status === 404) return null;
  if (res.status === 401 || res.status === 403) { const e = new Error('private'); e.code = 'PRIVATE'; throw e; }
  if (!res.ok) throw new Error(`Fantasy Critic API HTTP ${res.status}`);
  const type = res.headers.get('content-type') || '';
  if (!type.includes('json')) return null;
  const data = await res.json();
  cache.set(path, { at: Date.now(), data });
  return data;
}

export const getLeague = (id, o) => get(`league/getLeague/${id}`, o);
export const getLeagueYear = (id, year, o) => get(`league/getLeagueYear/?leagueID=${id}&year=${year}`, { ttl: 30_000, ...o });
export const getLeagueActions = (id, year, o) => get(`league/getLeagueActions/?leagueID=${id}&year=${year}`, { ttl: 30_000, ...o });
export const getMasterGameYear = (year, o) => get(`game/mastergameyear/${year}`, { ttl: 600_000, ...o });
export const getConference = (id, o) => get(`conference/getConference/${id}`, o);
export const getConferenceYear = (id, year, o) => get(`conference/getConferenceYear/?conferenceID=${id}&year=${year}`, o);

/** Default year: the current calendar year if the league has it, else its newest year. */
export function defaultYear(league, now = new Date()) {
  const years = (league?.years || []).map((y) => (typeof y === 'number' ? y : y.year)).filter(Boolean);
  const cur = now.getFullYear();
  if (years.includes(cur)) return cur;
  return years.length ? Math.max(...years) : cur;
}
