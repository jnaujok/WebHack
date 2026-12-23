// Pure game rules: monster types, spawning, line of sight and pathfinding.
// (Attack and damage rolls follow the DragonSpawn rules in character.js.)
// No three.js / DOM dependencies, so it can be tested in Node.
import { canMove } from './dungeon.js';
import { BANDS, LOOP, bandFor } from './depth-bands.js';
import { DEEP_MONSTERS } from './deep-monsters.js';
import { isRerun, rerunType, twistedType } from './reruns.js';
import { ARENA_SIZE, BOSSES, bossKeyFor, shuffleSquares, helpSquares } from './bosses.js';

// Monsters as DragonSpawn-style stat blocks: health, dodge, attack bonus (added to the d20),
// damage dice (+ bonus), and armor rank. `acid` attacks only count half of the target's armor;
// `blade` weapons can be parried with Bladecraft; `undead` and `fiend` are affected by prayer.
// The guidebook has no bestiary, so these stat blocks are the GM's call; the ones marked NetHack
// are adapted from NetHack 3.6's monster list (NethackMonsters.md) into DragonSpawn terms.
// level: the NetHack monster's base level (from NethackMonsters.md), which sets the floors it
// appears on (see spawnDepths). minDepth: shallowest floor for the game's own monsters.
// pack: [min, max] that spawn together.
// inert: never moves or attacks (it only hurts what touches it). noAttack: moves but never strikes.
// passive: what happens to you when you hit it in melee ({ kind: 'acid' | 'paralyze' | 'spores',
// sides, seconds }). poison: extra damage that armor doesn't stop. paralyze: seconds a hit freezes
// you. pierce: this much of a blow's damage always gets past armor (with `graze`, only that often). hold: seconds a hit pins you in
// place. explodes: damage dice to everything adjacent on death.
// breath: a ranged attack down a straight row or column ({ count, sides, range, element:
// 'fire' | 'cold' | 'acid' | 'mind', cooldown, style }); fire is reduced by Elemental Control -
// Fire's protection. `style` picks its words (BREATHS in combat-rules.js) when they differ from the element's.
// regen: health regained per second. drain: its hit costs you half the uses (progress towards
// training) of your most-practised skill, DragonSpawn's version of NetHack's level drain.
// docile: ignores heroes until something hurts it.
// band: at home on one depth band (depth-bands.js) and met nowhere else; `level` then says how far into
// the band it starts. rooms: the room themes (decor.js) it keeps to, if it is particular. haunts: a wanderer
// that is picked as one of this band's own while it is there.
// swim: seconds a square takes it in water, when that is quicker than on land. waterbound: it lives in
// the pools and never leaves the water (frozen in or boiled dry, it can only bite what comes to it).
// shocks: a hit locks up a wet hero for this many seconds. grips, numbs: what its hold or its numbing
// touch looks like, for the log.
// steals: a hit takes a share of your coin and it teleports away. disguise: looks like a
// treasure chest and lies still until you come next to it.
// money: copper pieces dropped ([min, max]); potionChance: chance of also dropping a draught.
// Real-time stats, in seconds: stepSeconds is how long one square of walking takes, windup is the
// telegraphed pause before a blow lands (step away to dodge it), attackCooldown is the time
// between attacks.
export const MONSTER_TYPES = {
    goblin: {
        name: 'goblin', maxHp: 7, dodge: 4, attack: 2, damage: { sides: 6, bonus: 0 }, armor: 2, blade: true,
        money: [10, 60], potionChance: 0.1, stepSeconds: 0.3, windup: 0.25, attackCooldown: 0.9, weight: 4,
    },
    skeleton: {
        name: 'skeleton', maxHp: 10, dodge: 3, attack: 3, damage: { sides: 10, bonus: 0 }, armor: 4, blade: true, undead: true,
        money: [20, 120], potionChance: 0.12, stepSeconds: 0.42, windup: 0.35, attackCooldown: 1.1, weight: 3, haunts: 'crypts',
    },
    slime: {
        name: 'slime', maxHp: 12, dodge: 1, attack: 1, damage: { sides: 6, bonus: 0 }, armor: 0, acid: true,
        money: [5, 40], potionChance: 0.08, stepSeconds: 0.8, windup: 0.4, attackCooldown: 1.2, weight: 3,
    },
    imp: { // a nimble fiend with a spiked mace: hard to hit, hits hard, and prayer works on it
        name: 'imp', maxHp: 11, dodge: 5, attack: 3, damage: { sides: 8, bonus: 1 }, armor: 2, fiend: true,
        money: [40, 160], potionChance: 0.15, stepSeconds: 0.34, windup: 0.3, attackCooldown: 1.0, weight: 2,
    },
    // ---- From NetHack ----
    jackal: { // weak, fast, comes in packs
        name: 'jackal', maxHp: 4, dodge: 3, attack: 1, damage: { sides: 4, bonus: 0 }, armor: 0,
        money: [0, 6], potionChance: 0.02, stepSeconds: 0.24, windup: 0.2, attackCooldown: 0.8, weight: 3, level: 0, pack: [2, 4],
    },
    sewerRat: {
        name: 'sewer rat', maxHp: 3, dodge: 3, attack: 1, damage: { sides: 4, bonus: 0 }, armor: 0,
        money: [0, 4], potionChance: 0.02, stepSeconds: 0.27, windup: 0.2, attackCooldown: 0.8, weight: 3, level: 0, pack: [2, 3],
    },
    kobold: {
        name: 'kobold', maxHp: 5, dodge: 3, attack: 1, damage: { sides: 6, bonus: 0 }, armor: 1, blade: true,
        money: [5, 35], potionChance: 0.08, stepSeconds: 0.32, windup: 0.26, attackCooldown: 1.0, weight: 3, level: 0, pack: [1, 3],
    },
    acidBlob: { // splashes acid on whoever hits it
        name: 'acid blob', maxHp: 6, dodge: 1, attack: 0, damage: { sides: 1, bonus: 0 }, armor: 0, inert: true,
        passive: { kind: 'acid', sides: 8 },
        money: [0, 10], potionChance: 0.05, stepSeconds: 9, windup: 1, attackCooldown: 9, weight: 2, level: 1,
    },
    floatingEye: { // never attacks; hitting it in melee freezes you
        name: 'floating eye', maxHp: 8, dodge: 2, attack: 0, damage: { sides: 1, bonus: 0 }, armor: 0, noAttack: true,
        passive: { kind: 'paralyze', seconds: 4 },
        money: [10, 50], potionChance: 0.1, stepSeconds: 2.5, windup: 1, attackCooldown: 9, weight: 1, level: 2,
    },
    giantAnt: {
        name: 'giant ant', maxHp: 9, dodge: 4, attack: 3, damage: { sides: 4, bonus: 0 }, armor: 3,
        money: [0, 15], potionChance: 0.05, stepSeconds: 0.2, windup: 0.2, attackCooldown: 0.7, weight: 3, level: 2, pack: [2, 3],
    },
    hillOrc: {
        name: 'hill orc', maxHp: 10, dodge: 3, attack: 3, damage: { sides: 6, bonus: 1 }, armor: 4, blade: true,
        money: [20, 90], potionChance: 0.1, stepSeconds: 0.38, windup: 0.32, attackCooldown: 1.0, weight: 3, level: 2, pack: [1, 2],
    },
    yellowMold: { // stunning spores when struck
        name: 'yellow mold', maxHp: 8, dodge: 0, attack: 0, damage: { sides: 1, bonus: 0 }, armor: 0, inert: true,
        passive: { kind: 'spores', sides: 4, seconds: 1.5 },
        money: [0, 5], potionChance: 0.03, stepSeconds: 9, windup: 1, attackCooldown: 9, weight: 2, level: 1,
    },
    gasSpore: { // drifts close and bursts: 4d6 to everything adjacent
        name: 'gas spore', maxHp: 6, dodge: 1, attack: 0, damage: { sides: 1, bonus: 0 }, armor: 0,
        explodes: { count: 4, sides: 6 },
        money: [0, 0], potionChance: 0, stepSeconds: 1.1, windup: 1.0, attackCooldown: 9, weight: 1, level: 1,
    },
    soldierAnt: { // venomous: the poison ignores armor
        name: 'soldier ant', maxHp: 12, dodge: 5, attack: 4, damage: { count: 3, sides: 4, bonus: 0 }, armor: 3,
        poison: { sides: 4 },
        money: [0, 25], potionChance: 0.08, stepSeconds: 0.2, windup: 0.24, attackCooldown: 0.8, weight: 2, level: 3, pack: [1, 2],
    },
    wolf: {
        name: 'wolf', maxHp: 14, dodge: 4, attack: 3, damage: { count: 2, sides: 4, bonus: 0 }, armor: 2,
        money: [0, 20], potionChance: 0.05, stepSeconds: 0.25, windup: 0.28, attackCooldown: 0.9, weight: 2, level: 5, pack: [2, 3],
    },
    giantBeetle: { // slow, heavily armored, bites hard
        name: 'giant beetle', maxHp: 22, dodge: 1, attack: 3, damage: { count: 3, sides: 6, bonus: 0 }, armor: 7,
        money: [10, 60], potionChance: 0.12, stepSeconds: 0.7, windup: 0.55, attackCooldown: 1.6, weight: 1, level: 5,
    },
    ghoul: { // undead whose claws paralyze
        name: 'ghoul', maxHp: 13, dodge: 2, attack: 3, damage: { sides: 4, bonus: 0 }, armor: 2, undead: true,
        paralyze: 1.2,
        money: [10, 70], potionChance: 0.1, stepSeconds: 0.6, windup: 0.35, attackCooldown: 1.2, weight: 2, level: 3, haunts: 'crypts',
    },
    owlbear: { // its crushing hug pins you in place
        name: 'owlbear', maxHp: 30, dodge: 2, attack: 4, damage: { count: 2, sides: 8, bonus: 0 }, armor: 4,
        hold: 2.5,
        money: [60, 240], potionChance: 0.3, stepSeconds: 0.5, windup: 0.5, attackCooldown: 1.8, weight: 1, level: 5,
    },
    // ---- Deeper NetHack monsters (floors 5 and below) ----
    leprechaun: {
        name: 'leprechaun', maxHp: 14, dodge: 7, attack: 4, damage: { sides: 2, bonus: 0 }, armor: 2, steals: 0.3,
        money: [50, 200], potionChance: 0.1, stepSeconds: 0.22, windup: 0.18, attackCooldown: 0.8, weight: 1, level: 5,
    },
    giantSpider: {
        name: 'giant spider', maxHp: 20, dodge: 5, attack: 5, damage: { count: 2, sides: 4, bonus: 0 }, armor: 4, poison: { sides: 6 },
        money: [0, 40], potionChance: 0.1, stepSeconds: 0.24, windup: 0.3, attackCooldown: 1.0, weight: 2, level: 5,
    },
    scorpion: {
        name: 'scorpion', maxHp: 16, dodge: 5, attack: 4, damage: { sides: 4, bonus: 1 }, armor: 5, poison: { sides: 6 },
        money: [0, 30], potionChance: 0.08, stepSeconds: 0.24, windup: 0.25, attackCooldown: 0.9, weight: 2, level: 5,
    },
    vampireBat: {
        name: 'vampire bat', maxHp: 14, dodge: 7, attack: 4, damage: { sides: 6, bonus: 0 }, armor: 1, poison: { sides: 3 },
        money: [0, 20], potionChance: 0.05, stepSeconds: 0.18, windup: 0.18, attackCooldown: 0.8, weight: 2, level: 5, pack: [1, 2],
    },
    ogre: {
        name: 'ogre', maxHp: 30, dodge: 2, attack: 5, damage: { count: 2, sides: 5, bonus: 2 }, armor: 5,
        money: [40, 160], potionChance: 0.2, stepSeconds: 0.5, windup: 0.55, attackCooldown: 1.6, weight: 2, level: 5,
    },
    humanMummy: {
        name: 'human mummy', maxHp: 26, dodge: 2, attack: 5, damage: { count: 2, sides: 4, bonus: 0 }, armor: 6, undead: true,
        money: [30, 120], potionChance: 0.12, stepSeconds: 0.75, windup: 0.45, attackCooldown: 1.3, weight: 2, level: 6, haunts: 'crypts',
    },
    gargoyle: {
        name: 'gargoyle', maxHp: 26, dodge: 4, attack: 5, damage: { count: 2, sides: 6, bonus: 0 }, armor: 6,
        money: [20, 100], potionChance: 0.1, stepSeconds: 0.4, windup: 0.35, attackCooldown: 1.2, weight: 1, level: 6,
    },
    gelatinousCube: {
        name: 'gelatinous cube', maxHp: 32, dodge: 0, attack: 4, damage: { count: 2, sides: 4, bonus: 0 }, armor: 2,
        paralyze: 2, passive: { kind: 'paralyze', seconds: 2 },
        money: [40, 200], potionChance: 0.25, stepSeconds: 0.9, windup: 0.6, attackCooldown: 1.6, weight: 1, level: 6,
    },
    leocrotta: {
        name: 'leocrotta', maxHp: 28, dodge: 5, attack: 6, damage: { count: 3, sides: 6, bonus: 0 }, armor: 4,
        money: [10, 60], potionChance: 0.1, stepSeconds: 0.16, windup: 0.28, attackCooldown: 1.1, weight: 1, level: 6,
    },
    ochreJelly: {
        name: 'ochre jelly', maxHp: 24, dodge: 0, attack: 0, damage: { sides: 1, bonus: 0 }, armor: 0, inert: true,
        passive: { kind: 'acid', sides: 12 },
        money: [0, 30], potionChance: 0.1, stepSeconds: 9, windup: 1, attackCooldown: 9, weight: 2, level: 6,
    },
    warg: {
        name: 'warg', maxHp: 30, dodge: 4, attack: 6, damage: { count: 2, sides: 6, bonus: 0 }, armor: 3,
        money: [0, 40], potionChance: 0.08, stepSeconds: 0.22, windup: 0.3, attackCooldown: 1.0, weight: 2, level: 7, pack: [2, 3],
    },
    winterWolf: {
        name: 'winter wolf', maxHp: 30, dodge: 4, attack: 6, damage: { count: 2, sides: 6, bonus: 0 }, armor: 3,
        breath: { count: 2, sides: 6, range: 4, element: 'cold', cooldown: 5 },
        money: [0, 50], potionChance: 0.1, stepSeconds: 0.24, windup: 0.3, attackCooldown: 1.0, weight: 1, level: 7,
    },
    hellHoundPup: {
        name: 'hell hound pup', maxHp: 28, dodge: 4, attack: 6, damage: { count: 2, sides: 6, bonus: 0 }, armor: 3, fiend: true,
        breath: { count: 2, sides: 6, range: 4, element: 'fire', cooldown: 5 },
        money: [0, 60], potionChance: 0.1, stepSeconds: 0.22, windup: 0.28, attackCooldown: 1.0, weight: 1, level: 7, pack: [1, 2],
    },
    largeMimic: {
        name: 'large mimic', maxHp: 40, dodge: 1, attack: 6, damage: { count: 3, sides: 4, bonus: 0 }, armor: 5, disguise: true,
        hold: 3,
        money: [150, 500], potionChance: 0.4, stepSeconds: 1.4, windup: 0.5, attackCooldown: 1.4, weight: 1, level: 8,
    },
    rockTroll: {
        name: 'rock troll', maxHp: 42, dodge: 3, attack: 7, damage: { count: 3, sides: 6, bonus: 0 }, armor: 7, regen: 1,
        money: [60, 240], potionChance: 0.25, stepSeconds: 0.45, windup: 0.5, attackCooldown: 1.4, weight: 1, level: 9,
    },
    vampire: {
        name: 'vampire', maxHp: 40, dodge: 6, attack: 8, damage: { count: 2, sides: 6, bonus: 0 }, armor: 6, undead: true, drain: true, regen: 0.5,
        money: [100, 400], potionChance: 0.3, stepSeconds: 0.3, windup: 0.3, attackCooldown: 1.1, weight: 1, level: 10,
    },
    lich: {
        name: 'lich', maxHp: 44, dodge: 5, attack: 8, damage: { sides: 10, bonus: 0 }, armor: 6, undead: true, drain: true,
        breath: { count: 3, sides: 6, range: 5, element: 'cold', cooldown: 4, spell: true },
        money: [200, 700], potionChance: 0.4, stepSeconds: 0.5, windup: 0.4, attackCooldown: 1.3, weight: 1, level: 11,
    },
    hellHound: {
        name: 'hell hound', maxHp: 48, dodge: 5, attack: 8, damage: { count: 3, sides: 6, bonus: 0 }, armor: 5, fiend: true,
        breath: { count: 3, sides: 6, range: 5, element: 'fire', cooldown: 4 },
        money: [0, 100], potionChance: 0.2, stepSeconds: 0.18, windup: 0.25, attackCooldown: 0.9, weight: 1, level: 12,
    },
    // ---- NetHack beasts and fliers added for the 3D generator's four-legged and winged shapes ----
    bat: { // erratic and quick, but barely hurts
        name: 'bat', maxHp: 3, dodge: 5, attack: 1, damage: { sides: 4, bonus: 0 }, armor: 0,
        money: [0, 3], potionChance: 0.02, stepSeconds: 0.16, windup: 0.15, attackCooldown: 0.7, weight: 1, level: 0, pack: [1, 3],
    },
    fox: {
        name: 'fox', maxHp: 3, dodge: 4, attack: 1, damage: { sides: 3, bonus: 0 }, armor: 0,
        money: [0, 4], potionChance: 0.02, stepSeconds: 0.22, windup: 0.18, attackCooldown: 0.8, weight: 1, level: 0,
    },
    coyote: { // a pack hunter a little stronger than a jackal
        name: 'coyote', maxHp: 5, dodge: 3, attack: 1, damage: { sides: 4, bonus: 0 }, armor: 0,
        money: [0, 6], potionChance: 0.03, stepSeconds: 0.24, windup: 0.2, attackCooldown: 0.8, weight: 1, level: 1, pack: [2, 3],
    },
    giantBat: {
        name: 'giant bat', maxHp: 8, dodge: 6, attack: 2, damage: { sides: 6, bonus: 0 }, armor: 0,
        money: [0, 10], potionChance: 0.04, stepSeconds: 0.16, windup: 0.16, attackCooldown: 0.75, weight: 2, level: 2, pack: [1, 2],
    },
    rothe: { // a shaggy herd beast that comes in groups
        name: 'rothe', maxHp: 10, dodge: 2, attack: 2, damage: { count: 2, sides: 3, bonus: 0 }, armor: 2,
        money: [0, 10], potionChance: 0.05, stepSeconds: 0.3, windup: 0.3, attackCooldown: 1.0, weight: 2, level: 2, pack: [2, 3],
    },
    pony: { // kicks and bites
        name: 'pony', maxHp: 12, dodge: 3, attack: 2, damage: { sides: 6, bonus: 0 }, armor: 2,
        money: [0, 10], potionChance: 0.05, stepSeconds: 0.2, windup: 0.3, attackCooldown: 1.1, weight: 1, level: 3,
    },
    raven: { // swoops at your eyes
        name: 'raven', maxHp: 11, dodge: 6, attack: 3, damage: { sides: 6, bonus: 0 }, armor: 1,
        money: [0, 15], potionChance: 0.05, stepSeconds: 0.17, windup: 0.18, attackCooldown: 0.8, weight: 2, level: 4,
    },
    dingo: {
        name: 'dingo', maxHp: 12, dodge: 4, attack: 3, damage: { sides: 6, bonus: 0 }, armor: 1,
        money: [0, 10], potionChance: 0.05, stepSeconds: 0.22, windup: 0.24, attackCooldown: 0.9, weight: 2, level: 4, pack: [1, 3],
    },
    jaguar: { // a bite and two claws
        name: 'jaguar', maxHp: 13, dodge: 5, attack: 3, damage: { count: 2, sides: 4, bonus: 0 }, armor: 2,
        money: [0, 15], potionChance: 0.06, stepSeconds: 0.22, windup: 0.24, attackCooldown: 0.9, weight: 1, level: 4,
    },
    grayUnicorn: { // very fast, and its horn makes a good draught likely
        name: 'gray unicorn', maxHp: 14, dodge: 7, attack: 4, damage: { sides: 12, bonus: 0 }, armor: 2,
        money: [0, 0], potionChance: 0.6, stepSeconds: 0.14, windup: 0.3, attackCooldown: 1.1, weight: 1, level: 4,
    },
    lynx: {
        name: 'lynx', maxHp: 15, dodge: 6, attack: 4, damage: { count: 2, sides: 3, bonus: 1 }, armor: 2,
        money: [0, 15], potionChance: 0.06, stepSeconds: 0.22, windup: 0.22, attackCooldown: 0.9, weight: 1, level: 5,
    },
    panther: {
        name: 'panther', maxHp: 17, dodge: 5, attack: 4, damage: { count: 3, sides: 4, bonus: 0 }, armor: 2,
        money: [0, 20], potionChance: 0.07, stepSeconds: 0.22, windup: 0.24, attackCooldown: 0.9, weight: 1, level: 5,
    },
    horse: {
        name: 'horse', maxHp: 18, dodge: 3, attack: 3, damage: { sides: 8, bonus: 1 }, armor: 3,
        money: [0, 15], potionChance: 0.06, stepSeconds: 0.18, windup: 0.32, attackCooldown: 1.1, weight: 1, level: 5,
    },
    largeDog: { // a war-hound
        name: 'large dog', maxHp: 20, dodge: 4, attack: 4, damage: { count: 2, sides: 4, bonus: 0 }, armor: 2,
        money: [0, 20], potionChance: 0.06, stepSeconds: 0.2, windup: 0.24, attackCooldown: 0.9, weight: 1, level: 6, pack: [1, 2],
    },
    tiger: {
        name: 'tiger', maxHp: 24, dodge: 4, attack: 5, damage: { count: 3, sides: 6, bonus: 0 }, armor: 3,
        money: [0, 30], potionChance: 0.08, stepSeconds: 0.22, windup: 0.3, attackCooldown: 1.0, weight: 1, level: 6,
    },
    warhorse: {
        name: 'warhorse', maxHp: 28, dodge: 3, attack: 5, damage: { sides: 10, bonus: 2 }, armor: 4,
        money: [0, 30], potionChance: 0.08, stepSeconds: 0.16, windup: 0.34, attackCooldown: 1.1, weight: 1, level: 7,
    },
    titanothere: { // a prehistoric rhinoceros: slow to turn, crushing when it lands a blow
        name: 'titanothere', maxHp: 50, dodge: 1, attack: 8, damage: { count: 4, sides: 8, bonus: 0 }, armor: 7,
        money: [0, 60], potionChance: 0.15, stepSeconds: 0.45, windup: 0.6, attackCooldown: 1.6, weight: 1, level: 12,
    },
    // ---- Creatures from Matt Dinniman's Dungeon Crawler Carl books ----
    // Their names, looks and habits follow the books; the stat blocks are the GM's call. `level` is
    // near the book floor they come from, moved down a little where a new hero would have no chance.
    scatterer: { // a loaf-sized cockroach from a nest; its filthy bite festers
        name: 'scatterer', maxHp: 3, dodge: 4, attack: 1, damage: { sides: 3, bonus: 0 }, armor: 1, poison: { sides: 2 },
        money: [0, 4], potionChance: 0.02, stepSeconds: 0.2, windup: 0.2, attackCooldown: 0.9, weight: 1, level: 1, pack: [2, 4],
    },
    broodGuardian: { // the scatterers' much larger protector
        name: 'scatterer brood guardian', maxHp: 14, dodge: 2, attack: 3, damage: { count: 2, sides: 4, bonus: 0 }, armor: 5, poison: { sides: 4 },
        money: [5, 40], potionChance: 0.1, stepSeconds: 0.34, windup: 0.35, attackCooldown: 1.2, weight: 1, level: 2,
    },
    brindleGrub: { // a legless corpse-eater that leaves you alone until you hurt it
        name: 'brindle grub', maxHp: 9, dodge: 0, attack: 2, damage: { sides: 6, bonus: 0 }, armor: 1, docile: true,
        money: [5, 40], potionChance: 0.1, stepSeconds: 0.9, windup: 0.4, attackCooldown: 1.3, weight: 2, level: 2, pack: [1, 3],
    },
    dangerDingo: { // mastiff-sized, in black-metal corpse paint
        name: 'danger dingo', maxHp: 9, dodge: 4, attack: 2, damage: { sides: 6, bonus: 1 }, armor: 1,
        money: [0, 15], potionChance: 0.05, stepSeconds: 0.23, windup: 0.26, attackCooldown: 0.9, weight: 2, level: 2, pack: [1, 2],
    },
    badLlama: { // horse-sized, and it spits lava
        name: 'bad llama', maxHp: 15, dodge: 2, attack: 3, damage: { sides: 6, bonus: 0 }, armor: 2,
        breath: { count: 1, sides: 8, range: 4, element: 'fire', style: 'lava', cooldown: 5 },
        money: [10, 60], potionChance: 0.12, stepSeconds: 0.32, windup: 0.5, attackCooldown: 1.2, weight: 2, level: 3, pack: [1, 2],
    },
    mindHorror: { // a drifting brain with tentacles: slow and feeble, but its thoughts hurt
        name: 'mind horror', maxHp: 10, dodge: 1, attack: 1, damage: { sides: 3, bonus: 0 }, armor: 0,
        breath: { count: 1, sides: 8, range: 5, element: 'mind', cooldown: 4 },
        money: [10, 60], potionChance: 0.12, stepSeconds: 1.0, windup: 0.6, attackCooldown: 1.5, weight: 1, level: 3,
    },
    tusklingKnight: { // a stout orc aristocrat with a sword
        name: 'tuskling knight', maxHp: 18, dodge: 1, attack: 3, damage: { sides: 8, bonus: 1 }, armor: 6, blade: true,
        money: [60, 220], potionChance: 0.15, stepSeconds: 0.48, windup: 0.42, attackCooldown: 1.3, weight: 2, level: 4, pack: [1, 2],
    },
    literalFireAnt: { // an ant that is on fire, and never alone
        name: 'literal fire ant', maxHp: 8, dodge: 4, attack: 3, damage: { sides: 6, bonus: 1 }, armor: 2,
        money: [0, 15], potionChance: 0.04, stepSeconds: 0.2, windup: 0.22, attackCooldown: 0.8, weight: 2, level: 4, pack: [3, 5],
    },
    brindledVespa: { // what brindle grubs grow into: a man-sized hornet that spits acid
        name: 'brindled vespa', maxHp: 18, dodge: 6, attack: 4, damage: { count: 2, sides: 4, bonus: 0 }, armor: 2,
        breath: { count: 2, sides: 5, range: 4, element: 'acid', cooldown: 5 },
        money: [0, 30], potionChance: 0.1, stepSeconds: 0.18, windup: 0.32, attackCooldown: 0.9, weight: 2, level: 5,
    },
    frenziedGerbil: { // fist-sized and adorable until the jaw opens; one is nothing, but there is never one
        name: 'frenzied gerbil', maxHp: 3, dodge: 6, attack: 4, damage: { sides: 6, bonus: 0 }, armor: 0,
        money: [0, 4], potionChance: 0.02, stepSeconds: 0.14, windup: 0.16, attackCooldown: 0.7, weight: 2, level: 5, pack: [4, 7], maxDepth: 12,
    },
    feralGoose: { // it was never going to be friendly
        name: 'feral goose', maxHp: 18, dodge: 5, attack: 4, damage: { count: 2, sides: 4, bonus: 1 }, armor: 1,
        money: [0, 20], potionChance: 0.06, stepSeconds: 0.2, windup: 0.24, attackCooldown: 0.8, weight: 2, level: 5, pack: [2, 3],
    },
    // ---- Creatures of the depth bands (depth-bands.js), each met only in its own ----
    // The eels, the jellyfish, the crocodile, the wight and the zombie are NetHack's; the rest are ours.
    // The Upper Halls: what lives in old stores and shelves.
    lichen: { // weak and slow, but it sticks to you
        name: 'lichen', maxHp: 5, dodge: 0, attack: 2, damage: { sides: 2, bonus: 0 }, armor: 0, hold: 1.5, grips: 'sticks fast to you',
        money: [0, 5], potionChance: 0.05, stepSeconds: 1.1, windup: 0.4, attackCooldown: 1.6, weight: 2, band: 'halls', rooms: ['cave', 'flooded', 'crypt'],
    },
    bookworm: { // as long as an arm, and it has read about people like you
        name: 'bookworm', maxHp: 7, dodge: 1, attack: 2, damage: { sides: 6, bonus: 0 }, armor: 1,
        money: [5, 45], potionChance: 0.1, stepSeconds: 0.55, windup: 0.35, attackCooldown: 1.1, weight: 3, band: 'halls', rooms: ['library', 'storeroom'], pack: [1, 2],
    },
    // The Crypts: the dead, whole and in part.
    cryptHand: { // a severed hand; where there is one there are several
        name: 'crawling hand', maxHp: 6, dodge: 5, attack: 3, damage: { sides: 4, bonus: 1 }, armor: 0, undead: true,
        money: [0, 40], potionChance: 0.02, stepSeconds: 0.22, windup: 0.2, attackCooldown: 0.9, weight: 2, band: 'crypts', pack: [2, 4],
    },
    humanZombie: { // slow and soft, but its fists are heavy, and it is never on its own (NetHack's)
        name: 'human zombie', maxHp: 20, dodge: 0, attack: 3, damage: { count: 2, sides: 6, bonus: 0 }, armor: 1, undead: true,
        money: [10, 80], potionChance: 0.06, stepSeconds: 0.85, windup: 0.5, attackCooldown: 1.4, weight: 3, band: 'crypts', pack: [2, 3],
    },
    boneHound: { // somebody buried their dogs too
        name: 'bone hound', maxHp: 11, dodge: 5, attack: 3, damage: { sides: 10, bonus: 0 }, armor: 2, undead: true,
        money: [0, 15], potionChance: 0.03, stepSeconds: 0.24, windup: 0.26, attackCooldown: 0.9, weight: 2, band: 'crypts', pack: [2, 3],
    },
    flyingSkull: { // all bite: quick, and hard to hit
        name: 'flying skull', maxHp: 7, dodge: 7, attack: 3, damage: { sides: 10, bonus: 0 }, armor: 1, undead: true,
        money: [0, 20], potionChance: 0.03, stepSeconds: 0.22, windup: 0.25, attackCooldown: 1.0, weight: 2, band: 'crypts', pack: [2, 3],
    },
    windingSheet: { // a burial shroud looking for somebody to bury
        name: 'winding sheet', maxHp: 14, dodge: 4, attack: 3, damage: { sides: 4, bonus: 1 }, armor: 0, undead: true, hold: 2, grips: 'winds itself round you',
        money: [0, 60], potionChance: 0.08, stepSeconds: 0.45, windup: 0.45, attackCooldown: 2.4, weight: 2, band: 'crypts',
    },
    corpseCandle: { // the cold blue light that goes ahead of a funeral, throwing its cold from across the room
        name: 'corpse candle', maxHp: 12, dodge: 6, attack: 3, damage: { sides: 4, bonus: 0 }, armor: 0, undead: true,
        breath: { count: 1, sides: 8, range: 5, element: 'cold', style: 'graveLight', cooldown: 5 },
        money: [0, 30], potionChance: 0.12, stepSeconds: 0.4, windup: 0.6, attackCooldown: 1.3, weight: 2, band: 'crypts',
    },
    bloatedCorpse: { // do not stand next to it, alive or dead: its gases burst like a spore's
        name: 'bloated corpse', maxHp: 16, dodge: 0, attack: 0, damage: { sides: 1, bonus: 0 }, armor: 0, undead: true,
        explodes: { count: 3, sides: 6 },
        money: [10, 60], potionChance: 0.05, stepSeconds: 0.95, windup: 1.1, attackCooldown: 9, weight: 1, band: 'crypts',
    },
    tombGuard: { // a skeleton buried in full armor, still on duty
        name: 'tomb guard', maxHp: 28, dodge: 1, attack: 5, damage: { count: 2, sides: 6, bonus: 0 }, armor: 6, blade: true, undead: true,
        money: [60, 240], potionChance: 0.15, stepSeconds: 0.62, windup: 0.55, attackCooldown: 1.7, weight: 2, level: 5, band: 'crypts',
    },
    barrowWight: { // a dead lord in his grave goods; his cold blade takes what you have learned
        name: 'barrow wight', maxHp: 22, dodge: 3, attack: 4, damage: { sides: 8, bonus: 1 }, armor: 4, blade: true, undead: true, drain: true,
        money: [60, 260], potionChance: 0.15, stepSeconds: 0.45, windup: 0.4, attackCooldown: 1.3, weight: 2, band: 'crypts',
    },
    wailingShade: { // hard to hit, and it does not need to touch you
        name: 'wailing shade', maxHp: 13, dodge: 8, attack: 3, damage: { sides: 6, bonus: 0 }, armor: 0, undead: true,
        breath: { count: 1, sides: 8, range: 5, element: 'mind', style: 'wail', cooldown: 5 },
        money: [0, 30], potionChance: 0.1, stepSeconds: 0.4, windup: 0.6, attackCooldown: 1.3, weight: 2, level: 5, band: 'crypts',
    },
    // The Drowned Caves: what swims, and what was left in the water too long.
    giantEel: { // it waits in the pool, and it does not let go
        name: 'giant eel', maxHp: 30, dodge: 4, attack: 5, damage: { count: 2, sides: 6, bonus: 0 }, armor: 2, hold: 2, grips: 'coils round your legs',
        money: [0, 60], potionChance: 0.1, stepSeconds: 0.2, windup: 0.35, attackCooldown: 1.4, weight: 3, band: 'drowned', waterbound: true,
    },
    electricEel: { // its bite runs through anyone who is wet
        name: 'electric eel', maxHp: 26, dodge: 4, attack: 5, damage: { count: 2, sides: 5, bonus: 0 }, armor: 1, shocks: 1.2,
        money: [0, 60], potionChance: 0.1, stepSeconds: 0.22, windup: 0.45, attackCooldown: 1.8, weight: 2, level: 8, band: 'drowned', waterbound: true,
    },
    jellyfish: { // slow, silent, and numbing
        name: 'jellyfish', maxHp: 18, dodge: 1, attack: 4, damage: { sides: 6, bonus: 0 }, armor: 0, paralyze: 0.9, numbs: 'stinging threads numb you',
        money: [0, 10], potionChance: 0.05, stepSeconds: 0.8, windup: 0.5, attackCooldown: 2.0, weight: 2, band: 'drowned', waterbound: true, pack: [1, 2],
    },
    crocodile: { // a log on land, an arrow in water
        name: 'crocodile', maxHp: 36, dodge: 2, attack: 5, damage: { count: 3, sides: 4, bonus: 0 }, armor: 4, swim: 0.2,
        money: [0, 80], potionChance: 0.1, stepSeconds: 0.5, windup: 0.5, attackCooldown: 1.5, weight: 3, band: 'drowned', rooms: ['flooded', 'fountain', 'cave'],
    },
    giantCrab: { // a shell to blunt your blade on
        name: 'giant crab', maxHp: 24, dodge: 2, attack: 5, damage: { count: 2, sides: 4, bonus: 1 }, armor: 6, swim: 0.3,
        money: [0, 50], potionChance: 0.08, stepSeconds: 0.36, windup: 0.4, attackCooldown: 1.3, weight: 3, band: 'drowned', pack: [1, 2],
    },
    drownedSailor: { // the crew of something that went down here, still on watch
        name: 'drowned sailor', maxHp: 26, dodge: 2, attack: 5, damage: { count: 2, sides: 4, bonus: 0 }, armor: 3, undead: true, swim: 0.4,
        money: [30, 140], potionChance: 0.15, stepSeconds: 0.6, windup: 0.4, attackCooldown: 1.2, weight: 3, band: 'drowned', pack: [2, 3],
    },
    // The Sunken Cathedral: the congregation, and the furnishings.
    hollowChorister: { // an empty robe that sings, always in parts
        name: 'hollow chorister', maxHp: 26, dodge: 4, attack: 6, damage: { sides: 8, bonus: 0 }, armor: 2, undead: true,
        breath: { count: 1, sides: 6, range: 5, element: 'mind', style: 'hymn', cooldown: 7 },
        money: [20, 120], potionChance: 0.1, stepSeconds: 0.45, windup: 0.6, attackCooldown: 1.3, weight: 3, band: 'cathedral', pack: [2, 3],
    },
    censerBearer: { // swings a brass censer, and the smoke in it burns
        name: 'censer bearer', maxHp: 46, dodge: 3, attack: 7, damage: { count: 2, sides: 6, bonus: 1 }, armor: 5, undead: true,
        breath: { count: 2, sides: 6, range: 4, element: 'fire', style: 'incense', cooldown: 5 },
        money: [80, 320], potionChance: 0.25, stepSeconds: 0.55, windup: 0.5, attackCooldown: 1.4, weight: 2, band: 'cathedral',
    },
    glassGolem: { // a saint out of a window, walking: NetHack's glass golem, stained
        name: 'stained glass golem', maxHp: 58, dodge: 1, attack: 8, damage: { count: 3, sides: 5, bonus: 0 }, armor: 5,
        money: [60, 300], potionChance: 0.15, stepSeconds: 0.6, windup: 0.6, attackCooldown: 1.7, weight: 2, level: 11, band: 'cathedral', rooms: ['hall', 'library', 'fountain'],
    },
    grubb: { // the boss of floor 1 (bosses.js has his slam and his picket line)
        name: 'shop steward', maxHp: 50, dodge: 2, attack: 2, damage: { sides: 4, bonus: 0 }, armor: 3,
        money: [300, 900], potionChance: 1, stepSeconds: 0.5, windup: 0.7, attackCooldown: 2.4, weight: 0, look: 'troll',
    },
    nibbles: { // the boss of floor 2: a frenzied gerbil the size of a dog
        name: 'champion gerbil', maxHp: 100, dodge: 3, attack: 3, damage: { sides: 4, bonus: 0 }, armor: 2,
        money: [300, 900], potionChance: 1, stepSeconds: 0.3, windup: 0.4, attackCooldown: 1.6, weight: 0, look: 'frenziedGerbil', size: 3,
    },
    motherClutter: { // the boss of floor 3: the mother of all mimics
        name: 'mother mimic', maxHp: 100, dodge: 1, attack: 3, damage: { sides: 6, bonus: 0 }, armor: 3,
        money: [400, 1200], potionChance: 1, stepSeconds: 0.6, windup: 0.5, attackCooldown: 1.9, weight: 0, look: 'largeMimic', size: 1.1,
    },
    mimicChild: { // hers
        name: 'small mimic', maxHp: 8, dodge: 1, attack: 2, damage: { sides: 4, bonus: 0 }, armor: 2,
        money: [20, 80], potionChance: 0.2, stepSeconds: 0.6, windup: 0.4, attackCooldown: 1.5, weight: 0, look: 'largeMimic', size: 0.8, kin: 'motherClutter',
    },
    junkChest: { // one of the chests she hides among: `prop` means it is no monster at all
        name: 'chest', maxHp: 1, dodge: 0, attack: 0, damage: { sides: 1, bonus: 0 }, armor: 0, inert: true, prop: true,
        money: [0, 0], potionChance: 0, stepSeconds: 1, windup: 1, attackCooldown: 9, weight: 0, look: 'largeMimic', size: 1.1, kin: 'motherClutter',
    },
    sexton: { // the boss of floor 4: a gravedigger ghoul
        name: 'gravedigger', maxHp: 125, dodge: 3, attack: 6, damage: { sides: 6, bonus: 0 }, pierce: 1, armor: 3, undead: true, paralyze: 0.8,
        money: [500, 1500], potionChance: 1, stepSeconds: 0.55, windup: 0.5, attackCooldown: 2.7, weight: 0, minDepth: 4, look: 'ghoul', size: 1.25,
    },
    openCoffin: { // his: `lid` means a hero can shut it, and nothing else happens to it
        name: 'coffin', maxHp: 1, dodge: 0, attack: 0, damage: { sides: 1, bonus: 0 }, armor: 0, inert: true, prop: true, lid: true,
        money: [0, 0], potionChance: 0, stepSeconds: 1, windup: 1, attackCooldown: 9, weight: 0, minDepth: 4,
    },
    graveSkeleton: { // what climbs out of them. `fleeting`: it leaves no body, and goes when its master does
        name: 'grave skeleton', maxHp: 12, dodge: 2, attack: 4, damage: { sides: 6, bonus: 0 }, pierce: 1, armor: 2, blade: true, undead: true, fleeting: true,
        money: [0, 0], potionChance: 0, stepSeconds: 0.5, windup: 0.4, attackCooldown: 2.2, weight: 0, minDepth: 4, look: 'skeleton',
    },
    widow: { // the boss of floor 5: a spider the size of a cart
        name: 'widow spider', maxHp: 245, dodge: 4, attack: 8, damage: { count: 2, sides: 4, bonus: 2 }, pierce: 1, armor: 3,
        money: [500, 1500], potionChance: 1, stepSeconds: 0.32, windup: 0.45, attackCooldown: 2.1, weight: 0, minDepth: 5, look: 'giantSpider', size: 1.7,
    },
    lordLinen: { // the bosses of floor 6: neither dies while the other stands
        name: 'lord mummy', maxHp: 95, dodge: 2, attack: 8, damage: { sides: 8, bonus: 2 }, pierce: 1, armor: 3, undead: true,
        money: [400, 1200], potionChance: 1, stepSeconds: 0.7, windup: 0.5, attackCooldown: 4.2, weight: 0, minDepth: 6, look: 'humanMummy', size: 1.15,
    },
    ladyLinen: {
        name: 'lady mummy', maxHp: 95, dodge: 3, attack: 8, damage: { sides: 8, bonus: 2 }, pierce: 1, armor: 2, undead: true,
        money: [400, 1200], potionChance: 1, stepSeconds: 0.6, windup: 0.5, attackCooldown: 4.2, weight: 0, minDepth: 6, look: 'humanMummy',
    },
    blockage: { // the boss of floor 7: a gelatinous cube that fills the drain
        name: 'enormous cube', maxHp: 270, dodge: 0, attack: 10, damage: { count: 2, sides: 4, bonus: 2 }, pierce: 1, armor: 3, paralyze: 0.8,
        money: [600, 1800], potionChance: 1, stepSeconds: 0.6, windup: 0.6, attackCooldown: 2.8, weight: 0, minDepth: 7, look: 'gelatinousCube', size: 1.35,
    },
    blockagePiece: { // what comes off it at half health
        name: 'smaller cube', maxHp: 45, dodge: 0, attack: 8, damage: { sides: 6, bonus: 1 }, pierce: 1, armor: 2, fleeting: true,
        money: [0, 0], potionChance: 0, stepSeconds: 0.7, windup: 0.5, attackCooldown: 2.4, weight: 0, minDepth: 7, look: 'gelatinousCube', size: 0.75,
    },
    drainLever: { // around its pool. A `lid` too: a hero pulls it instead of shutting it
        name: 'drain lever', maxHp: 1, dodge: 0, attack: 0, damage: { sides: 1, bonus: 0 }, armor: 0, inert: true, prop: true, lid: true, lever: true,
        money: [0, 0], potionChance: 0, stepSeconds: 1, windup: 1, attackCooldown: 9, weight: 0, minDepth: 7,
    },
    oldRime: { // the boss of floor 8: the winter wolves' grandmother
        name: 'white wolf', maxHp: 225, dodge: 4, attack: 10, damage: { count: 2, sides: 5, bonus: 2 }, pierce: 1, armor: 4,
        money: [600, 1800], potionChance: 1, stepSeconds: 0.3, windup: 0.45, attackCooldown: 2.3, weight: 0, minDepth: 8, look: 'winterWolf', size: 1.45,
    },
    rimeWolf: { // the two that answer her: young winter wolves, with less breath
        name: 'young winter wolf', maxHp: 24, dodge: 3, attack: 7, damage: { sides: 6, bonus: 1 }, pierce: 1, armor: 2, fleeting: true,
        breath: { count: 1, sides: 6, range: 4, element: 'cold', cooldown: 7 },
        money: [0, 0], potionChance: 0, stepSeconds: 0.3, windup: 0.4, attackCooldown: 2, weight: 0, minDepth: 8, look: 'winterWolf', size: 0.85,
    },
    hrungk: { // the boss of floor 9: Grubb's own boss
        name: 'regional manager', maxHp: 300, dodge: 3, attack: 11, damage: { count: 2, sides: 6, bonus: 2 }, pierce: 1, armor: 5,
        money: [700, 2100], potionChance: 1, stepSeconds: 0.45, windup: 0.6, attackCooldown: 2.6, weight: 0, minDepth: 9, look: 'rockTroll', size: 1.25,
    },
    vicar: { // the boss of floor 10: a vampire who keeps the candles out
        name: 'vicar', maxHp: 170, dodge: 4, attack: 11, damage: { count: 2, sides: 4, bonus: 2 }, pierce: 1, armor: 5, undead: true,
        money: [800, 2400], potionChance: 1, stepSeconds: 0.38, windup: 0.5, attackCooldown: 3.8, weight: 0, minDepth: 10, look: 'vampire', size: 1.15,
    },
    vigilCandle: { // his four candle stands. A `lid` too: `shut` means a hero has seen to it, here that it is lit
        name: 'candle stand', maxHp: 1, dodge: 0, attack: 0, damage: { sides: 1, bonus: 0 }, armor: 0, inert: true, prop: true, lid: true, lit: true,
        money: [0, 0], potionChance: 0, stepSeconds: 1, windup: 1, attackCooldown: 9, weight: 0, minDepth: 10,
    },
    professor: { // the boss of floor 11: a lich with his soul in three library books
        name: 'professor', maxHp: 170, dodge: 4, attack: 12, damage: { count: 2, sides: 5, bonus: 2 }, pierce: 1, armor: 5, undead: true,
        money: [800, 2400], potionChance: 1, stepSeconds: 0.6, windup: 0.5, attackCooldown: 2.8, weight: 0, minDepth: 11, look: 'lich', size: 1.1,
    },
    soulShelf: { // one of his bookcases: a `lid` that is `shut` once it has been searched. Some hold a `book`
        name: 'bookcase', maxHp: 1, dodge: 0, attack: 0, damage: { sides: 1, bonus: 0 }, armor: 0, inert: true, prop: true, lid: true, shelf: true,
        money: [0, 0], potionChance: 0, stepSeconds: 1, windup: 1, attackCooldown: 9, weight: 0, minDepth: 11,
    },
    showrunner: { // the boss of floor 12: a fiend who has seen what beat the others
        name: 'showrunner', maxHp: 265, dodge: 4, attack: 12, damage: { count: 2, sides: 6, bonus: 2 }, pierce: 1, armor: 6, fiend: true,
        money: [1000, 3000], potionChance: 1, stepSeconds: 0.42, windup: 0.5, attackCooldown: 3.1, weight: 0, minDepth: 12, look: 'imp', size: 2.1,
    },
    pilotPup: { // his guest stars
        name: 'stunt pup', maxHp: 24, dodge: 3, attack: 10, damage: { sides: 6, bonus: 1 }, pierce: 1, armor: 3, fiend: true, fleeting: true,
        money: [0, 0], potionChance: 0, stepSeconds: 0.32, windup: 0.4, attackCooldown: 2.2, weight: 0, minDepth: 12, look: 'hellHoundPup', size: 1.1,
    },
    foreman: { // the boss of floor 13: an ogre in a hard hat who runs the belts
        name: 'foreman', maxHp: 400, dodge: 3, attack: 13, damage: { count: 2, sides: 6, bonus: 2 }, pierce: 1, armor: 6,
        money: [1200, 3400], potionChance: 1, stepSeconds: 0.5, windup: 0.55, attackCooldown: 3, weight: 0, minDepth: 13, look: 'ogre', size: 1.1, // his own model wears his hard hat
    },
    beltLever: { // the levers that turn his belts around: a `lid` too, that springs back up
        name: 'belt lever', maxHp: 1, dodge: 0, attack: 0, damage: { sides: 1, bonus: 0 }, armor: 0, inert: true, prop: true, lid: true, turnsBelts: true,
        money: [0, 0], potionChance: 0, stepSeconds: 1, windup: 1, attackCooldown: 9, weight: 0, minDepth: 13,
    },
    unfinished: { // the boss of floor 14: an iron statue nobody gave a face
        name: 'iron statue', maxHp: 130, dodge: 1, attack: 13, damage: { count: 2, sides: 6, bonus: 3 }, pierce: 1, armor: 6,
        money: [1300, 3600], potionChance: 1, stepSeconds: 0.62, windup: 0.65, attackCooldown: 3.2, weight: 0, minDepth: 14,
    },
    coldForge: { // the forges that soften it: a `lid` that is `shut` while it burns
        name: 'forge', maxHp: 1, dodge: 0, attack: 0, damage: { sides: 1, bonus: 0 }, armor: 0, inert: true, prop: true, lid: true, forge: true,
        money: [0, 0], potionChance: 0, stepSeconds: 1, windup: 1, attackCooldown: 9, weight: 0, minDepth: 14,
    },
    brassBertha: { // the boss of floor 15: a beetle the size of a cart, driven by steam
        name: 'brass beetle', maxHp: 340, dodge: 3, attack: 14, damage: { count: 2, sides: 6, bonus: 3 }, pierce: 1, armor: 6,
        money: [1400, 3800], potionChance: 1, stepSeconds: 0.5, windup: 0.5, attackCooldown: 2.4, weight: 0, minDepth: 15,
    },
    steamVent: { // her four vents: a `lid` that is `shut` once it is plugged
        name: 'steam vent', maxHp: 1, dodge: 0, attack: 0, damage: { sides: 1, bonus: 0 }, armor: 0, inert: true, prop: true, lid: true, vent: true,
        money: [0, 0], potionChance: 0, stepSeconds: 1, windup: 1, attackCooldown: 9, weight: 0, minDepth: 15,
    },
    queenQuota: { // the boss of floor 16: an ant queen who is as big as her last meals
        name: 'ant queen', maxHp: 330, dodge: 3, attack: 14, damage: { count: 2, sides: 6, bonus: 3 }, pierce: 1, armor: 6,
        money: [1600, 4200], potionChance: 1, stepSeconds: 0.45, windup: 0.5, attackCooldown: 2.8, weight: 0, minDepth: 16, look: 'giantAnt', size: 1.9,
    },
    quotaWorker: { // her workers, who `carry` crumbs to her and fight only when there are none left
        name: 'worker ant', maxHp: 26, dodge: 3, attack: 12, damage: { sides: 6, bonus: 1 }, pierce: 1, armor: 3, carries: true, fleeting: true,
        money: [0, 0], potionChance: 0, stepSeconds: 0.5, windup: 0.4, attackCooldown: 2.4, weight: 0, minDepth: 16, look: 'giantAnt', size: 0.8,
    },
    crumbPile: { // what they carry: a `lid` that is `shut` once it is gone
        name: 'crumb pile', maxHp: 1, dodge: 0, attack: 0, damage: { sides: 1, bonus: 0 }, armor: 0, inert: true, prop: true, lid: true, food: true,
        money: [0, 0], potionChance: 0, stepSeconds: 1, windup: 1, attackCooldown: 9, weight: 0, minDepth: 16,
    },
    motherMildew: { // the boss of floor 17: a yellow mold that has taken the whole room, and is `rooted` to it
        name: 'mother mold', maxHp: 260, dodge: 0, attack: 14, damage: { count: 2, sides: 6, bonus: 2 }, pierce: 1, armor: 5, rooted: true,
        money: [1700, 4400], potionChance: 1, stepSeconds: 1, windup: 0.6, attackCooldown: 3, weight: 0, minDepth: 17,
    },
    rootKnot: { // the four knots she feeds through: a `lid` that is `shut` once it is cut
        name: 'root knot', maxHp: 1, dodge: 0, attack: 0, damage: { sides: 1, bonus: 0 }, armor: 0, inert: true, prop: true, lid: true, root: true,
        money: [0, 0], potionChance: 0, stepSeconds: 1, windup: 1, attackCooldown: 9, weight: 0, minDepth: 17,
    },
    buttercup: { // the boss of floor 18: a unicorn gone wrong
        name: 'unicorn', maxHp: 400, dodge: 4, attack: 15, damage: { count: 2, sides: 6, bonus: 3 }, pierce: 1, armor: 6,
        money: [1800, 4600], potionChance: 1, stepSeconds: 0.36, windup: 0.5, attackCooldown: 2.6, weight: 0, minDepth: 18, look: 'grayUnicorn', size: 1.2,
    },
    understudy: { // the boss of floor 19: your own reflection. The game draws it as the hero who sees it
        name: 'understudy', maxHp: 300, dodge: 3, attack: 15, damage: { count: 2, sides: 6, bonus: 3 }, pierce: 1, armor: 6,
        money: [1900, 4800], potionChance: 1, stepSeconds: 0.18, windup: 0.5, attackCooldown: 2.6, weight: 0, minDepth: 19, double: true,
    },
    croupier: { // the boss of floor 20: a leprechaun who runs a wheel
        name: 'croupier', maxHp: 420, dodge: 4, attack: 15, damage: { count: 2, sides: 6, bonus: 3 }, pierce: 1, armor: 6,
        money: [2400, 6400], potionChance: 1, stepSeconds: 0.36, windup: 0.5, attackCooldown: 2.4, weight: 0, minDepth: 20, look: 'leprechaun', size: 1.5, hat: 'visor',
    },
    ringmaster: { // the boss of floor 21: an orc in a top hat, with beasts
        name: 'ringmaster', maxHp: 340, dodge: 3, attack: 15, damage: { count: 2, sides: 6, bonus: 3 }, pierce: 1, armor: 6,
        money: [2100, 5400], potionChance: 1, stepSeconds: 0.46, windup: 0.55, attackCooldown: 2.8, weight: 0, minDepth: 21, look: 'hillOrc', size: 1.3, hat: 'top',
    },
    circusTiger: { // his beasts: `hungry` ones go for whoever is nearest to the meat, him included
        name: 'circus tiger', maxHp: 60, dodge: 4, attack: 13, damage: { sides: 6, bonus: 3 }, pierce: 1, armor: 3, hungry: true, fleeting: true,
        money: [0, 0], potionChance: 0, stepSeconds: 0.32, windup: 0.4, attackCooldown: 2.2, weight: 0, minDepth: 21, look: 'tiger',
    },
    circusDingo: {
        name: 'circus dingo', maxHp: 40, dodge: 4, attack: 13, damage: { sides: 6, bonus: 1 }, pierce: 1, armor: 2, hungry: true, fleeting: true,
        money: [0, 0], potionChance: 0, stepSeconds: 0.28, windup: 0.36, attackCooldown: 2, weight: 0, minDepth: 21, look: 'dingo',
    },
    beastCage: { // where they come from: a `lid` that is `shut` while no meat hangs on it
        name: 'cage', maxHp: 1, dodge: 0, attack: 0, damage: { sides: 1, bonus: 0 }, armor: 0, inert: true, prop: true, lid: true, cage: true,
        money: [0, 0], potionChance: 0, stepSeconds: 1, windup: 1, attackCooldown: 9, weight: 0, minDepth: 21,
    },
    eyeInTheRafters: { // the boss of floor 22: a floating eye the size of a cart. It never leaves its place, and never strikes a blow
        name: 'great eye', maxHp: 360, dodge: 0, attack: 0, damage: { sides: 1, bonus: 0 }, armor: 6, rooted: true, noAttack: true,
        money: [2300, 5800], potionChance: 1, stepSeconds: 0.6, windup: 0.6, attackCooldown: 9, weight: 0, minDepth: 22,
    },
    sceneryFlat: { // what you hide from it behind: a painted flat on a stand. Nothing breaks it, but it can be carried off
        name: 'scenery', maxHp: 1, dodge: 0, attack: 0, damage: { sides: 1, bonus: 0 }, armor: 0, inert: true, prop: true, lid: true, flat: true,
        money: [0, 0], potionChance: 0, stepSeconds: 1, windup: 1, attackCooldown: 9, weight: 0, minDepth: 22,
    },
    sceneShifter: { // and who carries it (backstage-bosses.js strikeSet)
        name: 'scene shifter', maxHp: 40, dodge: 5, attack: 13, damage: { sides: 6, bonus: 2 }, pierce: 1, armor: 3, shifts: true, fleeting: true,
        money: [0, 0], potionChance: 0, stepSeconds: 0.45, windup: 0.4, attackCooldown: 2.2, weight: 0, minDepth: 22, look: 'stagehand',
    },
    demolitionCrew: { // the boss of floor 23: a titanothere in a hard hat
        name: 'demolition crew', maxHp: 380, dodge: 1, attack: 15, damage: { count: 2, sides: 6, bonus: 4 }, pierce: 1, armor: 6,
        money: [2400, 6200], potionChance: 1, stepSeconds: 0.45, windup: 0.6, attackCooldown: 3, weight: 0, minDepth: 23, look: 'titanothere', size: 1.35,
    },
    unionPresident: { // the boss of floor 24, whose health is the whole union's
        name: 'union president', maxHp: 400, dodge: 3, attack: 14, damage: { sides: 6, bonus: 3 }, pierce: 1, armor: 6,
        money: [2600, 6800], potionChance: 1, stepSeconds: 0.42, windup: 0.5, attackCooldown: 3, weight: 0, minDepth: 24, look: 'ogre', size: 1, // his own model wears his top hat
    },
    strikerGrubb: { // his officers: a blow at the one with the megaphone hurts the president
        name: 'striking steward', maxHp: 400, dodge: 3, attack: 14, damage: { sides: 6, bonus: 2 }, pierce: 1, armor: 6, officer: true, fleeting: true,
        money: [0, 0], potionChance: 0, stepSeconds: 0.5, windup: 0.6, attackCooldown: 4, weight: 0, minDepth: 24, kin: 'grubb', look: 'troll', size: 1,
    },
    strikerHrungk: {
        name: 'striking manager', maxHp: 400, dodge: 3, attack: 14, damage: { sides: 6, bonus: 2 }, pierce: 1, armor: 6, officer: true, fleeting: true,
        money: [0, 0], potionChance: 0, stepSeconds: 0.55, windup: 0.65, attackCooldown: 4.2, weight: 0, minDepth: 24, kin: 'hrungk', look: 'rockTroll', size: 1.25,
    },
    warden: { // the boss of floor 25, with the keys to all the others
        name: 'warden', maxHp: 420, dodge: 3, attack: 15, damage: { count: 2, sides: 6, bonus: 4 }, pierce: 1, armor: 7,
        money: [3000, 9000], potionChance: 1, stepSeconds: 0.45, windup: 0.6, attackCooldown: 3, weight: 0, minDepth: 25, look: 'turnkey', hat: 'cap', size: 1.3, warden: true,
    },
    // The guest stars of a rerun (reruns.js): relatives of old bosses, who come in at half health.
    guestSteward: {
        name: 'retired steward', maxHp: 260, dodge: 3, attack: 13, damage: { sides: 6, bonus: 2 }, pierce: 1, armor: 4, fleeting: true,
        money: [0, 0], potionChance: 0, stepSeconds: 0.5, windup: 0.6, attackCooldown: 2.6, weight: 0, minDepth: 26, kin: 'grubb', look: 'troll', size: 0.9,
    },
    guestGerbil: {
        name: 'understudy gerbil', maxHp: 180, dodge: 4, attack: 13, damage: { sides: 6, bonus: 1 }, pierce: 1, armor: 3, fleeting: true,
        money: [0, 0], potionChance: 0, stepSeconds: 0.28, windup: 0.4, attackCooldown: 1.9, weight: 0, minDepth: 26, kin: 'nibbles', look: 'frenziedGerbil', size: 2,
    },
    guestDigger: {
        name: 'visiting gravedigger', maxHp: 230, dodge: 3, attack: 13, damage: { sides: 6, bonus: 2 }, pierce: 1, armor: 3, undead: true, fleeting: true,
        money: [0, 0], potionChance: 0, stepSeconds: 0.55, windup: 0.5, attackCooldown: 2.4, weight: 0, minDepth: 26, kin: 'sexton', look: 'ghoul', size: 1,
    },
    guestSpider: {
        name: 'widow\'s daughter', maxHp: 180, dodge: 4, attack: 13, damage: { sides: 6, bonus: 1 }, pierce: 1, armor: 3, fleeting: true,
        money: [0, 0], potionChance: 0, stepSeconds: 0.32, windup: 0.45, attackCooldown: 2, weight: 0, minDepth: 26, kin: 'widow', look: 'giantSpider', size: 1,
    },
    troll: { // the boss of floors 26 and below before the reruns; saves made there still have him
        name: 'troll', maxHp: 30, dodge: 2, attack: 2, damage: { sides: 8, bonus: 3 }, armor: 5,
        money: [300, 900], potionChance: 1, stepSeconds: 0.55, windup: 0.7, attackCooldown: 2.2, weight: 0,
    },
    ...DEEP_MONSTERS, // from the Foundry down
};

