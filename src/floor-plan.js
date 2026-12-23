// Everything about a new floor that is decided by chance, from the run's seed and the depth alone:
// the rooms and corridors, the special rooms, the market, heights, dressing, which rooms are lit,
// the monsters and the potions lying about. No three.js or DOM, so Node (the tests, and later the
// multiplayer server) builds exactly the floor every browser builds from the same seed.
import { generateDungeon, roomIndexGrid } from './dungeon.js';
import { planLevel, spawnMonsters, placePotions } from './combat.js';
import { planMarket } from './market.js';
import { planTerrain } from './terrain.js';
import { planDecor } from './decor.js';
import { planBelts } from './belts.js';
import { planSpikes } from './country-bosses.js';
import { randomPotionType } from './potions.js';
import { floorRandom } from './random.js';
import { bandFor, bandByKey } from './depth-bands.js';
import { planLocks, lockedDoorSet } from './locks.js';
import { SEARCHABLE } from './inventory.js';
import { BOSSES, bossKeyFor, livingBoss } from './bosses.js';
import { rerunFor } from './reruns.js';

export const SECOND_SAFE_ROOM_CHANCE = 0.5; // besides the merchant's room, which is always safe

/**
 * Fills in whatever `plan` lacks (safe rooms, market, terrain, decor, lit rooms), drawing from
 * `streamFor(name)`. New floors start with none of these; saves from older versions may lack some,
 * so `keep` lists squares already occupied (monsters, items, traps) that the decor must leave clear.
 */
export function completePlan(dungeon, plan, cell, streamFor, keep = [], depth = 1) {
    const freshDecor = !plan.decor;
    // Safe rooms: the merchant's, and sometimes one more (never the boss's or the start).
    if (!plan.safeRooms) {
        const random = streamFor('safe-rooms');
        const safe = plan.shopRoom !== null ? [plan.shopRoom] : [];
        const others = dungeon.rooms.map((_, n) => n).filter((n) => n !== plan.bossRoom && n !== plan.startRoom && !safe.includes(n));
        if (others.length && (random() < SECOND_SAFE_ROOM_CHANCE || !safe.length)) safe.push(others[Math.floor(random() * others.length)]);
        plan.safeRooms = safe;
    }
    // The market (the shop room): five merchants' stalls and the Training Guild's doorway.
    if (plan.shopRoom !== null && !plan.market) plan.market = planMarket(dungeon, plan.shopRoom, streamFor('market'));
    // Height and dressing, kept clear of anything already standing.
    const clear = [[cell.i, cell.j], ...keep];
    for (const m of plan.market?.merchants ?? []) clear.push([m.i, m.j]);
    for (const [i, j] of plan.market?.guild?.cells ?? []) clear.push([i, j], [i - plan.market.guild.dir[0], j - plan.market.guild.dir[1]]);
    plan.terrain ??= planTerrain(dungeon, plan, streamFor('terrain'));
    if (freshDecor && plan.arenaPlatform) {
        const roomIndex = roomIndexGrid(dungeon);
        const platform = plan.terrain.dais.filter(([i, j]) => roomIndex[i][j] === plan.bossRoom);
        plan.platform = platform.map(([i, j]) => `${i},${j}`); // where the boss's flood doesn't reach
        clear.push(...platform);
    }
    if (freshDecor && plan.arenaBelts) {
        plan.belts = planBelts(dungeon, plan);
        clear.push(...plan.belts.flat());
    }
    plan.decor ??= planDecor(dungeon, plan, clear, streamFor('decor'));
    // Locked doors and chests, and the keys to them (locks.js). A floor saved before locks existed
    // gets none: its rooms may already hold the hero, or what they dropped.
    if (!plan.locks) {
        plan.locks = freshDecor
            ? planLocks(dungeon, plan, cell, depth, roomIndexGrid(dungeon), (piece) => !!SEARCHABLE[piece], streamFor('locks'), clear)
            : { doors: [], chests: [], keys: [] };
    }
    plan.unlocked ??= { doors: [], props: [] };
    dungeon.locked = lockedDoorSet(plan);
    if (!plan.litRooms) {
        const random = streamFor('lit-rooms');
        plan.litRooms = dungeon.rooms.map((_, n) => n).filter((n) => n === plan.bossRoom ? plan.rerun?.twist !== 'dark' : n === plan.shopRoom || random() < bandByKey(plan.band).torchChance);
    }
    return plan;
}

// The squares of the boss's room, as 'i,j', but for the stairs and furniture: what an ice show covers.
function arenaSquares(dungeon, plan, roomIndex) {
    const { x, y, width, height } = dungeon.rooms[plan.bossRoom];
    const squares = [];
    for (let i = x; i < x + width; i++) {
        for (let j = y; j < y + height; j++) {
            if (roomIndex[i][j] === plan.bossRoom && !dungeon.blocked.has(`${i},${j}`) && (i !== plan.stairs.i || j !== plan.stairs.j)) squares.push(`${i},${j}`);
        }
    }
    return squares;
}

/**
 * Plans floor `depth` of the run with `seed`. Returns { dungeon, cell (the hero's start square),
 * plan, monsters: [{ id, type, hp, i, j, awake }], potions: [{ i, j, potionType }] }.
 * The same seed and depth always give the same floor.
 */
export function planFloor(seed, depth) {
    const streamFor = (name) => floorRandom(seed, depth, name);
    const dungeon = generateDungeon({ random: streamFor('rooms') });
    const startRoom = dungeon.rooms[0];
    const cell = { i: startRoom.x + (startRoom.width >> 1), j: startRoom.y + (startRoom.height >> 1) };
    const plan = planLevel(dungeon, 0, cell, streamFor('places'));
    plan.band = bandFor(depth).key; // the depth band: room themes, torches and the colour of the dark
    const rerun = rerunFor(seed, depth);
    if (rerun) plan.rerun = rerun; // which old boss is back, and its twist
    const { theme, pool, platform, belts } = BOSSES[rerun?.key ?? bossKeyFor(depth)];
    plan.arenaTheme = theme; // undefined: any theme the band favours
    plan.arenaPool = pool;
    plan.arenaPlatform = platform;
    plan.arenaBelts = !!belts || undefined;
    completePlan(dungeon, plan, cell, streamFor, [], depth);
    dungeon.blocked = new Set(plan.decor.blocked.map(([i, j]) => `${i},${j}`)); // nothing stands inside furniture
    const roomIndex = roomIndexGrid(dungeon);
    const safe = (i, j) => plan.safeRooms.includes(roomIndex[i][j]);
    const monsters = spawnMonsters(dungeon, plan, cell, depth, streamFor('monsters'))
        .filter((m) => !safe(m.i, m.j))
        .map((m, id) => ({ ...m, id }));
    const boss = livingBoss(monsters);
    if (rerun?.twist === 'ice') plan.slick = arenaSquares(dungeon, plan, roomIndex);
    if (boss) plan.bossPost = { i: boss.i, j: boss.j }; // where it goes back to if the heroes leave
    if (boss && BOSSES[boss.type.key].spikes) plan.spikes = planSpikes(dungeon, plan, (i, j) => roomIndex[i]?.[j] === plan.bossRoom, streamFor('spikes'));
    const potionRandom = streamFor('potions');
    const potions = placePotions(dungeon, plan, cell, potionRandom).map(({ i, j }) => ({ i, j, potionType: randomPotionType(depth, potionRandom) }));
    return { dungeon, cell, plan, monsters, potions };
}
