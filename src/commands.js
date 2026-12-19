import { silentMessage } from './notifications.js';
import * as api from './fcapi.js';
import * as fmt from './format.js';
import { getChannel, updateChannel, removeChannel } from './store.js';

export const VERSION = '1.0.0';
const PREFIX = '!fc';

const HELP = [
  '**Fantasy Critic** - fantasy league for video games, linked to [fantasycritic.games](https://www.fantasycritic.games). Replies are silent.',
  '`!fc setleague <league url or id>` - link this channel to a public league',
  '`!fc removeleague` - unlink this channel',
  '`!fc league [year]` - standings',
  '`!fc options [year]` - league rules',
  '`!fc link [year]` - link to the league page',
  '`!fc pub <publisher or player name>` - a publisher\'s picks and score',
  '`!fc game <name>` - look up a game (shows who picked it)',
  '`!fc scores` - current standings and scores (same as `!fc league`)',
  '`!fc upcoming [today|week|month|all]` - upcoming releases for picked games',
  '`!fc top [count]` - top available games by projected points',
  '`!fc news [upcoming|recent] [today|week|month|all]` - league releases',
  '`!fc bids` / `!fc auctions` - public bids and special auctions',
  '`!fc settings` - show this channel\'s setup',
  '`!fc weekly on|off` - Monday releases summary',
  '`!fc setadmin @role` / `!fc clearadmin` - restrict who can change the setup (default: anyone)',
  'Live league updates (score changes, bid and drop results, new publishers, final standings) post here automatically once a league is linked.',
].join('\n');

const send = (message, text) => message.send(silentMessage(text));

async function canManage(message, chan) {
  const ids = (process.env.FC_ADMIN_IDS || '').split(',').filter(Boolean);
  if (ids.includes(message.author.id)) return true;
  if (!chan?.adminRoleId) return true;
  try {
    const guild = await message.client.guilds.fetch(message.guildId);
    if (guild.ownerId === message.author.id) return true;
    const member = await guild.members.fetch(message.author.id);
    return Boolean(member.roles?.has(chan.adminRoleId));
  } catch { return false; }
}

function splitYear(rest) {
  const m = rest.match(/(?:^|\s)(20\d\d)\s*$/);
  return m ? { text: rest.slice(0, m.index).trim(), year: Number(m[1]) } : { text: rest.trim(), year: null };
}

async function resolveLeague(chan, year) {
  const league = await api.getLeague(chan.leagueId);
  if (!league) return {};
  const y = year || chan.year || api.defaultYear(league);
  const ly = await api.getLeagueYear(chan.leagueId, y);
  return { league, year: y, ly };
}

