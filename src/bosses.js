// Floor bosses: who guards each floor's stairs, how their special moves work, and what beating one
// is worth. The stairs stay sealed until the floor's boss is dead. No three.js or DOM, so the
// browser and the shared dungeon's server play the same fight (monster-ai.js runs the boss's turns).
import { canMove } from './dungeon.js';
import { isWet } from './water.js';

export const ARENA_SIZE = 7; // squares: the boss room is at least this wide and deep where the floor has one
export const CALM_SECONDS = 10; // with every hero out of the arena this long, the boss gives up and goes home
export const FIGHT_REACH = 8; // squares: a hero this near a boss is still in the fight, in its arena or not
export const EXTRA_HERO_HEALTH = 0.6; // more health per hero in the arena beyond the first, when it wakes
export const MIN_SLAM_DAMAGE = 3;

// The ranks follow the Dungeon Crawler Carl books. A rank is also its Boss Box's tier (loot.js TIERS).
export const RANKS = ['Neighborhood', 'Borough', 'City', 'Province', 'Country', 'Floor'];
const RANK_FROM = [1, 4, 7, 10, 16, 22]; // the first floor of each rank

/** The rank (an index into RANKS) of the boss of floor `depth`. */
export function rankFor(depth) {
    return Math.max(0, RANK_FROM.findLastIndex((from) => depth >= from));
}

