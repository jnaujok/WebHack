// The target banner: the name, health and current doing of the monster you are dealing with, at
// the top of the screen ("Hill orc · Winding up a blow · Wet"). It follows the monster you last hit
// or that last went for you, else the nearest awake one you can see. These are FloorMap methods
// (app.js adds them to the class), so `this` is the game.
import { isWet } from './water.js';
import { twistOf } from './reruns.js';
import { BOSSES, booksLeft, bulkOf, hardWords, healingRate, isBoss, isOpen, partnerOf } from './bosses.js';
import { BREATHS, breathWords } from './combat-rules.js';

export const FOCUS_SECONDS = 6; // a monster you fought stays the target this long after the last blow
const NEAR = 7; // squares: the nearest awake monster in sight within this is the target otherwise

const INTENTS = {
    attack: 'Winding up a blow',
    swell: 'Swelling',
    slam: 'Raising a slam! Get off the red squares',
    charge: 'About to charge! Get out of its line',
    drop: 'Dropping! Get off the red squares',
    frost: 'Drawing a breath of frost! Get out of the water',
    bolt: 'Casting a frost bolt! Get out of its line',
    snuff: 'Snuffing out the candles',
    hurl: 'Throwing molten metal! Get off the red squares',
    blast: 'About to burst! RUN',
    spores: 'Swelling with spores! Get off the red squares',
    glare: 'Her horn is lit! STAND STILL',
    shards: 'Shaking the mirrors loose! Get off the red squares',
    wheel: 'Spinning the wheel: knock him back',
    red: 'RED wins! Get onto red, and knock him off it',
    black: 'BLACK wins! Get onto black, and knock him off it',
    gold: 'GOLD wins! Get onto gold, and knock him off it',
    stare: 'About to look everywhere at once! Hide behind the scenery',
    stomp: 'Stomping! Get off the red squares',
    squeal: 'Drawing a breath to shout! Get away from the megaphone',
    strike: 'On strike: hit anyone you like',
    pry: 'Prying a coffin open: strike now',
};
const URGENT = new Set([...Object.values(INTENTS).filter((words) => words !== INTENTS.pry && words !== INTENTS.strike && words !== INTENTS.snuff && words !== INTENTS.wheel), ...Object.values(BREATHS).map((b) => b.doing)]); // about to hit you: get out of the way

/**
 * What `m` is doing at `now`, in words, for the banner: [doing, ...conditions]. The doing is the
 * most urgent of: a telegraphed attack, stunned, held, fleeing, asleep, hunting.
 */
export function monsterStatus(m, now) {
    let doing = 'Hunting';
    if (m.down) doing = BOSSES[m.type.key].soul ? 'Down, but not for good: burn his books' : 'Down, and about to be raised';
    else if (m.intent && now < m.intent.until) doing = m.intent.what === 'breath' ? breathWords(m.type.breath).doing : m.intent.words ?? INTENTS[m.intent.what] ?? doing;
    else if (now < (m.stunnedUntil ?? 0)) doing = 'Stunned';
    else if (now < (m.staggeredUntil ?? 0)) doing = 'Staggered';
    else if (isOpen(m, now)) doing = 'Off balance: strike now';
    else if (m.hidden) doing = 'Hiding: which chest is breathing?';
    else if (m.aloft) doing = 'Up in the dark: watch the floor';
    else if (m.returning) doing = 'Giving up';
    else if (now < (m.heldUntil ?? 0)) doing = m.heldBy === 'ice' ? 'Frozen in the ice' : 'Held fast';
    else if (now < (m.fleeUntil ?? 0)) doing = 'Fleeing';
    else if (!m.awake) doing = 'Asleep';
    const conditions = [];
    if (m.furious) conditions.push('Furious');
    if (m.inDark) conditions.push('Wrapped in the dark');
    if (m.hard && m.awake) conditions.push(hardWords(m.type.officer ? 'unionPresident' : m.type.key)[0]);
    if (BOSSES[m.type.key]?.larder && m.awake) conditions.push(['Starving: she feels everything', 'Hungry', 'Hungry', 'Well fed', 'Well fed', 'Stuffed: blows sink in', 'Stuffed: blows sink in'][bulkOf(m)]);
    if (m.gaze && m.awake) conditions.push('Sees every blow but those from behind');
    if (m.riding) conditions.push('Riding the belt');
    if (isWet(m, now)) conditions.push('Wet');
    return [doing, ...conditions];
}

