// The HUD: health, stats, the message log, banners and toasts.
// These are FloorMap methods (app.js adds them to the class), so `this` is the game.
import { POTIONS } from './potions.js';
import { SKILLS, FATIGUE, weaponOf, dodgeScore, formatMoney, skillLevel } from './character.js';
import { isPoisoned } from './hero-state.js';

/** How many messages the on-screen log shows, how long each stays, and how many are remembered. */
export const LOG_LINES = 2;
export const LOG_SECONDS = 5;
export const LOG_HISTORY = 50;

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

    // The on-screen log shows only the newest LOG_LINES messages, and each fades away after
    // LOG_SECONDS so it never covers the dungeon for long. this.messages keeps a longer history.
    log(text, kind = '') {
        if (!this.messages.length) this.dom.log.replaceChildren(); // a fresh history (a new or loaded game)
        this.messages.push({ text, kind });
        if (this.messages.length > LOG_HISTORY) this.messages.shift();
        const line = document.createElement('div');
        line.textContent = text;
        line.className = kind ? `${kind} log-line` : 'log-line';
        line.style.animationDuration = `${LOG_SECONDS}s`;
        this.dom.log.append(line);
        while (this.dom.log.children.length > LOG_LINES) this.dom.log.firstElementChild.remove();
        setTimeout(() => line.remove(), LOG_SECONDS * 1000);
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
        const explored = [...this.revealed].filter((r) => r.startsWith('room:')).length - (this.plan.unvisited?.length ?? 0);
        const fraction = hero.health / hero.maxHealth;
        this.dom.hpFill.style.width = `${fraction * 100}%`;
        this.dom.hpFill.style.background = `hsl(${120 * fraction}, 70%, 42%)`;
        const stars = (hero.bossStars ?? []).reduce((sum, n) => sum + n, 0);
        this.dom.hpText.textContent = `${hero.name}${stars ? ` ★${stars}` : ''} · Health ${hero.health} / ${hero.maxHealth}`;
        const timer = this.net ? this.collapseText() : '';
        this.dom.stats.textContent = `Depth ${this.depth} · Rooms ${explored}/${total} · Kills ${this.levelKills}/${this.monsters.filter((m) => !m.type.prop).length} · ${formatMoney(hero.money)}${timer}${this.climbText()}`;
        const ready = Object.values(hero.skills).some((s) => s.ready) ? ' · Ready to train!' : '';
        const weapon = weaponOf(hero);
        const trained = Object.entries(hero.skills)
            .filter(([key, state]) => state.level > 0 && (key === weapon.skill || ['dodging', 'magecraft', 'fireControl', 'airControl', 'prayer', 'divineHealing'].includes(key)))
            .map(([key, state]) => `${SKILLS[key].short} ${state.level}`);
        const enchant = hero.enchant ? ` · Weapon +${hero.enchant}` : '';
        const stone = this.buffed('stoneskin') ? ' (stoneskin)' : '';
        this.dom.gear.textContent = `${[...trained, `Dodge ${dodgeScore(hero)}`, `Armor ${this.heroArmor()}${stone}`].join(' · ')}${enchant}${ready}`;
        const supplies = [`Draughts ${hero.potions} (Q)`]; // the rest of the pack is on the hot list and the inventory (I)
        if (isPoisoned(this.me, this.time)) supplies.push('POISONED');
        if (this.wetLabel?.()) supplies.push('WET');
        for (const name of ['stoneskin', 'freeAction', 'fireWard', 'antidote']) {
            if (this.buffed(name)) supplies.push(`${POTIONS[name].name}: ${Math.ceil(this.buffs[name] - this.time)} s`);
        }
        if (hero.caltrops || skillLevel(hero, 'caltrops')) supplies.push(`Caltrops ${hero.caltrops} (F)`);
        if (skillLevel(hero, 'trapLaying')) supplies.push(`Rope for ${hero.snares} traps (T)`);
        if (skillLevel(hero, 'prayer')) supplies.push(this.time < (this.prayReadyAt ?? 0) ? 'Prayer resting' : 'Pray (P)');
        if (skillLevel(hero, 'magecraft')) supplies.push('Bolt (Z)');
        if (skillLevel(hero, 'fireControl')) supplies.push('Flame (X)');
        if (skillLevel(hero, 'airControl')) supplies.push('Shock (V)');
        if (skillLevel(hero, 'divineHealing')) supplies.push('Heal (H)');
        if (hero.boxes.length) {
            supplies.push(this.isSafe(this.cell.i, this.cell.j) ? `Open ${hero.boxes.length} loot box${hero.boxes.length > 1 ? 'es' : ''} (O)` : `Loot boxes ${hero.boxes.length} (open in a safe room)`);
        }
        // Fatigue also gets its own bar, which is all a phone shows besides health.
        const casts = this.hasSpells(hero);
        this.dom.fatigue.hidden = !casts;
        if (casts) {
            const tired = hero.fatigue >= FATIGUE.exhausted ? ' — exhausted!' : '';
            const label = `Fatigue ${Math.round(hero.fatigue)}/${FATIGUE.exhausted}${tired}`;
            supplies.push(label);
            this.dom.fatigueFill.style.width = `${Math.min(1, hero.fatigue / FATIGUE.exhausted) * 100}%`;
            this.dom.fatigueText.textContent = label;
        }
        this.dom.potions.textContent = supplies.join(' · ');
        this.renderHotbar();
        this.updateAchievementFolder();
        if (this.inventoryOpen) this.renderInventory(); // using something from the page changes it
        this.updateHint(true);
        this.inventoryAchievements();
    },

    updateSoundLabel() {
        this.dom.sound.textContent = this.audio.isMuted() ? 'Sound off (M)' : 'Sound on (M)';
    },
};