// Keyed by monster type (combat.js MONSTER_TYPES).
//   title, intro: the System AI's announcement. theme: how its arena is dressed (decor.js).
//   slam: a blow on the square in front and the one to each side of it. It takes a `share` of a
//     hero's full health whatever armor they wear, and leaves the boss open for `recover` seconds.
//   calls: help that arrives once, at half health ({ type, count }).
//   charge: a run down a row or column, `range` squares at most, that hurts the first hero in the
//     way. Running into anything solid instead costs it `crash` of its own health and stuns it for
//     `stun` seconds (at half health it first bounces off into a second charge). One with a `slip`
//     ({ cost, stun }) stops short of walls, but loses its feet on ice: that costs it as much.
//   hide: it lies among the chests of its `crowd` until a hero finds it, stands beside it for
//     `spring` seconds, or `patience` runs out. After `fight` seconds in the open it hides again and
//     the chests shuffle. The first blow on it in hiding takes an extra `ambush` of its health.
//   crowd: what shares its room from the start ({ type, count, edge, spread }), along the walls
//     (`edge`) and well apart (`spread`). `watching` ones sit still
//     until they are hurt.
//   coffins: every open coffin of its crowd sends out a `type` every `every` seconds (the first after
//     `first`, then one coffin after another, `apart` seconds between them), up to `most` at a time,
//     until a hero shuts it (E, or any blow). At half health it walks to a shut one and pries it open
//     again, `pry` seconds with its back turned, every `pryEvery` seconds.
//   webs: squares it spins webs on ({ first, more, most }): `first` when the fight begins, `more` each
//     time it climbs. A web holds the feet of a hero who walks into it (hero-state.js snag).
//   climb: after `ground` seconds it climbs out of sight, waits `wait`, then drops on a marked hero and
//     the squares around them: a `share` of full health, and it is open for `recover` seconds. At half
//     health it drops twice, `again` seconds apart.
//   partner: the boss it shares the room with. Neither dies alone: one that falls is raised by the
//     other after `raise.after` seconds, with `raise.share` of its health. When one of them is below
//     half health and more than `fury.gap` of its health behind the other, the healthier one's slam
//     takes `fury.share` until they are `fury.even` apart. pair: what the two are called together.
//   pool: its room has a pool this many squares across from the middle (decor.js).
//   bath: it gains `heal` of its health a second while it stands in water. When hurt it goes back to
//     the water every `out` seconds, and stays in for `stay`. Its crowd are levers: each one a hero
//     pulls (E, or any blow) lets out part of the pool, and the last one empties it.
//   frost: every `every` seconds (the first after `first`) it freezes all the open water in its room,
//     which takes a `share` of full health from heroes standing in it and holds their feet.
//   heal: the share of its health it gains every second, unless it is wet.
//   platform: its room has a raised strip along one wall (terrain.js). It keeps off it until half health.
//   flood: every `every` seconds (`angryEvery` from half health on) water crashes through the room,
//     everywhere but on the platform: a `share` of full health. It stands for `stands` seconds.
//   dark: out of reach of every lit candle of its crowd it gains `heal` of its health a second and
//     blows do only `felt` of their damage.
//   snuff: every `every` seconds (the first after `first`) it puts out the lit candle nearest to it
//     (`angryCount` of them from half health on), `windup` seconds after it begins. E or a blow lights one.
//   flit: from half health on it leaves for somewhere better every `every` seconds: `to` the 'dark', or
//     a 'book' that still holds a part of its soul.
//   bolt: a missile down a row or column, `range` squares or until a shelf stops it: a `share` of full
//     health for everyone in the line.
//   soul: some of its crowd's shelves hold a book (`books` of them). While one is left it doesn't die, but
//     falls and gets up again (raise). E or a blow searches a shelf, and burns the book in it.
//   rounds: the fight changes as its health drops below each `at`: only the moves in `uses` are its own
//     then, besides those no round lists. `words` announce it and `guest` is who joins in.
//   belts: conveyor belts cross its room (belts.js). They carry whoever stands on them a square every
//     `step` seconds (`angryStep` from half health on), away from the furnace in the wall. A lever of its
//     crowd turns them toward it for `feeds` seconds, and rests for `rest` after. A boss caught on them
//     then loses its feet and rides in: that costs it `burn` of its health and `stun` seconds, and turns the belts back. Every
//     `every` seconds (the first after `first`) it turns them itself, for `shift` seconds, if a hero is on
//     one. The furnace takes a `share` of a hero's full health.
//   hard: a shell, or cold iron: blows do only `felt` of their damage.
//   forge: its crowd are forges. E or a blow lights one, for `burns` seconds, and it must cool for `cools`
//     before it can be lit again. Beside a lit one the boss isn't hard, nor for `soft` seconds after.
//   hurl: from half health on it throws molten metal at a hero and the squares around them, every
//     `cooldown` seconds. It burns there for `burns` seconds: `sear` of full health for every second on it.
//   steam: every vent of its crowd blows over the squares next to it every `every` seconds (the first
//     after `first`, the others `apart` seconds later each), until a hero plugs it (E, or any blow).
//   blast: when every vent is plugged its shell bursts over everything within `radius` squares. That
//     costs it `cost` of its health and leaves it open for `stun` seconds. Without the shell its
//     steps, and the waits between its attacks, take only `quick` of the time, and a blow does `tender` times its damage.
//   larder: it is as big as its last meals: `start` of them at first, `most` at once, and one fewer for every
//     `hunger` seconds without food. Each turns aside `thick` of a blow and adds `heft` to its slam's
//     share, but with none left it feels `tender` times a blow. `workers` of `type` (a new one every `every` seconds,
//     the first after `first`) carry the `crumbs` of each pile of its crowd to it, one at a time, and a meal
//     heals `meal` of its health. E, or any blow, takes a pile away from them. It stays where it is until
//     half health, then goes and eats the piles whole.
//   roots: it is hard while one of its crowd's root knots is whole. E or a blow cuts one: that costs it `cost` of its health.
//   mold: mold creeps out from it and from every whole root, a square each every `every` seconds (`angryEvery`
//     from half health on), over `most` of its room at the most. Whoever stands still on it loses `sear` of
//     their full health a second. It doesn't grow under anyone's feet, and a blow or a fire on a square clears it.
//   spores: a burst on a hero and the squares around them, every `cooldown` seconds, that leaves mold there.
//   glare: every `every` seconds (the first after `first`) its horn lights up for `warn` seconds, and then for `holds`
//     more it runs down the first hero who moves, `runs` seconds later: a `share` of full health. If nobody does, it stops beside
//     the nearest one and lets itself be hit for `calm` seconds. (`angryEvery`, `angryWarn`, `angryHolds` from half health on.)
//   mirror: it copies every step of one hero, left for right, and is hard while it does. From half health on it
//     stops every `every` seconds and comes for them itself for `holds` seconds, `stroll` times as slow a step, and isn't hard then.
//   spikes: `count` spike plates in its floor. Whoever steps on one bends it flat for `resets` seconds: that takes
//     a `share` of a hero's full health, or costs the boss `cost` of its own and leaves it open, and not hard, for `stun` seconds.
//   shards: like hurl, but nothing stays behind.
//   wheel: every `every` seconds (`angryEvery` from half health on, the first after `first`) he spins it, for `spins`
//     seconds. `lead` seconds in he calls the color under his own feet (country-bosses.js feltColor), `later` more each time from half
//     health on, `latest` at most. Every other square goes up when it stops: a `share` of a hero's full health, or
//     `cost` of his own, `stun` seconds wide open and `soft` seconds without the luck that makes him hard. A blow while it turns knocks him back a square.
//   cages: they let out one of `types` every `every` seconds (the first after `first`), up to `most` at a time (all at
//     once, and `angryMost`, from half health on). A piece of meat hangs on each, and again `refills` seconds after a hero took it (E).
//     Dropped (E), it lies there for `lasts` seconds, and the beasts go for whoever is nearest to it. The boss is hard, but a
//     bite, every `bites` seconds, costs him `cost` of his health, holds him for `holds` and softens him for `soft`.
//   gaze: it hangs where it is and turns, `speed` radians a second (`angrySpeed` from half health on), the other way every
//     `turns` seconds (between the two). Whoever is within `half` radians of where it looks for `catches` seconds, with no
//     scenery in between, freezes for `holds` seconds and loses a `share`, and is safe from it for `spares`. A blow from
//     within `lid` radians of where it looks does only `felt` of its damage: strike it from behind.
//   stare: every `every` seconds (`angryEvery`, the first after `first`) it looks everywhere at once, `windup` seconds after it
//     begins: a `share` of full health for whoever isn't behind its crowd's scenery. Then it is open for `stun` seconds.
//   crew: from half health on a `type` comes every `every` seconds (the first after `first`), `most` at a time, takes `load`
//     seconds to pick up a piece of scenery and carries it off, but for the last `leaves`. One that dies on the way drops it.
//   stomp: like hurl, but it cracks the floor for `lasts` seconds. Whoever stays on a cracked square for `gives` seconds falls
//     in: `drop` of full health, and `holds` seconds to climb out. From half health on it stomps twice, `again` seconds apart.
//     It walks around the cracks, but charges over them: a charge with a `slip` that `falls` ends in the first one.
//   megaphone: only the one of it and its `officers` who has the megaphone can be hurt, and all of that is the boss's health.
//     They pass it on every `every` seconds (`angryEvery` from half health on). At half health they all strike for `strike` seconds.
//   squeal: `after` seconds after they get it, whoever has the megaphone shouts at everyone right around them.
//   rules: every `every` seconds (`angryEvery` from half health on, the first after `first`) he calls out a house rule
//     (warden.js). Everyone has `reads` seconds (`angryReads`) to take it in, and must keep it for `holds`. That costs whoever
//     got it wrong a `share` of full health, and if anyone got it right he reels for `reels` seconds and drops the shield that
//     makes him hard for `soft`. From half health on `lies` of the rules are lies, put politely: break those.
//   hurl, steam, blast and spores are marked for `windup` seconds and take a `share` of full health.
//   anger: what is said at half health, if nothing else shows it. shrinks: its size after it has called help.
export const BOSSES = {
    grubb: {
        title: 'Grubb, Shop Steward',
        intro: 'He represents the trolls of this floor. The trolls of this floor have a grievance. It is you.',
        theme: 'barracks',
        slam: { windup: 0.9, share: 0.3, recover: 1.6, cooldown: 5, angryCooldown: 3.5 },
        calls: { type: 'goblin', count: 2, words: 'Grubb blows a whistle. Two goblins join the picket line!' },
    },
    nibbles: {
        title: 'Nibbles, Champion of the Kobold Ring',
        intro: 'Undefeated in forty bouts. Thirty-nine of its opponents are still being looked for. The kobolds have money on this.',
        charge: { windup: 0.85, range: 8, stepSeconds: 0.05, share: 0.35, crash: 0.12, stun: 3, cooldown: 3.5, angryCooldown: 2.5, bounceWindup: 0.6 },
        crowd: { type: 'kobold', count: 3, edge: true },
    },
    motherClutter: {
        title: 'Mother Clutter',
        intro: 'Five chests, one mother. She never throws anything away. She would love to keep you.',
        theme: 'storeroom',
        slam: { windup: 0.8, share: 0.3, recover: 1.3, cooldown: 4, angryCooldown: 3 },
        hide: { fight: 9, patience: 14, spring: 1.6, ambush: 0.15, open: 1.5 },
        calls: { type: 'mimicChild', count: 2, words: 'Two of the other chests sit up and open their mouths. Mother is so proud.' },
        crowd: { type: 'junkChest', count: 4 },
    },
    sexton: {
        title: 'The Sexton',
        intro: 'He digs the graves on this floor. Lately he has been undigging them. Four are open. Please close the lid on your way in.',
        theme: 'crypt',
        slam: { windup: 0.9, share: 0.3, recover: 1.5, cooldown: 6, angryCooldown: 5 },
        coffins: { type: 'graveSkeleton', first: 4, apart: 3, every: 10, most: 3, pry: 2.2, pryEvery: 12 },
        crowd: { type: 'openCoffin', count: 4, edge: true },
    },
    widow: {
        title: 'The Widow Upstairs',
        intro: 'She has complained about the noise eleven times. She is coming down to discuss it in person.',
        theme: 'cave',
        webs: { first: 5, more: 2, most: 9 },
        climb: { ground: 7, wait: 1.4, windup: 1.3, share: 0.35, recover: 2.4, again: 0.5 },
    },
    lordLinen: {
        title: 'Lord Linen',
        pair: 'Lord and Lady Linen',
        intro: 'Married for four thousand years. They finish each other\'s sentences. They would like to finish yours.',
        theme: 'crypt',
        slam: { windup: 0.9, share: 0.25, recover: 1.5, cooldown: 8, angryCooldown: 5 },
        partner: 'ladyLinen',
        raise: { after: 10, share: 0.4 },
        fury: { gap: 0.2, even: 0.08, share: 0.4 },
    },
    ladyLinen: {
        title: 'Lady Linen',
        pair: 'Lord and Lady Linen',
        intro: 'Married for four thousand years. They finish each other\'s sentences. They would like to finish yours.',
        slam: { windup: 0.9, share: 0.25, recover: 1.5, cooldown: 8, angryCooldown: 5 },
        partner: 'lordLinen',
        raise: { after: 10, share: 0.4 },
        fury: { gap: 0.2, even: 0.08, share: 0.4 },
    },
    blockage: {
        title: 'The Blockage',
        intro: 'Forty years of adventurers went down this drain. None of them came out. It has become quite attached to them.',
        theme: 'flooded',
        pool: 2,
        slam: { windup: 1, share: 0.3, recover: 1.6, cooldown: 6, angryCooldown: 5 },
        bath: { heal: 0.06, out: 9, stay: 5 },
        calls: { type: 'blockagePiece', count: 1, words: 'The Blockage quivers, stretches, and comes apart in two!' },
        shrinks: 0.75,
        crowd: { type: 'drainLever', count: 3, edge: true },
    },
    oldRime: {
        title: 'Old Rime',
        intro: 'She was here before the caves had water in them. She prefers it hard. Please do not run on the ice. She will.',
        theme: 'flooded',
        pool: 2,
        frost: { first: 3, every: 6, windup: 1.4, share: 0.3 },
        charge: { windup: 0.9, range: 8, stepSeconds: 0.05, share: 0.35, slip: { cost: 0.15, stun: 3.2 }, cooldown: 6, angryCooldown: 4.5 },
        calls: { type: 'rimeWolf', count: 2, words: 'Old Rime howls. Two winter wolves howl back, and they are not far away!' },
    },
    hrungk: {
        title: 'Hrungk, Regional Manager',
        intro: 'He manages every troll from here to the surface. He has read your file. He has some concerns about Grubb.',
        theme: 'barracks',
        platform: true,
        slam: { windup: 0.9, share: 0.3, recover: 1.6, cooldown: 6, angryCooldown: 4.5 },
        heal: 0.03,
        flood: { first: 8, every: 30, angryEvery: 20, windup: 3.5, share: 0.4, stands: 5 },
        anger: 'Hrungk loosens his tie. The floods will come faster now, and he is coming up after you!',
    },
    vicar: {
        title: 'The Vicar of Night',
        intro: 'Evensong begins at dusk. It has been dusk for nine hundred years. Please keep your candle lit during the service.',
        theme: 'hall',
        slam: { windup: 0.9, share: 0.3, recover: 1.5, cooldown: 7, angryCooldown: 5.5 },
        dark: { heal: 0.03, felt: 0.3 },
        snuff: { first: 5, every: 10, windup: 1.2, angryCount: 2 },
        flit: { every: 9, to: 'dark', words: 'The Vicar folds up into a bat and flaps off to the darkest corner!' },
        crowd: { type: 'vigilCandle', count: 4, edge: true, spread: true },
    },
    professor: {
        title: 'Professor Emeritus',
        intro: 'He has tenure. He has had it since before the building. Office hours are over, and so are you.',
        theme: 'library',
        bolt: { windup: 1, share: 0.3, range: 9, cooldown: 4.5, angryCooldown: 3.5 },
        soul: { books: 3 },
        raise: { after: 8, share: 0.5 },
        flit: { every: 9, to: 'book', words: 'The Professor vanishes, and turns up beside one of the bookcases. Now why that one?' },
        crowd: { type: 'soulShelf', count: 6 },
    },
    showrunner: {
        title: 'The Showrunner',
        intro: 'Welcome to our midseason finale! Three rounds, one star, and a very short contract. Yours.',
        theme: 'hall',
        platform: true,
        slam: { windup: 0.9, share: 0.3, recover: 1.5, cooldown: 7, angryCooldown: 6 },
        charge: { windup: 0.9, range: 8, stepSeconds: 0.06, share: 0.35, crash: 0.08, stun: 3, cooldown: 5, angryCooldown: 5, bounceWindup: 0.6 },
        heal: 0.02,
        flood: { first: 3, every: 16, angryEvery: 16, windup: 3.5, share: 0.35, stands: 5 },
        dark: { heal: 0.02, felt: 0.3 },
        snuff: { first: 2, every: 7, windup: 1.2, angryCount: 2 },
        rounds: [
            { at: 1, uses: ['charge'] },
            { at: 0.67, uses: ['heal', 'flood'], guest: 'pilotPup', words: 'Round two! The Showrunner calls for water. You have seen this episode: get high, and keep him wet.' },
            { at: 0.34, uses: ['dark', 'snuff'], guest: 'pilotPup', words: 'Round three! The Showrunner calls for the lights. Keep the candles lit, or nothing you do will show.' },
        ],
        crowd: { type: 'vigilCandle', count: 4, edge: true, spread: true },
    },
    foreman: {
        title: 'The Foreman',
        intro: 'Four hundred days without an accident. He keeps the sign up to date himself. He would like to start the count again.',
        theme: 'foundry',
        slam: { windup: 0.9, share: 0.3, recover: 1.5, cooldown: 6, angryCooldown: 5 },
        belts: { step: 0.6, angryStep: 0.3, feeds: 6, rest: 7, share: 0.3, burn: 0.25, stun: 3, first: 6, every: 13, shift: 4 },
        anger: 'The Foreman kicks the gearbox. The belts scream, and run twice as fast!',
        crowd: { type: 'beltLever', count: 2, beside: 'belts', spread: true },
    },
    unfinished: {
        title: 'The Unfinished',
        intro: 'The smith died before he got to the face. It has been looking for somebody to finish it. You have a lovely face.',
        theme: 'foundry',
        slam: { windup: 1, share: 0.3, recover: 1.5, cooldown: 8, angryCooldown: 7 },
        hard: { felt: 0.1 },
        forge: { burns: 11, cools: 12, soft: 4.5 },
        hurl: { windup: 1.3, share: 0.2, cooldown: 8, burns: 5, sear: 0.05 },
        anger: 'The Unfinished tears a white-hot handful out of its own chest. Watch where it throws it!',
        crowd: { type: 'coldForge', count: 3, edge: true, spread: true },
    },
    brassBertha: {
        title: 'Brass Bertha',
        intro: 'Built to haul coal. Rebuilt to haul more coal. Nobody remembers who told her to haul people. She runs very hot.',
        theme: 'steamworks',
        slam: { windup: 0.9, share: 0.3, recover: 1.4, cooldown: 7, angryCooldown: 5 },
        charge: { windup: 0.9, range: 8, stepSeconds: 0.06, share: 0.35, cooldown: 9, angryCooldown: 8 },
        hard: { felt: 0.12 },
        steam: { first: 4, apart: 2, every: 6, windup: 1.1, share: 0.25 },
        blast: { windup: 2.4, radius: 3, share: 0.5, cost: 0.25, stun: 2.5, quick: 0.6, tender: 1.35 },
        crowd: { type: 'steamVent', count: 4, edge: true, spread: true },
    },
    queenQuota: {
        title: 'Queen Quota',
        intro: 'She expects fifteen crumbs an hour, every hour. The workers have never met her targets. You are about to be counted as a crumb.',
        theme: 'hive',
        slam: { windup: 0.9, share: 0.3, recover: 1.5, cooldown: 7, angryCooldown: 5.5 },
        larder: { type: 'quotaWorker', workers: 3, first: 1.5, every: 7, crumbs: 3, load: 0.8, start: 3, most: 6, hunger: 5, meal: 0.03, thick: 0.17, heft: 0.03, tender: 1.35 },
        anger: 'Queen Quota heaves herself off the nest. If you want something eaten, eat it yourself!',
        crowd: { type: 'crumbPile', count: 5, edge: true, spread: true },
    },
    motherMildew: {
        title: 'Mother Mildew',
        intro: 'She started as a stain. Nobody wiped her up. Now she is the room, and the room would like you to stay.',
        theme: 'overgrown',
        slam: { windup: 0.9, share: 0.3, recover: 1.6, cooldown: 6, angryCooldown: 5 },
        hard: { felt: 0.12 },
        roots: { cost: 0.1 },
        mold: { every: 3, angryEvery: 1.8, most: 0.6, sear: 0.08 },
        spores: { windup: 1.2, share: 0.25, cooldown: 6, angryCooldown: 4.5 },
        anger: 'Mother Mildew shudders from wall to wall. The mold comes back twice as fast!',
        crowd: { type: 'rootKnot', count: 4, edge: true, spread: true },
    },
    buttercup: {
        title: 'Buttercup',
        intro: 'Somebody wished for a pony. Somebody was not specific. When her horn lights up, hold very, very still.',
        theme: 'overgrown',
        charge: { windup: 0.9, range: 8, stepSeconds: 0.05, share: 0.45, cooldown: 4.5, angryCooldown: 4 },
        glare: { first: 4, every: 9, angryEvery: 7, warn: 1.2, angryWarn: 0.8, holds: 2.2, angryHolds: 3.2, runs: 0.4, share: 0.45, calm: 2.8 },
        anger: 'Buttercup\'s eyes go the color of old wine. Her horn will light up sooner now, and stay lit longer!',
    },
    understudy: {
        title: 'The Understudy',
        intro: 'It has watched every step you took to get here. It knows the part by heart. All it needs now is for the lead to be unable to go on.',
        theme: 'mirrors',
        slam: { windup: 0.8, share: 0.3, recover: 1.2, cooldown: 6, angryCooldown: 4 },
        hard: { felt: 0.08 },
        mirror: { every: 9, holds: 5, stroll: 2 },
        spikes: { count: 6, cost: 0.11, stun: 2.4, share: 0.15, resets: 12 },
        shards: { windup: 1.1, share: 0.25, cooldown: 4, angryCooldown: 3.5 },
        anger: 'The Understudy looks at you, and doesn\'t copy it. It has started to improvise!',
    },
    croupier: {
        title: 'The Croupier',
        intro: 'Red, black or gold: place yourself, please. The house always wins, because the house always knows where it is standing.',
        theme: 'midway',
        slam: { windup: 0.9, share: 0.3, recover: 1.4, cooldown: 6, angryCooldown: 5 },
        hard: { felt: 0.4 },
        wheel: { first: 2.5, every: 4.5, angryEvery: 3.5, spins: 3.4, lead: 0.4, later: 0.35, latest: 1.6, share: 0.35, cost: 0.13, stun: 2.4, soft: 5 },
        anger: 'The Croupier loosens his collar. He will call the color later every time now!',
    },
    ringmaster: {
        title: 'The Ringmaster',
        intro: 'Ladies and gentlemen! They have not been fed since Tuesday! Please keep your hands, and any meat you may be made of, inside the ring!',
        theme: 'midway',
        slam: { windup: 0.9, share: 0.3, recover: 1.4, cooldown: 6, angryCooldown: 5 },
        hard: { felt: 0.2 },
        cages: { types: ['circusTiger', 'circusDingo'], first: 2, every: 9, most: 2, angryMost: 4, refills: 6, lasts: 6, bites: 1.1, cost: 0.04, soft: 5, holds: 0.9 },
        anger: 'The Ringmaster cracks his whip, and every cage flies open!',
        crowd: { type: 'beastCage', count: 4, edge: true, spread: true },
    },
    eyeInTheRafters: {
        title: 'The Eye in the Rafters',
        intro: 'It has watched every show from up there for sixty years. It has never blinked, never clapped, and never liked one.',
        theme: 'backstage',
        gaze: { speed: 0.75, angrySpeed: 1, turns: [4, 8], half: 0.42, catches: 0.3, holds: 1.2, share: 0.15, spares: 2.5, lid: 1.85, felt: 0.12 },
        stare: { first: 5, every: 7, angryEvery: 6, windup: 2.4, share: 0.5, stun: 2 },
        crew: { type: 'sceneShifter', first: 1, every: 7, most: 2, leaves: 2, load: 1 },
        anger: 'The Eye rolls. "Strike the set!" Stagehands come for the scenery. Stop them, or there will be nowhere to hide!',
        crowd: { type: 'sceneryFlat', count: 6, spread: true },
    },
    demolitionCrew: {
        title: 'The Demolition Crew',
        intro: 'The set comes down after every show. The crew is one animal, and it is paid by the square foot. Mind where you stand.',
        theme: 'backstage',
        slam: { windup: 0.9, share: 0.3, recover: 1.3, cooldown: 6, angryCooldown: 5 },
        hard: { felt: 0.15 },
        stomp: { windup: 1.1, share: 0.25, cooldown: 5, angryCooldown: 4.5, again: 0.5, lasts: 14, gives: 1, drop: 0.15, holds: 1.2 },
        charge: { windup: 0.9, range: 8, stepSeconds: 0.06, share: 0.4, slip: { falls: true, cost: 0.12, stun: 3.2 }, cooldown: 5, angryCooldown: 4 },
        anger: 'The Demolition Crew is on overtime now. It stomps twice!',
    },
    unionPresident: {
        title: 'The Whole Union',
        intro: 'Grubb. Hrungk. And the president of the local. You have been a grievance on twenty-four floors. The meeting will come to order.',
        theme: 'backstage',
        slam: { windup: 0.9, share: 0.2, recover: 1.3, cooldown: 8, angryCooldown: 7 },
        hard: { felt: 0.05 },
        megaphone: { officers: ['strikerGrubb', 'strikerHrungk'], every: 7, angryEvery: 4.5, strike: 5 },
        squeal: { after: 2.4, windup: 1.1, share: 0.25 },
        anger: '"Everybody out!" The whole union sits down on strike. Five seconds, by the contract. Hit anyone you like!',
    },
    warden: {
        title: 'The Warden',
        intro: 'He has the keys to every floor and a rule for every crawler. Behind him is the one thing in this dungeon I would rather you did not touch. Kindly do as he says.',
        theme: 'cells',
        slam: { windup: 0.9, share: 0.3, recover: 1.4, cooldown: 6, angryCooldown: 5 },
        hard: { felt: 0.1 },
        rules: { first: 2.5, every: 6.5, angryEvery: 6, reads: 1.9, angryReads: 1.8, holds: 3, share: 0.3, reels: 1.2, soft: 5.5, lies: 0.6 },
        anger: 'The Warden straightens his collar and smiles. From now on, when he asks nicely, he is lying!',
    },
    // The stand-in below the Warden before the reruns (reruns.js). Saves made there still have him.
    troll: {
        title: 'The Stairwell Troll',
        intro: 'It guards the stairs. It has not been told why. Nobody has dared to ask.',
    },
};

