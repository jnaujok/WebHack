import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
const root = fileURLToPath(new URL('..', import.meta.url)); // the project folder
const { itemIcon, potionIcon, weaponIcon, boxIcon, offerIcon } = await import(join(root, 'src/icons.js'));
const { ITEMS, BOX_TYPES } = await import(join(root, 'src/loot.js'));
const { POTIONS } = await import(join(root, 'src/potions.js'));
const { WEAPONS, rollCharacter: createHero, ARMORS } = await import(join(root, 'src/character.js'));
const { shopOffers } = await import(join(root, 'src/shop.js'));
let fails = 0;
const check = (label, u) => { if (!u || !existsSync(join(root, 'public', u))) { fails++; console.log('MISSING', label, u); } };
for (const k of Object.keys(ITEMS)) check('item ' + k, itemIcon(k));
for (const k of Object.keys(POTIONS)) check('potion ' + k, potionIcon(k));
for (const k of Object.keys(WEAPONS)) check('weapon ' + k, weaponIcon(k));
for (const t of Object.keys(BOX_TYPES)) { check('box ' + t, boxIcon({ type: t, tier: 0 })); check('box open ' + t, boxIcon({ type: t, tier: 0 }, true)); }
const ids = new Set();
for (const depth of [1, 3, 6, 10]) for (const armor of [0, 4, 8]) for (const weapon of Object.keys(WEAPONS)) {
    const hero = createHero ? createHero() : null;
    if (!hero) break;
    hero.money = 1e9; hero.armor = Math.min(armor, ARMORS.length - 2); hero.weapon = weapon;
    for (const o of shopOffers(hero, depth)) { ids.add(o.id); check('offer ' + o.id, offerIcon(o, hero)); }
}
console.log({ fails, offers: ids.size });
if (fails) process.exitCode = 1;