/** Returns true when the message was a !fc command. */
export async function handleFc(message, { now = () => new Date() } = {}) {
  if (!message.guildId) return false; // guild channels only
  const content = (message.content || '').trim();
  const lower = content.toLowerCase();
  if (lower !== PREFIX && !lower.startsWith(`${PREFIX} `)) return false;
  const [, cmd = 'help', ...restParts] = content.split(/\s+/);
  const rest = restParts.join(' ');
  const c = cmd.toLowerCase();
  const chan = getChannel(message.channelId);

  try {
    if (c === 'help') return await send(message, HELP), true;
    if (c === 'version') return await send(message, `Fantasy Critic for Fluxer v${VERSION}`), true;

    if (['setleague', 'removeleague', 'setadmin', 'clearadmin', 'weekly'].includes(c) && !(await canManage(message, chan))) {
      await send(message, 'Only members with this channel\'s bot admin role can change the setup.');
      return true;
    }

    if (c === 'setleague') {
      const ref = api.parseLeagueRef(rest);
      if (!ref) return await send(message, 'Give me a league link or id, like `!fc setleague https://www.fantasycritic.games/league/<id>/2026`.'), true;
      let league;
      try { league = await api.getLeague(ref.id); } catch (e) {
        if (e.code === 'PRIVATE') return await send(message, 'That league is private. Only public leagues can be linked right now.'), true;
        throw e;
      }
      if (!league) return await send(message, 'I could not find that league, or it is private. Only public leagues can be linked right now.'), true;
      updateChannel(message.channelId, { leagueId: ref.id, leagueName: league.leagueName, year: ref.year, guildId: message.guildId, snapshot: null });
      await send(message, `Linked this channel to **${league.leagueName}**. I'll post league updates here. Try \`!fc league\`.`);
      return true;
    }
    if (c === 'removeleague') {
      await send(message, removeChannel(message.channelId) ? 'Unlinked this channel from its league.' : 'No league is linked to this channel.');
      return true;
    }
    if (c === 'setadmin') {
      if (!chan?.leagueId) return await send(message, 'Link a league first with `!fc setleague`.'), true;
      const role = (message.mentionRoles || [])[0] || (rest.match(/<@&(\d+)>/) || [])[1];
      if (!role) return await send(message, 'Mention a role: `!fc setadmin @role`.'), true;
      updateChannel(message.channelId, { adminRoleId: role });
      await send(message, 'Bot admin role set. Only that role (and the server owner) can change this channel\'s setup now.');
      return true;
    }
    if (c === 'clearadmin') {
      if (chan) updateChannel(message.channelId, { adminRoleId: null });
      await send(message, 'Bot admin role cleared. Anyone can change this channel\'s setup.');
      return true;
    }
    if (c === 'weekly') {
      if (!chan?.leagueId) return await send(message, 'Link a league first with `!fc setleague`.'), true;
      const on = /^(on|true|enable|yes)$/i.test(rest.trim());
      const off = /^(off|false|disable|no)$/i.test(rest.trim());
      if (!on && !off) return await send(message, 'Use `!fc weekly on` or `!fc weekly off`.'), true;
      updateChannel(message.channelId, { weekly: on });
      await send(message, `Weekly releases summary is ${on ? 'on (Mondays, around 9 AM Eastern)' : 'off'}.`);
      return true;
    }
    if (c === 'settings') {
      if (!chan?.leagueId) return await send(message, 'No league is linked here. Use `!fc setleague <league url or id>`.'), true;
      await send(message, [
        '**Fantasy Critic settings for this channel**',
        `League: ${chan.leagueName} (${api.SITE}/league/${chan.leagueId})`,
        `Year: ${chan.year || 'automatic'}`,
        `Weekly releases: ${chan.weekly ? 'on' : 'off'}`,
        `Bot admin role: ${chan.adminRoleId ? `<@&${chan.adminRoleId}>` : 'none (anyone can change setup)'}`,
      ].join('\n'));
      return true;
    }

    // Everything below needs a linked league.
    const needsLeague = ['scores', 'upcoming', 'top', 'available', 'league', 'options', 'link', 'pub', 'publisher', 'game', 'news', 'bids', 'auctions'];
    if (!needsLeague.includes(c)) return await send(message, 'Unknown command. Try `!fc help`.'), true;
    if (!chan?.leagueId) return await send(message, 'No league is linked here. Use `!fc setleague <league url or id>` first.'), true;

    const { text, year } = splitYear(rest);
    const r = await resolveLeague(chan, ['league', 'scores', 'options', 'link'].includes(c) ? (rest.match(/20\d\d/) ? Number(rest.match(/20\d\d/)[0]) : null) : year);
    if (!r.ly) return await send(message, `I couldn't load that league${r.year ? ` for ${r.year}` : ''} from Fantasy Critic. Try again in a bit.`), true;
    const { ly } = r;

    if (c === 'league' || c === 'scores') await send(message, fmt.formatLeague(ly));
    else if (c === 'options') await send(message, fmt.formatOptions(ly));
    else if (c === 'link') await send(message, fmt.leagueLink(chan.leagueId, r.year));
    else if (c === 'pub' || c === 'publisher') {
      if (!text) return await send(message, 'Which publisher? `!fc pub <publisher or player name>`'), true;
      const p = fmt.findPublisher(ly, text);
      await send(message, p ? fmt.formatPublisher(p, ly) : `No publisher or player matching "${text}" in this league.`);
    } else if (c === 'game') {
      if (!text) return await send(message, 'Which game? `!fc game <name>`'), true;
      const q = text.toLowerCase();
      const rows = fmt.leagueGameRows(ly).filter((g) => g.gameName?.toLowerCase().includes(q));
      let target;
      if (rows.length) {
        const first = rows[0].gameName.toLowerCase();
        const same = rows.filter((g) => g.gameName.toLowerCase() === first);
        target = { game: same[0], rows: same };
      } else {
        const all = (await api.getMasterGameYear(r.year)) || [];
        const hits = all.filter((g) => g.gameName?.toLowerCase().includes(q));
        hits.sort((a, b) => (a.gameName.toLowerCase() === q ? -1 : 0) - (b.gameName.toLowerCase() === q ? -1 : 0) || a.gameName.length - b.gameName.length);
        if (hits[0]) target = { game: hits[0], rows: [] };
      }
      if (!target) return await send(message, `I couldn't find a game matching "${text}".`), true;
      const extra = rows.length > 1 && target.rows.length ? '' : '';
      await send(message, fmt.formatGame(target.game, { rosterRows: target.rows, league: true }) + extra);
    } else if (c === 'top' || c === 'available') {
      const n = Math.min(Math.max(parseInt((rest.match(/\d+/) || [10])[0], 10) || 10, 1), 25);
      const all = (await api.getMasterGameYear(r.year)) || [];
      await send(message, fmt.formatTopAvailable(ly, all, { limit: n, now: now() }));
    } else if (c === 'news' || c === 'upcoming') {
      const words = rest.toLowerCase().split(/\s+/);
      const kind = c === 'upcoming' || !words.includes('recent') ? 'upcoming' : 'recent';
      const range = ['today', 'week', 'month', 'all'].find((w) => words.includes(w)) || 'all';
      const items = kind === 'recent' ? ly.gameNews?.recentGames : ly.gameNews?.upcomingGames;
      await send(message, fmt.formatReleases(items || [], { kind, range, now: now() }));
    } else if (c === 'bids') await send(message, fmt.formatBids(ly));
    else if (c === 'auctions') await send(message, fmt.formatAuctions(ly));
    return true;
  } catch (err) {
    console.error('fc command error:', err?.message || err);
    try { await send(message, 'Something went wrong talking to Fantasy Critic. Please try again in a moment.'); } catch { /* ignore */ }
    return true;
  }
}
