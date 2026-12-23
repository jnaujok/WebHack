// Things lying in the dungeon (draughts and gold), and drinking potions and their effects.
// These are FloorMap methods (app.js adds them to the class), so `this` is the game.
import { itemBonus } from './loot.js';
import {
    POTIONS, potionCount, addPotion, removePotion, drinkPermanent,
} from './potions.js';
import { FATIGUE, armorRank, rollDamage, rollHeal, formatMoney } from './character.js';
import { SWITCH } from './climb.js';
import { createPotionModel, createGoldModel, createSwitchModel } from './items.js';
import { hotbarKeyOf, autoSlot } from './inventory.js';
import { isBuffed, giveBuff, poison, poisonTickDue, drinkAntidote } from './hero-state.js';

export const pickupMethods = {
    // ---- Items: health potions and gold ----

    // `id` names it in the shared dungeon, where the server says who got it.
    addItem(kind, i, j, amount = 1, potionType = 'healing', id = null) {
        const model = kind === 'gold' ? createGoldModel(amount) : kind === SWITCH ? createSwitchModel() : createPotionModel(potionType);
        model.group.position.copy(this.cellToWorld(i, j));
        model.group.visible = false;
        this.levelGroup.add(model.group);
        const color = kind === 'gold' ? null : kind === SWITCH ? '#ffffff' : `#${POTIONS[potionType].glow.toString(16).padStart(6, '0')}`;
        this.items.push({ id, kind, amount, i, j, model, collected: false, potionType, color });
    },

    // Walking onto a square picks up everything lying on it. In the shared dungeon the server decides who was first, and its answer ('got') hands them over.
    collectItemsAt(i, j) {
        const here = this.items.filter((item) => !item.collected && item.kind !== SWITCH && item.i === i && item.j === j); // the switch is only taken on purpose (E)
        if (this.net) {
            if (here.length) this.net.sendNow({ t: 'pickup' });
            return;
        }
        for (const item of here) this.takeItem(item);
        this.updateHud();
    },

    // Puts one thing from the floor in the pack. `item` may be the server's copy (shared dungeon).
    takeItem(item) {
        if (item.model && !item.collected) item.model.collect();
        item.collected = true;
        if (item.kind === 'gold') {
            const amount = Math.round(item.amount * (1 + itemBonus(this.hero, 'goldPercent') / 100));
            this.hero.money += amount;
            this.audio.play('coin');
            this.log(`You pick up ${formatMoney(amount)}.`, 'gold');
            return;
        }
        addPotion(this.hero, item.potionType);
        this.audio.play('potion');
        const potion = POTIONS[item.potionType];
        autoSlot(this.hero, `potion:${item.potionType}`);
        const key = hotbarKeyOf(this.hero, `potion:${item.potionType}`);
        this.log(`You pick up ${/^[aeiou]/i.test(potion.name) ? 'an' : 'a'} ${potion.name.toLowerCase()}${key ? ` (key ${key})` : ' (I: inventory)'}.`, 'good');
    },

    buffed(name) {
        return isBuffed(this.me, name, this.time);
    },

    // Armor rank right now: the hero's (armor, hardening, items) plus a stoneskin elixir.
    heroArmor() {
        return armorRank(this.hero) + (this.buffed('stoneskin') ? POTIONS.stoneskin.armor : 0);
    },

    // A potion other than a healing draught (from the hot list or the inventory).
    drinkFlask(type) {
        const { hero } = this;
        const potion = POTIONS[type];
        if (this.dead) return;
        if (!removePotion(hero, type)) return this.log(`You have no ${potion.name.toLowerCase()}. The apothecary may sell one.`);
        this.audio.play('drink');
        let message;
        if (type === 'antidote') {
            const cured = drinkAntidote(this.me, potion.seconds, this.time);
            message = cured ? 'The antidote burns going down, and the poison is gone.' : 'You drink the antidote. Venom can\'t touch you for a minute.';
        } else if (type === 'tonic') {
            hero.fatigue = FATIGUE.rested;
            message = 'The tonic fizzes behind your eyes. You feel rested, alert and vaguely minty.';
        } else if (potion.seconds) {
            giveBuff(this.me, type, potion.seconds, this.time);
            this.net?.sendNow({ t: 'buff', name: type, seconds: potion.seconds }); // the server's blows heed it too
            message = `You drink the ${potion.name.toLowerCase()}. ${potion.text}`;
        } else {
            message = drinkPermanent(hero, type);
            this.achieve('stronger');
            this.pulse(this.dom.healFlash);
        }
        this.log(message, 'good');
        const kinds = Object.keys(POTIONS).filter((t) => potionCount(hero, t) > 0).length;
        if (kinds >= 4) this.achieve('pharmacist');
        this.updateHud();
    },

    // Venom: an immediate sting, then 1 damage every couple of seconds until it wears off or an
    // antidote cures it. Armor doesn't stop what is already in you.
    poisonHero(type) {
        if (this.buffed('antidote')) return this.log(`Your antidote neutralises the ${type.name}'s venom.`, 'good');
        const venom = rollDamage(type.poison, 0);
        this.damagePlayer(venom, { name: `${type.name}'s venom` });
        if (this.dead) return;
        poison(this.me, this.time);
        const antidote = hotbarKeyOf(this.hero, 'potion:antidote');
        this.log(`You are poisoned! (An antidote${antidote ? `, key ${antidote},` : ''} cures it.)`, 'bad');
        this.achieve('poisoned');
    },

    updatePoison() {
        if (!poisonTickDue(this.me, this.time)) return;
        this.damagePlayer({ afterArmor: 1, absorbed: 0, total: 1 }, { name: 'poison in your veins' });
    },

    drinkPotion() {
        const { hero } = this;
        if (this.dead) return;
        if (hero.potions === 0) return this.log('You have no healing draughts.');
        if (hero.health >= hero.maxHealth) {
            this.achieve('potionFull');
            return this.log('You are already at full health.');
        }
        const healed = Math.min(rollHeal(), hero.maxHealth - hero.health);
        hero.potions--;
        hero.health += healed;
        this.audio.play('drink');
        this.log(`You drink a healing draught and recover ${healed} health.`, 'good');
        this.achieve('potionFirst');
        this.pulse(this.dom.healFlash);
        this.updateHud();
    },

    updateItems(dt) {
        for (const item of this.items) {
            item.model.update(dt);
            // Items show once their square has been explored (like the map), and stay remembered.
            item.model.group.visible = this.isVisible(item.i, item.j); // elsewhere it's drawn on the map
        }
        for (const trap of this.traps) trap.model.group.visible = this.isVisible(trap.i, trap.j);
        for (const body of this.remains) body.model.visible = this.isVisible(body.i, body.j);
        for (const item of this.items.filter((it) => it.collected && it.model.isGone())) {
            this.levelGroup.remove(item.model.group);
        }
        this.items = this.items.filter((it) => !(it.collected && it.model.isGone()));
    },
};