const capitalise = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export const targetBannerMethods = {
    // The hero hit `monster`, or it went for the hero: it is the target for a while.
    focusOn(monster) {
        if (!monster || monster.dead) return;
        this.focus = { monster, until: this.time + FOCUS_SECONDS };
    },

    // Held in place (a snare's grip, frozen feet) for `seconds`.
    holdMonster(monster, seconds, by) {
        monster.busyUntil = Math.max(monster.busyUntil ?? 0, this.time + seconds);
        monster.heldUntil = this.time + seconds;
        monster.heldBy = by;
    },

    // Which monster the banner shows, or null.
    bannerTarget() {
        if (this.dead) return null;
        const focused = this.focus?.monster;
        // A boss in sight comes first: the one you are fighting, if there are two.
        const bosses = this.monsters.filter((m) => m.entered && !m.dead && (m.aloft ? this.inArena(this.cell.i, this.cell.j) : this.heroSees(m)));
        if (bosses.length) return bosses.find((m) => m === focused && !m.down) ?? bosses.find((m) => !m.down) ?? bosses[0];
        if (focused && !focused.dead && this.time < this.focus.until && this.heroSees(focused)) return focused;
        let best = null;
        let bestDistance = Infinity;
        for (const m of this.monsters) {
            if (m.dead || !m.awake || (m.type.disguise && !m.revealed) || !this.heroSees(m)) continue;
            const distance = Math.abs(m.i - this.cell.i) + Math.abs(m.j - this.cell.j);
            if (distance <= NEAR && distance < bestDistance) {
                best = m;
                bestDistance = distance;
            }
        }
        return best;
    },

    updateTargetBanner() {
        const banner = (this.dom.target ??= document.getElementById('target-banner'));
        if (!banner) return;
        const m = this.plan ? this.bannerTarget() : null;
        if (!m) {
            banner.hidden = true;
            return;
        }
        const [doing, ...conditions] = monsterStatus(m, this.time);
        const boss = isBoss(m.type);
        const name = boss ? BOSSES[m.type.key].title : capitalise(m.type.name);
        const partner = boss && partnerOf(m, this.monsters);
        if (partner) conditions.push(`${BOSSES[partner.type.key].title} ${partner.down ? 'is down' : `${Math.ceil((partner.hp / partner.type.maxHp) * 100)}%`}`);
        const books = boss && BOSSES[m.type.key].soul ? booksLeft(this.monsters).length : 0;
        if (books) conditions.push(`${books} soul book${books > 1 ? 's' : ''} left`);
        if (boss && m.hp < m.type.maxHp && healingRate(m, this.waters, this.time)) conditions.push(BOSSES[m.type.key].bath ? 'Healing in the water' : 'Healing');
        const state = [...(boss ? [`${this.bossRank()} boss${m.twist ? ` · ${twistOf(m).name}` : ''}`] : []), doing, ...conditions].join(' · ');
        banner.hidden = false;
        banner.classList.toggle('boss', boss);
        const shown = banner.dataset; // only touch the page when something changed
        if (shown.name !== name) banner.querySelector('.tb-name').textContent = shown.name = name;
        if (shown.state !== state) banner.querySelector('.tb-state').textContent = shown.state = state;
        banner.classList.toggle('urgent', URGENT.has(doing));
        banner.querySelector('.tb-fill').style.width = `${Math.round((Math.max(0, m.hp) / m.type.maxHp) * 100)}%`;
    },
};
