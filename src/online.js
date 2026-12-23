// The shared dungeon in the browser (?online): the server runs the monsters and settles blows, this
// browser draws them, moves its own hero and reports its steps. Other players appear as heroes of
// their own. Single player never calls any of this.
// These are FloorMap methods (app.js adds them to the class), so `this` is the game.
import { cleanColours } from './tint.js';
import { coloursToShow } from './look-alike.js';
import * as THREE from 'three';
import { createWarrior } from './player.js';
import { createFlameJet } from './effects.js';
import { Connection, playUrl, wantedDepth } from './net.js';
import { catchUp } from './catch-up.js';
import { SKILLS, SPELLS, CALLINGS, defaultBody, formatMoney, lightRadius, markUse, flameSpurt, skillLevel } from './character.js';
import { spellFatigue, SHOCK_RANGE, SNARE_HOLD_SECONDS } from './ability-rules.js';
import { SHOCK_STUN_SECONDS, FROZEN_FEET_SECONDS } from './water.js';
import { RIPOSTE_SECONDS, breathWords } from './combat-rules.js';
import { strideTime } from './monster-ai.js';
import { SEARCHABLE } from './inventory.js';
import { ACHIEVEMENTS } from './achievements.js';
import { BOSSES, isBoss, livingBoss } from './bosses.js';
import { BOX_TYPES, boxName } from './loot.js';
import { STEP_SECONDS, HIT_SOUNDS, DEATH_SOUNDS, SQUARE_SIZE, signed } from './shared.js';

const SHEET_CHECK_SECONDS = 1;
// What a monster's attack is called in the log, by the server's `kind` of hurt.
const ATTACK_WORDS = {
    slam: 'slam', drop: 'drop', frost: 'frost', bolt: 'frost bolt', flood: 'flood', charge: 'charge', blast: 'blast', acid: 'acid',
    hurl: 'molten metal', steam: 'steam', embers: 'burning metal', furnace: 'furnace',
    spores: 'spores', mold: 'mold', gallop: 'horn', shards: 'broken glass', spikes: 'bed of spikes', wheel: 'wheel', rule: 'write-up',
    gaze: 'gaze', stare: 'stare', stomp: 'stomp', hole: 'hole in the floor', squeal: 'megaphone',
};

export const OOF_SECONDS = 1; // walking into another crawler stops you this long
export const BUMP_MEMORY = 2.5; // push into the same crawler again within this long (after the oof) and it's a swing // how often the character sheet is compared with the last one sent

