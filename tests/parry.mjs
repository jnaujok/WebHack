// Parry and riposte (src/combat-rules.js): a guard raised just before a telegraphed blow turns it
// aside, the attacker staggers, and the next swing at it is a sure hit with the parry bonus added.
// Then the same on the shared dungeon's server.
import { isParrying, parried, takeRiposte, heroBlow, PARRY_WINDOW, RIPOSTE_SECONDS, RIPOSTE_EXTRA } from '../src/combat-rules.js';
import { rollCharacter, parryBonus } from '../src/character.js';
import { MONSTER_TYPES } from '../src/combat.js';
import { seededRandom } from '../src/random.js';
import { createHeroState } from '../src/hero-state.js';
import { FloorRoom } from '../server/floor-room.js';
import { canMove } from '../src/dungeon.js';
import { monsterStatus } from '../src/target-banner.js';

let fails = 0;
const check = (ok, message) => {
    if (!ok) {
        fails++;
        console.log('FAIL', message);
    }
};

{ // The rules.
    const state = createHeroState();
    const orc = { id: 7, type: MONSTER_TYPES.hillOrc, busyUntil: 0 };
    check(!isParrying(state, 0), 'no guard to start with');
    state.parryUntil = PARRY_WINDOW;
    check(isParrying(state, PARRY_WINDOW - 0.01) && !isParrying(state, PARRY_WINDOW), 'the guard is up for a moment');
    parried(state, orc, 0.2);
    check(!isParrying(state, 0.25), 'one blow per guard');
    check(orc.busyUntil === 0.2 + RIPOSTE_SECONDS && monsterStatus(orc, 1)[0] === 'Staggered', 'the attacker staggers');
    check(!takeRiposte(state, { id: 8 }, 0.3), 'only against the one who was parried');
    check(!takeRiposte(state, orc, 0.2 + RIPOSTE_SECONDS), 'only while it is open');
    check(takeRiposte(state, orc, 0.5) && !takeRiposte(state, orc, 0.6), 'one riposte');
    // A riposte never misses, and adds the parry bonus + RIPOSTE_EXTRA.
    const hero = rollCharacter(seededRandom('fencer'), 'warrior');
    const dodgy = { ...MONSTER_TYPES.goblin, dodge: 1000, armor: 0 };
    const low = () => 0;
    check(!heroBlow(hero, dodgy, low).hit, 'an ordinary swing misses the untouchable');
    const plain = heroBlow(hero, { ...dodgy, dodge: -1000 }, low).damage.total;
    const riposte = heroBlow(hero, dodgy, low, { riposte: true });
    check(riposte.hit && riposte.damage.total === plain + parryBonus(hero) + RIPOSTE_EXTRA, `a riposte always lands, harder (${plain} -> ${riposte.damage?.total})`);
}

// ---- On the server ----
const to = (out, id) => out.filter(([who]) => who === 'all' || who === id || (typeof who === 'object' && who.except !== id)).map(([, m]) => m);
const room = new FloorRoom('parry-test', 2);
const hero = rollCharacter(seededRandom('guard'), 'warrior');
hero.health = hero.maxHealth = 1000;
const { id } = room.join('Guard', hero);
const state = room.players.get(id).state;
for (const m of room.monsters) m.dead = true;
const { i, j } = state.cell;
const [di, dj] = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([a, b]) => canMove(room.dungeon, i, j, a, b));
const orc = { id: room.monsters.length, type: { ...MONSTER_TYPES.hillOrc, attack: 1000, dodge: 1000, armor: 0, damage: { sides: 6, bonus: 100 } }, hp: 500, i: i + di, j: j + dj, awake: true, busyUntil: 1e9, attackReadyAt: 1e9, facing: 0, dead: false };
room.monsters.push(orc);
const run = (seconds) => {
    const out = [];
    for (let t = 0; t < seconds; t += 0.05) out.push(...room.tick(0.05));
    return out;
};
// Unguarded, the blow lands.
const first = [];
room.windUpBlow(orc, id, first);
const hit = to(run(orc.type.windup + 0.1), id);
check(hit.some((m) => m.t === 'hurt' && m.by === orc.id), `an unguarded blow lands ${JSON.stringify(hit)}`);
// Guard raised just before the next one lands: parried, and the orc staggers.
room.windUpBlow(orc, id, []);
run(orc.type.windup - 0.2);
check(room.parry(id).length === 0 && isParrying(state, room.time), 'the guard goes up');
const guarded = run(0.3);
check(to(guarded, id).some((m) => m.t === 'missed' && m.why === 'parried') && !to(guarded, id).some((m) => m.t === 'hurt'), 'the blow is parried');
check(guarded.some(([, m]) => m.t === 'monster' && m.ev === 'staggered' && m.id === orc.id), 'everyone sees it stagger');
room.parry(id);
check(!isParrying(state, room.time) || state.parryReadyAt > room.time, 'the guard has a cooldown');
// The riposte: a sure hit on the untouchable orc.
state.attackReadyAt = 0;
room.attack(id, di, dj);
const riposte = to(run(0.3), id).find((m) => m.t === 'struck' && m.monster === orc.id);
check(riposte?.hit && riposte.riposte, 'the next swing is a riposte, and it lands');
state.attackReadyAt = 0;
room.attack(id, di, dj);
const after = to(run(0.3), id).find((m) => m.t === 'struck' && m.monster === orc.id);
check(after && !after.hit, 'only the one');

console.log(fails ? `${fails} parry checks failed` : 'all parry checks passed');
process.exitCode = fails ? 1 : 0;