/** The monster type that is the boss of floor `depth`. */
export const bossKeyFor = (depth) => ({ 1: 'grubb', 2: 'nibbles', 3: 'motherClutter', 4: 'sexton', 5: 'widow', 6: 'lordLinen', 7: 'blockage', 8: 'oldRime', 9: 'hrungk', 10: 'vicar', 11: 'professor', 12: 'showrunner', 13: 'foreman', 14: 'unfinished', 15: 'brassBertha', 16: 'queenQuota', 17: 'motherMildew', 18: 'buttercup', 19: 'understudy', 20: 'croupier', 21: 'ringmaster', 22: 'eyeInTheRafters', 23: 'demolitionCrew', 24: 'unionPresident', 25: 'warden' })[depth] ?? 'troll';

export const isBoss = (type) => Object.hasOwn(BOSSES, type.key);

/** The floor's boss, if it is still alive: while it is, the stairs are sealed. */
export const livingBoss = (monsters) => monsters.find((m) => !m.dead && isBoss(m.type)) ?? null;

/** What to call a boss, or the two of them if it has a partner: [name, 'is' or 'are']. */
export const bossName = (type) => (BOSSES[type.key].pair ? [BOSSES[type.key].pair, 'are'] : [BOSSES[type.key].title, 'is']);

