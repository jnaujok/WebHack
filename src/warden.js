// The turns of the Warden, the boss of floor 25: he calls out house rules, and settles up with everyone
// when their time is over. monster-ai.js runs him, and bosses.js has his numbers. No three.js or DOM,
// so the browser and the shared dungeon's server play the same fight.
const manhattan = (a, b) => Math.abs(a.i - b.i) + Math.abs(a.j - b.j);
const idOf = (hero) => hero.id ?? 0; // a hero on their own has none

const NEAR = 2; // squares: as close as he wants you
const FAR = 3; // squares: as far as he wants you
const LINGER = 1.3; // seconds on one square that count as standing still

/**
 * The house rules. `says` is how he calls one out, and `asks` how he puts it when it is a lie: a polite
 * rule is one to break (one without it is never a lie). `kept` tells from a hero's record whether they kept it:
 * { moves, stood (longest on one square), near and far (the least and most squares from him), row (most
 * swings without a step in between) }.
 */
export const RULES = {
    walk: { says: 'NO STANDING STILL!', asks: 'Please don\'t stand still.', kept: ({ stood }) => stood < LINGER },
    halt: { says: 'NOBODY MOVES!', asks: 'Would you kindly not move?', kept: ({ moves }) => !moves },
    close: { says: 'STAY WITHIN TWO SQUARES OF ME!', asks: 'Do stay close to me, please.', kept: ({ far }) => far <= NEAR },
    back: { says: 'THREE SQUARES BACK FROM THE STAFF!', asks: 'Please keep three squares back.', kept: ({ near }) => near >= FAR },
    hands: { says: 'NO HITTING TWICE IN A ROW!', kept: ({ row }) => row < 2 },
};

/** Whether a hero with this `record` did the right thing about `rule` ({ key, polite }). */
export const didRight = ({ key, polite }, record) => RULES[key].kept(record) !== !!polite;

/** What he says when he calls `rule` out. */
export const wordsOf = ({ key, polite }) => (polite ? RULES[key].asks : RULES[key].says);

function watch(records, m, hero, now) {
    const at = `${hero.i},${hero.j}`;
    const away = manhattan(m, hero);
    const swings = hero.swings ?? 0;
    const r = records.get(idOf(hero));
    if (!r) return records.set(idOf(hero), { at, since: now, swings, moves: 0, stood: 0, near: away, far: away, row: 0 });
    if (r.at !== at) Object.assign(r, { at, since: now, swings, moves: r.moves + 1 });
    r.stood = Math.max(r.stood, now - r.since);
    r.near = Math.min(r.near, away);
    r.far = Math.max(r.far, away);
    r.row = Math.max(r.row, swings - r.swings);
}

/** Calls out a rule now and then, watches who keeps it, and settles up. Returns true while that is all he does. */
export function runRules(floor, m, { rules }, exposed, now, act) {
    const near = exposed.filter((h) => floor.inArena(h.i, h.j));
    if (!m.rule) {
        m.ruleAt ??= now + rules.first;
        if (now < m.ruleAt || now < m.busyUntil || !near.length) return false;
        const keys = Object.keys(RULES).filter((key) => key !== m.lastRule);
        const key = keys[Math.floor(Math.random() * keys.length)];
        const polite = !!m.angered && !!RULES[key].asks && Math.random() < rules.lies;
        const reads = m.angered ? rules.angryReads : rules.reads;
        m.rule = { key, polite, from: now + reads, until: now + reads + rules.holds, records: new Map() };
        m.lastRule = key;
        act({ type: 'rule', monster: m, rule: { key, polite }, reads, holds: rules.holds });
        return true;
    }
    if (near.length) {
        const [first] = [...near].sort((a, b) => manhattan(m, a) - manhattan(m, b));
        m.facing = Math.atan2(first.i - m.i, first.j - m.j);
    }
    const { rule } = m;
    if (now < rule.from) return true;
    for (const hero of near) watch(rule.records, m, hero, now);
    if (now < rule.until) return true;
    // Whoever has left the room is neither right nor wrong.
    const judged = near.filter((h) => rule.records.has(idOf(h)));
    const right = judged.filter((h) => didRight(rule, rule.records.get(idOf(h))));
    m.rule = undefined;
    m.ruleAt = now + (m.angered ? rules.angryEvery : rules.every);
    m.busyUntil = now + (right.length ? rules.reels : 0.4);
    m.slamReadyAt = Math.max(m.slamReadyAt ?? 0, m.busyUntil + 1);
    if (right.length) Object.assign(m, { openUntil: m.busyUntil, softUntil: now + rules.soft });
    act({ type: 'verdict', monster: m, rule: { key: rule.key, polite: rule.polite }, right, wrong: judged.filter((h) => !right.includes(h)) });
    return true;
}
