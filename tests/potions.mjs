import * as P from '../src/potions.js';
import * as C from '../src/character.js';
import { shopOffers, buyOffer } from '../src/shop.js';
import { ITEMS, BOX_TYPES } from '../src/loot.js';
const fail = (m) => { console.log('FAIL', m); process.exitCode = 1; };
const h = C.rollCharacter(); h.health = h.maxHealth; h.potions = 0; h.flasks = {}; h.money = 100000;
// keys
if (P.potionForKey('1') !== 'antidote' || P.potionForKey('7') !== 'ox' || P.potionForKey('Q') !== null) fail('keys');
// add/remove
P.addPotion(h, 'antidote', 2); P.addPotion(h, 'healing'); if (P.potionCount(h, 'antidote') !== 2 || h.potions !== 1) fail('add');
if (!P.removePotion(h, 'antidote') || P.potionCount(h, 'antidote') !== 1 || P.removePotion(h, 'tonic')) fail('remove');
// vigor & ox
const max0 = h.maxHealth; P.drinkPermanent(h, 'vigor'); if (h.maxHealth !== max0 + 2) fail('vigor');
h.scores.stamina = 15; const before = h.maxHealth; let gained = 0; for (let k = 0; k < 12; k++) P.drinkPermanent(h, 'ox');
if (h.scores.stamina !== P.MAX_STAMINA) fail('ox cap'); gained = h.maxHealth - before;
if (gained !== C.staminaHealthBonus(25) - C.staminaHealthBonus(15)) fail(`ox health ${gained}`);
// shop: potions by depth, hardening
const ids = (d) => shopOffers(h, d).map((o) => o.id);
if (ids(1).includes('potion-vigor') || !ids(2).includes('potion-vigor') || ids(3).includes('potion-ox') || !ids(4).includes('potion-ox')) fail('stock by depth');
const rank0 = C.armorRank(h); for (let k = 0; k < 8; k++) { const o = shopOffers(h, 5).find((x) => x.id === 'harden'); if (o) buyOffer(o, h); }
if (h.armorEnchant !== C.MAX_ARMOR_ENCHANT || C.armorRank(h) !== rank0 + C.MAX_ARMOR_ENCHANT) fail('hardening');
// loot integrity
for (const [k, b] of Object.entries(BOX_TYPES)) for (const i of b.pool) if (!ITEMS[i]) fail(`pool ${k}:${i}`);
// random types sane
const seen = new Set(); for (let k = 0; k < 5000; k++) seen.add(P.randomPotionType(6)); if (seen.size !== 8) fail(`types ${[...seen]}`);
if ([...Array(2000)].some(() => P.randomPotionType(1) === 'ox')) fail('ox too shallow');
console.log(process.exitCode ? 'some failed' : `all potion checks passed (ox from stamina 15→25 adds ${gained} health)`);