/** The squares a slam in direction [di, dj] hits: the one in front and one to each side of it. */
export function slamSquares(dungeon, from, [di, dj]) {
    if (!canMove(dungeon, from.i, from.j, di, dj)) return [];
    const front = { i: from.i + di, j: from.j + dj };
    const squares = [front];
    for (const [si, sj] of [[dj, di], [-dj, -di]]) {
        const open = canMove(dungeon, front.i, front.j, si, sj)
            || (canMove(dungeon, from.i, from.j, si, sj) && canMove(dungeon, from.i + si, from.j + sj, di, dj));
        if (open) squares.push({ i: front.i + si, j: front.j + sj });
    }
    return squares;
}

/** What a slam does to `hero`: a share of their full health that armor doesn't stop. */
export function slamDamage({ share, least = MIN_SLAM_DAMAGE }, hero) {
    const amount = Math.max(least, Math.ceil(hero.maxHealth * share));
    return { total: amount, afterArmor: amount, absorbed: 0, openEnded: 0 };
}

/** Whether a boss is still recovering from its slam: every blow at it then lands as a riposte does. */
export const isOpen = (monster, now) => now < (monster.openUntil ?? 0);

/** A boss's full health when `heroes` of them face it. */
export const bossHealth = (maxHp, heroes) => Math.round(maxHp * (1 + EXTRA_HERO_HEALTH * Math.max(0, heroes - 1)));