export const onlineMethods = {
    // ---- The connection ----

    goOnline() {
        this.net = new Connection(playUrl(location), {
            onMessage: (message) => this.onServerMessage(message),
            onOpen: () => {
                this.log('Connected to the shared dungeon.', 'good');
                if (this.creating === false && !this.awaitingEntry) this.joinFloor(); // not while still making a character
                else this.net.sendNow({ t: 'where', seed: this.runSeed }); // where the others are
            },
            onClose: () => {
                if (this.netReady) this.log('Lost the shared dungeon. Reconnecting...', 'bad');
                this.netReady = false;
            },
        });
        this.others = new Map(); // player id -> { id, name, warrior, cell, move, facing, dead }
        this.netReady = false; // true once the server has welcomed us to the current floor
    },

    // Called when the adventure starts and on every new floor. The server builds the same floor
    // from the seed and depth, then tells us where its monsters are now.
    joinFloor(up = false) {
        if (!this.net) return;
        this.netReady = false;
        this.clearOthers();
        this.lastSentHealth = this.hero.health;
        this.lastSentSheet = JSON.stringify(this.hero);
        // The leaderboard knows this hero by a token kept on the sheet (and so in saves).
        this.hero.crawlerToken ??= Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 8)).join('');
        this.net.sendNow({ t: 'join', seed: this.runSeed, depth: this.depth, name: this.hero.name, hero: this.hero, token: this.hero.crawlerToken, up: up || undefined });
    },

    // A new character starts where the action is: the deepest floor with living players (or
    // ?depth=N), caught up on everything the floors above would have given them.
    enterSharedDungeon() {
        if (!this.liveFloors && !wantedDepth(location.search)) {
            // Not heard yet where the others are: ask, and go in when the answer comes (or soon anyway).
            this.awaitingEntry = true;
            this.net.sendNow({ t: 'where', seed: this.runSeed });
            setTimeout(() => this.awaitingEntry && SERVER_MESSAGES.floors.call(this, { floors: [] }), 4000);
            return;
        }
        this.awaitingEntry = false;
        const depth = wantedDepth(location.search) ?? this.liveFloors?.[0]?.depth ?? 1;
        if (depth <= 1 || depth === this.depth) return this.joinFloor();
        const summary = catchUp(this.hero, depth);
        const skills = summary.skills.map(({ key, to }) => `${SKILLS[key].short} ${to}`).join(', ');
        const gear = [summary.armor, summary.light].filter(Boolean).join(' and ');
        this.log(`You start on floor ${depth}. To make it a fair fight, the System AI fast-forwards you through ${summary.floors} floor${summary.floors > 1 ? 's' : ''}:`, 'gold');
        this.log(`${skills ? `${skills}. ` : ''}${gear ? `${gear}. ` : ''}${formatMoney(summary.money)}, ${summary.potions} healing draught${summary.potions === 1 ? '' : 's'} and ${summary.boxes} loot box${summary.boxes === 1 ? '' : 'es'}.`, 'gold');
        this.warrior.setTorchRadius?.(lightRadius(this.hero) * SQUARE_SIZE);
        this.startLevel(depth); // joins that floor's room
    },

    // Every frame: other heroes walk, and changes to our own hero go to the server.
    updateOnline(dt) {
        if (!this.net) return;
        for (const other of this.others.values()) {
            if (other.move) {
                other.move.t = Math.min(other.move.t + dt / STEP_SECONDS, 1);
                other.warrior.group.position.lerpVectors(other.move.from, other.move.to, other.move.t);
                if (other.move.t === 1) other.move = null;
            }
            const group = other.warrior.group;
            const turn = Math.atan2(Math.sin(other.facing - group.rotation.y), Math.cos(other.facing - group.rotation.y));
            group.rotation.y += turn * Math.min(1, dt * 14);
            group.visible = this.heroSees(other.cell);
            other.warrior.update(dt, other.move !== null);
        }
        const second = Math.floor(performance.now() / 1000);
        if (second !== this.hudSecond) {
            this.hudSecond = second;
            if (this.creating && second % 5 === 0) this.net.sendNow({ t: 'where', seed: this.runSeed }); // keep it fresh
            this.updateHud(); // the collapse countdown
        }
        if (this.watching) this.followWatched();
        if (!this.netReady) return;
        if (this.hero.health !== this.lastSentHealth) {
            this.lastSentHealth = this.hero.health; // a death here (poison, acid) reaches the server this way
            this.net.sendNow({ t: 'health', health: this.hero.health });
        }
        if (this.dead) return;
        this.sheetTimer = (this.sheetTimer ?? 0) + dt;
        if (this.sheetTimer >= SHEET_CHECK_SECONDS) this.sendSheet();
    },

    // The character sheet goes to the server when it changes (checked every second, and before
    // every skill or spell, so a rope bought a moment ago can be set as a trap).
    sendSheet() {
        this.sheetTimer = 0;
        const sheet = JSON.stringify(this.hero);
        if (sheet === this.lastSentSheet) return;
        this.lastSentSheet = sheet;
        this.net.sendNow({ t: 'sheet', hero: this.hero });
    },

    // A skill or spell for the server to roll ('cast', 'caltrop', 'trap', 'pray').
    sendAbility(message) {
        if (this.netReady) this.sendSheet();
        this.net.sendNow(message);
    },

    onServerMessage(message) {
        if (message.t === 'welcome') return this.onWelcome(message);
        if (message.t === 'error') return console.warn('Shared dungeon:', message.error);
        if (message.t === 'floors') return SERVER_MESSAGES.floors.call(this, message); // before we've joined
        if (!this.netReady || message.t === 'pong') return; // still on the stairs, or an old floor's news
        const handler = SERVER_MESSAGES[message.t];
        if (handler) handler.call(this, message);
    },

    onWelcome({ id, depth, seed, wayUp = false, carries = false, players, monsters, items = [], remains = [], looted = [], surfaces = [], unlocked = null, webs = [], collapseIn }) {
        if (depth !== this.depth || seed !== this.runSeed) return; // an answer for a floor we've left
        this.netId = id;
        this.netReady = true;
        this.collapseAtMs = collapseIn === undefined ? null : performance.now() + collapseIn * 1000;
        this.floorCollapsed = false;
        this.netWayUp = !!wayUp;
        this.me.carries = !!carries;
        // The floor may have been going for a while: take the server's monsters as they are now.
        for (const state of monsters) {
            let m = this.monsterById(state.id);
            if (!m && state.dead) continue;
            if (!m) {
                // Alive on the server but not here: this floor came from a save made before it died.
                m = this.spawnMonster({ ...state, revealed: false }, this.monsters.length);
                this.monsters.push(m);
            }
            if (state.dead) {
                if (!m.dead) {
                    m.dead = true;
                    this.levelGroup.remove(m.model.group);
                }
                continue;
            }
            Object.assign(m, { i: state.i, j: state.j, hp: state.hp, awake: state.awake, entered: !!state.entered, shut: !!state.shut, down: !!state.down, aloft: !!state.aloft, furious: !!state.furious, called: !!state.called, round: state.round, angered: !!state.angered, bulk: state.bulk, mold: state.mold, meat: state.meat && { i: state.meat[0], j: state.meat[1] }, gaze: state.gaze && { angle: state.gaze[0], speed: state.gaze[1], at: this.time }, cracks: state.cracks, holder: state.holder, move: null });
            if (m.type.carries) this.setLaden(m, !!state.laden);
            if (state.burst) this.showBurst(m);
            if (m.type.lid) this.setLid(m, m.shut);
            if (isBoss(m.type) && BOSSES[m.type.key].hide) state.hidden ? this.coverUp(m) : this.uncover(m);
            if (state.maxHp) m.type = { ...m.type, maxHp: state.maxHp }; // a boss has more against more heroes
            m.model.group.position.copy(this.cellToWorld(m.i, m.j));
            if (m.hp < m.type.maxHp) m.model.hurt(m.hp / m.type.maxHp);
        }
        if (this.plan.rerun && !livingBoss(this.monsters)) this.thaw(); // the show was over before we came
        this.syncLoot(items, remains, looted);
        this.clearWebs();
        this.plan.webs = webs;
        this.showWebs(webs);
        // Locks others have opened already (doors by edge key, chests by prop index).
        for (const door of unlocked?.doors ?? []) this.unlocked({ door: String(door), by: null });
        for (const prop of unlocked?.props ?? []) this.unlocked({ prop: Math.trunc(prop), by: null });
        this.takeSurfaces(surfaces);
        for (const player of players) if (player.id !== id) this.addOther(player);
        const count = this.others.size;
        this.log(count ? `${count} other crawler${count > 1 ? 's are' : ' is'} on this floor. They can fight you outside the safe rooms.` : 'You have this floor to yourself, for now.');
        this.updateHud();
    },

    // The water as the server has it: frozen and boiled-off squares still in force.
    takeSurfaces(changes) {
        if (!this.waters || !Array.isArray(changes)) return;
        this.waters.apply(changes, this.time);
        const flooded = changes.filter(([, , state]) => state === 'flood');
        if (flooded.length) this.drawFlood(flooded.map(([i, j]) => ({ i, j })), flooded[0][3]);
        for (const [i, j] of changes) this.showSurface(i, j, this.waters.stateAt(i, j, this.time));
    },

    // The floor's loot as the server has it: gone is gone, and what others dropped is there.
    syncLoot(items, remains, looted) {
        const kept = new Set(items.map((item) => item.id));
        for (const item of this.items) {
            if (item.collected || kept.has(item.id)) continue;
            item.collected = true;
            this.levelGroup.remove(item.model.group);
        }
        this.items = this.items.filter((item) => !item.collected);
        const have = new Set(this.items.map((item) => item.id));
        for (const item of items) if (!have.has(item.id)) this.addItem(item.kind, item.i, item.j, item.amount, item.potionType, item.id);
        for (const body of this.remains) this.levelGroup.remove(body.model);
        this.remains = [];
        for (const body of remains) this.addRemains(body.i, body.j, body.name, null, body.id);
        for (const prop of looted) this.removeSearched({ prop });
    },

    // ---- The floor timer ----

    collapseText() {
        if (this.floorCollapsed) return ' · Floor collapsed';
        if (!this.collapseAtMs) return '';
        const left = Math.max(0, Math.ceil((this.collapseAtMs - performance.now()) / 1000));
        return ` · Collapse in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    },

    // ---- The fallen watch the living ----

    startSpectating(summary) {
        this.deathSummary = summary;
        this.askScores(true); // where this hero placed
        this.watchNext(1);
        this.showSpectatorBanner();
    },

    showSpectatorBanner() {
        const roll = `${this.touch ? 'Tap here' : 'Press R'} to roll a new character`;
        if (this.mayRollAgain()) return this.showBanner(this.floorCollapsed ? 'The floor has collapsed' : 'You have fallen', `${this.deathSummary} · ${roll}`);
        const name = this.watching ? `Watching ${this.watching.name}` : 'Watching';
        this.showBanner('You have fallen', `${this.deathSummary} · ${name} until the floor collapses (arrow keys: someone else)`);
    },

    // A new character waits for the floor to collapse, unless there is nobody left to watch.
    mayRollAgain() {
        return !this.net || this.floorCollapsed || ![...(this.others?.values() ?? [])].some((o) => !o.dead);
    },

    // Steps through the living players on this floor (+1 next, -1 previous).
    watchNext(step) {
        const living = [...this.others.values()].filter((o) => !o.dead);
        if (!living.length) {
            this.watching = null;
            return;
        }
        const at = living.indexOf(this.watching);
        this.watching = living[(at + (step < 0 ? -1 : 1) + living.length) % living.length];
        this.followWatched(true);
        if (this.deathSummary) this.showSpectatorBanner();
    },

    // The view (and the fog of war) follows the watched hero's square.
    followWatched(force = false) {
        const { cell } = this.watching;
        if (!force && cell.i === this.cell.i && cell.j === this.cell.j) return;
        this.cell = { ...cell };
        this.revealAround(cell.i, cell.j);
        this.refreshView();
    },

    monsterById(id) {
        return this.monsters.find((m) => m.id === id);
    },

    // ---- Other players ----

    addOther({ id, name, i, j, dead, calling, weapon, body, colours }) {
        if (this.others.has(id)) return;
        // Someone dressed exactly like us is drawn here in other clothes, so we always know which hero is ours.
        const mine = { calling: this.hero.calling, body: this.hero.body ?? defaultBody(this.hero.calling), colours: this.hero.colours };
        const theirs = { calling, body: body ?? defaultBody(calling), colours: cleanColours(colours) };
        const shown = coloursToShow(mine, theirs, this.warrior?.colourRegions);
        const warrior = createWarrior({ torchRadius: 1, calling, weapon, body, colours: shown });
        // Only our own torch casts light: more lights would recompile every shader in the scene.
        const lights = [];
        warrior.group.traverse((object) => object.isLight && lights.push(object));
        for (const light of lights) light.removeFromParent();
        warrior.group.position.copy(this.cellToWorld(i, j));
        this.scene.add(warrior.group);
        if (dead) warrior.die();
        this.others.set(id, { id, name, warrior, cell: { i, j }, move: null, facing: 0, dead });
    },

    removeOther(id) {
        const other = this.others.get(id);
        if (!other) return;
        this.scene.remove(other.warrior.group);
        this.others.delete(id);
    },

    clearOthers() {
        for (const id of [...(this.others?.keys() ?? [])]) this.removeOther(id);
    },

    // ---- Our own actions, sent to the server ----

    // The swing is drawn and heard here at once; the server rolls the blow and answers with 'struck'.
    // The living crawler (another player) standing on square (i, j), if any.
    otherAt(i, j) {
        return [...this.others.values()].find((o) => !o.dead && o.cell.i === i && o.cell.j === j) ?? null;
    },

    // Walked into another crawler: the first time it's an "oof" (stopped for a second); keep pushing
    // and it becomes a swing at them, except in a safe room, where nobody can fight.
    bumpInto(other) {
        const now = this.time;
        if (now < (this.oofUntil ?? 0)) return;
        const safe = this.isSafe(this.cell.i, this.cell.j) || this.isSafe(other.cell.i, other.cell.j);
        const again = this.lastBump?.id === other.id && now - this.lastBump.at <= OOF_SECONDS + BUMP_MEMORY;
        if (again && !safe) {
            if (now >= (this.attackReadyAt ?? 0)) this.log(`You give up on politeness and swing at ${other.name}.`, 'bad');
            this.lastBump.at = now; // keep pushing, keep swinging
            return this.playerAttack();
        }
        this.lastBump = { id: other.id, at: now };
        this.oofUntil = now + OOF_SECONDS;
        this.move = null;
        this.audio.play('dodge');
        this.log(`Oof! You walk into ${other.name}.${safe ? '' : ' Keep pushing and it becomes a fight.'}`);
        this.net.sendNow({ t: 'bump', id: other.id });
    },

    // The run's leaderboard, from the server: shown on the character sheet (C).
    askScores(tellRank = false) {
        if (!this.net) return;
        this.tellRank ||= tellRank;
        this.net.sendNow({ t: 'scores', seed: this.runSeed });
    },

    leaderboardSection(rows) {
        const el = (tag, className, text) => {
            const node = document.createElement(tag);
            if (className) node.className = className;
            if (text !== undefined) node.textContent = text;
            return node;
        };
        const section = el('div', 'leaderboard');
        section.append(el('h4', '', `Leaderboard · dungeon ${this.runSeed}`));
        if (!rows.length) {
            section.append(el('p', 'sheet-note', 'Nobody has scored yet.'));
            return section;
        }
        const table = el('table', 'sheet-skills');
        const head = el('tr');
        for (const label of ['#', 'Crawler', 'Floor', 'Monsters', 'Bosses', 'Crawlers killed', '']) head.append(el('th', '', label));
        table.append(head);
        for (const row of rows) {
            const tr = el('tr', row.you ? 'you' : '');
            const calling = CALLINGS[row.calling]?.name ?? '';
            tr.append(
                el('td', '', String(row.rank)), el('td', '', `${row.name}${calling ? ` (${calling})` : ''}${row.you ? ' · you' : ''}`),
                el('td', '', String(row.depth)), el('td', '', String(row.kills)), el('td', '', String(row.bosses ?? 0)), el('td', '', String(row.crawlers)),
                el('td', 'sheet-note', row.won ? 'WON WEBHACK' : row.fallen ? `fell to ${row.fallen}` : 'alive'),
            );
            table.append(tr);
        }
        section.append(table);
        return section;
    },

    sendAttack() {
        const [di, dj] = this.facingDir;
        this.net.sendNow({ t: 'attack', di, dj });
    },

    // Our spell, caltrop, trap or toe ring hit a monster (the server's roll). A kill follows as
    // 'died', which tells the tale with this message.
    showAbilityHit(m, { source, hit, damage, total, armor, count, trap, holds, wet }, hpBefore) {
        const { name } = m.type;
        let message;
        if (source === 'bolt') {
            this.audio.play('boltHit');
            message = damage ? `${count} mystic bolts strike the ${name} for ${damage}.` : `Your ${count} bolts splash off the ${name}'s armor (${total} vs ${armor}).`;
        } else if (source === 'flame') {
            this.audio.play('burn');
            message = damage ? `The flames burn the ${name} for ${damage}.` : `The ${name}'s armor shrugs off the flames.`;
        } else if (source === 'caltrop') {
            if (hit) this.audio.play('caltropHit');
            message = !hit ? `Your caltrop misses the ${name}.` : damage ? `Your caltrop strikes the ${name} for ${damage}.` : `The caltrop bounces off the ${name}.`;
        } else if (source === 'trap') {
            this.audio.play('snap');
            message = `Your ${trap ?? 'trap'} springs on the ${name} for ${damage}${holds ? ' and holds it fast' : ''}!`;
        } else if (source === 'shock') {
            message = damage ? `Lightning strikes the ${name} for ${damage}.${wet ? ' It locks up!' : ''}` : `The ${name}'s armor grounds the lightning.`;
        } else if (source === 'thorns') {
            message = `Petty retribution: your toe ring stings the ${name} for ${damage}.`;
        } else return;
        if (damage > 0 && source !== 'flame' && source !== 'thorns') this.audio.play(HIT_SOUNDS[m.type.key] ?? 'hitFlesh');
        if (damage > 0 && damage >= hpBefore) {
            this.pendingKills ??= new Map();
            this.pendingKills.set(m.id, { message, source, overkill: damage >= hpBefore * 2 });
        } else this.log(message);
    },

    // Which way a monster turns to face the player it is going for.
    facingTowards(m, targetId) {
        const cell = targetId === this.netId ? this.cell : this.others.get(targetId)?.cell;
        return cell ? Math.atan2(cell.i - m.i, cell.j - m.j) : m.facing;
    },

    showPvpBlow({ player, hit, safe, damage, roll, bonus, dodge, openEnded }) {
        const name = this.others.get(player)?.name ?? 'them';
        if (safe) return this.log(`Not in a safe room. ${name} is untouchable here.`);
        if (!hit) {
            this.audio.play('whiff');
            return this.log(`You miss ${name} (${roll}${signed(bonus)} vs dodge ${dodge}).`);
        }
        if (damage === 0) {
            this.audio.play('clank');
            return this.log(`Your blow glances off ${name}'s armor.`);
        }
        this.audio.play('hitFlesh');
        this.log(`You hit ${name} for ${damage}.${openEnded ? ' A tremendous blow!' : ''}`);
    },
};