for (const [key, type] of Object.entries(MONSTER_TYPES)) type.key = key; // names can have spaces

/** A monster type by key, or by name (saves made before types had keys). */
export function monsterType(keyOrName) {
    return MONSTER_TYPES[keyOrName] ?? Object.values(MONSTER_TYPES).find((t) => t.name === keyOrName);
}

const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** A room-floor square that isn't filled with furniture (rooms can be shaped, so not every square in the box is floor). */
export function isFloor(dungeon, i, j) {
    return dungeon.grid[i]?.[j] === 1 && !dungeon.blocked?.has(`${i},${j}`); // 1 = ROOM
}
const randInt = (random, min, max) => min + Math.floor(random() * (max - min + 1));
const cellKey = (i, j) => `${i},${j}`;

/**
 * The floors a monster type appears on: { min, max }. NetHack's monsters follow NetHack 3.6's
 * generation window: a monster is made only if its level is at most (experience level + depth) / 2
 * and at least depth / 6. DragonSpawn has no experience levels, and a NetHack hero's level keeps
 * roughly in step with depth, so the cap is taken as the depth itself: a level 5 wolf first appears
 * on floor 5. NetHack lets weak monsters linger much longer than we do. Here they give way to worse
 * things about two floors for every level down from floor 8, so jackals stop after floor 8, hill orcs
 * after floor 12 and wolves after floor 18. Only the strongest (LASTING_LEVEL) never stop. A band's own
 * creatures keep to it; those of the bands that come round again (LOOP) do too (livesOn).
 */
