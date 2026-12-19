import * as api from './fcapi.js';
import * as fmt from './format.js';
import { silentMessage } from './notifications.js';
import { load, updateChannel } from './store.js';

/** Build the comparable snapshot of a league year. */
export function snapshotOf(ly, actions) {
  const scores = {};
  for (const p of ly.publishers || []) for (const g of p.games || []) scores[g.publisherGameID] = g.criticScore ?? null;
  return {
    scores,
    publishers: (ly.publishers || []).map((p) => p.publisherID),
    lastAction: (actions || []).reduce((m, a) => (a.timestamp > m ? a.timestamp : m), ''),
    messages: (ly.managerMessages || []).map((m) => m.messageID || m.timestamp || JSON.stringify(m)),
    winner: ly.winningPublisherID || null,
  };
}

/** Compare a previous snapshot to current data; returns message strings (no I/O). */
export function diffUpdates(prev, ly, actions, now = new Date()) {
  const out = [];
  const byGame = new Map();
  for (const p of ly.publishers || []) for (const g of p.games || []) byGame.set(g.publisherGameID, { g, p });
  for (const [id, { g, p }] of byGame) {
    const before = prev.scores[id];
    if (g.criticScore != null && before !== g.criticScore) {
      out.push(`Score update: **${g.gameName}** (${g.counterPick ? 'counter pick by ' : ''}${p.publisherName}) - critic score ${fmt.fmtScore(g.criticScore)}, ${fmt.fmtPts(g.fantasyPoints)} pts${before != null ? ` (was ${fmt.fmtScore(before)})` : ''}`);
    }
  }
  for (const a of [...(actions || [])].sort((x, y) => x.timestamp.localeCompare(y.timestamp))) {
    if (a.timestamp > prev.lastAction) out.push(fmt.formatAction(a));
  }
  for (const p of ly.publishers || []) {
    if (!prev.publishers.includes(p.publisherID)) out.push(`New publisher: **${p.publisherName}** (${p.playerName}) joined the league.`);
  }
  for (const m of ly.managerMessages || []) {
    const key = m.messageID || m.timestamp || JSON.stringify(m);
    if (!prev.messages.includes(key)) out.push(`League manager message: ${m.messageContent || m.message || ''}`.trim());
  }
  if (ly.winningPublisherID && fmt.yearFinished(ly, now) && ly.winningPublisherID !== prev.winner) out.push(`Final standings are in.\n${fmt.formatLeague(ly, now)}`);
  return out;
}

/** Cap a burst so a big change never floods a channel. */
export function batch(updates, max = 1800) {
  const msgs = []; let cur = '';
  for (const u of updates) {
    if ((cur + '\n' + u).length > max) { if (cur) msgs.push(cur); cur = u; } else cur = cur ? `${cur}\n${u}` : u;
  }
  if (cur) msgs.push(cur);
  if (msgs.length > 3) return [...msgs.slice(0, 2), `${msgs.slice(2).join('\n').slice(0, 1500)}\n(…more updates on the site)`];
  return msgs;
}

export async function runUpdates(sender, { fetchLeagueYear = api.getLeagueYear, fetchActions = api.getLeagueActions, getLeague = api.getLeague, now = new Date() } = {}) {
  const state = load();
  let posted = 0;
  for (const [channelId, chan] of Object.entries(state.channels)) {
    if (!chan.leagueId) continue;
    try {
      const league = await getLeague(chan.leagueId);
      if (!league) continue;
      const year = chan.year || api.defaultYear(league, now);
      const ly = await fetchLeagueYear(chan.leagueId, year);
      if (!ly) continue;
      const actions = (await fetchActions(chan.leagueId, year)) || [];
      const patch = {};
      if (!chan.snapshot) {
        patch.snapshot = snapshotOf(ly, actions); // first run: baseline only, never announce history
      } else {
        const updates = diffUpdates(chan.snapshot, ly, actions);
        for (const m of batch(updates)) { await sender(channelId, m); posted++; }
        patch.snapshot = snapshotOf(ly, actions);
      }
      // Weekly releases: Mondays from 9 AM Eastern, once per week.
      if (chan.weekly) {
        const et = new Date(now.toLocaleString('en-US', { timeZone: 'America/New_York' }));
        const key = `${et.getFullYear()}-${et.getMonth() + 1}-${et.getDate()}`;
        if (et.getDay() === 1 && et.getHours() >= 9 && chan.lastWeekly !== key) {
          await sender(channelId, fmt.formatReleases(ly.gameNews?.upcomingGames || [], { kind: 'upcoming', range: 'week', now }));
          patch.lastWeekly = key; posted++;
        }
      }
      updateChannel(channelId, patch);
    } catch (err) {
      console.error(`Update check failed for channel ${channelId}:`, err?.message || err);
    }
  }
  return posted;
}

let timer = null;
export function startUpdater(client) {
  if (timer) clearInterval(timer);
  const sender = async (channelId, text) => {
    const ch = await client.channels.fetch(channelId);
    await ch.send(silentMessage(text));
  };
  const ms = Number(process.env.FC_UPDATE_INTERVAL_MS || 300_000);
  timer = setInterval(() => runUpdates(sender).catch((e) => console.error('updater', e?.message || e)), ms);
  setTimeout(() => runUpdates(sender).catch(() => {}), 15_000); // baseline soon after boot
}
