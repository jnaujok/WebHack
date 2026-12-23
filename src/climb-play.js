// The Off Switch, the climb with it and winning the game, on screen. The rules are in climb.js; in the
// shared dungeon the server says who has the switch, where the way up is open and who hunts them.
// These are FloorMap methods (app.js adds them to the class), so `this` is the game.
import { formatMoney } from './character.js';
import { SWITCH, inReach, nextHunters, startSquare } from './climb.js';
import { createLadder } from './props.js';
import { writeSave } from './save.js';
import { FADE_SECONDS, SQUARE_SIZE, compass } from './shared.js';

const HUNTER_LINES = {
    jailHound: 'Something howls. The Warden\'s hounds have your scent!',
    oldLag: 'An old lag shuffles after you. He wants the switch for himself.',
    turnkey: 'Keys jingle in the dark. A turnkey is coming for the switch!',
};

export const climbMethods = {
    createWayUp() {
        this.wayUp = startSquare(this.dungeon);
        this.ladder = createLadder(SQUARE_SIZE, this.depth === 1);
        this.ladder.group.position.copy(this.cellToWorld(this.wayUp.i, this.wayUp.j));
        this.levelGroup.add(this.ladder.group);
        this.hunt = {};
        this.netWayUp = false; // the server says otherwise when it welcomes us
        this.me.carries = false;
    },

    updateWayUp() {
        this.ladder.group.visible = this.wayUpOpen() && this.isVisible(this.wayUp.i, this.wayUp.j);
        if (this.ladder.group.visible) this.ladder.update(this.time);
    },

    /** Whether we have the Off Switch. */
    carrying() {
        return this.net ? this.me.carries : !!this.hero.offSwitch;
    },

    wayUpOpen() {
        return this.net ? this.netWayUp : this.carrying();
    },

    onWayUp() {
        return this.wayUpOpen() && this.cell.i === this.wayUp.i && this.cell.j === this.wayUp.j;
    },

    switchInReach() {
        return this.items.find((item) => item.kind === SWITCH && !item.collected && inReach(this.dungeon, this.cell, item)) ?? null;
    },

    // ---- Taking it ----

    takeSwitch(item) {
        if (this.net) return this.net.sendNow({ t: 'switch' });
        this.warnedOfSwitch = false;
        item.collected = true;
        item.model.collect();
        this.hero.offSwitch = true;
        this.switchTaken(true);
    },

    // Somebody has it now: us (`mine`), or the crawler called `name`.
    switchTaken(mine, name = null) {
        this.audio.play('achievement');
        this.revealFloor();
        this.updateHud();
        if (!mine) return this.log(`${name} has the Off Switch! The way up is open. Get them to floor 1, and you all win.`, 'announce');
        this.achieve('offSwitch');
        this.showToast('You have the Off Switch', this.depth === 1 ? 'The way out is where you came in. Go!' : `It switches off WebHack, but only outside. Climb back to floor 1. They will come for you.`);
        this.log('A shaft of light falls where you came in. The way up is open!', 'announce');
    },

    refuseDescent() {
        this.audio.play('denied');
        this.log('With the Off Switch in your pack, the only way is up.', 'bad');
    },

    // Single player: the Warden's staff come after us. Online the server sends them.
    sendHunters() {
        if (!this.hero.offSwitch || this.dead) return;
        const carrier = this.isSafe(this.cell.i, this.cell.j) ? null : this.cell;
        const blocked = (i, j) => !!this.monsterAt(i, j) || this.isMerchant(i, j) || this.isSafe(i, j) || (i === this.cell.i && j === this.cell.j);
        const wave = nextHunters(this, this.depth, carrier, this.hunt, this.time, blocked);
        if (!wave) return;
        this.helpArrives(wave.type, wave.squares);
        this.huntersCome(wave.type);
    },

    huntersCome(type) {
        this.audio.play('trollRoar');
        this.log(HUNTER_LINES[type] ?? 'The Warden\'s staff are after the switch!', 'bad');
    },

    // ---- Going up ----

    ascend() {
        if (this.transitioning) return;
        if (this.depth === 1) return this.leaveDungeon();
        this.transitioning = true;
        this.audio.play('descend');
        this.rollAdvancement();
        this.dom.fade.classList.add('active');
        setTimeout(async () => {
            await this.waitForModels(this.depth - 1);
            this.startLevel(this.depth - 1, null, { fromBelow: true });
            this.log(this.depth === 1 ? 'Floor 1. You can smell fresh air. Get to where you came in!' : `You climb up to floor ${this.depth}. ${this.depth - 1} more after this one.`, 'good');
            if (writeSave('auto', this.snapshot())) this.log('Game autosaved.');
            this.dom.fade.classList.remove('active');
            this.transitioning = false;
        }, FADE_SECONDS * 1000);
    },

    leaveDungeon() {
        if (!this.carrying()) return this.log('The way out only opens for the Off Switch. Bring whoever has it!');
        if (this.net) return this.net.sendNow({ t: 'out' });
        this.winGame();
    },

    // Out in the daylight with the switch: that is WebHack won. `by` is who carried it, if it wasn't us.
    winGame(by = null) {
        this.achieve('wonWebHack');
        this.won = true;
        this.heldKeys = [];
        this.audio.setIntensity(0);
        const { hero } = this;
        const switched = by ? `${by} flips the Off Switch, and you walk out together` : 'You step into the daylight and flip the Off Switch';
        this.showBanner('You have won WebHack', `${switched}. ${hero.name} · ${this.totalKills} kills · ${formatMoney(hero.money)} · seed ${this.runSeed} · ${this.touch ? 'Tap here' : 'Press R'} to play again`);
        this.dom.banner.classList.add('won');
    },

    // For the HUD: which way it is to the way up.
    climbText() {
        if (!this.wayUpOpen()) return '';
        const [di, dj] = [this.wayUp.i - this.cell.i, this.wayUp.j - this.cell.j];
        const far = Math.abs(di) + Math.abs(dj);
        const where = far ? `${far} square${far > 1 ? 's' : ''} ${compass(di, dj)}` : 'right here (E)';
        return ` · ${this.carrying() ? 'OFF SWITCH · ' : ''}Way ${this.depth === 1 ? 'out' : 'up'}: ${where}`;
    },
};
