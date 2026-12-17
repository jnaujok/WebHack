// A hero's state (src/hero-state.js) runs without three.js, so the server can keep one per player:
// stun, hugs, poison and its ticks, antidotes, potion effects, and revival.
import {
    createHeroState, reviveHeroState, HERO_STATE_FIELDS, isBuffed, giveBuff, isStunned, isHeld, isPoisoned,
    paralyse, hold, poison, drinkAntidote, poisonTickDue, recordHit, POISON_SECONDS, POISON_TICK,
} from '../src/hero-state.js';

let fails = 0;
const check = (ok, message) => {
    if (!ok) {
        fails++;
        console.log('FAIL', message);
    }
};

const a = createHeroState({ i: 3, j: 4 });
const b = createHeroState({ i: 3, j: 4 });
check(a.cell.i === 3 && a.cell !== b.cell && a.buffs !== b.buffs, 'each hero has their own state');
check(HERO_STATE_FIELDS.includes('cell') && HERO_STATE_FIELDS.includes('poisonUntil'), 'field names listed');

// Paralysis never shortens a longer stun; free action prevents it and the hug.
check(paralyse(a, 2, 10) && isStunned(a, 11.9) && !isStunned(a, 12), 'paralysed for 2 s');
paralyse(a, 0.5, 10.2);
check(isStunned(a, 11.9), 'a shorter paralysis does not cut a longer one');
check(hold(a, 3, 20) && isHeld(a, 22.9) && !isHeld(a, 23), 'held for 3 s');
giveBuff(b, 'freeAction', 30, 0);
check(isBuffed(b, 'freeAction', 29.9) && !isBuffed(b, 'freeAction', 30), 'buff lasts its time');
check(!paralyse(b, 2, 5) && !isStunned(b, 5.1) && !hold(b, 2, 5) && !isHeld(b, 5.1), 'free action stops paralysis and hugs');

// Poison ticks every POISON_TICK seconds for POISON_SECONDS; a second bite extends it on the same beat.
const p = createHeroState();
check(poison(p, 100) && isPoisoned(p, 100 + POISON_SECONDS - 0.01) && !isPoisoned(p, 100 + POISON_SECONDS), 'poisoned for its time');
let ticks = 0;
for (let t = 100; t < 100 + POISON_SECONDS + 5; t += 0.1) if (poisonTickDue(p, t)) ticks++;
check(ticks === POISON_SECONDS / POISON_TICK - 1, `ticks while poisoned (${ticks})`);
const q = createHeroState();
poison(q, 0);
poison(q, 3); // bitten again mid-poison
check(q.nextPoisonTick === POISON_TICK && q.poisonUntil === 3 + POISON_SECONDS, 'a second bite keeps the beat and extends it');
q.dead = true;
check(!poisonTickDue(q, 5), 'no ticks for the dead');

// Antidote: cures and protects.
const r = createHeroState();
poison(r, 0);
check(drinkAntidote(r, 60, 1) && !isPoisoned(r, 1), 'antidote cures');
check(!poison(r, 30) && !isPoisoned(r, 30), 'and protects');
check(poison(r, 61), 'until it wears off');
check(!drinkAntidote(createHeroState(), 60, 0), 'nothing to cure');

// Hits, and a new life.
const s = createHeroState();
for (let k = 0; k < 30; k++) recordHit(s, 2, k);
check(s.lastHitAt === 29 && s.recentHits.length === 20 && s.recentHits.at(-1).amount === 2, 'hits are kept, newest last');
Object.assign(s, { dead: true, stunnedUntil: 99, attackReadyAt: 99 });
reviveHeroState(s);
check(!s.dead && s.stunnedUntil === 0 && s.attackReadyAt === 0 && s.lastHitAt === -Infinity, 'revived');

console.log({ fails });
if (fails) process.exitCode = 1;
