// Depth bands: every few floors favour other room themes, torches and light. Floors 1-3 must stay
// exactly as they were before bands (same weights, same torch chance), and the bands deeper down
// must actually show in the floors planned for them.
import { BANDS, bandFor, bandByKey, startsBand } from '../src/depth-bands.js';
import { MONSTER_TYPES, livesOn, scaleMonsterType, spawnDepths } from '../src/combat.js';
import { THEMES } from '../src/decor.js';
import { planFloor } from '../src/floor-plan.js';

let fails = 0;
const check = (ok, message) => {
    if (!ok) {
        fails++;
        console.log('FAIL', message);
    }
};

check(bandFor(1).key === 'halls' && bandFor(3).key === 'halls', 'floors 1-3: the Upper Halls');
check(bandFor(4).key === 'crypts' && bandFor(6).key === 'crypts', 'floors 4-6: the Crypts');
check(bandFor(7).key === 'drowned' && bandFor(9).key === 'drowned', 'floors 7-9: the Drowned Caves');
check(bandFor(10).key === 'cathedral' && bandFor(12).key === 'cathedral', 'floors 10-12: the cathedral');
check(bandFor(13).key === 'foundry' && bandFor(15).key === 'foundry', 'floors 13-15: the Foundry');
check(bandByKey(undefined) === BANDS[0] && bandByKey('nonsense') === BANDS[0], 'old saves fall back to the first band');
check(!startsBand(1) && startsBand(4) && !startsBand(5) && startsBand(7) && startsBand(10) && !startsBand(11), 'band openings');
for (let k = 1; k < BANDS.length; k++) check(BANDS[k].from > BANDS[k - 1].from, `bands in order (${BANDS[k].key})`);

// The first band is the original dungeon: same theme weights, in the same order, same torch chance.
const original = [['hall', 2], ['cave', 2], ['crypt', 2], ['storeroom', 2], ['library', 1.5], ['dining', 1.5], ['barracks', 1.5], ['fountain', 1], ['flooded', 1.5]];
check(JSON.stringify(Object.entries(BANDS[0].weights)) === JSON.stringify(original), 'upper halls keep the original theme weights');
check(BANDS[0].torchChance === 0.45, 'upper halls keep the original torch chance');
const themeKeys = Object.keys(BANDS[0].weights).join();
for (const band of BANDS) {
    check(Object.keys(band.weights).join().startsWith(themeKeys) && Object.keys(band.weights).every((theme) => THEMES[theme]), `${band.key}: weights for every theme`);
    for (const part of ['dark', 'lit']) check(Number.isInteger(band[part].sky) && Number.isInteger(band[part].ground) && band[part].intensity > 0, `${band.key}: ${part} light`);
}

// Each floor records its band, and the bands show across many seeds.
const tally = (depth) => {
    const totals = { rooms: 0, crypt: 0, foundry: 0, pools: 0, lit: 0, hall: 0 };
    for (let s = 0; s < 40; s++) {
        const { plan, dungeon } = planFloor(`band-${s}`, depth);
        check(plan.band === bandFor(depth).key, `seed ${s} depth ${depth}: band recorded`);
        totals.rooms += dungeon.rooms.length;
        totals.crypt += plan.decor.themes.filter((t) => t === 'crypt').length;
        totals.foundry += plan.decor.themes.filter((t) => t === 'foundry').length;
        totals.hall += plan.decor.themes.filter((t) => t === 'hall' || t === 'library').length;
        totals.pools += plan.decor.pools.length;
        totals.lit += plan.litRooms.length;
    }
    return totals;
};
const [halls, crypts, drowned, cathedral, foundry] = [2, 5, 8, 11, 14].map(tally);
const share = (t, k) => t[k] / t.rooms;
check(share(crypts, 'crypt') > share(halls, 'crypt') * 1.5, `the Crypts have more crypts (${share(crypts, 'crypt').toFixed(2)} vs ${share(halls, 'crypt').toFixed(2)})`);
check(share(crypts, 'lit') < share(halls, 'lit'), 'the Crypts are darker');
check(share(drowned, 'pools') > share(halls, 'pools') * 1.5, `the Drowned Caves have more water (${share(drowned, 'pools').toFixed(2)} vs ${share(halls, 'pools').toFixed(2)} pools a room)`);
check(share(cathedral, 'lit') > share(halls, 'lit'), 'the cathedral is better lit');
check(share(cathedral, 'hall') > share(halls, 'hall'), 'the cathedral has more halls and libraries');
check(share(foundry, 'foundry') > 0.2 && !halls.foundry && !cathedral.foundry, 'only the Foundry has foundries');

// Each band has creatures of its own: they live there, nowhere else, and make up a good share of it.
for (const [n, band] of BANDS.entries()) {
    if (band.key === 'foundry') continue; // its own creatures come with the deeper floors' themes
    const natives = Object.values(MONSTER_TYPES).filter((t) => t.band === band.key);
    const last = BANDS[n + 1] ? BANDS[n + 1].from - 1 : band.from + 5;
    check(natives.length >= 2, `${band.key}: has creatures of its own`);
    for (const type of natives) check(livesOn(type, last) && !livesOn(type, band.from - 1) && (!BANDS[n + 1] || !livesOn(type, last + 1)), `${type.key} keeps to ${band.key}`);
    let all = 0;
    let native = 0;
    for (let s = 0; s < 40; s++) {
        const { plan, monsters } = planFloor(`band-${s}`, last);
        const wild = monsters.filter((m) => m.type.weight > 0);
        all += wild.length;
        native += wild.filter((m) => m.type.band).length;
        const pools = new Set(plan.decor.pools.map(([i, j]) => `${i},${j}`));
        for (const m of wild) check(!m.type.waterbound || pools.has(`${m.i},${m.j}`), `seed ${s} floor ${last}: ${m.type.key} starts in the water`);
    }
    check(native / all > 0.15 && native / all < 0.65, `${band.key}: its own creatures are a good share (${(native / all).toFixed(2)})`);
}

// Nothing weak strays deep: whatever wanders a floor has the health for it.
for (let depth = 1; depth <= 40; depth++) {
    for (const type of Object.values(MONSTER_TYPES)) {
        if (!(type.weight > 0) || !livesOn(type, depth)) continue;
        const { maxHp } = scaleMonsterType(type, depth);
        if (depth >= 13) check(maxHp >= 25, `${type.key} on floor ${depth} has only ${maxHp} health`);
    }
}
check(spawnDepths(MONSTER_TYPES.hillOrc).max < 18, 'hill orcs are gone long before floor 18');

if (fails) {
    console.log(`${fails} depth band checks failed`);
    process.exit(1);
}
console.log('depth bands ok');
