// Saving and loading: the game's snapshot, and the save menu.
// These are FloorMap methods (app.js adds them to the class), so `this` is the game.
import { lightRadius } from './character.js';
import { SLOTS, readSave, writeSave, describeSave } from './save.js';
import { SQUARE_SIZE } from './shared.js';
import { newSeed } from './random.js';
import { reviveHeroState } from './hero-state.js';

export const saveMethods = {
    // ---- Saving and loading ----

    snapshot() {
        const removedDoors = [...this.doorPanels].filter(([, leaves]) => leaves[0].removed).map(([key]) => key);
        return {
            depth: this.depth,
            seed: this.runSeed,
            hero: structuredClone(this.hero),
            totalKills: this.totalKills,
            level: {
                dungeon: { ...this.dungeon, doorEdges: [...this.dungeon.doorEdges], blocked: undefined, locked: undefined }, // blocked comes from plan.decor, locked from plan.locks
                plan: this.plan,
                cell: this.cell,
                levelKills: this.levelKills,
                revealed: [...this.revealed],
                openDoors: removedDoors,
                monsters: this.monsters.filter((m) => !m.dead).map(({ id, type, i, j, hp, awake, called, hidden, watching, shut, down, aloft, spun, book, round, angered, burst, bulk, crumbs, laden, mold, twist, guest, post }) => ({ id, type: type.key, i, j, hp, awake, called, hidden, watching, shut, down, aloft, spun, book, round, angered, burst, bulk, crumbs, laden, mold, twist, guest, post })),
                items: this.items.filter((it) => !it.collected).map(({ kind, amount, i, j, potionType }) => ({ kind, amount, i, j, potionType })),
                traps: this.traps.map(({ i, j }) => ({ i, j })),
                remains: this.remains.map(({ i, j, name, find }) => ({ i, j, name, find })),
            },
        };
    },

    restore(data) {
        this.hero = this.normalizeHero(structuredClone(data.hero));
        this.setHeroModel();
        this.totalKills = data.totalKills;
        reviveHeroState(this.me);
        this.creating = false;
        this.dom.creation.hidden = true;
        this.dom.banner.hidden = true;
        this.warrior.revive();
        this.warrior.setTorchRadius(lightRadius(this.hero) * SQUARE_SIZE);
        this.runSeed = data.seed ?? newSeed(); // saves from before seeds get one for the floors still to come
        this.startLevel(data.depth, data.level);
        this.lastFrame = performance.now();
    },

    toggleMenu(open) {
        this.menuOpen = open;
        this.heldKeys = [];
        if (open) {
            this.dom.menuStatus.textContent = this.creating ? 'Load a saved adventurer, or close this to roll a new one.' : '';
            this.renderMenu();
        } else {
            this.lastFrame = performance.now();
        }
        this.dom.menu.hidden = !open;
    },

    renderMenu() {
        const canSave = !this.creating && !this.dead && !this.transitioning;
        this.dom.menuSlots.replaceChildren(
            ...SLOTS.map((slot) => {
                const data = readSave(slot.id);
                const row = document.createElement('div');
                row.className = 'menu-slot';
                const label = document.createElement('div');
                label.className = 'menu-slot-label';
                const name = document.createElement('strong');
                name.textContent = slot.name;
                const info = document.createElement('span');
                info.textContent = slot.manual ? describeSave(data) : `${describeSave(data)} (saved on every descent)`;
                label.append(name, info);
                row.append(label);
                if (slot.manual) {
                    const save = document.createElement('button');
                    save.textContent = 'Save';
                    save.dataset.slot = slot.id;
                    save.dataset.op = 'save';
                    save.disabled = !canSave;
                    row.append(save);
                }
                const load = document.createElement('button');
                load.textContent = 'Load';
                load.dataset.slot = slot.id;
                load.dataset.op = 'load';
                load.disabled = !data;
                row.append(load);
                return row;
            })
        );
    },

    saveGame(slotId) {
        const ok = writeSave(slotId, this.snapshot());
        this.audio.play(ok ? 'coin' : 'denied');
        this.dom.menuStatus.textContent = ok ? 'Game saved.' : "Couldn't save: this browser's storage is unavailable or full.";
        this.renderMenu();
    },

    loadGame(slotId) {
        const data = readSave(slotId);
        if (!data) return;
        this.restore(data);
        this.toggleMenu(false);
        this.messages = [];
        this.log(`Game loaded: ${this.hero.name} at depth ${this.depth}.`, 'good');
        this.audio.play('descend');
    },

    newGame() {
        this.toggleMenu(false);
        if (!this.creating) location.reload(); // a fresh dungeon and a fresh character
    },
};
