import * as L from '../src/loot.js';
import * as A from '../src/achievements.js';
const fail = (m) => { console.log('FAIL', m); process.exitCode = 1; };
// Every achievement's reward is a real box type and tier
for (const [id, a] of Object.entries(A.ACHIEVEMENTS)) if (a.reward && (!L.BOX_TYPES[a.reward.type] || !(a.reward.tier >= 0 && a.reward.tier <= 5))) fail(`bad reward ${id}`);
// Every pool item exists
for (const [k, b] of Object.entries(L.BOX_TYPES)) for (const i of b.pool) if (!L.ITEMS[i]) fail(`pool ${k} has ${i}`);
// Award once only
const hero = { money: 0, potions: 0, armor: 0, items: [] };
if (!A.award(hero, 'welcome') || A.award(hero, 'welcome') || hero.boxes.length !== 1) fail('award once');
if (A.award(hero, 'died') === null || hero.boxes.length !== 1) fail('no-reward achievement');
// On phones the achievement waits in the folder, and its box comes only when it is claimed
const phone = { money: 0, potions: 0, armor: 0, items: [], boxes: [] };
if (!A.award(phone, 'welcome', { defer: true }) || phone.boxes.length !== 0 || phone.unseenAchievements.join() !== 'welcome') fail('deferred award');
A.award(phone, 'died', { defer: true });
if (A.award(phone, 'welcome', { defer: true }) || phone.unseenAchievements.length !== 2) fail('deferred award once');
const claimed = A.claimUnseen(phone);
if (claimed.map((a) => a.id).join() !== 'welcome,died' || phone.boxes.length !== 1 || phone.unseenAchievements.length !== 0) fail('claim unseen');
if (A.claimUnseen(phone).length !== 0 || phone.boxes.length !== 1) fail('claim twice');
// The folder lists everything earned, newest first, and marks what was earned since it was last read
if (A.earnedAchievements({}).length !== 0) fail('empty folder');
if (A.earnedAchievements(phone).map((a) => `${a.id}:${a.isNew}`).join() !== 'died:true,welcome:true') fail('folder order');
A.markAchievementsRead(phone);
A.award(phone, 'firstDoor');
if (A.earnedAchievements(phone).map((a) => `${a.id}:${a.isNew}`).join() !== 'firstDoor:true,died:false,welcome:false') fail('folder new marks');
if (A.earnedAchievements({ achievements: { retired: true, welcome: true } }).map((a) => a.id).join() !== 'welcome') fail('folder skips unknown');
// Boxes: tiers give more, items never duplicate, never above tier+1
let avg = []; for (let t = 0; t < 6; t++) { let m = 0, n = 0, items = 0; for (let k = 0; k < 2000; k++) { const c = L.rollBox({ type: 'adventurer', tier: t }); m += c.money; items += c.items.length; for (const i of c.items) if (L.ITEMS[i].tier > t + 1) fail('item tier too high'); if (new Set(c.items).size !== c.items.length) fail('dup in box'); } avg.push([L.TIERS[t], Math.round(m / 2000), (items / 2000).toFixed(2)]); }
for (let t = 1; t < 6; t++) if (avg[t][1] <= avg[t - 1][1]) fail('money not increasing');
// Owned items are not handed out again
const owned = Object.keys(L.ITEMS).filter((k) => k !== 'crown');
for (let k = 0; k < 200; k++) { const c = L.rollBox({ type: 'trinket', tier: 5 }, owned); if (c.items.some((i) => owned.includes(i))) fail('gave an owned item'); }
// Apply and bonuses
const h = { money: 0, potions: 0, caltrops: 0, armor: 9, items: ['cape', 'ring'] };
L.applyBox(h, { money: 100, potions: 2, caltrops: 5, enchant: 7, armor: 5, items: ['goggles'] }, 10);
if (h.money !== 100 || h.potions !== 2 || h.enchant !== L.MAX_ENCHANT || h.armor !== 10 || L.itemBonus(h, 'dodge') !== 4 || L.itemBonus(h, 'toHit') !== 3) fail('apply/bonus');
h.items.push('pendant'); if (L.useRevive(h) !== L.ITEMS.pendant.name || L.useRevive(h) !== null) fail('revive once');
console.log(JSON.stringify(avg), process.exitCode ? 'some failed' : 'all loot checks passed', Object.keys(A.ACHIEVEMENTS).length, 'achievements', Object.keys(L.ITEMS).length, 'items');
