// Interface icons: the Ultimate RPG Items pack's (public/assets/models/rpg-items/icons, 128 px), and
// for things it has no icon for, our own renders in its style (public/assets/icons, made with
// /icon-studio.html; names starting "own/"). Pure lookups, so they can be tested in Node: each
// returns an icon URL, or null for none.
const DIR = '/assets/models/rpg-items/icons/';
const OWN_DIR = '/assets/icons/';
const url = (name) => (!name ? null : name.startsWith('own/') ? `${OWN_DIR}${name.slice(4)}.png` : `${DIR}${name}.png`);

// Special items (loot.js ITEMS).
const ITEM_ICONS = {
    socks: 'own/Socks', ring: 'Ring1', knuckles: 'Ring5', pouch: 'Pouch',
    wick: 'own/Candle', plaster: 'Parchment', hood: 'own/Hood', earplugs: 'own/Earplugs',
    battery: 'Crystal2', thornRing: 'Ring3', vest: 'Armor_Leather', flask: 'Potion6_Filled',
    holyWater: 'Potion1_Filled_Blue', lantern: 'own/Lantern', cape: 'own/Cape',
    goggles: 'own/Bifocals', pendant: 'Necklace1', heartstone: 'Heart', girdle: 'Armor_Metal2',
    mithril: 'Armor_Metal', trollHeart: 'Necklace3', dragonscale: 'Armor_Golden', crown: 'Crown',
};

// Potions (potions.js POTIONS), picked to match each one's glow colour.
const POTION_ICONS = {
    healing: 'Potion1_Filled_Red', antidote: 'Potion3_Filled', tonic: 'Potion1_Filled_Blue',
    stoneskin: 'Potion10_Filled', freeAction: 'Potion2_Filled', fireWard: 'Potion7_Filled',
    vigor: 'Potion4_Filled', ox: 'Potion9_Filled',
};

// Weapons (character.js WEAPONS).
const WEAPON_ICONS = { longSword: 'Sword', staff: 'own/Staff', warHammer: 'Hammer_Double', shortSword: 'Dagger' };

export const itemIcon = (key) => url(ITEM_ICONS[key]);
export const potionIcon = (type) => url(POTION_ICONS[type]);
export const weaponIcon = (key) => url(WEAPON_ICONS[key]);
/** A loot box: closed until it is opened. The troll's box is the one full of gold. */
export const boxIcon = (box, open = false) => url(box?.type === 'troll' ? 'Chest_Ingots' : open ? 'Chest_Open' : 'Chest_Closed');

/** A shop offer's icon, from its id (shop.js). `hero` is used for sharpening (the weapon carried). */
export function offerIcon(offer, hero) {
    const id = offer.id;
    if (id === 'sharpen') return weaponIcon(hero?.weapon ?? 'longSword');
    if (id.startsWith('weapon-')) return weaponIcon(id.slice(7));
    if (id.startsWith('clothing-')) return itemIcon(id.slice(9));
    if (id === 'draught') return potionIcon('healing');
    if (id.startsWith('potion-')) return potionIcon(id.slice(7));
    if (id === 'harden') return url('Potion11_Filled'); // the merchant's foul-smelling oil
    if (id === 'armor') return url(armorIcon(hero?.armor + 1));
    if (id === 'light') return url(hero?.light + 1 >= 3 ? 'own/Lantern' : 'own/Torch'); // LIGHTS: torches, then lanterns
    if (id === 'caltrops') return url('Dart');
    if (id === 'rope') return url('Bag');
    if (id === 'sell-garbage') return url('Coin_Skull');
    if (id.startsWith('train-')) return url('Book1_Open');
    return null;
}

// Armor (character.js ARMORS, by index): leathers, then mail, then plate.
function armorIcon(index) {
    if (!(index >= 0)) return null;
    if (index <= 2) return 'Armor_Leather';
    if (index <= 7) return 'Armor_Metal';
    return 'Armor_Metal2';
}