const LASTING_LEVEL = 9;
export function spawnDepths(type) {
    const level = type.level ?? 0;
    let min = statFloor(type);
    if (type.band) {
        const next = BANDS[BANDS.findIndex((band) => band.key === type.band) + 1];
        return { min, max: (next?.from ?? LOOP.from + LOOP.floors) - 1 };
    }
    if (!type.weight) return { min, max: Infinity }; // bosses and their helpers go where their fight is
    while (!welcome(type, min)) min++; // its first floor is one that will have it
    return { min, max: type.maxDepth ?? (level >= LASTING_LEVEL ? Infinity : 2 * level + 8) };
}

// The floor a type's stat block is written for: its first, before a band turns it away.
const statFloor = (type) => {
    const min = Math.max(1, type.level ?? type.minDepth ?? 1);
    return type.band ? Math.max(min, BANDS.find((band) => band.key === type.band).from) : min;
};

// Whether the band on floor `depth` has room for this wanderer: the Crypts take the dead and a few vermin.
const welcome = (type, depth) => {
    const { guests } = bandFor(depth);
    return !guests || !!type.undead || guests.includes(type.key);
};

/** Whether an ordinary monster of this type can turn up on floor `depth`. */
export function livesOn(type, depth) {
    const { min, max } = spawnDepths(type);
    if (type.band) return type.weight > 0 && depth >= min && bandFor(depth).key === type.band;
    return type.weight > 0 && depth >= min && depth <= max && welcome(type, depth);
}

