import * as C from '../src/character.js';
import { shopOffers } from '../src/shop.js';
const fail = (m) => { console.log('FAIL', m); process.exitCode = 1; };
// Class setup
for (const calling of ['warrior', 'mage', 'cleric', 'rogue']) {
  const h = C.rollCharacter(Math.random, calling);
  if (h.calling !== calling || h.weapon !== C.CALLINGS[calling].weapon) fail(`${calling} setup`);
  if (Object.keys(h.skills).join() !== C.CALLINGS[calling].skills.join()) fail(`${calling} skills`);
}
// The Rogue: a short sword trained by Bladecraft, and a bag of caltrops and rope to start with
const r = C.rollCharacter(Math.random, 'rogue');
if (r.weapon !== 'shortSword' || C.weaponOf(r).sides !== 6 || !C.weaponOf(r).blade) fail('rogue short sword');
r.skills.bladecraft.level = 3; if (C.weaponBonus(r) !== 3 || C.weaponSkillLevel(r) !== 3) fail('short sword uses Bladecraft');
if (r.caltrops !== 10 || r.snares !== 5) fail('rogue starting kit');
if (!r.skills.lockPicking || C.SKILLS.lockPicking.chance.length !== C.SKILLS.lockPicking.maxLevel) fail('lock picking');
r.skills.lockPicking.level = 0; if (C.pickLockChance(r, 'simple') !== 0) fail('no lock picking without the skill');
r.skills.lockPicking.level = 1; if (C.pickLockChance(r, 'simple') !== 50 || C.pickLockChance(r, 'masterwork') !== 5 || C.pickLockChance(r, 'adamant') !== 0) fail('lock odds');
C.setCalling(r, 'warrior'); if (r.caltrops !== 0 || r.snares !== 0) fail('changing class drops the rogue kit');
// Fire needs Magecraft, Healing needs Prayer
const m = C.rollCharacter(Math.random, 'mage');
m.scores = { ...m.scores, knowledge: 9, willpower: 20, thought: 20 }; C.applyScores(m);
if (m.skills.magecraft.level !== 0 || m.skills.fireControl.level !== 0) fail('fire without magecraft');
m.scores.knowledge = 10; C.applyScores(m);
if (m.skills.magecraft.level !== 1 || m.skills.fireControl.level !== 1) fail('magecraft and fire at 10/13/12');
// Weapons
const w = C.rollCharacter(Math.random, 'warrior'); w.skills.longSword.level = 3;
const cl = C.rollCharacter(Math.random, 'cleric'); cl.skills.warHammer.level = 4;
if (C.weaponBonus(w) !== 3 || C.weaponBonus(cl) !== 5 || C.weaponOf(cl).sides !== 8) fail('weapon bonus');
m.skills.staff.level = 7; if (C.weaponBonus(m) !== 8 || C.weaponSkillLevel(m) !== 7) fail('staff bonus');
// Spells
if (C.spellChance(0) !== 50 || C.spellChance(10) !== 100 || C.spellChance(20) !== 100 || C.spellChance(3, 2) !== 45 || C.spellChance(0, 9) !== 0) fail('spell chance');
m.skills.magecraft.level = 6; if (C.mysticBolts(m) !== 12) fail('bolts (book: 12 at level 6)');
m.skills.fireControl.level = 6; const f = C.flameSpurt(m); if (f.bonus !== 6 || f.seconds !== 7) fail('flame spurt (book: 1d6+7 at level 6... see note)');
// Shop: mage offered Magecraft training, not Long Sword; warrior can learn Magecraft
const mOffers = shopOffers(m, 1).map(o => o.id);
if (mOffers.includes('train-longSword') || mOffers.includes('train-warHammer')) fail('mage offered other weapons');
const wOffers = shopOffers(w, 1);
const learnMagic = wOffers.find(o => o.id === 'train-magecraft'); const learnFire = wOffers.find(o => o.id === 'train-fireControl');
if (!learnMagic) fail('warrior cannot learn magecraft');
if (!learnFire || learnFire.available || !/Magecraft/.test(learnFire.reason ?? '')) fail(`fire should need magecraft: ${learnFire?.reason}`);
// Builds never overspend
for (let k = 0; k < 500; k++) for (const c of ['warrior','mage','cleric','rogue']) { const h = C.rollCharacter(Math.random, c); C.applyClassBuild(h); if (C.pointsLeft(h) < 0) fail('overspent'); }
// Male and female heroes: each class has its usual body (its old one-body model), and either can be picked.
{
  if (C.rollCharacter(Math.random, 'mage').body !== 'female' || C.rollCharacter(Math.random, 'warrior').body !== 'male') fail('usual bodies');
  const h = C.rollCharacter(Math.random, 'warrior', 'female');
  if (h.body !== 'female' || !h.name) fail('a female warrior');
  C.setBody(h, 'male', () => 0);
  if (h.body !== 'male' || h.name !== 'Rarg') fail('setBody names to match');
  if (C.setBody({}, 'robot').body !== 'male') fail('unknown body');
}
console.log(process.exitCode ? 'some failed' : 'all class checks passed');