/** The nearest `count` free squares around `from`, for the help a boss calls. */
export function helpSquares(dungeon, from, count, isBlocked) {
    const seen = new Set([`${from.i},${from.j}`]);
    const queue = [from];
    const found = [];
    for (let q = 0; q < queue.length && found.length < count; q++) {
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const i = queue[q].i + di;
            const j = queue[q].j + dj;
            if (seen.has(`${i},${j}`) || !canMove(dungeon, queue[q].i, queue[q].j, di, dj)) continue;
            seen.add(`${i},${j}`);
            queue.push({ i, j });
            if (!isBlocked(i, j) && found.length < count) found.push({ i, j });
        }
    }
    return found;
}

/**
 * The run of a charge in direction [di, dj]: { squares, crash }, where crash means something solid
 * (not a hero) ended it. isSolid(i, j) says what stands in the way besides walls and furniture.
 */
export function chargePath(dungeon, from, [di, dj], range, isSolid) {
    const squares = [];
    let { i, j } = from;
    while (squares.length < range) {
        if (!canMove(dungeon, i, j, di, dj) || isSolid(i + di, j + dj)) return { squares, crash: true };
        i += di;
        j += dj;
        squares.push({ i, j });
    }
    return { squares, crash: false };
}

/**
 * Settles a charge when it lets go. The boss runs until a hero from `heroes` ([{ i, j }]) or something
 * solid stops it, and its place, health and timers are changed to match. Returns { hit: the hero it
 * ran into or null, crash, steps: squares it covered, bounces: it will charge again at once, slips:
 * it lost its feet on the ice (isIce(i, j)) }.
 */
