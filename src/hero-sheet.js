// The hero and character creation: rolling a new crawler, its 3D model, and the DragonSpawn
// character sheet (creation and the C screen).
// These are FloorMap methods (app.js adds them to the class), so `this` is the game.
import { createWarrior } from './player.js';
import { ACHIEVEMENTS, achievementProgress } from './achievements.js';
import { ITEMS, TIER_COLORS, boxName } from './loot.js';
import { POTIONS, potionCount } from './potions.js';
import {
    ABILITIES, SKILLS, ARMORS, LIGHTS, CALLINGS, FATIGUE, weaponOf, weaponBonus, rollCharacter,
    lightRadius, skillSlots, brawnDamageBonus, staminaHealthBonus, agilityBonus, thoughtInitiativeBonus,
    dodgeScore, swingCooldown, missingPrerequisites, formatMoney, raiseBlocker, pointsLeft,
    categorySpent, categoryCap, skillState, skillLevel, slotsUsed, HERO_BODIES, defaultBody,
} from './character.js';
import { itemIcon, potionIcon, boxIcon } from './icons.js';
import { normalizeInventory, hotbarKeyOf } from './inventory.js';
import { cleanColours } from './tint.js';
import { RANKS } from './bosses.js';
import { SQUARE_SIZE, signed, iconImage } from './shared.js';
import { reviveHeroState } from './hero-state.js';

