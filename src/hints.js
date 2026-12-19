// The context hint over the hot list: what the keys would do right here, right now, so nobody has to
// remember them. Pure, so it can be tested: the game gathers the situation and shows the text.
import { STALLS } from './market.js';

/**
 * The hint for a situation (each field optional):
 *   threat: a monster's name, winding up a blow at you while you could parry it
 *   stairs: standing on the stairs down; merchant: the kind of stall within reach;
 *   guild: at the Training Guild's door; search: { name, body } within reach;
 *   boxes: loot boxes carried; safe: standing in a safe room
 * The order follows what E does (stairs, trade, guild, search). Returns { text, urgent } or null.
 */
export function contextHint({ threat, stairs, merchant, guild, search, boxes = 0, safe = false } = {}) {
    if (threat) return { text: `B: parry the ${threat}'s blow!`, urgent: true };
    if (stairs) return { text: 'E: go down the stairs' };
    if (merchant) return { text: `E: trade with the ${(STALLS[merchant]?.name ?? 'merchant').toLowerCase()}` };
    if (guild) return { text: 'E: enter the Training Guild' };
    if (search) return { text: `E: search ${search.body ? `the ${search.name}'s body` : `the ${search.name}`}` };
    if (boxes > 0 && safe) return { text: `O: open your ${boxes} loot box${boxes > 1 ? 'es' : ''}` };
    return null;
}