// What the server tells us, by message type (docs/multiplayer-protocol.md).
const SERVER_MESSAGES = {
    // Another crawler walked into us.
    bumped({ by }) {
        const other = this.others.get(by);
        if (!other || this.dead) return;
        this.audio.play('dodge');
        this.log(`Oof! ${other.name} walks into you.`);
    },

    // The run's leaderboard (answer to 'scores').
    scores({ seed, rows }) {
        if (seed !== this.runSeed || !Array.isArray(rows)) return;
        if (this.sheetOpen) {
            this.dom.sheetBody.querySelector('.leaderboard')?.remove();
            const header = this.dom.sheetBody.querySelector('.sheet-header'); // the board goes near the top
            if (header) header.after(this.leaderboardSection(rows));
            else this.dom.sheetBody.append(this.leaderboardSection(rows));
        }
        const mine = rows.find((row) => row.you);
        if (this.tellRank && mine) this.log(`Leaderboard: you place #${mine.rank} in this dungeon (floor ${mine.depth}, ${mine.kills} kills). C shows the board.`, 'announce');
        else if (this.tellRank) this.log(`Leaderboard: you did not make this dungeon's top ${rows.length}. C shows the board.`, 'announce');
        this.tellRank = false;
    },

    // The floors of this run with living players, deepest first (answer to 'where').
    floors({ floors }) {
        this.liveFloors = Array.isArray(floors) ? floors : [];
        if (this.awaitingEntry) this.enterSharedDungeon();
    },

    joined({ player }) {
        this.addOther(player); // the announcer introduces them
    },

    left({ id }) {
        const other = this.others.get(id);
        if (other) this.log(`${other.name} leaves this floor.`);
        this.removeOther(id);
        if (this.watching === other) this.watchNext(1);
        if (this.dead) this.showSpectatorBanner();
    },

    moved({ id, i, j }) {
        const other = this.others.get(id);
        if (!other) return;
        other.facing = Math.atan2(i - other.cell.i, j - other.cell.j);
        other.cell = { i, j };
        other.move = { from: other.warrior.group.position.clone(), to: this.cellToWorld(i, j), t: 0 };
    },

    swing({ id, di, dj }) {
        const other = this.others.get(id);
        if (!other) return;
        other.facing = Math.atan2(di, dj);
        other.warrior.attack();
        if (other.warrior.group.visible) this.audio.play('swing');
    },

    // The Foreman's belts carried us along, or into his furnace (`by`).
    carried({ i, j, by }) {
        this.carriedAlong(i, j, by === undefined ? null : this.monsterById(by));
    },

    // The server refused a step: back to where it has us.
    correct({ i, j }) {
        this.cell = { i, j };
        this.move = null;
        this.player.position.copy(this.cellToWorld(i, j));
        this.refreshView();
    },

    steps({ m: steps }) {
        for (const [id, i, j] of steps) {
            const m = this.monsterById(id);
            if (!m || m.dead) continue;
            if (i !== m.i || j !== m.j) m.facing = Math.atan2(i - m.i, j - m.j);
            m.i = i;
            m.j = j;
            m.move = { from: m.model.group.position.clone(), to: this.cellToWorld(i, j), t: 0, seconds: strideTime(m, this.waters?.isWater(i, j, this.time)) };
            this.checkTrap(m);
        }
    },

    monster({ ev, id, target, squares = [], facing, hp, maxHp, gone, bounced, charge, round, again = false, i, j, moves = [], what, burnt, by, bulk, warn, holds, color, seconds, gaze, rule, reads, right = [], wrong = [] }) {
        const m = this.monsterById(id);
        if (!m || m.dead) return;
        const { type } = m;
        const marked = squares.map(([x, y]) => ({ i: x, j: y }));
        if (ev === 'woke') {
            m.awake = true;
            if (type.name === 'imp') this.audio.play('impCackle');
        } else if (ev === 'attack') {
            m.awake = true;
            m.facing = this.facingTowards(m, target);
            m.model.attack(type.windup);
            m.intent = { what: 'attack', until: this.time + type.windup };
            if (target === this.netId) this.focusOn(m);
            if (isBoss(type) && target === this.netId) this.audio.play('windup');
        } else if (ev === 'breath') {
            m.facing = this.facingTowards(m, target);
            m.model.attack(type.windup);
            m.intent = { what: 'breath', until: this.time + type.windup };
            if (target === this.netId) this.focusOn(m);
            if (target === this.netId) this.log(`The ${type.name} ${breathWords(type.breath).begins}... get out of line!`, 'bad');
            this.schedule(type.windup, () => {
                if (m.dead) return;
                const victim = target === this.netId ? this.player : this.others.get(target)?.warrior.group;
                if (!victim) return;
                const from = m.model.group.position.clone().add(new THREE.Vector3(0, 1.1, 0));
                this.addEffect(createFlameJet(from, victim.position.clone().add(new THREE.Vector3(0, 1, 0)), 0.6, { element: type.breath.element }));
                if (m.model.group.visible) this.audio.play('flame');
            });
        } else if (ev === 'swell') {
            m.model.attack(type.windup);
            m.intent = { what: 'swell', until: this.time + type.windup };
            if (m.model.group.visible) this.log(`The ${type.name} swells alarmingly!`, 'bad');
        } else if (ev === 'entrance') {
            this.bossEntrance(m);
        } else if (ev === 'slam') {
            m.facing = facing ?? m.facing;
            this.bossSlam(m, marked);
        } else if (ev === 'call') {
            this.showBossCall(m, gone); // the help itself follows as 'spawned'
        } else if (ev === 'charge') {
            m.facing = facing ?? m.facing;
            this.bossCharge(m, null, marked, bounced);
        } else if (ev === 'charged') {
            Object.assign(m, { i, j, hp });
            this.showCharge(m, charge);
        } else if (ev === 'emerge') {
            this.bossEmerges(m);
        } else if (ev === 'found') {
            this.showBossFound(m);
        } else if (ev === 'hide') {
            this.bossHides(m, moves);
        } else if (ev === 'shut') {
            const carrier = m.type.cage && this.others.get(by);
            if (carrier) carrier.meat = true;
            this.coffinShut(m, by === this.netId);
        } else if (ev === 'opened') {
            this.coffinOpened(m);
        } else if (ev === 'pry') {
            this.bossPries(m);
        } else if (ev === 'climb') {
            this.bossClimbs(m);
        } else if (ev === 'drop') {
            this.bossDrops(m, marked);
        } else if (ev === 'landed') {
            if (!again) Object.assign(m, { i, j });
            this.showDrop(m, marked, again);
        } else if (ev === 'fell') {
            this.bossFell(m);
        } else if (ev === 'rise') {
            this.bossRises(m);
        } else if (ev === 'furious' || ev === 'cooled') {
            this.bossFury(m, ev === 'furious');
        } else if (ev === 'frost') {
            this.bossFrost(m, marked);
        } else if (ev === 'flood') {
            this.bossFlood(m, marked);
        } else if (ev === 'flooded') {
            this.showFlood(m, marked);
        } else if (ev === 'bolt') {
            m.facing = facing ?? m.facing;
            this.bossBolt(m, marked);
        } else if (ev === 'snuff') {
            this.bossSnuffs(m);
        } else if (ev === 'flit') {
            Object.assign(m, { i, j });
            this.bossFlits(m);
        } else if (ev === 'round') {
            this.bossRound(m, round); // the guest follows as 'spawned'
        } else if (ev === 'belt') {
            if (hp !== undefined) m.hp = hp;
            this.beltsShift(m, moves, burnt);
        } else if (ev === 'turn') {
            this.bossTurnsBelts(m);
        } else if (ev === 'marked') {
            this.bossMarks(m, what, marked);
        } else if (ev === 'load') {
            this.setLaden(m, true);
        } else if (ev === 'emptied') {
            this.setLid(m, true);
        } else if (ev === 'fed' || ev === 'thinner') {
            Object.assign(m, { bulk, hp });
            ev === 'fed' ? this.bossFed(m, this.monsterById(by)) : this.bossThinner(m);
        } else if (ev === 'mold') {
            m.mold = [...new Set([...(m.mold ?? []), ...squares.map(String)])];
            this.showMold(m);
        } else if (ev === 'scrubbed') {
            for (const [x, y] of squares) this.scrubMold(m, x, y);
        } else if (ev === 'glare') {
            this.bossGlares(m, warn, holds);
        } else if (ev === 'gallop' || ev === 'nuzzle') {
            Object.assign(m, { i, j });
            ev === 'gallop' ? this.bossGallops(m, target === this.netId) : this.bossNuzzles(m);
        } else if (ev === 'copies') {
            this.bossCopies(m, target === this.netId);
        } else if (ev === 'improvises') {
            this.bossImprovises(m);
        } else if (ev === 'pricked') {
            m.hp = hp;
            this.spikesBent(m, squares[0].join(), { byBoss: target === undefined, byMe: target === this.netId });
        } else if (ev === 'wheel') {
            this.wheelTurns(m);
        } else if (ev === 'called') {
            this.colorCalled(m, color, seconds, marked);
        } else if (ev === 'shoved') {
            Object.assign(m, { i, j });
            this.bossShoved(m);
        } else if (ev === 'payout') {
            m.hp = hp;
            this.wheelPays(m, marked, burnt);
        } else if (ev === 'maul') {
            const boss = this.monsterById(target);
            if (boss) {
                boss.hp = hp;
                this.bossMauled(m, boss);
            }
        } else if (ev === 'meat') {
            m.meat = { i, j };
            const thrower = this.others.get(target);
            if (thrower) thrower.meat = false;
            this.meatLands();
        } else if (ev === 'eaten') {
            m.meat = undefined;
        } else if (ev === 'gaze') {
            m.gaze = { angle: gaze[0], speed: gaze[1], at: this.time };
        } else if (ev === 'haul') {
            this.sceneryHauled(m, this.monsterById(target));
        } else if (ev === 'offstage') {
            this.wentOffstage(m);
        } else if (ev === 'cracks') {
            m.cracks = squares.map(String);
            this.showCracks(m);
        } else if (ev === 'gaveway') {
            this.floorGivesWay(m, target === this.netId);
        } else if (ev === 'passed') {
            this.megaphonePassed(m, target);
        } else if (ev === 'strike') {
            this.unionStrikes(m);
        } else if (ev === 'backtowork') {
            this.unionWorks();
        } else if (ev === 'rule') {
            this.ruleCalled(m, rule, reads, holds);
        } else if (ev === 'verdict') {
            this.ruleSettled(m, rule, right.length > 0, right.includes(this.netId) ? true : wrong.includes(this.netId) ? false : null);
        } else if (ev === 'angered') {
            this.bossAngered(m);
        } else if (ev === 'health') {
            m.type = { ...type, maxHp };
            m.hp = hp; // the bar at the top follows it; the one over its head at the next blow
            if (!m.hidden && maxHp !== type.maxHp) m.model.hurt(hp / maxHp);
        } else if (ev === 'calmed') {
            m.type = { ...type, maxHp };
            Object.assign(m, { i, j });
            this.bossCalmed(m);
        } else if (ev === 'staggered') {
            m.staggeredUntil = this.time + RIPOSTE_SECONDS;
        } else if (ev === 'reveal') {
            m.revealed = true;
            this.showReveal(m);
        }
    },

    // A boss spun webs, or some came down.
    webs({ spun = [], gone = [] }) {
        if (spun.length) this.websSpun(spun.map(([i, j]) => ({ i, j })));
        this.clearWebs(gone.map(([i, j]) => `${i},${j}`));
    },

    // Monsters that weren't on the floor before: the boss called for help.
    spawned({ monsters }) {
        for (const state of monsters) if (!this.monsterById(state.id)) this.monsterArrives(state);
        this.updateHud();
    },

    // A monster's blow, breath or blast, or another player's blow, landed on us. The server keeps
    // the count; ours is brought into line with it before the wound is shown.
    hurt({ by, player, name, kind, damage, absorbed, health, revived }) {
        const m = by !== undefined ? this.monsterById(by) : null;
        const attacker = m ? m.type : { name: name ?? 'A stranger', proper: true }; // a player's name takes no 'The'
        let label = attacker;
        if (m && kind === 'breath') label = { name: `${m.type.name}'s ${breathWords(m.type.breath).label}` };
        if (m && ATTACK_WORDS[kind]) label = { name: `${m.type.name}'s ${ATTACK_WORDS[kind]}` };
        if (m && kind === 'spores') label = { name: `cloud of ${m.type.name} spores` };
        if (kind === 'shock') label = { name: player === this.netId ? 'Your own Shock' : `${name ?? 'A stranger'}'s Shock`, proper: true };
        if (kind === 'shock' && player === this.netId) this.achieve('selfShock');
        if (kind === 'acid' && this.count('acidSplashes') === 5) this.achieve('acidBath');
        if (!revived) this.hero.health = Math.min(this.hero.maxHealth, health + damage);
        this.damagePlayer({ afterArmor: damage, absorbed }, label, m);
        if (!revived) this.hero.health = health;
        this.lastSentHealth = this.hero.health;
        if (m && kind === 'blow' && !this.dead) this.blowEffects(m);
        this.updateHud();
    },

    missed({ id, player, why }) {
        const m = id !== undefined ? this.monsterById(id) : null;
        const name = m ? `the ${m.type.name}` : this.others.get(player)?.name ?? 'someone';
        if (why === 'reach') this.log(`You step out of ${name}'s reach.`);
        else if (why === 'safe') this.log(`${capitalise(name)}'s blow stops dead at the safe room's threshold.`);
        else if (why === 'down' && m) this.blowWasted(m);
        else if (why === 'parried' && m) this.showParry(m);
        else if (why === 'breath') this.log(`You dodge out of the ${breathWords(m?.type.breath ?? {}).dodged}!`, 'good');
        else if (why === 'absorbed') {
            this.audio.play('clank');
            this.log(`Your armor turns ${name}'s blow.`);
        } else {
            this.audio.play('dodge');
            this.log(`You dodge ${name}.`);
        }
    },

    // A blow landed (ours, or anyone's), or reported damage was applied.
    struck(message) {
        const { by, monster, player, hit, damage, hp } = message;
        const mine = by === this.netId;
        if (player !== undefined) return mine && this.showPvpBlow(message);
        if (mine && message.refused) {
            this.hero.caltrops = (this.hero.caltrops ?? 0) + 1; // the server didn't take it: have it back
            return this.updateHud();
        }
        const m = this.monsterById(monster);
        if (!m || m.dead) return;
        m.awake = true;
        const hpBefore = m.hp;
        if (hp !== undefined) {
            m.hp = hp;
            m.model.hurt(Math.max(hp, 0) / m.type.maxHp);
        }
        if (hit && damage > 0) {
            const striker = mine ? this.player : this.others.get(by)?.warrior.group;
            this.showWound(m, damage, hp !== undefined && hp <= 0, (striker ?? this.player).position);
        }
        if (!mine) return;
        this.focusOn(m);
        if (message.holds) this.holdMonster(m, SNARE_HOLD_SECONDS, 'snare');
        if (message.source) return this.showAbilityHit(m, message, hpBefore);
        const { type } = m;
        if (!hit) {
            this.audio.play('whiff');
            return this.log(`You miss the ${type.name} (${message.roll}${signed(message.bonus)} vs dodge ${message.dodge}).`);
        }
        if (message.openEnded) {
            this.audio.play('critical');
            this.achieve('critical');
        }
        if (damage === 0) {
            this.audio.play('clank');
            this.log(`Your blow glances off the ${type.name}'s hide (${message.total} vs armor ${message.armor}).`);
        } else {
            this.audio.play(HIT_SOUNDS[type.key] ?? 'hitFlesh');
            if (message.riposte) this.achieve('riposte');
            this.log(`${message.riposte ? `Riposte! You run the ${type.name} through` : message.open ? `The ${type.name} is wide open! You hit it` : `You hit the ${type.name}`} for ${damage}.${message.openEnded ? ' A tremendous blow!' : ''}`);
        }
    },

    // The server's answer to our 'cast': fatigue is spent either way, and a success is drawn
    // (the damage follows as 'struck').
    cast({ spell: key, success, roll, chance, refused, count, target, di, dj }) {
        const spell = SPELLS[key];
        if (!spell) return;
        const { hero } = this;
        if (refused) {
            const why = { tired: 'You are too exhausted.', target: 'Your target slipped out of sight.', cooldown: 'Too soon to cast again.', room: key === 'shock' ? 'There is no room for the lightning there.' : 'There is no room for the flame there.' }[refused];
            return why && this.log(`${spell.name} fails. ${why}`, 'bad');
        }
        hero.fatigue += spellFatigue(hero, spell);
        if (!success) return this.fizzle(spell, roll, chance, 0);
        hero.casts[key] = (hero.casts[key] ?? 0) + 1;
        markUse(hero, spell.skill);
        if (key === 'shock') {
            // drawn when the server's 'shock' arrives
        } else if (key === 'mysticBolt') {
            const m = this.monsterById(target);
            this.audio.play('castBolt');
            if (m) this.drawBolts(this.player.position.clone().add(new THREE.Vector3(0, 1.35, 0)), m, count);
        } else {
            this.drawFlame(this.player.position, this.cell.i + di, this.cell.j + dj, flameSpurt(hero).seconds);
        }
        this.updateHud();
    },

    // Another player's spells, for show.
    bolt({ by, target, count }) {
        const caster = this.others.get(by);
        const m = this.monsterById(target);
        if (!caster || !m || !caster.warrior.group.visible) return;
        this.drawBolts(caster.warrior.group.position.clone().add(new THREE.Vector3(0, 1.35, 0)), m, Math.min(count, 20));
    },

    flame({ by, i, j, seconds }) {
        const caster = this.others.get(by);
        if (!caster || !this.heroSees({ i, j })) return;
        this.drawFlame(caster.warrior.group.position, i, j, Math.min(seconds, 20));
    },

    // The water changed: frost froze it, fire boiled it off, ice melted.
    surface({ changes }) {
        if (!this.waters || !Array.isArray(changes)) return;
        this.waters.apply(changes, this.time);
        this.showWaterChanges(changes.map(([i, j]) => [i, j, this.waters.stateAt(i, j, this.time)]));
        for (const [i, j, state] of changes) {
            if (state !== 'ice') continue;
            for (const m of this.monsters) if (!m.dead && m.i === i && m.j === j) this.holdMonster(m, FROZEN_FEET_SECONDS, 'ice');
        }
    },

    // Someone's Shock (ours too): where it struck, the water it ran through and who it reached.
    // The damage follows as 'struck' (monsters) and 'hurt' (players).
    shock({ by, from, di, dj, at, squares = [], monsters = [], players = [], stunned = [] }) {
        const caster = by === this.netId ? this.player : this.others.get(by)?.warrior.group;
        if (!caster || !Array.isArray(from)) return;
        const hit = monsters.map((id) => this.monsterById(id)).filter(Boolean);
        for (const m of hit) if (stunned.includes(m.id)) this.stunMonster(m, SHOCK_STUN_SECONDS);
        const people = players.map((id) => (id === this.netId ? this.player : this.others.get(id)?.warrior.group)).filter(Boolean);
        const end = at ? { i: at[0], j: at[1] } : this.lineEnd({ i: from[0], j: from[1] }, [di, dj], SHOCK_RANGE);
        if (by === this.netId || caster.visible || this.heroSees(end)) {
            this.drawShock(caster.position, end, squares, [...hit.map((m) => m.model.group.position), ...people.map((p) => p.position)]);
        }
        if (by !== this.netId) return;
        if (!at) this.log('Your Shock crackles off into the dark.');
        else if (!hit.length && !people.length) this.log('Lightning dances across the water. Nobody was standing in it.');
        if (hit.length >= 3) this.achieve('conductor');
        for (const id of players) {
            const other = this.others.get(id);
            if (other) this.log(`Your lightning finds ${other.name}${squares.length ? ' through the water' : ''}!`);
        }
    },

    // Our trap went off (the damage follows as 'struck'), or the server would not have it there.
    sprung({ i, j, refused }) {
        const index = this.traps.findIndex((t) => t.i === i && t.j === j);
        if (index >= 0) {
            this.levelGroup.remove(this.traps[index].model.group);
            this.traps.splice(index, 1);
        }
        if (refused) {
            this.hero.snares = (this.hero.snares ?? 0) + 1;
            this.log("You can't set a trap here.");
            this.updateHud();
        }
    },

    prayed({ refused, answered, roll, bonus, turned = [] }) {
        if (refused) return this.log('Your prayer goes unheard. Too soon.');
        markUse(this.hero, 'prayer');
        const fled = turned.map((id) => this.monsterById(id)).filter(Boolean);
        for (const m of fled) m.fleeUntil = this.time + 3 + skillLevel(this.hero, 'prayer');
        this.prayerAnswered(answered, roll, bonus, fled);
    },

    // A monster's touch froze us (a floating eye's gaze, a cloud of spores).
    paralysed({ seconds, why, by }) {
        const name = this.monsterById(by)?.type.name ?? 'thing';
        if (why === 'shock') return this.paralyze(seconds, 'The current locks every muscle you have!');
        if (why === 'ice') {
            this.achieve('iceSkater');
            return this.paralyze(seconds, 'The water freezes around your boots!');
        }
        if (why === 'gaze') {
            this.paralyze(seconds, `You meet the ${name}'s gaze... and cannot move!`);
            this.achieve('frozenByEye');
        } else this.paralyze(seconds, 'The spores make your head spin!');
    },

    died({ id, by }) {
        const m = this.monsterById(id);
        if (!m || m.dead) return;
        if (by === this.netId) {
            const pending = this.pendingKills?.get(id);
            this.pendingKills?.delete(id);
            return this.killMonster(m, pending?.message ?? '', pending?.source ?? 'weapon', pending?.overkill ?? false);
        }
        m.dead = m.fell = true;
        m.model.die();
        if (m.model.group.visible) this.audio.play(DEATH_SOUNDS[m.type.key] ?? 'goblinDie');
        if (m.type.explodes) this.explode(m);
        if (isBoss(m.type) && !livingBoss(this.monsters)) this.bossFalls(m);
        this.updateHud();
    },

    // A leprechaun took a share of our coin (the server's count; ours follows).
    robbed({ id, amount }) {
        const m = this.monsterById(id);
        this.hero.money = Math.max(0, this.hero.money - amount);
        this.audio.play('coin');
        this.log(`The ${m?.type.name ?? 'thief'} snatches ${formatMoney(amount)} and vanishes with a cackle!`, 'bad');
        this.achieve('robbed');
        this.updateHud();
    },

    // A monster vanished to another square (a thief making off).
    blink({ id, i, j }) {
        const m = this.monsterById(id);
        if (!m || m.dead) return;
        Object.assign(m, { i, j, move: null, awake: false });
        m.model.group.position.copy(this.cellToWorld(i, j));
    },

    // Loot (shared dungeon): first come, first served.
    items({ items }) {
        for (const item of items) this.addItem(item.kind, item.i, item.j, item.amount, item.potionType, item.id);
    },

    remains({ id, i, j, name }) {
        this.addRemains(i, j, name, null, id);
    },

    gone({ ids }) {
        for (const item of this.items) {
            if (item.collected || !ids.includes(item.id)) continue;
            item.collected = true;
            item.model.collect();
        }
    },

    got({ items }) {
        for (const item of items) this.takeItem(this.items.find((it) => it.id === item.id) ?? { ...item });
        this.updateHud();
    },

    // The Off Switch (climb-play.js): somebody took it, its hunters are near, the floor holds for it, and out.
    switch({ by, name }) {
        this.netWayUp = true;
        this.me.carries = by === this.netId;
        this.switchTaken(by === this.netId, String(name));
    },

    hunters({ type }) {
        this.huntersCome(type);
    },

    held({ collapseIn }) {
        this.collapseAtMs = performance.now() + collapseIn * 1000;
        this.log('The floor holds a while longer. Somebody down here has the Off Switch.', 'announce');
    },

    won({ by, name, winners }) {
        if (winners.includes(this.netId)) return this.winGame(by === this.netId ? null : String(name));
        this.log(`${name} walks out into the daylight with the Off Switch.`, 'announce');
    },

    // A lock opened (by us or someone else), or our try at one failed (lock-play.js).
    unlocked({ door, prop, by, how, key }) {
        this.unlocked({ door: door === undefined ? undefined : String(door), prop: prop === undefined ? undefined : Math.trunc(prop), by, how, key });
    },

    unlockFailed(message) {
        this.lockFailed(message);
    },

    searched(message) {
        this.removeSearched(message);
    },

    found({ body, prop, name, find, locked }) {
        if (locked) return; // the lock was tried instead (the browser only sends a search for a chest it thinks open)
        if (!find) return this.log('Someone got there first.');
        const searchable = prop !== undefined ? SEARCHABLE[this.plan.decor.props[prop]?.piece]?.name ?? 'pile' : name;
        this.takeSearchFind(searchable, body !== undefined, find);
    },

    fallen({ id }) {
        if (id === this.netId) return; // our own death is shown when the wound arrives
        const other = this.others.get(id);
        if (!other) return;
        other.dead = true;
        other.warrior.die();
        if (this.watching === other) this.watchNext(1);
        if (this.dead) this.showSpectatorBanner();
    },

    // The System AI's commentary on the floor's events (server/announcer.js).
    announce({ text }) {
        this.log(String(text), 'announce');
    },

    // An achievement or prize the server decided (first blood, first down, betrayal...).
    award({ id }) {
        if (ACHIEVEMENTS[id]) this.achieve(id);
    },

    prize({ box, why }) {
        if (!BOX_TYPES[box?.type]) return;
        if (box.type === 'boss') return this.takeBossPrize(Math.max(0, Math.min(5, Math.trunc(box.tier) || 0)));
        (this.hero.boxes ??= []).push({ type: box.type, tier: Math.max(0, Math.min(5, Math.trunc(box.tier) || 0)) });
        this.audio.play('achievement');
        this.log(`Prize for ${why}: a ${boxName(box)}. Open it in a safe room (O).`, 'gold');
        this.updateHud();
    },

    timer({ left }) {
        const when = left >= 60 ? `${left / 60} minute${left > 60 ? 's' : ''}` : `${left} seconds`;
        this.log(`The floor collapses in ${when}. Find the stairs down!`, 'bad');
        this.audio.play(left <= 30 ? 'trollRoar' : 'windup');
        this.updateHud();
    },

    // The floor is gone: whoever was still on it goes with it, and the fallen may roll again.
    collapsed() {
        if (this.won) return; // we are out already
        this.floorCollapsed = true;
        if (!this.dead) {
            this.log('The ceiling comes down. The floor collapses with you on it.', 'bad');
            this.heroDies();
        }
        this.showSpectatorBanner();
        this.updateHud();
    },
};

const capitalise = (text) => text.charAt(0).toUpperCase() + text.slice(1);
