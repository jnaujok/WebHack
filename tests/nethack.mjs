import { MONSTER_TYPES, monsterType, scaleMonsterType, rollLoot } from '../src/combat.js';
import { ACHIEVEMENTS } from '../src/achievements.js';
import { BOX_TYPES } from '../src/loot.js';
const fail = (m) => { console.log('FAIL', m); process.exitCode = 1; };
for (const [key, t] of Object.entries(MONSTER_TYPES)) {
  if (t.key !== key || monsterType(key) !== t || monsterType(t.name) !== t) fail(`lookup ${key}`);
  const s = scaleMonsterType(t, 4);
  if (!(s.maxHp > 0 && s.damage.sides > 0)) fail(`scale ${key}`);
  for (let k = 0; k < 100; k++) { const l = rollLoot(t); if (l.money < t.money[0] || l.money > t.money[1]) fail(`loot ${key}`); }
}
for (const [id, a] of Object.entries(ACHIEVEMENTS)) if (a.reward && !BOX_TYPES[a.reward.type]) fail(`reward ${id}`);
console.log(process.exitCode ? 'some failed' : `all ${Object.keys(MONSTER_TYPES).length} monster types check out; ${Object.keys(ACHIEVEMENTS).length} achievements`);
