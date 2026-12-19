import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const file = () => process.env.FC_STATE_FILE || fileURLToPath(new URL('../data/config.json', import.meta.url));

export function load() {
  try { return JSON.parse(readFileSync(file(), 'utf8')); } catch { return { channels: {} }; }
}
export function save(state) {
  const f = file();
  mkdirSync(dirname(f), { recursive: true });
  const tmp = `${f}.tmp`;
  writeFileSync(tmp, JSON.stringify(state));
  renameSync(tmp, f);
}
export function getChannel(channelId) { return load().channels[channelId] || null; }
export function updateChannel(channelId, patch) {
  const s = load();
  s.channels[channelId] = { ...(s.channels[channelId] || {}), ...patch };
  save(s);
  return s.channels[channelId];
}
export function removeChannel(channelId) {
  const s = load();
  const had = Boolean(s.channels[channelId]);
  delete s.channels[channelId];
  save(s);
  return had;
}
