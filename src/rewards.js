// Achievements and their announcements, safe rooms, and opening loot boxes.
// These are FloorMap methods (app.js adds them to the class), so `this` is the game.
import * as THREE from 'three';
import { award, claimUnseen, achievementProgress, earnedAchievements, markAchievementsRead } from './achievements.js';
import { spokenUrl } from './announcer-voice.js';
import { ITEMS, TIER_COLORS, boxName, rollBox, applyBox } from './loot.js';
import { POTIONS } from './potions.js';
import { ARMORS, lightRadius, armorRank, formatMoney } from './character.js';
import { itemIcon, potionIcon, boxIcon } from './icons.js';
import { hotbarKeyOf, autoSlot } from './inventory.js';
import { SQUARE_SIZE, ACHIEVEMENT_SECONDS, cellKey, iconImage } from './shared.js';

// Fills in an achievement's reward line, in the colour of its loot box's tier.
function showReward(node, reward) {
    node.textContent = reward ? `Reward: ${boxName(reward)}` : 'Reward: the satisfaction of a job done. Barely.';
    node.className = `ach-reward${reward ? '' : ' none'}`;
    node.style.color = reward ? TIER_COLORS[reward.tier] : '';
}

export const rewardMethods = {
    // ---- Achievements, loot boxes and safe rooms ----

    // Counts something for achievements (kept with the character); returns the new count.
    count(key, n = 1) {
        const { stats } = this.hero;
        stats[key] = (stats[key] ?? 0) + n;
        return stats[key];
    },

    // Awards an achievement (once per character) and queues the System AI's announcement.
    // On phones (this.touchUi) the announcement waits in the achievements folder instead, and so
    // does its loot box, until the player opens the folder (toggleAchievements).
    achieve(id) {
        const earned = award(this.hero, id, { defer: !!this.touchUi });
        if (!earned) return;
        const title = /[!?.]$/.test(earned.title) ? earned.title : `${earned.title}!`;
        if (this.touchUi) {
            this.log(`New achievement: ${title}`, 'gold');
            this.audio.play('achievement');
            this.updateAchievementFolder(true);
            this.updateHud();
            return;
        }
        const reward = earned.reward ? `Reward: ${boxName(earned.reward)}` : 'Reward: nothing. Absolutely nothing';
        this.log(`Achievement: ${title} ${reward}.`, 'gold');
        this.announcements.push(earned);
        if (!this.announcing) this.nextAnnouncement();
        this.updateHud();
    },

    // Hands over the waiting achievements' loot boxes, and returns those achievements.
    collectAchievements() {
        const waiting = claimUnseen(this.hero);
        for (const earned of waiting) {
            if (earned.reward) this.log(`${earned.title}: you receive a ${boxName(earned.reward)}.`, 'gold');
        }
        return waiting;
    },

    // Collects the waiting achievements and announces them one after another.
    playAchievements() {
        const waiting = this.collectAchievements();
        if (!waiting.length) return;
        this.announcements.push(...waiting);
        if (!this.announcing) this.nextAnnouncement();
        this.updateHud();
    },

    // The achievements folder's button: a count of the unread ones, and a flash when something new
    // goes in on a phone (a computer shows the announcement itself).
    updateAchievementFolder(flash = false) {
        // A save from a phone opened on a computer: announce what was waiting right away.
        if (!this.touchUi && this.hero?.unseenAchievements?.length) return this.playAchievements();
        const folder = this.dom.achFolder;
        if (!folder) return;
        const count = this.hero ? earnedAchievements(this.hero).filter((a) => a.isNew).length : 0;
        folder.querySelector('.ach-count').textContent = count > 9 ? '9+' : String(count);
        folder.classList.toggle('has-new', count > 0);
        folder.setAttribute('aria-label', count ? `Achievements: ${count} new` : 'Achievements: nothing new');
        if (flash) this.pulse(folder);
    },

    // J, or the folder's button: every achievement earned so far, to read at leisure. Opening it
    // collects any loot boxes that were waiting in it.
    toggleAchievements(open) {
        if (open && (this.creating || this.transitioning || this.menuOpen || this.shopOpen || this.sheetOpen || this.inventoryOpen || this.boxesOpen)) return;
        this.achievementsOpen = open;
        this.dom.achievements.hidden = !open;
        if (!open) {
            this.audio.stopSpeaking();
            this.lastFrame = performance.now();
            return;
        }
        this.heldKeys = [];
        this.collectAchievements();
        // Announcements still queued are in the list, marked new: don't cover it with them.
        this.announcements = [];
        this.skipAnnouncement();
        this.renderAchievements();
        markAchievementsRead(this.hero);
        this.updateHud();
        this.dom.achievementsBody.scrollTop = 0;
        this.dom.achievementsBody.focus(); // so the arrow and page keys scroll it
    },

    renderAchievements() {
        const { earned, total } = achievementProgress(this.hero);
        this.dom.achievementsCount.textContent = `${earned} of ${total} earned`;
        const cards = earnedAchievements(this.hero).map((achievement) => {
            const card = document.createElement('article');
            card.className = `ach-card${achievement.isNew ? ' new' : ''}`;
            const line = (className, text, tag = 'div') => {
                const node = document.createElement(tag);
                node.className = className;
                node.textContent = text;
                card.append(node);
                return node;
            };
            if (achievement.isNew) line('ach-kicker', 'New');
            line('ach-title', achievement.title, 'h3');
            line('ach-text', achievement.text);
            showReward(line('', ''), achievement.reward);
            this.makeSpoken(card, achievement);
            return card;
        });
        if (!cards.length) {
            const none = document.createElement('p');
            none.className = 'muted';
            none.textContent = 'None yet. The System AI is not surprised.';
            cards.push(none);
        }
        this.dom.achievementsBody.replaceChildren(...cards);
    },

    // Clicking an achievement in the folder has the announcer read it aloud; clicking it again stops him.
    makeSpoken(card, achievement) {
        const url = spokenUrl(achievement);
        if (!url) return;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'ach-say';
        const show = (playing) => {
            card.classList.toggle('speaking', playing);
            button.textContent = playing ? '■ Stop' : '▶ Listen';
            button.setAttribute('aria-label', `${playing ? 'Stop' : 'Listen to'} ${achievement.title}`);
        };
        show(false);
        card.classList.add('spoken');
        card.append(button);
        card.addEventListener('click', () => { // the button's clicks arrive here too
            if (card.classList.contains('speaking')) return this.audio.stopSpeaking();
            if (this.audio.isMuted()) {
                button.textContent = this.touchUi ? 'Sound is off' : 'Sound is off (M turns it on)';
                return;
            }
            show(true);
            this.audio.speak(url, () => show(false));
        });
    },

    // Tapping the announcement moves on to the next one.
    skipAnnouncement() {
        if (!this.announcing) return;
        clearTimeout(this.announceTimer);
        this.nextAnnouncement();
    },

    nextAnnouncement() {
        const next = this.announcements.shift();
        const box = this.dom.achievement;
        if (!next) {
            this.announcing = false;
            box.hidden = true;
            return;
        }
        this.announcing = true;
        box.querySelector('.ach-title').textContent = next.title;
        box.querySelector('.ach-text').textContent = next.text;
        showReward(box.querySelector('.ach-reward'), next.reward);
        box.hidden = false;
        box.style.animation = 'none';
        void box.offsetWidth; // restart the slide-in
        box.style.animation = '';
        this.audio.play('achievement');
        clearTimeout(this.announceTimer);
        this.announceTimer = setTimeout(() => this.nextAnnouncement(), ACHIEVEMENT_SECONDS * 1000);
    },

    // Checks achievements about what the hero is carrying (cheap; run whenever the HUD updates).
    inventoryAchievements() {
        const { hero } = this;
        if (hero.potions >= 5) this.achieve('prepper');
        if (hero.money >= 10000) this.achieve('rich');
        if (hero.items.length >= 5) this.achieve('collector');
    },

    isSafe(i, j) {
        const room = this.roomIndex?.[i]?.[j] ?? -1;
        return room >= 0 && (this.plan.safeRooms ?? []).includes(room);
    },

    // A glowing ward on the floor of each safe room, so it reads from across the room.
    createSafeWards() {
        for (const n of this.plan.safeRooms) {
            const r = this.dungeon.rooms[n];
            const ward = new THREE.Group();
            const material = new THREE.MeshBasicMaterial({ color: 0x4fd8e8, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false });
            for (const [inner, outer] of [[1.55, 1.7], [1.25, 1.32]]) {
                ward.add(new THREE.Mesh(new THREE.RingGeometry(inner, outer, 64).rotateX(-Math.PI / 2), material));
            }
            ward.position.set(this.toWorld(r.x + r.width / 2), this.floorAt(r.x + (r.width >> 1), r.y + (r.height >> 1)) + 0.03, this.toWorld(r.y + r.height / 2));
            ward.visible = false;
            this.levelGroup.add(ward);
            (this.wards ??= []).push({ ward, cell: cellKey(Math.floor(r.x + r.width / 2), Math.floor(r.y + r.height / 2)), room: n });
        }
    },

    // O: open every unopened loot box, but only in a safe room.
    openBoxes() {
        const { hero } = this;
        if (this.dead) return;
        if (!hero.boxes.length) return this.log('You have no loot boxes. Do something worth rewarding.');
        if (!this.isSafe(this.cell.i, this.cell.j)) {
            this.audio.play('denied');
            return this.log('Loot boxes can only be opened in a safe room. The System AI insists. It has a clipboard.');
        }
        const results = hero.boxes.map((box) => {
            const contents = rollBox(box, hero.items, Math.random, this.depth);
            applyBox(hero, contents, ARMORS.length - 1);
            for (const type of Object.keys(contents.potionTypes ?? {})) autoSlot(hero, `potion:${type}`);
            if (contents.caltrops) autoSlot(hero, 'tool:caltrops');
            return { box, contents };
        });
        hero.boxes = [];
        this.audio.play('boxOpen');
        this.renderBoxes(results);
        this.toggleBoxes(true);
        this.achieve('unboxing');
        this.warrior.setTorchRadius(lightRadius(hero) * SQUARE_SIZE);
        this.refreshView();
        this.updateHud();
    },

    renderBoxes(results) {
        const el = (tag, className, text) => {
            const node = document.createElement(tag);
            if (className) node.className = className;
            if (text !== undefined) node.textContent = text;
            return node;
        };
        const intro = el('p', 'box-system', `SYSTEM: Opening ${results.length} box${results.length > 1 ? 'es' : ''}. Please contain your excitement. We certainly will.`);
        const cards = results.map(({ box, contents }, k) => {
            const card = el('div', 'box-result');
            card.style.borderLeftColor = TIER_COLORS[box.tier];
            card.style.animationDelay = `${k * 0.12}s`;
            const title = el('h3');
            title.append(iconImage(boxIcon(box, true), 'icon box-icon'), document.createTextNode(boxName(box)));
            title.style.color = TIER_COLORS[box.tier];
            const list = el('ul');
            for (const key of contents.items) {
                const li = el('li', 'item');
                li.append(iconImage(itemIcon(key), 'icon item-icon'), el('strong', '', ITEMS[key].name), el('span', 'item-text', ITEMS[key].text));
                list.append(li);
            }
            if (contents.money) list.append(el('li', '', formatMoney(contents.money)));
            for (const [type, count] of Object.entries(contents.potionTypes ?? {})) {
                const li = el('li', 'with-icon');
                li.append(iconImage(potionIcon(type)), document.createTextNode(`${count} × ${POTIONS[type].name.toLowerCase()}${hotbarKeyOf(this.hero, `potion:${type}`) ? ` (key ${hotbarKeyOf(this.hero, `potion:${type}`)})` : ''}`));
                list.append(li);
            }
            if (contents.hardened) list.append(el('li', '', `Armor hardened +${contents.hardened} (armor rank ${armorRank(this.hero)})`));
            if (contents.caltrops) list.append(el('li', '', `${contents.caltrops} caltrops`));
            if (contents.enchant) list.append(el('li', '', `Weapon enchantment +${contents.enchant} (to hit and damage, up to +5)`));
            if (contents.armor > (contents.hardened ?? 0)) list.append(el('li', '', `Armor upgrade: now wearing ${ARMORS[this.hero.armor].name}`));
            for (const key of contents.items) {
                if (ITEMS[key].effects.maxHealth) list.append(el('li', '', `Maximum health is now ${this.hero.maxHealth}`));
            }
            if (!list.children.length) list.append(el('li', '', 'Dust. A small, disappointed amount of dust.'));
            card.append(title, list);
            return card;
        });
        this.dom.boxesBody.replaceChildren(intro, ...cards);
    },

    toggleBoxes(open) {
        this.boxesOpen = open;
        this.dom.boxes.hidden = !open;
        if (open) this.heldKeys = [];
        else this.lastFrame = performance.now();
    },
};
