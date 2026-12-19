import assert from 'node:assert/strict';
import { fx, ID, installFetch } from './helpers.mjs';
import { updateChannel, getChannel } from '../src/store.js';
import { snapshotOf, diffUpdates, batch, runUpdates } from '../src/updater.js';
installFetch();
const ly = fx('ly'); const actions = fx('actions'); const league = fx('league');
const snap = snapshotOf(ly, actions);
assert.deepEqual(diffUpdates(snap, ly, actions), [], 'no change -> no updates');
// score change
const ly2 = structuredClone(ly); const g = ly2.publishers[0].games.find((x) => x.criticScore != null); g.criticScore = 75.5; g.fantasyPoints = 5.5;
let d = diffUpdates(snap, ly2, actions); assert.equal(d.length, 1); assert.match(d[0], /Score update/);
// new action, new publisher, winner
const acts2 = [...actions, { publisherName: 'X', timestamp: '2099-01-01T00:00:00Z', actionType: 'Drop Successful', description: "Dropped game 'Y'", managerAction: false }];
d = diffUpdates(snap, ly, acts2); assert.equal(d.length, 1); assert.match(d[0], /Drop Successful/);
const ly3 = structuredClone(ly); ly3.publishers.push({ ...ly.publishers[0], publisherID: 'new', publisherName: 'Newbie', playerName: 'N', games: [] });
d = diffUpdates(snap, ly3, actions); assert.match(d[0], /New publisher: \*\*Newbie/);
const ly4 = structuredClone(ly); ly4.winningPublisherID = null; const s4 = snapshotOf(ly4, actions);
d = diffUpdates(s4, ly, actions, new Date('2027-01-02T12:00:00Z')); assert.match(d[0], /Final standings/);
assert.equal(diffUpdates(s4, ly, actions, new Date('2026-12-19T12:00:00Z')).length, 0, 'no final standings before the year ends');
assert.ok(batch(Array(200).fill('x'.repeat(100))).length <= 3, 'bursts are capped');
// runUpdates: baseline first, then only changes
updateChannel('c1', { leagueId: ID, guildId: 'g' });
const sent = [];
const sender = async (c, t) => sent.push([c, t]);
const deps = { getLeague: async () => league, fetchActions: async () => actions };
assert.equal(await runUpdates(sender, { ...deps, fetchLeagueYear: async () => ly }), 0, 'baseline posts nothing');
assert.ok(getChannel('c1').snapshot);
assert.equal(await runUpdates(sender, { ...deps, fetchLeagueYear: async () => ly }), 0);
assert.equal(await runUpdates(sender, { ...deps, fetchLeagueYear: async () => ly2 }), 1);
assert.equal(await runUpdates(sender, { ...deps, fetchLeagueYear: async () => ly2 }), 0, 'no repeats');
assert.equal(await runUpdates(sender, { ...deps, fetchLeagueYear: async () => { throw new Error('down'); } }), 0, 'outage is silent');
// weekly: Monday 2026-12-21 14:30Z = 9:30 ET
updateChannel('c1', { weekly: true });
const mon = new Date('2026-12-21T14:30:00Z');
assert.equal(await runUpdates(sender, { ...deps, fetchLeagueYear: async () => ly2, now: mon }), 1);
assert.equal(await runUpdates(sender, { ...deps, fetchLeagueYear: async () => ly2, now: mon }), 0, 'weekly once');
const tue = new Date('2026-12-22T15:00:00Z');
assert.equal(await runUpdates(sender, { ...deps, fetchLeagueYear: async () => ly2, now: tue }), 0);
console.log('updater ok');