// The share of a floor's groups that are the band's own creatures, where a room suits any. Fewer
// kinds wander the deep floors, so there it is most of them; and the Crypts belong to the dead.
const nativeShare = (depth) => (depth >= 13 ? 0.65 : bandFor(depth).guests ? 0.88 : 0.45);

// A type for one group in a room of theme `theme` with `water` squares of pool: often one of the
// band's own creatures, else anything that wanders these depths.
function pickType(random, depth, theme, water) {
    const suits = (t) => (!t.rooms || t.rooms.includes(theme)) && (!t.waterbound || water >= Math.max(2, t.pack?.[1] ?? 1));
    const about = Object.values(MONSTER_TYPES).filter((t) => livesOn(t, depth));
    const atHome = (t) => t.band || t.haunts === bandFor(depth).key;
    const natives = about.filter((t) => atHome(t) && suits(t));
    const wanderers = about.filter((t) => !atHome(t));
    const types = natives.length && (!wanderers.length || random() < nativeShare(depth)) ? natives : wanderers;
    let roll = random() * types.reduce((sum, t) => sum + t.weight, 0);
    for (const type of types) {
        roll -= type.weight;
        if (roll < 0) return type;
    }
    return types[types.length - 1];
}

/** Number of steps from `from` to every reachable square (BFS over legal moves). */
export function distanceMap(dungeon, from) {
    const dist = new Map([[cellKey(from.i, from.j), 0]]);
    const queue = [from];
    for (let q = 0; q < queue.length; q++) {
        const { i, j } = queue[q];
        const d = dist.get(cellKey(i, j));
        for (const [di, dj] of NEIGHBOURS) {
            const key = cellKey(i + di, j + dj);
            if (!dist.has(key) && canMove(dungeon, i, j, di, dj)) {
                dist.set(key, d + 1);
                queue.push({ i: i + di, j: j + dj });
            }
        }
    }
    return dist;
}

