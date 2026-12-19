import 'dotenv/config';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { Client, Events } from '@fluxerjs/core';
import { handleFc } from './commands.js';
import { startUpdater } from './updater.js';

async function main() {
  const TOKEN = process.env.FLUXER_BOT_TOKEN;
  const API_ORIGIN = process.env.FLUXER_API_URL;
  if (!TOKEN || !API_ORIGIN) { console.error('Missing FLUXER_BOT_TOKEN or FLUXER_API_URL.'); process.exit(1); }
  let ready = false;
  if (process.env.HEALTH_PORT) {
    createServer((req, res) => { res.writeHead(ready ? 200 : 503); res.end(ready ? 'ok' : 'starting'); })
      .listen(Number(process.env.HEALTH_PORT));
  }
  const disc = await (await fetch(`${API_ORIGIN.replace(/\/+$/, '')}/.well-known/fluxer`)).json();
  const client = new Client({ instance: { ...disc.endpoints, api: disc.endpoints.api_public }, logLevel: 'info' });
  client.on(Events.Ready, () => {
    ready = true;
    startUpdater(client);
    console.log(`Fantasy Critic logged in as ${client.user.username}#${client.user.discriminator}`);
  });
  client.on(Events.Error, (e) => console.error('Client error:', e));
  client.on(Events.MessageCreate, async (message) => {
    if (!message.author?.id || message.author.bot) return;
    try { await handleFc(message); } catch (e) { console.error('handler', e?.message || e); }
  });
  const shutdown = async () => { try { await client.destroy(); } finally { process.exit(0); } };
  process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
  await client.login(TOKEN);
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main().catch((e) => { console.error(e); process.exit(1); });
