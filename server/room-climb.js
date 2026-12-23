// The Off Switch's side of a FloorRoom (floor-room.js adds these methods to it): who has it, where it
// lies, who comes after it, and getting out with it. The rules are in src/climb.js. The server decides
// who carries the switch: a browser's character sheet never says so.
import { HOLD_SECONDS, SWITCH, clearFloor, inReach, nextHunters, restingPlace, startSquare } from '../src/climb.js';

export const roomClimb = {
    /** Makes a new room one that the climbers have been through before: everything on it is dead or taken. */
    emptyOut(floor) {
        const { monsters } = floor;
        clearFloor(floor);
        floor.monsters = monsters.map((m) => ({ ...m, dead: true })); // the browsers build it full, and hear who is gone
    },

    get carrier() {
        return [...this.players.values()].find((p) => p.state.carries && !p.state.dead) ?? null;
    },

    /** Whether the switch lies here for somebody to come back for, once it has been taken. */
    holdsSwitch() {
        return this.wayUp && !this.collapsed && [...this.items.values()].some((item) => item.kind === SWITCH);
    },

    // The way up opens, and the floor stands long enough to climb out of.
    openWayUp(out, carries) {
        const opened = !this.wayUp;
        this.wayUp = true;
        if (!(opened || carries)) return; // only the switch buys time
        if (this.collapseIn >= HOLD_SECONDS) return;
        this.collapseAt = this.time + HOLD_SECONDS;
        this.warned = this.warningsPast(HOLD_SECONDS);
        out.push(['all', { t: 'held', collapseIn: this.collapseIn }]);
    },

    layDownSwitch(at, out) {
        const { i, j } = restingPlace(this.dungeon, at, this.plan.stairs);
        out.push(['all', { t: 'items', items: [this.addItem({ kind: SWITCH, amount: 1, i, j })] }]);
    },

    /** A player takes the Off Switch lying within reach ('switch'). */
    takeSwitch(id) {
        const player = this.players.get(id);
        if (!player || player.state.dead) return [];
        const item = [...this.items.values()].find((it) => it.kind === SWITCH && inReach(this.dungeon, player.state.cell, it));
        if (!item) return [];
        this.items.delete(item.id);
        player.state.carries = true;
        this.hunt = {};
        const out = [['all', { t: 'gone', ids: [item.id] }], ['all', { t: 'switch', by: id, name: player.name }], ['run', this.say('switchTaken', { name: player.name })[1]]];
        this.openWayUp(out, true);
        return out;
    },

    // Whoever had the switch fell or left: it lies where they stood.
    dropSwitch(player, out) {
        if (!player.state.carries) return;
        player.state.carries = false;
        this.layDownSwitch(player.state.cell, out);
        out.push(this.say('switchDropped', { name: player.name }));
    },

    /** Whether player `id` stands under an open way up. */
    mayClimb(id) {
        const player = this.players.get(id);
        const { i, j } = this.start;
        return !!player && !player.state.dead && this.wayUp && player.state.cell.i === i && player.state.cell.j === j;
    },

    /** Player `id` goes up: returns whether the switch goes with them. */
    handOver(id) {
        const { state } = this.players.get(id);
        const { carries } = state;
        state.carries = false;
        return carries;
    },

    // The Warden's staff come after whoever has the switch.
    sendHunters(out) {
        const { carrier } = this;
        if (!carrier) return;
        const { cell } = carrier.state;
        const blocked = (i, j) => this.isMerchant(i, j) || this.isSafe(i, j) || !!this.playerAt(i, j) || this.monsters.some((m) => !m.dead && m.i === i && m.j === j);
        const wave = nextHunters(this, this.depth, this.isSafe(cell.i, cell.j) ? null : cell, this.hunt, this.time, blocked);
        if (!wave) return;
        this.helpArrives(wave.type, wave.squares, out);
        out.push([carrier.id, { t: 'hunters', type: wave.type }]);
    },

    /** The carrier walks out of floor 1 ('out'): they and everyone alive beside them on this floor have won. */
    walkOut(id) {
        const player = this.players.get(id);
        const { i, j } = startSquare(this.dungeon);
        if (this.depth !== 1 || !player?.state.carries || player.state.dead || player.state.cell.i !== i || player.state.cell.j !== j) return [];
        const winners = [...this.players.values()].filter((p) => !p.state.dead);
        for (const winner of winners) {
            Object.assign(winner.state, { dead: true, carries: false }); // out of the dungeon: nothing here can touch them
            this.scores?.win(this.seed, winner.token);
        }
        return [['all', { t: 'won', by: id, name: player.name, winners: winners.map((p) => p.id) }], ['run', this.say('won', { name: player.name })[1]]];
    },
};