/**
 * Chooses the special places of a level: the boss room (the farthest one from the start by walking
 * distance that is big enough for a fight, or just the farthest) with the stairs down in it, and a
 * safe shop room with the merchant at its centre.
 * Returns { startRoom, bossRoom, shopRoom, stairs: { i, j }, merchant: { i, j } | null }.
 */
export function planLevel(dungeon, startRoom, start, random = Math.random) {
    const steps = distanceMap(dungeon, start);
    const centre = (r) => ({ i: r.x + (r.width >> 1), j: r.y + (r.height >> 1) });
    const distanceTo = (index) => {
        const c = centre(dungeon.rooms[index]);
        return steps.get(cellKey(c.i, c.j)) ?? 0;
    };
    const others = dungeon.rooms.map((_, index) => index).filter((index) => index !== startRoom);
    const roomy = others.filter((index) => Math.min(dungeon.rooms[index].width, dungeon.rooms[index].height) >= ARENA_SIZE);
    const bossRoom = (roomy.length && others.length > 1 ? roomy : others).reduce((best, index) => (best === null || distanceTo(index) > distanceTo(best) ? index : best), null);
    const shopChoices = others.filter((index) => index !== bossRoom);
    // The market takes the biggest room left, so all its stalls fit (ties broken at random).
    // Rectangular rooms come first: the market's stalls line straight walls.
    const area = (index) => {
        const r = dungeon.rooms[index];
        return r.width * r.height + random() * 0.5 + ((r.shape ?? 'rect') === 'rect' ? 1000 : 0);
    };
    const shopRoom = shopChoices.length ? shopChoices.reduce((best, index) => (area(index) > area(best) ? index : best)) : null;

    // Stairs go on an inner square of the boss room (away from the walls), not its centre.
    const boss = dungeon.rooms[bossRoom];
    // (Rooms can be shaped, so the choice is made from the squares that really are floor.)
    const inner = [];
    const anyFloor = [];
    for (let i = boss.x; i < boss.x + boss.width; i++) {
        for (let j = boss.y; j < boss.y + boss.height; j++) {
            if (!isFloor(dungeon, i, j) || (i === centre(boss).i && j === centre(boss).j)) continue;
            anyFloor.push({ i, j });
            if (i > boss.x && i < boss.x + boss.width - 1 && j > boss.y && j < boss.y + boss.height - 1) inner.push({ i, j });
        }
    }
    const choices = inner.length ? inner : anyFloor.length ? anyFloor : [centre(boss)];
    const stairs = choices[Math.floor(random() * choices.length)];

    return { startRoom, bossRoom, shopRoom, stairs, merchant: shopRoom === null ? null : centre(dungeon.rooms[shopRoom]) };
}

