// The Warden of floor 25 on screen: his house rules, called out and settled up. The rules are in
// warden.js; in the shared dungeon the server runs them and this only draws.
// These are FloorMap methods (app.js adds them to the class), so `this` is the game.
import { BOSSES } from './bosses.js';
import { wordsOf } from './warden.js';
import { createRuleSquares } from './effects.js';
import { SQUARE_SIZE } from './shared.js';

const NEAR_SQUARES = 2; // how far the marked squares around him reach

export const wardenMethods = {
    ruleCalled(m, rule, reads, holds) {
        const from = this.time + reads;
        m.ruling = { rule, from, until: from + holds };
        m.intent = { what: 'rule', words: `“${wordsOf(rule)}”`, until: from + holds };
        m.model.attack(reads);
        this.focusOn(m);
        this.audio.play(rule.polite ? 'windup' : 'trollRoar');
        this.log(`The Warden: “${wordsOf(rule)}”${rule.polite ? ' He is being polite. Do the opposite!' : ''}`, 'announce');
        if (rule.key !== 'close' && rule.key !== 'back') return;
        const spots = [];
        for (let i = m.i - NEAR_SQUARES; i <= m.i + NEAR_SQUARES; i++) {
            for (let j = m.j - NEAR_SQUARES; j <= m.j + NEAR_SQUARES; j++) {
                const far = Math.abs(i - m.i) + Math.abs(j - m.j);
                if (far && far <= NEAR_SQUARES && this.inArena(i, j) && !this.dungeon.blocked.has(`${i},${j}`)) spots.push(this.cellToWorld(i, j));
            }
        }
        this.addEffect(createRuleSquares(spots, SQUARE_SIZE, reads, holds));
    },

    // Time is up: `mine` is whether we did right, or null if we were not in the room.
    ruleSettled(m, rule, someoneRight, mine) {
        const { reels, soft } = BOSSES[m.type.key].rules;
        m.ruling = undefined;
        m.intent = null;
        if (someoneRight) {
            Object.assign(m, { openUntil: this.time + reels, softUntil: this.time + soft });
            m.model.hurt(m.hp / m.type.maxHp);
            this.audio.play('unlock');
        }
        if (mine) this.log('The Warden finds nothing to write down, and lowers his shield. Hit him now!', 'good');
        else if (mine === false) this.log(rule.polite ? 'He was lying, and you believed him. The Warden writes you up!' : 'You broke a house rule. The Warden writes you up!', 'bad');
        else if (someoneRight) this.log('Somebody got it right. The Warden lowers his shield!', 'good');
    },

    // The rule we have to think about now, for the hint: { words, left, on }, or null.
    ruleNow() {
        const { ruling } = this.monsters.find((m) => m.type.warden && !m.dead) ?? {};
        if (!ruling?.rule || this.time >= ruling.until || !this.inArena(this.cell.i, this.cell.j)) return null;
        const on = this.time >= ruling.from;
        return { words: wordsOf(ruling.rule), left: Math.ceil((on ? ruling.until : ruling.from) - this.time), on };
    },
};