export function runCharge(boss, { dir, bounced }, heroes, dungeon, isSolid, now, isIce = () => false) {
    const { charge } = BOSSES[boss.type.key];
    const { squares, crash } = chargePath(dungeon, boss, dir, charge.range, isSolid);
    const at = squares.findIndex((q) => heroes.some((h) => h.i === q.i && h.j === q.j));
    const clear = at < 0 ? squares : squares.slice(0, at); // it stops in front of whoever it hits
    const ice = charge.slip ? clear.findIndex((q) => isIce(q.i, q.j)) : -1;
    let steps = clear.length;
    if (ice >= 0) for (steps = ice + 1; !charge.slip.falls && steps < clear.length && isIce(clear[steps].i, clear[steps].j);) steps++; // it slides to where the ice ends
    if (steps) Object.assign(boss, { i: squares[steps - 1].i, j: squares[steps - 1].j });
    const arrives = now + steps * charge.stepSeconds;
    if (ice >= 0) {
        chargeCost(boss, charge.slip.cost);
        boss.openUntil = boss.busyUntil = boss.softUntil = arrives + charge.slip.stun;
        return { hit: null, crash: false, steps, bounces: false, slips: true };
    }
    const hit = at < 0 ? null : heroes.find((h) => h.i === squares[at].i && h.j === squares[at].j);
    if (hit || !crash || !charge.crash) {
        boss.busyUntil = arrives + 0.6;
        return { hit, crash: false, steps, bounces: false };
    }
    chargeCost(boss, charge.crash);
    if (!bounced && boss.hp <= boss.type.maxHp / 2) {
        boss.bouncing = true; // monster-ai.js: off again as soon as it arrives
        boss.busyUntil = arrives + 0.1;
        return { hit: null, crash: true, steps, bounces: true };
    }
    boss.openUntil = boss.busyUntil = arrives + charge.stun;
    return { hit: null, crash: true, steps, bounces: false };
}

/** What running into something, or something of the room's, costs a boss: a share of its full health, but never the last of it. */
export function chargeCost(boss, share) {
    boss.hp = Math.max(1, boss.hp - Math.round(boss.type.maxHp * share)); // the last blow is always a hero's
    boss.lastHp = boss.hp;
}

/** The moves `boss` has now: all of them, but for those that belong to another round of its fight. */
export function movesOf(boss) {
    const all = BOSSES[boss.type.key];
    if (!all?.rounds) return all;
    const now = all.rounds[boss.round ?? 0].uses;
    const others = all.rounds.flatMap((round) => round.uses).filter((move) => !now.includes(move));
    return Object.fromEntries(Object.entries(all).filter(([move]) => !others.includes(move)));
}

const CANDLE_LIGHT = 3.2; // squares a lit candle's light reaches

/** Whether square (i, j) is within the light of a lit candle stand. */
export const inCandlelight = (i, j, monsters) => monsters.some((o) => o.type.lit && o.shut && !o.dead && Math.hypot(o.i - i, o.j - j) <= CANDLE_LIGHT);

/** Whether a boss that thrives in the dark stands out of every lit candle's light. */
export const inTheDark = (boss, monsters) => !!movesOf(boss)?.dark && !inCandlelight(boss.i, boss.j, monsters);

/** How many meals a boss that lives on them has in it. */
export const bulkOf = (boss) => boss.bulk ?? BOSSES[boss.type.key].larder.start;

/** The piles of the room that still have something in them for a boss and its workers to eat. */
export const pilesLeft = (monsters) => monsters.filter((o) => o.type.food && !o.shut && !o.dead);