/** A weak blow that finds no way past good armor still can from this floor down (see scaleMonsterType). */
export const GRAZE_FROM = 5;
const GRAZE_DAMAGE = 6; // a glancing blow does a sixth of the monster's average damage, and at least 1

const TOUGHENS = 12; // floors past its first that an ordinary monster goes on getting harder to hurt

// How much health an ordinary monster has gained `d` floors past its first, as a share of what it had
// there: `rate` a floor for six floors, half that for six more, then a sixth. (The deep floors' own
// have a deep floor's health to begin with, so their rate is lower.)
const wildGrowth = (d, rate) => rate * (Math.min(d, 6) + Math.max(0, Math.min(d, TOUGHENS) - 6) / 2 + Math.max(0, d - TOUGHENS) / 6);

/** The average damage of a blow, before armor. */
const averageDamage = ({ count = 1, sides, bonus }) => (count * (sides + 1)) / 2 + bonus;

/**
 * Deeper monsters are tougher, better armoured, more accurate, and carry more money.
 * Stat blocks are written for the floor a monster belongs on by its level (statFloor); it grows from there.
 *
 * Health grows by 30% of the stat block a floor, and ordinary monsters' growth tails off (wildGrowth).
 * Heroes' armor grows faster than their weapons do, so ordinary monsters get little more armor (or
 * they would take minutes to kill) but learn to find the gaps in the hero's: `graze` is the chance
 * that a blow the armor would have stopped does `pierce` damage anyway. Packs graze less, because
 * several strike at once, and so do monsters whose touch does more than wound. Bosses and their
 * helpers (weight 0) keep the steeper growth their fights are tuned to, until they return in a rerun (reruns.js).
 */
