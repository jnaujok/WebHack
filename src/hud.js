// The HUD: health, stats, the message log, banners and toasts.
// These are FloorMap methods (app.js adds them to the class), so `this` is the game.
import { POTIONS } from './potions.js';
import { SKILLS, FATIGUE, weaponOf, dodgeScore, formatMoney, skillLevel } from './character.js';

export const hudMethods = {
    showToast(title, text) {
        const toast = document.getElementById('toast');
        toast.querySelector('strong').textContent = title;
        toast.querySelector('span').textContent = text;
        this.pulse(toast);
    },

    // ---- HUD ----

    pulse(element) {
        element.classList.remove('active');
        void element.offsetWidth; // restart the CSS animation
        element.classList.add('active');
    },

    log(text, kind = '') {
        this.messages.push({ text, kind });
        if (this.messages.length > 5) this.messages.shift();
        this.dom.log.replaceChildren(
            ...this.messages.map(({ text, kind }) => {
                const line = document.createElement('div');
                line.textContent = text;
                if (kind) line.className = kind;
                return line;
            })
        );
    },

    showBanner(title, subtitle) {
        this.dom.banner.querySelector('h1').textContent = title;
        this.dom.banner.querySelector('p').textContent = subtitle;
        this.dom.banner.hidden = false;
    },

    updateHud() {
        if (!this.plan || !this.hero) return;
        const { hero } = this;
        const total = this.dungeon.rooms.length;
        const explored = [...this.revealed].filter((r) => r.startsWith('room:')).length;
        const fraction = hero.health / hero.maxHealth;
        this.dom.hpFill.style.width = `${fraction * 100}%`;
        this.dom.hpFill.style.background = `hsl(${120 * fraction}, 70%, 42%)`;
        this.dom.hpText.textContent = `${hero.name} · Health ${hero.health} / ${hero.maxHealth}`;
        this.dom.stats.textContent = `Depth ${this.depth} · Rooms ${explored}/${total} · Kills ${this.levelKills}/${this.monsters.length} · ${formatMoney(hero.money)}`;
        const ready = Object.values(hero.skills).some((s) => s.ready) ? ' · Ready to train!' : '';
        const weapon = weaponOf(hero);
        const trained = Object.entries(hero.skills)
            .filter(([key, state]) => state.level > 0 && (key === weapon.skill || ['dodging', 'magecraft', 'fireControl', 'prayer', 'divineHealing'].includes(key)))
            .map(([key, state]) => `${SKILLS[key].short} ${state.level}`);
        const enchant = hero.enchant ? ` · Weapon +${hero.enchant}` : '';
        const stone = this.buffed('stoneskin') ? ' (stoneskin)' : '';
        this.dom.gear.textContent = `${[...trained, `Dodge ${dodgeScore(hero)}`, `Armor ${this.heroArmor()}${stone}`].join(' · ')}${enchant}${ready}`;
        const supplies = [`Draughts ${hero.potions} (Q)`]; // the rest of the pack is on the hot list and the inventory (I)
        if (this.time < (this.poisonUntil ?? 0)) supplies.push('POISONED');
        for (const name of ['stoneskin', 'freeAction', 'fireWard', 'antidote']) {
            if (this.buffed(name)) supplies.push(`${POTIONS[name].name}: ${Math.ceil(this.buffs[name] - this.time)} s`);
        }
        if (hero.caltrops || skillLevel(hero, 'caltrops')) supplies.push(`Caltrops ${hero.caltrops} (F)`);
        if (skillLevel(hero, 'trapLaying')) supplies.push(`Rope for ${hero.snares} traps (T)`);
        if (skillLevel(hero, 'prayer')) supplies.push(this.time < (this.prayReadyAt ?? 0) ? 'Prayer resting' : 'Pray (P)');
        if (skillLevel(hero, 'magecraft')) supplies.push('Bolt (Z)');
        if (skillLevel(hero, 'fireControl')) supplies.push('Flame (X)');
        if (skillLevel(hero, 'divineHealing')) supplies.push('Heal (H)');
        if (hero.boxes.length) {
            supplies.push(this.isSafe(this.cell.i, this.cell.j) ? `Open ${hero.boxes.length} loot box${hero.boxes.length > 1 ? 'es' : ''} (O)` : `Loot boxes ${hero.boxes.length} (open in a safe room)`);
        }
        if (this.hasSpells(hero)) {
            const tired = hero.fatigue >= FATIGUE.exhausted ? ' — exhausted!' : '';
            supplies.push(`Fatigue ${Math.round(hero.fatigue)}/${FATIGUE.exhausted}${tired}`);
        }
        this.dom.potions.textContent = supplies.join(' · ');
        this.renderHotbar();
        if (this.inventoryOpen) this.renderInventory(); // using something from the page changes it
        this.updateHint(true);
        this.inventoryAchievements();
    },

    updateSoundLabel() {
        this.dom.sound.textContent = this.audio.isMuted() ? 'Sound off (M)' : 'Sound on (M)';
    },
};