/** `meals` more for a boss that lives on them (or, below 0, that many fewer). */
export function feed(boss, meals) {
    const { most, meal } = BOSSES[boss.type.key].larder;
    boss.bulk = Math.max(0, Math.min(most, bulkOf(boss) + meals));
    if (meals > 0) boss.hp = boss.lastHp = Math.min(boss.type.maxHp, boss.hp + Math.round(boss.type.maxHp * meal * meals));
}

/** A root of the boss's is cut: what that costs it. */
export const cutRoot = (boss) => chargeCost(boss, BOSSES[boss.type.key].roots.cost);

/** Clears the mold from (i, j). Returns whether there was any. */
export function clearMold(boss, i, j) {
    if (!boss?.mold?.includes(`${i},${j}`)) return false;
    boss.mold = boss.mold.filter((square) => square !== `${i},${j}`);
    return true;
}

/** How much of a blow of `amount` a monster feels: little, if it is a boss in its darkness or its shell, or (`lidded`) an eye that saw it coming. */
export function felt(monster, amount, lidded = false) {
    const { dark, hard, blast, larder, gaze } = BOSSES[monster.type.officer ? 'unionPresident' : monster.type.key] ?? {};
    if (larder) return amount > 0 ? Math.max(1, Math.round(amount * (bulkOf(monster) ? 1 - larder.thick * (bulkOf(monster) - 1) : larder.tender))) : amount;
    const share = monster.inDark ? dark.felt : lidded ? gaze.felt : monster.hard ? hard.felt : monster.burst ? blast.tender : 1;
    return amount > 0 ? Math.max(1, Math.round(amount * share)) : amount;
}

/** Whether a boss's iron or its shell turns blows aside at `now`. A lit forge beside it softens it for a while. */
export function isHard(boss, monsters, now) {
    const { hard, forge, roots, megaphone } = BOSSES[boss.type.key] ?? {};
    if (!hard || boss.burst) return false;
    if (megaphone) return boss.hard ?? true; // backstage-bosses.js: whoever has the megaphone isn't
    if (roots) return monsters.some((o) => o.type.root && !o.shut && !o.dead);
    if (forge && monsters.some((o) => o.type.forge && o.shut && !o.dead && Math.max(Math.abs(o.i - boss.i), Math.abs(o.j - boss.j)) <= 1)) boss.softUntil = now + forge.soft;
    return now >= (boss.softUntil ?? 0);
}

/** What to say of a boss that turns blows aside: [for the banner, for a blow that did # damage]. */
export function hardWords(key) {
    if (BOSSES[key].forge) return ['Cold iron: blows bounce off', 'Cold iron barely feels it (#). Heat it at a forge!'];
    if (BOSSES[key].roots) return ['Rooted: blows sink in and do nothing', 'The mold closes over the cut (#). Cut her roots!'];
    if (BOSSES[key].mirror) return ['Copying you: blows pass through', 'It is only a reflection (#). Walk it onto the spikes!'];
    if (BOSSES[key].wheel) return ['Lucky: most blows only graze him', 'Pure luck: it only grazes him (#). Leave him on a losing color!'];
    if (BOSSES[key].stomp) return ['Thick hide: blows bounce off', 'Its hide is as thick as a wall (#). Make it charge over the cracks!'];
    if (BOSSES[key].megaphone) return ['Out of order: only the megaphone can be hurt', 'Point of order! Only whoever has the megaphone can be hurt (#).'];
    if (BOSSES[key].rules) return ['Shield up: blows bounce off', 'His shield takes it (#). Do as he says, and it will drop!'];
    if (BOSSES[key].cages) return ['His whip keeps every blow off', 'His whip catches most of it (#). Set his beasts on him!'];
    return ['Armored in brass: blows bounce off', 'Her shell turns most of it aside (#). Plug the vents!'];
}

/** Whether a fixture of a boss's room can be seen to with E or a blow: not twice, nor while it cools or resets. */
export const isReady = (fixture, now) => !fixture.type.flat && !fixture.shut && now >= (fixture.coldUntil ?? 0);

/** Turns the boss's belts toward the furnace for `seconds`. One that stands on them loses its feet. */
export function turnBelts(boss, belts, seconds, now) {
    boss.feedUntil = now + seconds;
    boss.riding = !!boss.awake && belts.some((lane) => lane.some(([i, j]) => i === boss.i && j === boss.j));
    if (boss.riding) boss.busyUntil = boss.feedUntil; // the furnace, or the end of the ride, sets it again
    return boss.riding;
}

/** The furnace has the boss: what that costs it, and how long it reels. */
export function burnBoss(boss, now) {
    const { burn, stun } = BOSSES[boss.type.key].belts;
    chargeCost(boss, burn);
    Object.assign(boss, { riding: false, feedUntil: now, openUntil: now + stun, busyUntil: now + stun }); // one helping, and the belts turn back
}

/** What stays behind after a marked attack (`what`: hurl, steam, blast, spores, shards, stare or stomp) lands on `squares`. */
export function settleMarked(boss, what, squares, now) {
    const attack = BOSSES[boss.type.key][what];
    if (what === 'hurl') boss.embers = [...(boss.embers ?? []), ...squares.map(({ i, j }) => ({ i, j, until: now + attack.burns }))];
    if (what === 'spores') boss.mold = [...new Set([...(boss.mold ?? []), ...squares.map(({ i, j }) => `${i},${j}`)])];
    if (what === 'stare') Object.assign(boss, { staring: false, openUntil: now + attack.stun });
    if (what === 'blast') {
        chargeCost(boss, attack.cost);
        Object.assign(boss, { bursting: false, burst: true, hard: false, openUntil: now + attack.stun, busyUntil: now + attack.stun });
    }
}

/** The shelves of the room that still hold a part of the boss's soul. */
export const booksLeft = (monsters) => monsters.filter((o) => o.book && !o.shut && !o.dead);

/** The squares a bolt in direction [di, dj] flies over before a wall, or a shelf, stops it. */
export const boltSquares = (dungeon, from, dir, range, monsters) => chargePath(dungeon, from, dir, range, (i, j) => monsters.some((o) => o.type.prop && !o.dead && o.i === i && o.j === j)).squares;

/** The share of its health `boss` gains each second as things stand: in its bath, in the dark, or while it is dry. */
export function healingRate(boss, waters, now) {
    const { bath, heal, dark } = movesOf(boss) ?? {};
    if (dark) return boss.inDark ? dark.heal : 0;
    if (bath) return waters?.isWater(boss.i, boss.j, now) ? bath.heal : 0;
    return heal && !isWet(boss, now) ? heal : 0;
}