export function scaleMonsterType(type, depth) {
    const wild = type.weight > 0;
    if (!wild && isRerun(depth)) return rerunType(type, depth);
    const d = Math.max(0, depth - statFloor(type));
    const scaled = {
        ...type,
        maxHp: Math.round(type.maxHp * (1 + (wild ? wildGrowth(d, DEEP_MONSTERS[type.key] ? 0.07 : 0.3) : 0.3 * d))),
        attack: type.attack + (wild ? Math.floor(d / 3) : Math.ceil(d * 0.75)),
        dodge: type.dodge + Math.floor(wild ? Math.min(d, TOUGHENS) / 4 : d / 2),
        armor: type.armor + Math.floor(wild ? Math.min(d, TOUGHENS) / 4 : d / 2),
        damage: { ...type.damage, bonus: type.damage.bonus + Math.floor(d / 2) },
        money: type.money.map((v) => Math.round(v * (1 + 0.4 * d))),
    };
    if (wild && depth >= GRAZE_FROM && !type.pierce && !type.inert && !type.noAttack) {
        const pack = type.pack?.[1] ?? 1;
        scaled.pierce = Math.max(1, Math.round(averageDamage(scaled.damage) / GRAZE_DAMAGE));
        const venomous = type.poison || type.paralyze || type.hold; // a scratch from these is bad enough
        scaled.graze = pack >= 3 || venomous ? 0.2 : pack === 2 ? 0.35 : 0.5;
    }
    return scaled;
}

/**
 * Where the boss waits: the square of its room nearest the stairs that a hero can walk to. (The
 * stairs are sealed until it dies, so it must never stand walled in behind furniture.)
 */
export function bossPost(dungeon, plan, start) {
    const { x, y, width, height } = dungeon.rooms[plan.bossRoom];
    const reachable = distanceMap(dungeon, start);
    const platform = new Set([...(plan.platform ?? []), ...(plan.belts ?? []).flat().map(([i, j]) => cellKey(i, j))]);
    let best = null;
    for (let i = x; i < x + width; i++) {
        for (let j = y; j < y + height; j++) {
            const away = Math.abs(i - plan.stairs.i) + Math.abs(j - plan.stairs.j);
            if (away === 0 || !isFloor(dungeon, i, j) || !reachable.has(cellKey(i, j)) || platform.has(cellKey(i, j))) continue;
            if (!best || away < best.away) best = { i, j, away };
        }
    }
    return best && { i: best.i, j: best.j };
}

// Puts the seats with one square between them and a belt first: from there a hero can pull a lever
// with the boss still on it. Returns how many there are.
function besideBelts(seats, belts) {
    const gap = (seat) => Math.min(...belts.flat().map(([i, j]) => Math.abs(seat.i - i) + Math.abs(seat.j - j)));
    seats.sort((a, b) => (gap(b) === 2) - (gap(a) === 2));
    return seats.filter((seat) => gap(seat) === 2).length;
}

