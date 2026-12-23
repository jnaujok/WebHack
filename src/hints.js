// The context hint over the hot list: what the keys would do right here, right now, so nobody has to
// remember them. Pure, so it can be tested: the game gathers the situation and shows the text.
import { STALLS } from './market.js';

/**
 * The hint for a situation (each field optional):
 *   threat: a monster's name, winding up a blow at you while you could parry it
 *   stairs: standing on the stairs down; sealed: they are shut until the boss dies; merchant: the kind of stall within reach;
 *   guild: at the Training Guild's door; lock: a locked door faced or chest in reach (lock-play.js);
 *   coffin: an open coffin within reach that a boss's skeletons come from; lever: a drain lever still up;
 *   candle: a candle stand that is out; shelf: one of the Professor's bookcases nobody has searched
 *   belts: a lever that turns the Foreman's belts; forge: a cold forge; vent: an open steam vent
 *   crumbs: a pile Queen Quota's workers feed her from; root: one of Mother Mildew's roots
 *   cage: one of the Ringmaster's cages with meat on it; meat: carrying some
 *   still: Buttercup's horn is lit; rule: the Warden's, { words, left (seconds), on }
 *   offSwitch: it lies within reach; wayUp: standing under the open way up; wayOut: that is the way out; carrying: with the switch
 *   search: { name, body } within reach;
 *   boxes: loot boxes carried; safe: standing in a safe room
 * The order follows what E does (stairs, trade, guild, coffin, search). Returns { text, urgent } or null.
 */
export function contextHint({ threat, stairs, sealed, merchant, guild, coffin, lever, candle, shelf, belts, forge, vent, crumbs, root, cage, meat, still, rule, offSwitch, wayUp, wayOut, carrying, lock, search, boxes = 0, safe = false } = {}) {
    if (still) return { text: 'Stand still!', urgent: true };
    if (rule) return { text: rule.on ? `“${rule.words}” ${rule.left}` : `“${rule.words}” starts in ${rule.left}`, urgent: true };
    if (threat) return { text: `B: parry the ${threat}'s blow!`, urgent: true };
    if (meat) return { text: 'E: throw the meat in front of you', urgent: true };
    if (stairs && sealed && !(coffin || lever || candle || shelf || belts || forge || vent || crumbs || root || cage)) return { text: 'The stairs are sealed until the boss is dead' };
    if (offSwitch) return { text: 'E: take the Off Switch and climb out with it (you can\'t go deeper with it)' };
    if (stairs && !sealed && !carrying) return { text: 'E: go down the stairs' };
    if (wayUp) return { text: !wayOut ? 'E: climb up' : carrying ? 'E: walk out and win' : 'Wait here for whoever has the Off Switch' };
    if (merchant) return { text: `E: trade with the ${(STALLS[merchant]?.name ?? 'merchant').toLowerCase()}` };
    if (guild) return { text: 'E: enter the Training Guild' };
    if (lever) return { text: 'E: pull the drain lever' };
    if (candle) return { text: 'E: light the candles' };
    if (shelf) return { text: 'E: search the glowing bookcase' };
    if (belts) return { text: 'E: turn the belts toward the furnace' };
    if (forge) return { text: 'E: light the forge' };
    if (vent) return { text: 'E: plug the vent' };
    if (crumbs) return { text: 'E: sweep up the crumbs' };
    if (root) return { text: 'E: cut the root' };
    if (cage) return { text: 'E: take the meat off the cage' };
    if (coffin) return { text: 'E: shut the coffin' };
    if (lock) {
        // lock: { name, grade, how: 'key' | 'pick' | null, key (its name), chance (%) }, faced or in reach
        if (lock.how === 'key') return { text: `E: unlock the ${lock.name} (${lock.key})` };
        if (lock.how === 'pick') return { text: `E: pick the ${lock.name}'s lock (${lock.chance}%)` };
        return { text: `The ${lock.name} is locked: find a key` };
    }
    if (search) return { text: `E: search ${search.body ? `the ${search.name}'s body` : `the ${search.name}`}` };
    if (boxes > 0 && safe) return { text: `O: open your ${boxes} loot box${boxes > 1 ? 'es' : ''}` };
    return null;
}