/**
 * The squares of the boss's pool that empty when a lever is pulled and `left` of them are still up:
 * its share of the water, the squares farthest from `post` first. The last lever takes it all.
 */
export function drainSquares(waters, inArena, post, left) {
    const squares = [...waters.squares].map((k) => k.split(',').map(Number)).filter(([i, j]) => inArena(i, j) && !waters.isDrained(i, j));
    const away = ([i, j]) => Math.abs(i - post.i) + Math.abs(j - post.j);
    return squares.sort((a, b) => away(b) - away(a)).slice(0, Math.ceil(squares.length / (left + 1)));
}

/** The squares a flood reaches: all of the boss's room that can be walked on, but for the platform. */
export function floodSquares(dungeon, room, inArena, platform) {
    const squares = [];
    for (let i = room.x; i < room.x + room.width; i++) {
        for (let j = room.y; j < room.y + room.height; j++) {
            if (inArena(i, j) && !dungeon.blocked?.has(`${i},${j}`) && !platform?.has(`${i},${j}`)) squares.push({ i, j });
        }
    }
    return squares;
}

/** A blow finds a boss in hiding: it is out, and off balance. Returns the extra damage that does. */
export function ambush(boss, now) {
    const { hide } = BOSSES[boss.type.key];
    Object.assign(boss, { hidden: false, fightUntil: undefined, openUntil: now + hide.open, busyUntil: now + hide.open });
    return Math.round(boss.type.maxHp * hide.ambush);
}

/** The living monster on square (i, j), if any: one on its feet before one that is down, which others can step over. */
export const monsterOn = (monsters, i, j) => {
    const here = monsters.filter((m) => !m.dead && m.i === i && m.j === j);
    return here.find((m) => !m.down) ?? here[0];
};

/** The partner a boss shares its fight with, alive (it may be down), or null. */
export const partnerOf = (boss, monsters) => {
    const { partner } = BOSSES[boss.type.key] ?? {};
    return (partner && monsters.find((m) => !m.dead && m.type.key === partner)) || null;
};

/** Whether `boss`, just wounded to 0, only falls down: its partner still stands, or its soul is safe. */
export function fallsDown(boss, monsters) {
    const partner = partnerOf(boss, monsters);
    const lives = BOSSES[boss.type.key].soul ? booksLeft(monsters).length > 0 : partner && !partner.down;
    if (!lives) return false;
    Object.assign(boss, { down: true, hp: 0, lastHp: 0, riseAt: undefined, furious: false }); // monster-ai.js starts the clock
    return true;
}

/** Whether the healthier of two partners is enraged by how the other looks (a fallen one looks worst). */
export function isFurious(boss, partner) {
    if (!partner || boss.down) return false;
    const { gap, even } = BOSSES[boss.type.key].fury;
    const mine = boss.hp / boss.type.maxHp;
    const theirs = partner.hp / partner.type.maxHp;
    return theirs <= 0.5 && mine - theirs > (boss.furious ? even : gap);
}

/** The slam `boss` would land now. */
export const slamOf = (boss) => {
    const { slam, fury, larder } = BOSSES[boss.type.key];
    if (larder) return { ...slam, share: slam.share + larder.heft * (bulkOf(boss) - larder.start) };
    return boss.furious ? { ...slam, share: fury.share, cooldown: slam.angryCooldown } : slam;
};

// A boss that has climbed out of sight is off the map: nothing can reach it there.
export const ALOFT = { i: -99, j: -99 };

/** The squares a boss dropping on `at` will hit: that one and those next to it. */
export function dropSquares(dungeon, at) {
    const around = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([di, dj]) => canMove(dungeon, at.i, at.j, di, dj));
    return [{ i: at.i, j: at.j }, ...around.map(([di, dj]) => ({ i: at.i + di, j: at.j + dj }))];
}

/**
 * Settles a drop when it lands on `squares` (the marked one first). isBlocked(i, j) says where it
 * can't stand. Returns { hits: the heroes caught, again: it is already climbing for a second drop }.
 */
export function landDrop(boss, squares, heroes, dungeon, isBlocked, now) {
    const { climb } = BOSSES[boss.type.key];
    const hits = heroes.filter((h) => squares.some((q) => q.i === h.i && q.j === h.j));
    const again = !boss.dropped && boss.hp <= boss.type.maxHp / 2;
    if (again) {
        boss.dropped = true;
        boss.busyUntil = now + climb.again;
        return { hits, again };
    }
    const [spot] = isBlocked(squares[0].i, squares[0].j) ? helpSquares(dungeon, squares[0], 1, isBlocked) : squares;
    Object.assign(boss, spot ?? squares[0], { aloft: false, dropped: false, climbAt: undefined });
    boss.openUntil = boss.busyUntil = now + climb.recover;
    return { hits, again };
}

/**
 * `count` free squares of the boss's room, chosen at random: ones with elbow room, or (`edge`) ones
 * against a wall or furniture. Never just inside a door, where it would block the way.
 */
export function shuffleSquares(dungeon, from, inArena, isBlocked, count, random = Math.random, edge = false) {
    const seen = new Set([`${from.i},${from.j}`]);
    const queue = [{ i: from.i, j: from.j }];
    const free = [];
    for (let q = 0; q < queue.length; q++) {
        let exits = 0;
        let doorway = false;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const i = queue[q].i + di;
            const j = queue[q].j + dj;
            if (!canMove({ ...dungeon, locked: null }, queue[q].i, queue[q].j, di, dj)) continue;
            if (!inArena(i, j)) {
                doorway = true;
                continue;
            }
            exits++;
            if (seen.has(`${i},${j}`)) continue;
            seen.add(`${i},${j}`);
            queue.push({ i, j });
        }
        if (!doorway && (edge ? exits === 3 : exits >= 3) && !isBlocked(queue[q].i, queue[q].j)) free.push(queue[q]);
    }
    const chosen = [];
    while (chosen.length < count && free.length) chosen.push(...free.splice(Math.floor(random() * free.length), 1));
    return chosen;
}