export const heroSheetMethods = {
    // ---- The hero: persists from level to level ----

    createHero() {
        this.hero = this.newHero();
        this.setHeroModel();
        this.totalKills = 0;
        reviveHeroState(this.me);
        this.facing = 0; // target heading in radians; 0 faces +z (towards the default camera)
        this.facingDir = [0, 1];
    },

    // A freshly rolled DragonSpawn character, plus the game's own state (current health, draughts).
    newHero(calling = 'warrior', body) {
        const hero = rollCharacter(Math.random, calling, body);
        hero.health = hero.maxHealth;
        hero.potions = 1; // caltrops and rope come with the class (setCalling)
        return this.normalizeHero(hero);
    },

    // (Re)builds the hero's 3D model for the current class, keeping its place in the world.
    setHeroModel() {
        const old = this.player;
        this.warrior = createWarrior({ torchRadius: lightRadius(this.hero) * SQUARE_SIZE, calling: this.hero.calling, weapon: this.hero.weapon, body: this.hero.body, colours: this.hero.colours });
        this.player = this.warrior.group;
        if (old) {
            this.player.position.copy(old.position);
            this.player.rotation.copy(old.rotation);
            this.scene.remove(old);
        }
        this.scene.add(this.player);
    },

    // Old saves predate classes and spells: they were all warriors.
    normalizeHero(hero) {
        hero.calling ??= 'warrior';
        hero.weapon ??= CALLINGS[hero.calling].weapon;
        hero.body ??= defaultBody(hero.calling); // saves from before heroes came in both bodies
        hero.colours = cleanColours(hero.colours); // skin, hair and clothing colours chosen at creation
        hero.fatigue ??= FATIGUE.rested;
        hero.casts ??= {};
        hero.achievements ??= {};
        // Saves from before the achievements folder could be read: only what was still waiting is new.
        hero.achievementsRead ??= Object.keys(hero.achievements).length - (hero.unseenAchievements?.length ?? 0);
        hero.boxes ??= [];
        hero.items ??= [];
        hero.enchant ??= 0;
        hero.stats ??= {};
        hero.flasks ??= {};
        hero.armorEnchant ??= 0;
        return normalizeInventory(hero); // the bag and the hot list
    },

    // ---- Character creation and the character sheet ----

    showCreation() {
        this.creating = true;
        this.renderCreation();
        this.dom.creation.hidden = false;
    },

    renderCreation(focus) {
        const { hero } = this;
        const el = (tag, className, text) => {
            const node = document.createElement(tag);
            if (className) node.className = className;
            if (text !== undefined) node.textContent = text;
            return node;
        };
        const intro = el(
            'p',
            'creation-intro',
            `Every score was rolled on 1d6 + 6. Spend your ${hero.additionalPoints} Additional Points (${hero.socialClass}) ` +
                'to raise them: physical scores, Knowledge, Wisdom, Beauty and Socialization cost 2 points per +1; ' +
                'Thought, Willpower, Leadership and Character cost 3. No more than half the points may go to any one ' +
                `category, and 20 is the human natural maximum. Health is 1d12 + 6 (${hero.healthRoll}) plus the stamina ` +
                'bonus, and never grows after this: survive with better armor and skill.'
        );

        const left = pointsLeft(hero);
        const cap = categoryCap(hero);
        const summary = el('div', 'points-summary');
        const remaining = el('span', `points-left${left === 0 ? ' done' : ''}`, `${left} of ${hero.additionalPoints} points left`);
        summary.append(remaining);
        for (const category of ['physical', 'mental', 'social']) {
            summary.append(el('span', 'points-category', `${category[0].toUpperCase()}${category.slice(1)} ${categorySpent(hero, category)}/${cap}`));
        }
        const tools = el('span', 'points-tools');
        const calling = CALLINGS[hero.calling];
        const build = el('button', '', `${calling.name} build`);
        build.dataset.action = 'build';
        build.dataset.focus = 'build';
        build.title = `Spend the points the way a ${calling.name.toLowerCase()} would (class skills first); adjust from there`;
        const clear = el('button', '', 'Clear');
        clear.dataset.action = 'clear';
        clear.dataset.focus = 'clear';
        tools.append(build, clear);
        summary.append(tools);
        if (this.unspentWarned && left > 0) {
            summary.append(el('span', 'points-warning', `You still have ${left} points to spend. Press Enter again to start anyway.`));
        }

        // Class: DragonSpawn has none, so this only picks the starting training and weapon.
        const classes = el('div', 'class-picker');
        classes.append(el('span', 'class-label', 'Class'));
        for (const [key, option] of Object.entries(CALLINGS)) {
            const button = el('button', `class-option${key === hero.calling ? ' chosen' : ''}`);
            button.dataset.action = 'calling';
            button.dataset.key = key;
            button.dataset.focus = `calling-${key}`;
            button.setAttribute('aria-pressed', String(key === hero.calling));
            button.append(el('strong', '', option.name), el('span', '', option.summary));
            classes.append(button);
        }
        classes.append(
            el('p', 'class-note', 'DragonSpawn has no classes: this only chooses what you start trained in. Anyone can learn the rest at the Training Guild later.')
        );
        const bodies = el('div', 'class-picker body-picker');
        bodies.append(el('span', 'class-label', 'Body'));
        for (const key of HERO_BODIES) {
            const button = el('button', `class-option${key === hero.body ? ' chosen' : ''}`);
            button.dataset.action = 'body';
            button.dataset.key = key;
            button.dataset.focus = `body-${key}`;
            button.setAttribute('aria-pressed', String(key === hero.body));
            button.append(el('strong', '', key === 'male' ? 'Male' : 'Female'));
            bodies.append(button);
        }
        // Colours: only generated heroes with a tint mask can be recoloured (tint.js).
        const regions = this.warrior?.colourRegions ?? {};
        const colours = el('div', 'class-picker colour-picker');
        colours.append(el('span', 'class-label', 'Colours'));
        const REGION_NAMES = { skin: 'Skin', hair: 'Hair', cloth: 'Clothes', cloth2: 'Trim' };
        for (const [key, own] of Object.entries(regions)) {
            const label = el('label', 'colour-option', REGION_NAMES[key]);
            const input = el('input');
            input.type = 'color';
            input.value = hero.colours[key] ?? own;
            input.dataset.colour = key;
            input.dataset.focus = `colour-${key}`;
            label.prepend(input);
            colours.append(label);
        }
        if (Object.keys(regions).length) {
            const reset = el('button', 'colour-reset', 'Original colours');
            reset.dataset.action = 'colours-reset';
            reset.dataset.focus = 'colours-reset';
            colours.append(reset);
        }
        const missingStart = calling.skills
            .filter((key) => skillLevel(hero, key) === 0)
            .map((key) => `${SKILLS[key].short} (needs ${missingPrerequisites(SKILLS[key], 1, hero.scores, hero).join(', ')})`);
        if (missingStart.length) classes.append(el('p', 'points-warning', `Not yet trained: ${missingStart.join('; ')}. Raise those scores, or roll again.`));

        this.dom.creationBody.replaceChildren(intro, classes, bodies, ...(Object.keys(regions).length ? [colours] : []), summary, this.characterSheet({ showBase: true, allocate: true }));
        // Keep keyboard focus on the button that was pressed (the panel is rebuilt on every change).
        if (focus) this.dom.creationBody.querySelector(`[data-focus="${focus}"]`)?.focus();
    },

    rerollHero() {
        const { colours } = this.hero;
        this.hero = this.newHero(this.hero.calling, this.hero.body);
        this.hero.colours = colours; // a re-roll keeps the look
        this.audio.play('coin');
        this.renderCreation();
        this.updateHud();
    },

    beginAdventure() {
        if (pointsLeft(this.hero) > 0 && !this.unspentWarned) {
            this.unspentWarned = true; // unspent points are lost, so ask once before starting
            this.audio.play('denied');
            this.renderCreation();
            return;
        }
        this.creating = false;
        this.dom.creation.hidden = true;
        this.lastFrame = performance.now();
        this.warrior.setTorchRadius(lightRadius(this.hero) * SQUARE_SIZE);
        this.log(`${this.hero.name} enters the dungeon. The floor's boss guards the stairs down.`);
        const tips = [];
        if (skillLevel(this.hero, 'magecraft')) tips.push('Z casts Mystic Bolt');
        if (skillLevel(this.hero, 'fireControl')) tips.push('X casts Flame Spurt');
        if (skillLevel(this.hero, 'airControl')) tips.push('V casts Shock (aim it at water)');
        if (skillLevel(this.hero, 'prayer')) tips.push('P turns the unholy');
        if (skillLevel(this.hero, 'divineHealing')) tips.push('H heals');
        if (tips.length) this.log(`${tips.join(', ')}. Spells and prayers tire you; rest to recover.`);
        this.log('Press C for your character sheet, M to mute.');
        this.log(`Dungeon seed: ${this.runSeed}. Add ?seed=${encodeURIComponent(this.runSeed)} to the address to play this dungeon again.`);
        this.achieve('welcome');
        if (this.net) this.enterSharedDungeon();
        this.updateHud();
    },

    toggleSheet(open) {
        this.sheetOpen = open;
        if (open) {
            this.heldKeys = [];
            this.dom.sheetBody.replaceChildren(this.characterSheet({ showBase: false }));
            this.askScores?.(); // the shared dungeon adds its leaderboard when the server answers
        } else {
            this.lastFrame = performance.now();
        }
        this.dom.sheet.hidden = !open;
    },

    // Builds the DragonSpawn character sheet as DOM (used by creation and the C screen).
    characterSheet({ showBase, allocate = false }) {
        const { hero } = this;
        const el = (tag, className, text) => {
            const node = document.createElement(tag);
            if (className) node.className = className;
            if (text !== undefined) node.textContent = text;
            return node;
        };
        const sheet = el('div', 'char-sheet');
        const header = el('div', 'sheet-header');
        header.append(
            el('h3', '', `${hero.name}, human ${CALLINGS[hero.calling].name.toLowerCase()}`),
            el('span', 'sheet-sub', `${hero.socialClass} · ${formatMoney(hero.money)}`)
        );
        sheet.append(header);

        const notes = {
            brawn: `damage ${signed(brawnDamageBonus(hero.scores.brawn))}`,
            stamina: `health ${signed(staminaHealthBonus(hero.scores.stamina))}`,
            agility: `dodge & initiative ${signed(agilityBonus(hero.scores.agility))}`,
            thought: `initiative ${signed(thoughtInitiativeBonus(hero.scores.thought))}`,
            willpower: 'resists shock',
        };
        const scores = el('div', 'sheet-scores');
        for (const category of ['physical', 'mental', 'social']) {
            const column = el('div', 'sheet-column');
            column.append(el('h4', '', category[0].toUpperCase() + category.slice(1)));
            for (const ability of ABILITIES.filter((a) => a.category === category)) {
                const row = el('div', 'sheet-row');
                const value = hero.scores[ability.key];
                const base = hero.base[ability.key];
                const label = el('span', 'sheet-label', ability.name);
                const shown = el('span', 'sheet-value', showBase && value !== base ? `${value} (${base})` : String(value));
                if (allocate) {
                    label.append(el('span', 'sheet-cost', ` ${ability.divisor} pts`));
                    const controls = el('span', 'alloc');
                    const lower = el('button', '', '−');
                    lower.dataset.action = 'lower';
                    lower.dataset.key = ability.key;
                    lower.dataset.focus = `lower-${ability.key}`;
                    lower.disabled = value <= base;
                    lower.setAttribute('aria-label', `Lower ${ability.name}`);
                    const raise = el('button', '', '+');
                    raise.dataset.action = 'raise';
                    raise.dataset.key = ability.key;
                    raise.dataset.focus = `raise-${ability.key}`;
                    const blocker = raiseBlocker(hero, ability.key);
                    raise.disabled = !!blocker;
                    raise.title = blocker ? `Can't raise: ${blocker}` : `Raise ${ability.name} for ${ability.divisor} points`;
                    raise.setAttribute('aria-label', `Raise ${ability.name}`);
                    controls.append(lower, shown, raise);
                    row.append(label, controls);
                } else {
                    row.append(label, shown);
                }
                if (notes[ability.key]) row.append(el('span', 'sheet-note', notes[ability.key]));
                column.append(row);
            }
            scores.append(column);
        }
        sheet.append(scores);

        const weapon = weaponOf(hero);
        const level = skillLevel(hero, weapon.skill);
        const bonus = weaponBonus(hero);
        const damageBonus = bonus + brawnDamageBonus(hero.scores.brawn);
        const derived = el('div', 'sheet-derived');
        const stat = (label, value) => {
            const box = el('div', 'sheet-stat');
            box.append(el('span', 'sheet-stat-value', value), el('span', 'sheet-stat-label', label));
            return box;
        };
        derived.append(
            stat('Health', `${hero.health} / ${hero.maxHealth}`),
            stat('Dodge', String(dodgeScore(hero))),
            stat('Armor rank', `${this.heroArmor()}`),
            stat('To hit', `d20 ${signed(bonus)}`),
            stat('Damage', `1d${weapon.sides}${damageBonus ? signed(damageBonus) : ''}`),
            stat('Swing', `${swingCooldown(hero).toFixed(2)} s`)
        );
        if (this.hasSpells(hero)) derived.append(stat('Fatigue', `${Math.round(hero.fatigue)} / ${FATIGUE.exhausted}`));
        sheet.append(derived);
        const stars = (hero.bossStars ?? []).map((count, rank) => (count ? `${RANKS[rank]} ${'★'.repeat(Math.min(count, 5))}${count > 5 ? ` x${count}` : ''}` : '')).filter(Boolean);
        if (stars.length) sheet.append(el('p', 'sheet-note', `Bosses beaten: ${stars.join(' · ')}`));

        const skills = el('table', 'sheet-skills');
        const head = el('tr');
        ['Skill', 'Level', 'Uses', 'Next level'].forEach((h) => head.append(el('th', '', h)));
        skills.append(head);
        for (const [key, skill] of Object.entries(SKILLS)) {
            const state = skillState(hero, key);
            const isWeaponSkill = key === 'longSword' || skill.weaponSkill;
            if (isWeaponSkill && state.level === 0 && weapon.skill !== key) continue; // a weapon you don't carry
            if (allocate && !(key in hero.skills)) continue; // creation shows the class's skills
            if (state.level === 0 && !allocate && key !== weapon.skill) {
                const row = el('tr', 'unlearned');
                row.append(el('td', '', skill.name), el('td', '', '—'), el('td', '', ''), el('td', '', `Not learned · the Training Guild teaches it (${skill.slots} slot${skill.slots > 1 ? 's' : ''})`));
                skills.append(row);
                continue;
            }
            const row = el('tr');
            let next;
            if (state.level >= skill.maxLevel) next = 'Mastered';
            else if (state.ready) next = 'Ready — train at the Training Guild';
            else next = `Practise (${skill.use})`;
            const missing = missingPrerequisites(skill, state.level + 1, hero.scores, hero);
            if (state.level < skill.maxLevel && missing.length) next += state.level ? ` · costs more without ${missing.join(', ')}` : ` · needs ${missing.join(', ')}`;
            row.append(el('td', '', skill.name), el('td', '', String(state.level)), el('td', '', String(state.checks)), el('td', state.ready ? 'ready' : '', next));
            skills.append(row);
        }
        sheet.append(skills);

        if (!allocate) {
            const extra = el('div', 'sheet-extra');
            extra.append(el('h4', '', 'Potions'));
            const potions = el('ul');
            for (const [type, potion] of Object.entries(POTIONS)) {
                const count = potionCount(hero, type);
                if (!count) continue;
                const li = el('li');
                li.className = 'with-icon';
                li.append(iconImage(potionIcon(type)), el('strong', '', `${potion.name} × ${count}${type === 'healing' ? ' (Q)' : hotbarKeyOf(hero, `potion:${type}`) ? ` (key ${hotbarKeyOf(hero, `potion:${type}`)})` : ''}`), document.createTextNode(` — ${potion.text}`));
                potions.append(li);
            }
            if (!potions.children.length) potions.append(el('li', 'muted', 'None. The apothecary sells them; monsters drop them.'));
            if (hero.armorEnchant) potions.append(el('li', '', `Armor hardened +${hero.armorEnchant}`));
            extra.append(potions);
            extra.append(el('h4', '', 'Special items'));
            const items = el('ul');
            for (const key of hero.items) {
                const li = el('li', 'with-icon');
                li.append(iconImage(itemIcon(key)), el('strong', '', ITEMS[key].name), document.createTextNode(` — ${ITEMS[key].text}`));
                items.append(li);
            }
            if (!hero.items.length) items.append(el('li', 'muted', 'None yet. Earn loot boxes and open them in a safe room.'));
            if (hero.enchant) items.append(el('li', '', `Weapon enchantment +${hero.enchant} (to hit and damage)`));
            extra.append(items);
            if (hero.boxes.length) {
                extra.append(el('h4', '', 'Unopened loot boxes (open in a safe room with O)'));
                const boxes = el('ul');
                for (const box of hero.boxes) {
                    const li = el('li', 'with-icon');
                    li.append(iconImage(boxIcon(box)), document.createTextNode(boxName(box)));
                    li.style.color = TIER_COLORS[box.tier];
                    boxes.append(li);
                }
                extra.append(boxes);
            }
            const progress = achievementProgress(hero);
            extra.append(el('h4', '', `Achievements ${progress.earned} / ${progress.total}`));
            const earned = el('ul');
            for (const id of Object.keys(hero.achievements)) {
                const li = el('li');
                li.append(el('strong', '', ACHIEVEMENTS[id].title), document.createTextNode(` — ${ACHIEVEMENTS[id].text}`));
                earned.append(li);
            }
            if (!progress.earned) earned.append(el('li', 'muted', 'None. The System AI is not surprised.'));
            extra.append(earned);
            sheet.append(extra);
        }

        const usedSlots = slotsUsed(hero);
        sheet.append(
            el(
                'p',
                'sheet-footer',
                `Skill slots ${usedSlots} / ${skillSlots(hero.scores)} · ${ARMORS[hero.armor].name} · ${LIGHTS[hero.light].name} · ` +
                    `Healing draughts ${hero.potions}` +
                    (level === 0 ? ` · Untrained with the ${weapon.name.toLowerCase()}` : '')
            )
        );
        return sheet;
    },
};
