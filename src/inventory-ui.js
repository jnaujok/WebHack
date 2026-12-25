// Searching furniture and the slain, the inventory screen and the hot list (the rules are in
// inventory.js).
// These are FloorMap methods (app.js adds them to the class), so `this` is the game.
import * as THREE from 'three';
import { canMove } from './dungeon.js';
import { canReach } from './combat.js';
import { contextHint } from './hints.js';
import { itemBonus } from './loot.js';
import { FATIGUE, formatMoney } from './character.js';
import { createDecorProp } from './props.js';
import {
    CATEGORIES, GOODS, HOTBAR_KEYS, NOTHING_LINES, hotbarSlotForKey, listInventory, countOf, describe,
    assignHotbar, clearHotbar, hotbarKeyOf, takeOne, rollSearch, isEmptyFind, takeFind,
} from './inventory.js';
import { PIECES } from './decor.js';
import { stashedKey } from './locks.js';
import { compass, iconImage } from './shared.js';

export const inventoryMethods = {
    // ---- Searching: furniture and the bodies of the slain ----

    // `id` names a body in the shared dungeon, where the server keeps what it holds (find is null).
    addRemains(i, j, name, find, id = null) {
        const { group } = createDecorProp(PIECES.bones);
        group.position.copy(this.cellToWorld(i, j)).add(new THREE.Vector3((Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.5));
        group.rotation.y = Math.random() * Math.PI * 2;
        group.visible = false;
        this.levelGroup.add(group);
        this.remains.push({ id, i, j, name, find, model: group });
    },

    // Whether a thing on square (i, j) is within arm's reach: on the hero's square, or on a
    // neighbouring one with no wall between (furniture that fills its square still counts).
    withinReach(i, j) {
        const { cell } = this;
        if (cell.i === i && cell.j === j) return true;
        const di = i - cell.i;
        const dj = j - cell.j;
        return Math.abs(di) + Math.abs(dj) === 1 && canMove({ ...this.dungeon, blocked: null }, cell.i, cell.j, di, dj);
    },

    // What E would search right now: the thing faced first, then bodies, then anything in reach.
    searchTarget() {
        if (this.dead || this.creating || !this.dungeon) return null;
        const candidates = [...this.remains.map((r) => ({ ...r, body: r })), ...this.searchables].filter((t) => this.withinReach(t.i, t.j));
        if (!candidates.length) return null;
        const [fi, fj] = this.facingDir;
        const score = (t) => (t.i === this.cell.i + fi && t.j === this.cell.j + fj ? 0 : t.body ? 1 : t.i === this.cell.i && t.j === this.cell.j ? 2 : 3);
        return candidates.sort((a, b) => score(a) - score(b))[0];
    },

    search() {
        // A locked door faced, or a locked chest, gets its lock tried instead (lock-play.js).
        const locked = this.lockTarget();
        if (locked) return this.tryUnlock(locked);
        const target = this.searchTarget();
        if (!target) return;
        if (this.net) {
            // The shared dungeon: whoever's search reaches the server first gets it ('found').
            this.net.sendNow(target.body ? { t: 'search', body: target.body.id } : { t: 'search', prop: target.index });
            this.removeSearched(target.body ? { body: target.body.id } : { prop: target.index });
            if (target.i !== this.cell.i || target.j !== this.cell.j) this.face(target.i - this.cell.i, target.j - this.cell.j);
            return;
        }
        let find;
        if (target.body) {
            find = target.body.find;
            this.remains = this.remains.filter((r) => r !== target.body);
            this.levelGroup.remove(target.body.model);
        } else {
            const wasLocked = !!this.plan.locks?.chests.some((c) => c.prop === target.index);
            find = rollSearch(target.piece, this.depth, Math.random, { wasLocked, stash: stashedKey(this.plan, target.index) });
            this.plan.looted.push(target.index);
            this.searchables = this.searchables.filter((s) => s.index !== target.index);
        }
        if (target.i !== this.cell.i || target.j !== this.cell.j) this.face(target.i - this.cell.i, target.j - this.cell.j);
        this.takeSearchFind(target.name, !!target.body, find);
    },

    // A body or a piece of furniture is gone from the list of things to search (shared dungeon).
    removeSearched({ body, prop }) {
        if (body !== undefined) {
            const remains = this.remains.find((r) => r.id === body);
            if (remains) this.levelGroup.remove(remains.model);
            this.remains = this.remains.filter((r) => r !== remains);
        }
        if (prop !== undefined) {
            if (!this.plan.looted.includes(prop)) this.plan.looted.push(prop);
            this.searchables = this.searchables.filter((s) => s.index !== prop);
        }
    },

    // What a search turned up goes in the pack, with a line in the log.
    takeSearchFind(name, isBody, find) {
        const { hero } = this;
        hero.lootStats.searched++;
        const what = isBody ? `the ${name}'s body` : `the ${name}`;
        if (isEmptyFind(find)) {
            this.audio.play('step');
            const line = NOTHING_LINES[Math.floor(Math.random() * NOTHING_LINES.length)].replaceAll('{name}', isBody ? `${name}'s body` : name);
            this.log(`You search ${what}. ${line}`);
        } else {
            find = { ...find, money: Math.round(find.money * (1 + itemBonus(hero, 'goldPercent') / 100)) };
            const gained = takeFind(hero, find);
            const parts = gained.map(({ id, count }) => {
                const key = hotbarKeyOf(hero, id);
                const label = id === 'tool:rope' ? `rope for ${count} trap${count > 1 ? 's' : ''}` : `${count > 1 ? `${count} × ` : ''}${describe(id).name}`;
                return key ? `${label} (key ${key})` : label;
            });
            if (find.money) parts.push(formatMoney(find.money));
            this.audio.play(find.money ? 'coin' : 'potion');
            this.log(`You search ${what} and find ${parts.join(', ')}.`, find.money ? 'gold' : 'good');
        }
        if (hero.lootStats.searched >= 25) this.achieve('rummager');
        if (hero.lootStats.searched >= 100) this.achieve('dumpsterDiver');
        this.updateHud();
    },

    // A line over the hot list saying what E does here (searching only; the rest is in the help).
    // The hint over the hot list (hints.js): what the keys would do right here.
    updateHint(force = false) {
        const hint = this.dead || this.won || this.creating || !this.dungeon ? null : contextHint(this.hintSituation());
        const text = hint?.text ?? '';
        if (!force && text === this.hintText) return;
        this.hintText = text;
        this.dom.hint.textContent = text;
        this.dom.hint.hidden = !text;
        this.dom.hint.classList.toggle('urgent', !!hint?.urgent);
    },

    hintSituation() {
        const { cell, plan, time } = this;
        const threat = time >= (this.me.parryReadyAt ?? 0)
            ? this.monsters.find((m) => !m.dead && m.intent?.what === 'attack' && time < m.intent.until && canReach(this.dungeon, cell, m))
            : null;
        const fixture = this.coffinInReach();
        return {
            threat: threat?.type.name,
            stairs: cell.i === plan.stairs.i && cell.j === plan.stairs.j,
            sealed: this.stairsSealed(),
            merchant: plan.market?.merchants.find((m) => canReach(this.dungeon, cell, m))?.kind,
            guild: this.atGuild(),
            coffin: !!fixture && !['lever', 'lit', 'shelf', 'turnsBelts', 'forge', 'vent', 'food', 'root', 'cage'].some((kind) => fixture.type[kind]),
            lever: !!fixture?.type.lever,
            candle: !!fixture?.type.lit,
            shelf: !!fixture?.type.shelf,
            belts: !!fixture?.type.turnsBelts,
            forge: !!fixture?.type.forge,
            vent: !!fixture?.type.vent,
            crumbs: !!fixture?.type.food,
            root: !!fixture?.type.root,
            cage: !!fixture?.type.cage,
            meat: !!this.me.meat,
            rule: this.ruleNow(),
            offSwitch: !!this.switchInReach(),
            wayUp: this.onWayUp(),
            wayOut: this.depth === 1,
            carrying: this.carrying(),
            still: this.monsters.some((m) => !m.dead && m.intent?.what === 'glare' && time < m.intent.until) && this.inArena(cell.i, cell.j),
            search: this.searchTarget(),
            lock: this.lockSituation(),
            boxes: this.hero.boxes.length,
            safe: this.isSafe(cell.i, cell.j),
        };
    },

    // ---- The inventory and the hot list ----

    // A number key: use whatever is in that hot list slot.
    useHotbar(slot) {
        const id = this.hero.hotbar[slot];
        if (!id) return this.log(`Hot list slot ${HOTBAR_KEYS[slot]} is empty. Fill it from your inventory (I).`);
        this.useItem(id);
    },

    useItem(id) {
        const { hero } = this;
        if (this.dead || this.transitioning) return;
        const [kind, key] = id.split(':');
        const good = kind === 'bag' ? GOODS[key] : null;
        if (this.time < this.stunnedUntil && !good?.anyTime) return this.log("You can't get at your pack while you're reeling.");
        const { name } = describe(id);
        if (countOf(hero, id) <= 0) {
            this.audio.play('denied');
            return this.log(`You have no ${name.toLowerCase()} left.`);
        }
        if (kind === 'potion') return key === 'healing' ? this.drinkPotion() : this.drinkFlask(key);
        if (id === 'tool:caltrops') return this.throwCaltrop();
        if (id === 'tool:rope') return this.setTrap();
        if (id === 'boxes') {
            if (this.inventoryOpen) this.toggleInventory(false);
            return this.openBoxes();
        }
        if (good?.use) this.useGood(key, good);
    },

    useGood(key, good) {
        const { hero } = this;
        const { use } = good;
        let message;
        if (use.unlock) {
            // A key is used on the lock in front of the hero (it is spent only if it opens it).
            if (this.inventoryOpen) this.toggleInventory(false);
            const target = this.lockTarget();
            if (!target) return this.log('There is no lock here to try it on. You jiggle it in the air, meaningfully.');
            return this.tryUnlock(target);
        }
        if (use.heal) {
            if (hero.health >= hero.maxHealth) return this.log(`You're not hurt, and the ${good.name.toLowerCase()} is not getting any fresher. Save it.`);
            const healed = Math.min(use.heal, hero.maxHealth - hero.health);
            hero.health += healed;
            this.pulse(this.dom.healFlash);
            message = `You eat the ${good.name.toLowerCase()} and recover ${healed} health.`;
        } else if (use.rest) {
            if (hero.fatigue <= FATIGUE.rested) return this.log('You are already rested. Pills on top of that would just be a hobby.');
            hero.fatigue = Math.max(FATIGUE.rested, hero.fatigue - use.rest);
            message = 'You dry-swallow a pep pill. Your eyes open wider than eyes should. Fatigue falls.';
        } else if (use.clearStun) {
            if (this.time >= this.stunnedUntil) return this.log("You're not stunned. Sniffing them for fun would be a waste.");
            this.stunnedUntil = this.time;
            message = 'One sniff and every hair you own stands up. You can move again!';
        } else if (use.clue === 'stairs') {
            const { stairs } = this.plan;
            const di = stairs.i - this.cell.i;
            const dj = stairs.j - this.cell.j;
            const far = Math.round(Math.hypot(di, dj));
            message = far === 0 ? 'The directions say: "You are standing on them, genius." The parchment crumbles.' : `The directions point ${compass(di, dj)}, about ${far} square${far > 1 ? 's' : ''} away, to the stairs down. The parchment crumbles.`;
        } else if (use.clue === 'monsters') {
            const alive = this.monsters.filter((m) => !m.dead);
            if (!alive.length) message = 'The notes conclude: "everything is dead. well done, I suppose." The book falls apart.';
            else {
                const near = alive.reduce((best, m) => (Math.hypot(m.i - this.cell.i, m.j - this.cell.j) < Math.hypot(best.i - this.cell.i, best.j - this.cell.j) ? m : best));
                const far = Math.round(Math.hypot(near.i - this.cell.i, near.j - this.cell.j));
                message = `By the scout's tally, ${alive.length} thing${alive.length > 1 ? 's' : ''} still live${alive.length > 1 ? '' : 's'} on this floor. The nearest: a ${near.type.name}, ${far} square${far === 1 ? '' : 's'} ${compass(near.i - this.cell.i, near.j - this.cell.j)}. The notes dissolve.`;
            }
        }
        takeOne(hero, `bag:${key}`);
        this.audio.play(use.heal ? 'heal' : use.clue ? 'door' : 'drink');
        this.log(message, 'good');
        this.updateHud();
        if (this.inventoryOpen) this.renderInventory();
    },

    toggleInventory(open) {
        this.inventoryOpen = open;
        this.heldKeys = [];
        this.dom.inventory.hidden = !open; // shown first: a hidden list can't be scrolled to the selected item
        if (open) this.renderInventory();
        else this.lastFrame = performance.now();
        this.dom.hotbar.classList.toggle('assigning', open);
    },

    // Keys while the inventory is open: tabs with the left/right arrows, items with up/down,
    // Enter uses, a number key puts the selected item in that hot list slot, Delete takes it out.
    inventoryKey(e) {
        e.preventDefault();
        if (e.code === 'Escape' || e.code === 'KeyI' || e.code === 'Tab') return this.toggleInventory(false);
        const tabs = CATEGORIES.map((c) => c.key);
        const rows = listInventory(this.hero).filter((r) => r.category === this.inventoryTab);
        const at = rows.findIndex((r) => r.id === this.inventorySelected);
        if (e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'KeyA' || e.code === 'KeyD') {
            const step = e.code === 'ArrowLeft' || e.code === 'KeyA' ? -1 : 1;
            this.inventoryTab = tabs[(tabs.indexOf(this.inventoryTab) + step + tabs.length) % tabs.length];
            this.inventorySelected = null;
        } else if ((e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'KeyW' || e.code === 'KeyS') && rows.length) {
            const step = e.code === 'ArrowUp' || e.code === 'KeyW' ? -1 : 1;
            this.inventorySelected = rows[at < 0 ? 0 : (at + step + rows.length) % rows.length].id;
        } else if (e.code === 'Enter' && this.inventorySelected) {
            return this.useItem(this.inventorySelected);
        } else if (hotbarSlotForKey(e.code) !== null) {
            this.assignSelected(hotbarSlotForKey(e.code));
        } else if ((e.code === 'Delete' || e.code === 'Backspace') && this.inventorySelected) {
            const slot = this.hero.hotbar.indexOf(this.inventorySelected);
            if (slot >= 0) clearHotbar(this.hero, slot);
        } else return;
        this.renderInventory();
        this.renderHotbar();
    },

    assignSelected(slot) {
        const id = this.inventorySelected;
        if (!id) return this.log('Pick something in your inventory first, then a hot list slot.');
        if (!assignHotbar(this.hero, slot, id)) {
            this.audio.play('denied');
            return this.log(`The ${describe(id).name.toLowerCase()} can't go on the hot list: there's nothing to use it for.`);
        }
        this.audio.play('step');
        this.renderInventory();
        this.renderHotbar();
    },

    renderInventory() {
        const { hero } = this;
        const el = (tag, className, text) => {
            const node = document.createElement(tag);
            if (className) node.className = className;
            if (text !== undefined) node.textContent = text;
            return node;
        };
        const all = listInventory(hero);
        this.dom.inventoryTabs.replaceChildren(
            ...CATEGORIES.map((c) => {
                const count = all.filter((r) => r.category === c.key).reduce((sum, r) => sum + r.count, 0);
                const tab = el('button', `inv-tab${c.key === this.inventoryTab ? ' active' : ''}`);
                tab.dataset.tab = c.key;
                tab.setAttribute('role', 'tab');
                tab.setAttribute('aria-selected', String(c.key === this.inventoryTab));
                tab.append(el('span', '', c.name), el('span', 'inv-tab-count', count ? String(count) : ''));
                return tab;
            })
        );
        const category = CATEGORIES.find((c) => c.key === this.inventoryTab);
        const rows = all.filter((r) => r.category === category.key);
        if (!rows.some((r) => r.id === this.inventorySelected)) this.inventorySelected = rows[0]?.id ?? null;
        const list = el('div', 'inv-list');
        list.setAttribute('role', 'listbox');
        if (!rows.length) list.append(el('p', 'muted inv-empty', category.empty));
        for (const row of rows) {
            const item = el('button', `inv-item${row.id === this.inventorySelected ? ' selected' : ''}`);
            item.dataset.id = row.id;
            item.setAttribute('role', 'option');
            item.append(iconImage(row.icon, 'inv-icon'), el('span', 'inv-name', row.name), el('span', 'inv-count', row.id === 'tool:rope' ? `${row.count} trap${row.count > 1 ? 's' : ''}` : `× ${row.count}`));
            if (row.slot >= 0) item.append(el('span', 'inv-key', HOTBAR_KEYS[row.slot]));
            list.append(item);
        }
        const detail = el('div', 'inv-detail');
        const selected = rows.find((r) => r.id === this.inventorySelected);
        if (selected) {
            detail.append(iconImage(selected.icon, 'inv-detail-icon'), el('h3', '', selected.name), el('p', '', selected.text));
            if (selected.id.startsWith('bag:') && GOODS[selected.id.slice(4)].category === 'garbage') {
                detail.append(el('p', 'muted', `A merchant would give you ${GOODS[selected.id.slice(4)].value ? formatMoney(GOODS[selected.id.slice(4)].value) : 'a pitying look'} for it. Any stall buys garbage.`));
            }
            const actions = el('div', 'inv-actions');
            if (selected.usable) {
                const use = el('button', 'primary', 'Use (Enter)');
                use.dataset.action = 'use';
                actions.append(use);
                if (selected.slot >= 0) {
                    const clear = el('button', '', `Take off hot list (Del)`);
                    clear.dataset.action = 'unslot';
                    actions.append(clear);
                }
                detail.append(actions, el('p', 'inv-hint', selected.slot >= 0 ? `On the hot list as key ${HOTBAR_KEYS[selected.slot]}. Press another number, or click a slot below, to move it.` : 'Press a number key 1–0, or click a hot list slot below, to put it on the hot list.'));
            } else {
                detail.append(el('p', 'inv-hint', selected.category === 'equipment' ? 'Worn, and working, all the time. Nothing to press.' : 'Nothing to use it for. That is rather the point of garbage.'));
            }
        } else {
            detail.append(el('p', 'muted', 'Select something to see what it does.'));
        }
        // The list is rebuilt on every change: keep its place, and keep the selected item and tab in view.
        const scrolled = this.dom.inventoryBody.querySelector('.inv-list')?.scrollTop ?? 0;
        this.dom.inventoryBody.replaceChildren(list, detail);
        list.scrollTop = scrolled;
        list.querySelector('.selected')?.scrollIntoView({ block: 'nearest' });
        this.dom.inventoryTabs.querySelector('.active').scrollIntoView({ block: 'nearest', inline: 'nearest' });
    },

    // The hot list along the bottom of the screen: keys 1-9 and 0.
    renderHotbar() {
        const { hero } = this;
        if (!this.hotbarSlots) {
            this.hotbarSlots = HOTBAR_KEYS.map((key, slot) => {
                const button = document.createElement('button');
                button.className = 'hot-slot';
                button.dataset.slot = slot;
                const label = document.createElement('span');
                label.className = 'hot-key';
                label.textContent = key;
                const img = document.createElement('img');
                img.alt = '';
                img.draggable = false;
                const count = document.createElement('span');
                count.className = 'hot-count';
                button.append(img, label, count);
                this.dom.hotbar.append(button);
                return { button, img, count };
            });
        }
        HOTBAR_KEYS.forEach((key, slot) => {
            const id = hero.hotbar[slot];
            const { button, img, count } = this.hotbarSlots[slot];
            const info = id ? describe(id) : null;
            const n = id ? countOf(hero, id) : 0;
            if (info?.icon) {
                if (img.getAttribute('src') !== info.icon) img.src = info.icon;
                img.hidden = false;
            } else img.hidden = true;
            count.textContent = id ? String(n) : '';
            button.classList.toggle('empty', !id);
            button.classList.toggle('none-left', !!id && n === 0);
            button.title = id ? `${key}: ${info.name} (${n})` : `${key}: empty — assign from the inventory (I)`;
        });
    },
};
