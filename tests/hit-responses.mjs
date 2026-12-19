// Every monster has its own hit response (src/hit-responses.js): a known kind and three colours.
import { HIT_RESPONSES, hitResponse, sprayCount, DEFAULT_RESPONSE } from '../src/hit-responses.js';
import { MONSTER_TYPES } from '../src/combat.js';

let fails = 0;
const check = (ok, message) => {
    if (!ok) {
        fails++;
        console.log('FAIL', message);
    }
};
const KINDS = new Set(['blood', 'slime', 'dust', 'chips']);
for (const key of Object.keys(MONSTER_TYPES)) check(HIT_RESPONSES[key], `${key} has a hit response`);
for (const [key, r] of Object.entries(HIT_RESPONSES)) {
    check(MONSTER_TYPES[key], `${key} is a monster`);
    check(KINDS.has(r.kind), `${key}: a known kind`);
    check(r.colors.length === 3 && r.colors.every((c) => Number.isInteger(c) && c >= 0 && c <= 0xffffff), `${key}: three colours`);
}
check(hitResponse('somethingNew') === DEFAULT_RESPONSE, 'a new monster bleeds red');
check(hitResponse('skeleton').kind === 'chips' && hitResponse('humanMummy').kind === 'dust', 'bones chip, mummies puff');
check(sprayCount('blood', 0.1, false) < sprayCount('blood', 0.8, false) && sprayCount('blood', 0.8, false) < sprayCount('blood', 0.8, true), 'bigger blows and kills spray more');
check(sprayCount('blood', 5, true) <= 30, 'capped');
console.log(fails ? `${fails} hit response checks failed` : `all ${Object.keys(HIT_RESPONSES).length} hit responses check out`);
process.exitCode = fails ? 1 : 0;
