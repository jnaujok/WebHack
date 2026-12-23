// The melee and breath rules (src/combat-rules.js) run without three.js, so the server can settle
// fights: dice decide hits as the book says, armor and acid work, dodges train Dodging, and fire
// protection applies. Each rule takes the hero it is about.
import { heroBlow, monsterBlow, breathDamage, breathWords, BREATHS, passiveDefence, drainSkill, stealCoins, hideawaySquare } from '../src/combat-rules.js';
import { ROOM, EMPTY } from '../src/dungeon.js';
import { rollCharacter, dodgeScore } from '../src/character.js';
import { MONSTER_TYPES } from '../src/combat.js';
import { seededRandom } from '../src/random.js';

let fails = 0;
const check = (ok, message) => {
    if (!ok) {
        fails++;
        console.log('FAIL', message);
    }
};
// A random() that gives these values in turn (a d20 roll r is (r - 1) / 20 + a little).
const dice = (...values) => {
    let k = 0;
    return () => values[k++ % values.length];
};
const d20 = (roll) => (roll - 1) / 20 + 0.001;

const fighter = () => rollCharacter(seededRandom('hero'), 'warrior');
const { goblin, troll } = MONSTER_TYPES;

{ // A natural 1 misses a goblin; a natural 20 hits it.
    const hero = fighter();
    const miss = heroBlow(hero, goblin, dice(d20(1)));
    check(!miss.hit && miss.roll === 1 && miss.dodge === goblin.dodge, 'a 1 misses');
    const hit = heroBlow(hero, goblin, dice(d20(20), 0.5));
    check(hit.hit && hit.damage.afterArmor === Math.max(0, hit.damage.total - goblin.armor), 'a 20 hits, less armor');
}
{ // Over many blows: more hits against an easy target than a hard one, and never negative damage.
    const hero = fighter();
    const random = seededRandom('blows');
    const rate = (type) => {
        let hits = 0;
        for (let k = 0; k < 2000; k++) {
            const blow = heroBlow(hero, type, random);
            if (blow.hit) {
                hits++;
                check(blow.damage.afterArmor >= 0, 'damage is never negative');
            }
        }
        return hits / 2000;
    };
    const easy = rate({ ...goblin, dodge: 0 });
    const hard = rate({ ...goblin, dodge: 18 });
    check(easy > hard + 0.3, `dodge matters (${easy} vs ${hard})`);
}
{ // Monster blows: a dodge trains Dodging; armor can turn a blow; acid halves armor.
    const hero = fighter();
    const before = hero.skills.dodging?.checks ?? 0;
    const clumsy = { ...troll, attack: -20 };
    const dodged = monsterBlow(clumsy, hero, 0, dice(d20(1)));
    check(dodged.outcome === 'dodged' && dodged.dodge === dodgeScore(hero, clumsy), 'a clumsy blow is dodged');
    if (hero.skills.dodging?.level > 0) check(hero.skills.dodging.checks === before + 1, 'a dodge is a use of Dodging');
    check(monsterBlow(goblin, hero, 100, dice(d20(20), 0.5)).outcome === 'absorbed', 'heavy armor turns a blow');
    const acid = { ...goblin, acid: true, attack: 100, damage: { sides: 6, bonus: 10 } };
    const plain = { ...acid, acid: false };
    const a = monsterBlow(acid, hero, 10, dice(d20(10), 0.5));
    const p = monsterBlow(plain, hero, 10, dice(d20(10), 0.5));
    check(a.outcome === 'hit' && p.outcome === 'hit' && a.damage.afterArmor === p.damage.afterArmor + 5, 'acid halves armor');
}
{ // A grazing blow slips past heavy armor now and then; a piercing one always does.
    const hero = fighter();
    const heavy = { ...goblin, attack: 100, pierce: 2, graze: 0.5 };
    const strike = (luck) => monsterBlow(heavy, hero, 100, dice(d20(20), 0.5, luck));
    check(strike(0.4).damage?.afterArmor === 2, 'a graze gets a little past any armor');
    check(strike(0.6).outcome === 'absorbed', 'but not every time');
    check(monsterBlow({ ...heavy, graze: undefined }, hero, 100, dice(d20(20), 0.5, 0.99)).damage?.afterArmor === 2, 'without graze, pierce always tells');
}
{ // Breath: Fire Control turns aside fire, a fire resistance potion halves it, cold ignores both.
    const fire = { count: 3, sides: 6, element: 'fire' };
    const cold = { ...fire, element: 'cold' };
    const hero = fighter();
    const plain = breathDamage(fire, hero, {}, dice(0.99));
    check(plain.damage.afterArmor === 18 && !plain.ward && !plain.halved, `full fire damage (${plain.damage.afterArmor})`);
    const halved = breathDamage(fire, hero, { fireWard: true }, dice(0.99));
    check(halved.halved && halved.damage.afterArmor === 9, 'fire resistance halves it');
    const mage = { ...hero, skills: { ...hero.skills, fireControl: { level: 2, checks: 0 } } };
    const warded = breathDamage(fire, mage, { fireWard: true }, dice(0.99));
    check(warded.ward === 2 && warded.damage.afterArmor === 8, `Fire Control, then the potion (${warded.damage.afterArmor})`);
    check(breathDamage(cold, mage, { fireWard: true }, dice(0.99)).damage.afterArmor === 18, 'cold is not warded');
}

