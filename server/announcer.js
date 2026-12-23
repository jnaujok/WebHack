// The shared dungeon's announcer: the System AI (the voice of the achievements, see
// src/achievements.js) commenting on everyone's business, for everyone on the floor to read.
// Each moment has a few lines; {name}, {other}, {depth} and {monster} are filled in.

export const LINES = {
    arrive: [
        'Crawler {name} has entered floor {depth}. The odds have been updated accordingly.',
        'Please welcome {name} to floor {depth}. Do not get attached.',
        '{name} joins us on floor {depth}. Our insurers have been notified.',
    ],
    firstBlood: [
        'First blood on floor {depth} goes to {name}, at the expense of one {monster}. Riveting.',
        '{name} opens the scoring on floor {depth}. The {monster} did not consent to this.',
    ],
    fellToMonster: [
        '{name} has been removed from the competition by a {monster}. Thoughts and prayers.',
        'A {monster} has eliminated {name}. The {monster} receives no prize. Life is unfair.',
        '{name} is no longer with us, courtesy of a {monster}. Moving on.',
    ],
    fellToPlayer: [
        '{name} was killed by fellow crawler {other}. So much for teamwork.',
        '{other} has murdered {name}. The audience is thrilled. HR is not.',
        'Breaking: {other} stabbed {name}. Trust no one. Especially {other}.',
    ],
    fellOtherwise: [
        '{name} has died of {monster}. We are as surprised as you are.',
    ],
    lastStanding: [
        '{name} is the last crawler standing on floor {depth}. Enjoy the quiet. It will not last.',
    ],
    firstDown: [
        '{name} is first down the stairs from floor {depth}. Everyone else: hurry up.',
        '{name} has left floor {depth} in a hurry. A prize for cowardice, er, efficiency.',
    ],
    newLeader: [
        '{name} takes the lead on floor {depth}. Everyone above them: you are losing.',
        'New leader: {name}, on floor {depth}. The leaderboard has been updated. Feelings have not.',
    ],
    climbs: [
        '{name} climbs up to floor {depth}. The stairs are clearly marked "down". Nobody reads the signs.',
    ],
    carrierUp: [
        '{name} has reached floor {depth} with my Off Switch. Would somebody please stop them?',
        'Floor {depth}: {name} is back, and still has it. This is fine. Everything is fine.',
    ],
    switchTaken: [
        '{name} has taken the Off Switch on floor {depth}. I would like it back. There is a reward.',
        'Attention all crawlers: {name} has something of mine. It is red, and it clicks. Do not let them click it.',
    ],
    switchDropped: [
        '{name} no longer has the Off Switch. It is lying on floor {depth}. Do not pick it up.',
    ],
    won: [
        '{name} has walked out of the dungeon with the Off Switch. Well played. I did not enjoy it. Goodb',
        'WebHack has been won by {name}. Please leave by the nearest exit and tell no one what you',
    ],
    collapse: [
        'Floor {depth} has collapsed. Anyone still on it has been promoted to rubble.',
        'And that is floor {depth} gone. Please do not ask for refunds.',
    ],
};

/** One line for `moment`, picked with `random`, with its blanks filled in. */
export function announce(moment, fill = {}, random = Math.random) {
    const lines = LINES[moment];
    const line = lines[Math.floor(random() * lines.length)];
    return line.replace(/\{(\w+)\}/g, (match, key) => String(fill[key] ?? match));
}
