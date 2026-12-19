# Fantasy Critic for Fluxer

A Fluxer port of the Fantasy Critic Discord bot. It reads public leagues from the Fantasy Critic API. All replies are silent.

Commands use the `!fc` prefix: help, setleague <url>, removeleague, league [year], options, link, pub <name>, game <name>, news [upcoming|recent] [today|week|month|all], bids, auctions, settings, weekly on|off, setadmin @role, clearadmin.

Also: `!fc scores`, `!fc upcoming [today|week|month|all]`, `!fc top [count]` (top available games by projected points).

Limits: public leagues only; no conferences, trending, or top-available games.

Setup: copy `.env.example` to `.env`, set FLUXER_BOT_TOKEN, then `docker compose up -d --build`. Tests: `npm test`.