{ // Every breathing monster's breath has its own words, and only fire is warded against.
    for (const type of Object.values(MONSTER_TYPES).filter((t) => t.breath)) {
        const key = type.breath.spell ? 'frostBolt' : type.breath.style ?? type.breath.element;
        check(BREATHS[key] && breathWords(type.breath) === BREATHS[key], `${type.name} has words for its breath (${key})`);
    }
    check(breathWords(MONSTER_TYPES.lich.breath).label === 'frost bolt' && breathWords(MONSTER_TYPES.badLlama.breath).label === 'gob of lava', 'a lich casts, a llama spits');
    check(breathDamage(MONSTER_TYPES.brindledVespa.breath, fighter(), { fireWard: true }, dice(0.99)).damage.afterArmor === 10, 'a fire potion does nothing for acid');
}

{ // Passive defences: acid through half the armor, a gaze only from a living eye, spores.
    const types = Object.values(MONSTER_TYPES);
    const acidType = types.find((t) => t.passive?.kind === 'acid');
    const eye = types.find((t) => t.passive?.kind === 'paralyze');
    const spores = types.find((t) => t.passive?.kind === 'spores');
    const acid = passiveDefence(acidType, 10, true, dice(0.99));
    check(acid.kind === 'acid' && acid.damage.afterArmor === acidType.passive.sides - 5, 'acid eats half the armor');
    check(passiveDefence(eye, 0, true).kind === 'gaze' && passiveDefence(eye, 0, false) === null, 'only a living eye paralyses');
    const cloud = passiveDefence(spores, 50, true, dice(0.99));
    check(cloud.kind === 'spores' && cloud.damage.afterArmor === spores.passive.sides && cloud.seconds === spores.passive.seconds, 'spores ignore armor');
    check(passiveDefence(goblin, 0, true) === null, 'a goblin has none');
}
{ // Drain, theft and the thief's hideaway.
    const hero = fighter();
    const keys = Object.keys(hero.skills);
    hero.skills[keys[0]].checks = 3;
    if (keys[1]) hero.skills[keys[1]].checks = 9;
    const drained = drainSkill(hero);
    check(drained.key === (keys[1] ?? keys[0]) && drained.lost === (keys[1] ? 5 : 2), `drains the most-practised skill (${JSON.stringify(drained)})`);
    for (const key of keys) hero.skills[key].checks = 0;
    check(drainSkill(hero) === null, 'nothing to drain');
    hero.money = 1000;
    const thief = { type: { steals: 0.25 } };
    check(stealCoins(hero, thief) === 250 && hero.money === 750 && thief.stolen === 250, 'steals a share');
    hero.money = 1;
    check(stealCoins(hero, thief) === 0 && thief.stolen === 250, 'nothing worth stealing');
    const grid = Array.from({ length: 30 }, (_, i) => Array.from({ length: 30 }, (_, j) => (i > 0 && j > 0 && i < 29 && j < 29 ? ROOM : EMPTY)));
    const dungeon = { grid, blocked: new Set(['25,25']) };
    const random = seededRandom('hide');
    for (let k = 0; k < 200; k++) {
        const [i, j] = hideawaySquare(dungeon, { i: 2, j: 2 }, (a, b) => a !== 20, random);
        check(grid[i][j] === ROOM && i + j - 4 > 8 && i !== 20 && `${i},${j}` !== '25,25', `hideaway ${i},${j} is far, free and open`);
    }
    check(hideawaySquare(dungeon, { i: 2, j: 2 }, () => false) === null, 'no hideaway when nothing is free');
}

console.log({ fails });
if (fails) process.exitCode = 1;
