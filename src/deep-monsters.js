// The ordinary monsters at home on the deep floors (depth-bands.js, from the Foundry down): stat
// blocks in the form combat.js describes, which adds them to MONSTER_TYPES. Each is met only in its
// own band, so its figures are what it has on that band's first floor; it grows from there. Pure data.

export const DEEP_MONSTERS = {
    // ---- The Foundry (13-14) ----
    slagling: { // what spills when nobody is watching the ladle
        name: 'slagling', maxHp: 28, dodge: 5, attack: 8, damage: { sides: 8, bonus: 3 }, armor: 3,
        money: [0, 80], potionChance: 0.04, stepSeconds: 0.4, windup: 0.3, attackCooldown: 1.0, weight: 3, band: 'foundry', pack: [2, 4],
    },
    bellowsHound: { // leather sides, iron ribs, and a nose that glows when it breathes in
        name: 'bellows hound', maxHp: 60, dodge: 6, attack: 8, damage: { count: 2, sides: 6, bonus: 2 }, armor: 5,
        breath: { count: 2, sides: 8, range: 4, element: 'fire', style: 'bellows', cooldown: 5 },
        money: [40, 200], potionChance: 0.1, stepSeconds: 0.28, windup: 0.4, attackCooldown: 1.2, weight: 3, band: 'foundry',
    },
    ironSentry: { // cast in one piece, and just as easy to argue with
        name: 'cast iron sentry', maxHp: 78, dodge: 2, attack: 9, damage: { count: 3, sides: 6, bonus: 2 }, armor: 8,
        money: [120, 500], potionChance: 0.12, stepSeconds: 0.65, windup: 0.65, attackCooldown: 1.7, weight: 2, band: 'foundry',
    },

    // ---- The Steamworks (15) ----
    clockworkRat: { // somebody wound them all up and left
        name: 'clockwork rat', maxHp: 30, dodge: 7, attack: 8, damage: { sides: 8, bonus: 2 }, armor: 4,
        money: [0, 60], potionChance: 0.03, stepSeconds: 0.18, windup: 0.22, attackCooldown: 0.9, weight: 3, band: 'steamworks', pack: [3, 5],
    },
    boilerman: { // a boiler with arms; the gauge on its chest is in the red
        name: 'boilerman', maxHp: 92, dodge: 3, attack: 9, damage: { count: 2, sides: 8, bonus: 2 }, armor: 7,
        breath: { count: 3, sides: 6, range: 3, element: 'fire', style: 'steam', cooldown: 5 },
        money: [120, 520], potionChance: 0.15, stepSeconds: 0.55, windup: 0.5, attackCooldown: 1.5, weight: 2, band: 'steamworks',
    },
    brassSpider: { // it used to mend the pipes, and still ties things up neatly
        name: 'brass spider', maxHp: 62, dodge: 6, attack: 9, damage: { count: 2, sides: 6, bonus: 2 }, armor: 6,
        hold: 1.2, grips: 'winds you up in copper wire',
        money: [60, 260], potionChance: 0.1, stepSeconds: 0.26, windup: 0.4, attackCooldown: 1.4, weight: 3, band: 'steamworks',
    },

    // ---- The Hive (16) ----
    officeDrone: { // a bee with somewhere to be
        name: 'office drone', maxHp: 34, dodge: 8, attack: 9, damage: { sides: 8, bonus: 2 }, armor: 2, poison: { sides: 4 },
        money: [0, 40], potionChance: 0.05, stepSeconds: 0.2, windup: 0.3, attackCooldown: 1.1, weight: 3, band: 'hive', pack: [3, 5],
    },
    hiveGuard: { // as tall as a pony, and it has your description
        name: 'hive guard', maxHp: 86, dodge: 6, attack: 10, damage: { count: 2, sides: 8, bonus: 2 }, armor: 6, poison: { sides: 6 },
        money: [40, 200], potionChance: 0.1, stepSeconds: 0.24, windup: 0.4, attackCooldown: 1.3, weight: 2, band: 'hive',
    },
    royalJelly: { // it is what they feed to queens; it would rather feed itself
        name: 'royal jelly', maxHp: 115, dodge: 1, attack: 9, damage: { count: 2, sides: 6, bonus: 2 }, armor: 3,
        hold: 1.5, grips: 'gums your boots to the floor',
        money: [40, 240], potionChance: 0.3, stepSeconds: 0.7, windup: 0.5, attackCooldown: 1.6, weight: 2, band: 'hive',
    },

    // ---- The Overgrowth (17-18) ----
    stranglerVine: { // the one that moved
        name: 'strangler vine', maxHp: 84, dodge: 3, attack: 10, damage: { count: 2, sides: 6, bonus: 3 }, armor: 4,
        hold: 1.5, grips: 'loops round your ankles and pulls tight',
        money: [20, 160], potionChance: 0.12, stepSeconds: 0.85, windup: 0.45, attackCooldown: 1.5, weight: 3, band: 'overgrowth',
    },
    sporeling: { // a toadstool on two stubby legs; hitting it is half the problem
        name: 'sporeling', maxHp: 38, dodge: 4, attack: 9, damage: { sides: 8, bonus: 3 }, armor: 2,
        passive: { kind: 'spores', sides: 6, seconds: 0.6 },
        money: [0, 60], potionChance: 0.1, stepSeconds: 0.45, windup: 0.35, attackCooldown: 1.2, weight: 3, band: 'overgrowth', pack: [2, 4],
    },
    brambleBoar: { // more thorn than pig
        name: 'bramble boar', maxHp: 98, dodge: 5, attack: 11, damage: { count: 3, sides: 6, bonus: 2 }, armor: 6,
        money: [20, 160], potionChance: 0.08, stepSeconds: 0.22, windup: 0.4, attackCooldown: 1.4, weight: 2, band: 'overgrowth',
    },

    // ---- The Hall of Mirrors (19) ----
    reflection: { // it has been practising your moves
        name: 'reflection', maxHp: 96, dodge: 8, attack: 12, damage: { count: 2, sides: 8, bonus: 3 }, armor: 5, blade: true,
        money: [80, 400], potionChance: 0.2, stepSeconds: 0.36, windup: 0.32, attackCooldown: 1.1, weight: 3, band: 'mirrors',
    },
    shardling: { // seven years' bad luck, all at once
        name: 'shardling', maxHp: 38, dodge: 8, attack: 11, damage: { sides: 10, bonus: 2 }, armor: 3,
        money: [0, 60], potionChance: 0.04, stepSeconds: 0.24, windup: 0.25, attackCooldown: 0.9, weight: 3, band: 'mirrors', pack: [3, 5],
    },

    // ---- The Midway (20-21) ----
    midwayClown: { // nobody booked it
        name: 'midway clown', maxHp: 90, dodge: 8, attack: 14, damage: { count: 2, sides: 8, bonus: 6 }, armor: 3,
        money: [60, 320], potionChance: 0.2, stepSeconds: 0.32, windup: 0.35, attackCooldown: 1.1, weight: 3, band: 'midway', pack: [1, 3],
    },
    carouselHorse: { // off its pole, and making up for lost time
        name: 'carousel horse', maxHp: 125, dodge: 5, attack: 14, damage: { count: 3, sides: 6, bonus: 6 }, armor: 7,
        money: [40, 260], potionChance: 0.08, stepSeconds: 0.18, windup: 0.4, attackCooldown: 1.4, weight: 2, band: 'midway',
    },
    balloonBeast: { // a dog, or possibly a giraffe; do not pop it standing next to it
        name: 'balloon beast', maxHp: 24, dodge: 3, attack: 0, damage: { sides: 1, bonus: 0 }, armor: 0,
        explodes: { count: 6, sides: 6 },
        money: [0, 40], potionChance: 0, stepSeconds: 0.7, windup: 1.0, attackCooldown: 9, weight: 1, band: 'midway',
    },

    // ---- Backstage (22-24) ----
    stagehand: { // dressed in black so you do not notice them, until you do
        name: 'stagehand', maxHp: 98, dodge: 10, attack: 14, damage: { count: 2, sides: 8, bonus: 7 }, armor: 5,
        money: [60, 360], potionChance: 0.2, stepSeconds: 0.3, windup: 0.32, attackCooldown: 1.1, weight: 3, band: 'backstage', pack: [1, 3],
    },
    wardrobeDummy: { // last season's costumes, still in them
        name: 'wardrobe dummy', maxHp: 66, dodge: 4, attack: 13, damage: { sides: 10, bonus: 7 }, armor: 5,
        money: [0, 120], potionChance: 0.06, stepSeconds: 0.45, windup: 0.4, attackCooldown: 1.2, weight: 3, band: 'backstage', pack: [2, 4],
    },
    stageLight: { // it follows whoever is the star; congratulations
        name: 'stage light', maxHp: 88, dodge: 6, attack: 13, damage: { count: 2, sides: 6, bonus: 6 }, armor: 6,
        breath: { count: 4, sides: 6, range: 6, element: 'fire', style: 'spotlight', cooldown: 5 },
        money: [40, 240], potionChance: 0.1, stepSeconds: 0.45, windup: 0.6, attackCooldown: 1.5, weight: 2, band: 'backstage',
    },

    // ---- The Lockup (25) ----
    turnkey: { // it has a key for everything but the way out
        name: 'turnkey', maxHp: 155, dodge: 5, attack: 15, damage: { count: 3, sides: 6, bonus: 7 }, armor: 7,
        hold: 1.4, grips: 'snaps a cuff on your wrist',
        money: [200, 900], potionChance: 0.2, stepSeconds: 0.5, windup: 0.5, attackCooldown: 1.6, weight: 2, band: 'lockup',
    },
    jailHound: { // it has your scent, and everyone else's
        name: 'jail hound', maxHp: 92, dodge: 8, attack: 14, damage: { count: 2, sides: 6, bonus: 7 }, armor: 5,
        money: [0, 120], potionChance: 0.06, stepSeconds: 0.18, windup: 0.3, attackCooldown: 1.0, weight: 3, band: 'lockup', pack: [2, 3],
    },
    oldLag: { // served his time, and then served it again
        name: 'old lag', maxHp: 88, dodge: 4, attack: 14, damage: { count: 2, sides: 6, bonus: 8 }, armor: 4, undead: true,
        money: [40, 260], potionChance: 0.12, stepSeconds: 0.55, windup: 0.4, attackCooldown: 1.3, weight: 3, band: 'lockup', pack: [2, 3],
    },

    // ---- The Glacier (26-28) ----
    iceTroll: { // NetHack's, and it gets better
        name: 'ice troll', maxHp: 165, dodge: 5, attack: 15, damage: { count: 3, sides: 6, bonus: 8 }, armor: 7, regen: 2,
        money: [120, 600], potionChance: 0.15, stepSeconds: 0.5, windup: 0.5, attackCooldown: 1.6, weight: 2, band: 'glacier',
    },
    rimeStalker: { // the snow has whiskers
        name: 'rime stalker', maxHp: 112, dodge: 9, attack: 15, damage: { count: 2, sides: 8, bonus: 8 }, armor: 5,
        money: [0, 140], potionChance: 0.08, stepSeconds: 0.17, windup: 0.3, attackCooldown: 1.0, weight: 3, band: 'glacier', pack: [1, 2],
    },
    snowWisp: { // a very small blizzard with an opinion of you
        name: 'snow wisp', maxHp: 80, dodge: 10, attack: 14, damage: { count: 2, sides: 6, bonus: 6 }, armor: 2,
        breath: { count: 4, sides: 6, range: 5, element: 'cold', style: 'flurry', cooldown: 5 },
        money: [0, 100], potionChance: 0.15, stepSeconds: 0.24, windup: 0.45, attackCooldown: 1.2, weight: 3, band: 'glacier',
    },

    // ---- The Ember Deep (29-31) ----
    cinderling: { // a small fire that has learned to walk, and to bring friends
        name: 'cinderling', maxHp: 74, dodge: 7, attack: 15, damage: { sides: 10, bonus: 8 }, armor: 3,
        money: [0, 100], potionChance: 0.05, stepSeconds: 0.28, windup: 0.3, attackCooldown: 1.0, weight: 3, band: 'ember', pack: [2, 4],
    },
    magmaCrawler: { // the crust is armor; the rest is not something to stand near
        name: 'magma crawler', maxHp: 175, dodge: 3, attack: 16, damage: { count: 3, sides: 8, bonus: 7 }, armor: 9,
        money: [60, 400], potionChance: 0.1, stepSeconds: 0.7, windup: 0.6, attackCooldown: 1.7, weight: 2, band: 'ember',
    },
    salamander: { // NetHack's: it hugs, and it is on fire
        name: 'salamander', maxHp: 145, dodge: 7, attack: 15, damage: { count: 2, sides: 8, bonus: 8 }, armor: 6,
        hold: 1.2, grips: 'coils its burning tail round you',
        breath: { count: 4, sides: 6, range: 4, element: 'fire', cooldown: 6 },
        money: [100, 500], potionChance: 0.2, stepSeconds: 0.35, windup: 0.45, attackCooldown: 1.4, weight: 2, band: 'ember',
    },

    // ---- The Abyss (32-34) ----
    fathomWalker: { // walked in from the bottom of the sea, still in the suit
        name: 'fathom walker', maxHp: 120, dodge: 4, attack: 16, damage: { count: 2, sides: 8, bonus: 9 }, armor: 8, swim: 0.35,
        money: [80, 420], potionChance: 0.12, stepSeconds: 0.6, windup: 0.45, attackCooldown: 1.4, weight: 3, band: 'abyss', pack: [1, 3],
    },
    gulper: { // mostly mouth
        name: 'gulper', maxHp: 155, dodge: 6, attack: 16, damage: { count: 4, sides: 6, bonus: 8 }, armor: 5,
        money: [0, 200], potionChance: 0.1, stepSeconds: 0.24, windup: 0.5, attackCooldown: 1.6, weight: 3, band: 'abyss', waterbound: true,
    },
    lanternFish: { // the light is lovely; the light is the last thing you should look at
        name: 'lantern fish', maxHp: 118, dodge: 6, attack: 15, damage: { count: 2, sides: 8, bonus: 7 }, armor: 5, swim: 0.2,
        paralyze: 0.8, numbs: 'light goes in at your eyes and switches you off',
        money: [40, 260], potionChance: 0.15, stepSeconds: 0.38, windup: 0.5, attackCooldown: 1.7, weight: 2, band: 'abyss',
    },

    // ---- Dead Air (35-37) ----
    staticGhost: { // a show that was never finished, still broadcasting
        name: 'static ghost', maxHp: 125, dodge: 10, attack: 16, damage: { count: 2, sides: 8, bonus: 8 }, armor: 3, undead: true,
        breath: { count: 4, sides: 6, range: 5, element: 'mind', style: 'static', cooldown: 5 },
        money: [40, 260], potionChance: 0.15, stepSeconds: 0.3, windup: 0.5, attackCooldown: 1.2, weight: 3, band: 'deadAir',
    },
    laughTrack: { // sets of teeth, off their stands; everything you do is hilarious
        name: 'laugh track', maxHp: 84, dodge: 8, attack: 16, damage: { sides: 10, bonus: 9 }, armor: 4,
        money: [0, 100], potionChance: 0.05, stepSeconds: 0.25, windup: 0.28, attackCooldown: 0.95, weight: 3, band: 'deadAir', pack: [3, 4],
    },
    testCard: { // please stand by
        name: 'test card', maxHp: 200, dodge: 3, attack: 17, damage: { count: 3, sides: 8, bonus: 9 }, armor: 9,
        money: [200, 900], potionChance: 0.2, stepSeconds: 0.6, windup: 0.6, attackCooldown: 1.7, weight: 2, band: 'deadAir',
    },
};
