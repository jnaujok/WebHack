import { planMarket, STALL_ORDER } from '../src/market.js';
import { generateDungeon, canMove, EMPTY, ROOM } from '../src/dungeon.js';
import { planLevel } from '../src/combat.js';
import { shopOffers, offerKey, offerIndex } from '../src/shop.js';
import { rollCharacter } from '../src/character.js';
const fail = (m) => { console.log('FAIL', m); process.exitCode = 1; };
for (let k = 0; k < 300; k++) {
  const d = generateDungeon(); const s = d.rooms[0]; const start = { i: s.x + (s.width >> 1), j: s.y + (s.height >> 1) };
  const plan = planLevel(d, 0, start); const m = planMarket(d, plan.shopRoom); const r = d.rooms[plan.shopRoom];
  if (new Set(m.merchants.flatMap((x) => x.sells)).size !== STALL_ORDER.length) fail('not all stalls sold');
  // Every room square not taken by a merchant must still be reachable from every doorway (nothing walled off).
  const blocked = new Set(m.merchants.map((x) => `${x.i},${x.j}`));
  const cells = []; for (let i = r.x; i < r.x + r.width; i++) for (let j = r.y; j < r.y + r.height; j++) if (!blocked.has(`${i},${j}`)) cells.push([i, j]);
  const seen = new Set([`${cells[0]}`]); const q = [cells[0]];
  while (q.length) { const [i, j] = q.shift(); for (const [di, dj] of [[1,0],[-1,0],[0,1],[0,-1]]) { const n = [i + di, j + dj]; const key = `${n}`; if (!seen.has(key) && !blocked.has(`${n[0]},${n[1]}`) && n[0] >= r.x && n[0] < r.x + r.width && n[1] >= r.y && n[1] < r.y + r.height) { seen.add(key); q.push(n); } } }
  if (seen.size !== cells.length) fail('merchants wall off part of the market');
  for (const x of m.merchants) if (d.grid[x.i][x.j] !== ROOM) fail('merchant stands off the room\'s floor');
  for (const x of m.merchants) { const back = [x.i + x.dir[0], x.j + x.dir[1]]; if (canMove(d, x.i, x.j, ...x.dir)) fail('merchant stands in front of a doorway'); }
  if (m.guild) for (const [i, j] of m.guild.cells) if (canMove(d, i, j, ...m.guild.dir)) fail('guild arch over a doorway');
}
// keys
if (offerKey(9) !== 'A' || offerKey(13) !== 'F' || offerIndex('e') !== null || offerIndex('a') !== 9) fail('letter keys');
const h = rollCharacter(); h.money = 1e6; const all = shopOffers(h, 5);
if (all.some((o) => o.stall === 'all')) fail(`untagged offer ${all.find((o) => o.stall === 'all').id}`);
console.log(process.exitCode ? 'some failed' : 'all market checks passed (300 markets: every stall sold, no square walled off, no doorway blocked)');