// Brings the seat farthest from everyone already `sitting` forward to seats[n], out of the first `most`.
function farthestFirst(seats, n, sitting, most) {
    const room = (seat) => Math.min(...sitting.map((o) => Math.hypot(o.i - seat.i, o.j - seat.j)));
    let best = n;
    for (let k = n + 1; k < most; k++) if (room(seats[k]) > room(seats[best])) best = k;
    [seats[n], seats[best]] = [seats[best], seats[n]];
}

/**
 * Places monsters in every room except the start and shop rooms: 0-2 regular monsters per room
 * (one more in big rooms). The boss room holds only the floor's boss, beside the stairs it
 * guards, and the crowd that belongs to it (bosses.js). Many are the depth band's own creatures.
 * Stats scale with `depth`.
 */
export function spawnMonsters(dungeon, plan, start, depth = 1, random = Math.random) {
    const monsters = [];
    const taken = new Set([cellKey(start.i, start.j), cellKey(plan.stairs.i, plan.stairs.j)]);
    if (plan.merchant) taken.add(cellKey(plan.merchant.i, plan.merchant.j));

    const poolIn = (room) => (plan.decor?.pools ?? []).filter(([i, j]) => i >= room.x && i < room.x + room.width && j >= room.y && j < room.y + room.height);
    const place = (room, baseType, pool) => {
        const type = scaleMonsterType(baseType, depth);
        for (let attempt = 0; attempt < 20; attempt++) {
            const [i, j] = type.waterbound ? pool[randInt(random, 0, pool.length - 1)]
                : [randInt(random, room.x, room.x + room.width - 1), randInt(random, room.y, room.y + room.height - 1)];
            if (taken.has(cellKey(i, j)) || !isFloor(dungeon, i, j)) continue;
            taken.add(cellKey(i, j));
            monsters.push({ id: monsters.length, type, hp: type.maxHp, i, j, awake: false });
            return;
        }
    };

    dungeon.rooms.forEach((room, index) => {
        if (index === plan.startRoom || index === plan.shopRoom || index === plan.bossRoom) return;
        const count = randInt(random, 0, 2) + (room.width * room.height > 60 ? 1 : 0);
        const pool = poolIn(room);
        for (let n = 0; n < count; n++) {
            const type = pickType(random, depth, plan.decor?.themes[index], pool.length);
            const [least, most] = type.pack ?? [1, 1];
            const group = randInt(random, least, most);
            for (let k = 0; k < group; k++) place(room, type, pool);
        }
    });
    const post = bossPost(dungeon, plan, start);
    if (post) {
        const { key = bossKeyFor(depth), twist, guest } = plan.rerun ?? {};
        const type = twistedType(scaleMonsterType(MONSTER_TYPES[key], depth), twist);
        monsters.push({ id: monsters.length, type, hp: type.maxHp, ...post, awake: false, twist, guest });
        taken.add(cellKey(post.i, post.j));
        const { crowd, hide, partner, soul } = BOSSES[type.key];
        const room = dungeon.rooms[plan.bossRoom];
        for (const [i, j] of (plan.belts ?? []).flat()) taken.add(cellKey(i, j)); // nothing stands on the belts
        const isTaken = (i, j) => taken.has(cellKey(i, j));
        if (hide) monsters[monsters.length - 1].hidden = true;
        if (partner) { // the other one sleeps beside it
            const inRoom = (i, j) => i >= room.x && i < room.x + room.width && j >= room.y && j < room.y + room.height;
            const partnerType = twistedType(scaleMonsterType(MONSTER_TYPES[partner], depth), twist);
            const beds = helpSquares(dungeon, post, 12, (i, j) => isTaken(i, j) || !inRoom(i, j));
            const bed = beds.find(({ i, j }) => {
                const reach = distanceMap({ ...dungeon, blocked: new Set([...(dungeon.blocked ?? []), cellKey(i, j)]) }, start);
                return reach.has(cellKey(post.i, post.j)) && reach.has(cellKey(plan.stairs.i, plan.stairs.j));
            }) ?? beds[0];
            if (bed) {
                monsters.push({ id: monsters.length, type: partnerType, hp: partnerType.maxHp, ...bed, awake: false, twist });
                taken.add(cellKey(bed.i, bed.j));
            }
        }
        if (crowd) {
            const crowdType = scaleMonsterType(MONSTER_TYPES[crowd.type], depth);
            const inRoom = (i, j) => i >= room.x && i < room.x + room.width && j >= room.y && j < room.y + room.height;
            const seats = shuffleSquares(dungeon, post, inRoom, isTaken, Infinity, random, crowd.edge);
            const blocked = new Set(dungeon.blocked);
            const sitting = [];
            let seated = 0;
            const open = distanceMap(dungeon, start).size;
            const first = seats.length;
            const best = crowd.beside === 'belts' ? besideBelts(seats, plan.belts) : 0;
            for (let n = 0; seated < crowd.count; n++) {
                // Too few seats in a cramped room: any free square will have to do, even one that blocks off a
                // corner (but not where a book, or the boss who goes to it, could end up behind it).
                if (n === first) seats.push(...shuffleSquares(dungeon, post, inRoom, (i, j) => isTaken(i, j) || blocked.has(cellKey(i, j)), Infinity, random));
                if (n >= seats.length) break;
                if (crowd.spread && n < first) farthestFirst(seats, n, sitting, n < best ? best : first);
                const { i, j } = seats[n];
                // Nobody sits where they would cut the boss, the stairs or any corner of the room off from the heroes.
                blocked.add(cellKey(i, j));
                const reach = distanceMap({ ...dungeon, blocked }, start);
                if (((n < first || soul) && reach.size < open - seated - 1) || !reach.has(cellKey(post.i, post.j)) || !reach.has(cellKey(plan.stairs.i, plan.stairs.j))) {
                    blocked.delete(cellKey(i, j));
                    continue;
                }
                seated++;
                sitting.push({ i, j });
                monsters.push({ id: monsters.length, type: crowdType, hp: crowdType.maxHp, i, j, awake: false, watching: !crowdType.prop, shut: crowdType.lit, book: seated <= (soul?.books ?? 0) || undefined });
            }
        }
    }
    return monsters;
}

/**
 * Whether `to` can be seen from `from` within `radius` squares: a line between square centres
 * that never passes through a wall (diagonal steps need an open path around one side).
 */
export function canSee(dungeon, from, to, radius) {
    const dx = to.i - from.i;
    const dy = to.j - from.j;
    if (dx * dx + dy * dy > radius * radius) return false;

    const steps = Math.max(Math.abs(dx), Math.abs(dy));
    let { i, j } = from;
    for (let s = 1; s <= steps; s++) {
        const ni = from.i + Math.round((dx * s) / steps);
        const nj = from.j + Math.round((dy * s) / steps);
        const si = ni - i;
        const sj = nj - j;
        const open =
            si !== 0 && sj !== 0
                ? (canMove(dungeon, i, j, si, 0) && canMove(dungeon, i + si, j, 0, sj)) ||
                  (canMove(dungeon, i, j, 0, sj) && canMove(dungeon, i, j + sj, si, 0))
                : canMove(dungeon, i, j, si, sj);
        if (!open) return false;
        i = ni;
        j = nj;
    }
    return true;
}

/**
 * First step of a shortest legal path from `from` towards `to`, avoiding squares for which
 * `isBlocked(i, j)` is true (the target itself is always allowed). Returns [di, dj] or null.
 */
export function stepTowards(dungeon, from, to, isBlocked, maxDistance = Infinity) {
    const first = new Map([[cellKey(from.i, from.j), null]]);
    const queue = [{ ...from, d: 0 }];
    for (let q = 0; q < queue.length; q++) {
        const { i, j, d } = queue[q];
        if (d >= maxDistance) continue;
        for (const [di, dj] of NEIGHBOURS) {
            const ni = i + di;
            const nj = j + dj;
            const key = cellKey(ni, nj);
            if (first.has(key) || !canMove(dungeon, i, j, di, dj)) continue;
            const step = first.get(cellKey(i, j)) ?? [di, dj];
            if (ni === to.i && nj === to.j) return step;
            if (isBlocked(ni, nj)) continue;
            first.set(key, step);
            queue.push({ i: ni, j: nj, d: d + 1 });
        }
    }
    return null;
}

/** Whether a and b are orthogonal neighbours with no wall between them. */
export function canReach(dungeon, a, b) {
    const di = b.i - a.i;
    const dj = b.j - a.j;
    return Math.abs(di) + Math.abs(dj) === 1 && canMove(dungeon, a.i, a.j, di, dj);
}

/**
 * Decides what an idle monster does next: { kind: 'attack' } | { kind: 'move', di, dj } |
 * { kind: 'wait' }. Asleep monsters wake when they see the player, then chase relentlessly.
 * The game calls this whenever the monster has finished its previous move or attack.
 */
export function monsterDecision(dungeon, monster, player, isBlocked, sightRadius) {
    if (!monster.awake && canSee(dungeon, monster, player, sightRadius)) monster.awake = true;
    if (!monster.awake) return { kind: 'wait' };
    if (canReach(dungeon, monster, player)) return { kind: 'attack' };
    const step = stepTowards(dungeon, monster, player, isBlocked);
    return step ? { kind: 'move', di: step[0], dj: step[1] } : { kind: 'wait' };
}

/**
 * Places health potions in random rooms other than the start and shop rooms (about one per two
 * rooms, at least two), never on the start, stairs or merchant squares. Returns [{ i, j }].
 */
export function placePotions(dungeon, plan, start, random = Math.random) {
    const rooms = dungeon.rooms.filter((_, index) => index !== plan.startRoom && index !== plan.shopRoom);
    const count = Math.max(2, Math.round(dungeon.rooms.length / 2));
    const taken = new Set([cellKey(start.i, start.j), cellKey(plan.stairs.i, plan.stairs.j)]);
    if (plan.merchant) taken.add(cellKey(plan.merchant.i, plan.merchant.j));
    const potions = [];
    for (let attempt = 0; attempt < count * 20 && potions.length < count && rooms.length; attempt++) {
        const room = rooms[Math.floor(random() * rooms.length)];
        const i = randInt(random, room.x, room.x + room.width - 1);
        const j = randInt(random, room.y, room.y + room.height - 1);
        if (taken.has(cellKey(i, j)) || !isFloor(dungeon, i, j)) continue;
        taken.add(cellKey(i, j));
        potions.push({ i, j });
    }
    return potions;
}

/** What a monster leaves behind when killed: { money (copper pieces), potion }. */
export function rollLoot(type, random = Math.random) {
    return { money: randInt(random, ...type.money), potion: random() < type.potionChance };
}
