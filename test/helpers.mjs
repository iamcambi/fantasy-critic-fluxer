import { readFileSync } from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
process.env.FC_STATE_FILE = join(mkdtempSync(join(tmpdir(), 'fc-')), 'config.json');
export const fx = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), 'utf8'));
export const ID = '65e31f6e-6b50-4902-9ace-16979508ecb2';
export function installFetch(over = {}) {
  const calls = [];
  globalThis.fetch = async (url) => {
    const u = String(url); calls.push(u);
    const body = (o, status = 200) => ({ ok: status < 300, status, headers: { get: () => 'application/json' }, json: async () => o });
    if (over.fail) throw new Error('network down');
    if (u.includes('getLeagueYear')) return body(over.ly || fx('ly'));
    if (u.includes('getLeagueActions')) return body(over.actions || fx('actions'));
    if (u.includes('getLeague/')) return u.includes(ID) ? body(fx('league')) : { ok: false, status: 400, headers: { get: () => 'text/plain' } };
    if (u.includes('mastergameyear')) return body(fx('mg'));
    return { ok: false, status: 404, headers: { get: () => 'text/plain' } };
  };
  return calls;
}
export function mkMsg(content, { channel = 'chan', user = 'u1', roles = [], owner = 'owner' } = {}) {
  const sent = [];
  return {
    sent, content, channelId: channel, guildId: 'g', author: { id: user, bot: false }, mentionRoles: roles,
    client: { guilds: { fetch: async () => ({ ownerId: owner, members: { fetch: async () => ({ roles: { has: (r) => roles.includes(r) || false } }) } }) } },
    send: async (p) => { sent.push(p); return p; },
  };
}
