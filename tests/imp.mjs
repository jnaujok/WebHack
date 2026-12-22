import { MONSTER_TYPES, spawnMonsters, planLevel, scaleMonsterType, rollLoot } from '../src/combat.js';
import { generateDungeon } from '../src/dungeon.js';
import { isUnholy, dodgeScore, rollCharacter, applyScores } from '../src/character.js';
const counts = {};
for (let k = 0; k < 300; k++) {
  const d = generateDungeon(); const s = d.rooms[0]; const start = { i: s.x + (s.width >> 1), j: s.y + (s.height >> 1) };
  for (const m of spawnMonsters(d, planLevel(d, 0, start), start, 1)) counts[m.type.name] = (counts[m.type.name] ?? 0) + 1;
}
const total = Object.values(counts).reduce((a, b) => a + b, 0);
const share = Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, (v / total).toFixed(2)]));
const imp = MONSTER_TYPES.imp;
const hero = rollCharacter(); applyScores?.(hero); hero.skills.prayer = { level: 2, checks: 0, ready: false };
const checks = {
  share,
  unholy: { imp: isUnholy(imp), skeleton: isUnholy(MONSTER_TYPES.skeleton), goblin: isUnholy(MONSTER_TYPES.goblin) },
  dodgeVsImpHigher: dodgeScore(hero, imp) > dodgeScore(hero, MONSTER_TYPES.goblin),
  impDepth4: { hp: scaleMonsterType(imp, 4).maxHp, attack: scaleMonsterType(imp, 4).attack },
  lootInRange: Array.from({ length: 2000 }, () => rollLoot(imp)).every((l) => l.money >= imp.money[0] && l.money <= imp.money[1]),
};
console.log(JSON.stringify(checks));
// Imps are about 4% of floor 1 (they come singly, and most of the rest in packs). Unseeded floors swing that by
// some 0.3 points a run, so the check is on the unrounded share with room to spare.
if (!(counts.imp / total > 0.025 && checks.unholy.imp && checks.unholy.skeleton && !checks.unholy.goblin && checks.dodgeVsImpHigher && checks.lootInRange)) process.exit(1);
