// Stairs, the market's merchants and the Training Guild: placing them, E to use them, the shop
// screen and training.
// These are FloorMap methods (app.js adds them to the class), so `this` is the game.
import * as THREE from 'three';
import { canReach } from './combat.js';
import { SKILLS, lightRadius, advancementRoll, formatMoney } from './character.js';
import { createStairsModel, createStairsSeal, createMerchantModel, createGuildDoor } from './props.js';
import { shopOffers, buyOffer, offerKey, garbageOffer } from './shop.js';
import { offerIcon } from './icons.js';
import { STALLS, GUILD } from './market.js';
import { SQUARE_SIZE, AMBIENT_DARK, AMBIENT_LIT, iconImage } from './shared.js';

export const placeMethods = {
    // Stairs down, the market's merchants and the Training Guild. All appear once their room has
    // been explored.
    createProps() {
        const { stairs, market } = this.plan;
        this.stairsModel = createStairsModel(SQUARE_SIZE);
        this.stairsModel.group.position.copy(this.cellToWorld(stairs.i, stairs.j));
        this.levelGroup.add(this.stairsModel.group);
        this.stairsSeal = createStairsSeal(SQUARE_SIZE);
        this.stairsSeal.group.position.copy(this.stairsModel.group.position);
        this.levelGroup.add(this.stairsSeal.group);
        this.createWayUp();
        this.webModels = new Map();
        this.showWebs(this.plan.webs);

        this.merchantModels = [];
        this.guildModel = null;
        this.lanternLight.intensity = 0;
        if (!market) return;
        for (const merchant of market.merchants) {
            const model = createMerchantModel(merchant.kind);
            model.group.position.copy(this.cellToWorld(merchant.i, merchant.j));
            model.group.rotation.y = Math.atan2(-merchant.dir[0], -merchant.dir[1]); // back to the wall
            this.levelGroup.add(model.group);
            this.merchantModels.push({ merchant, model });
            this.addFadeable(model.group);
        }
        if (market.guild) {
            const [[i1, j1], [i2, j2]] = market.guild.cells;
            const [di, dj] = market.guild.dir;
            this.guildModel = createGuildDoor();
            // Centred between its two squares, on the wall line behind them.
            const a = this.cellToWorld(i1, j1);
            const b = this.cellToWorld(i2, j2);
            this.guildModel.group.position.copy(a).add(b).multiplyScalar(0.5).add(new THREE.Vector3(di, 0, dj).multiplyScalar(SQUARE_SIZE / 2));
            this.guildModel.group.rotation.y = Math.atan2(-di, -dj);
            this.levelGroup.add(this.guildModel.group);
            this.addFadeable(this.guildModel.group);
        }
        // The market's lamp: the permanent lantern light, hung over the middle of the room.
        const room = this.dungeon.rooms[market.room];
        this.lanternLight.position.set(this.toWorld(room.x + room.width / 2), this.floorAt(room.x + (room.width >> 1), room.y + (room.height >> 1)) + 3.3, this.toWorld(room.y + room.height / 2));
        this.lanternLight.distance = Math.max(room.width, room.height) * SQUARE_SIZE;
    },

    merchantAt(i, j) {
        return this.plan.market?.merchants.find((m) => m.i === i && m.j === j) ?? null;
    },

    isMerchant(i, j) {
        return !!this.merchantAt(i, j);
    },

    // Standing in front of the guild's doorway (one of its two squares).
    atGuild() {
        const guild = this.plan.market?.guild;
        return !!guild && guild.cells.some(([i, j]) => i === this.cell.i && j === this.cell.j);
    },

    updateProps(dt) {
        const { stairs, market } = this.plan;
        this.stairsModel.group.visible = this.isVisible(stairs.i, stairs.j);
        this.stairsSeal.group.visible = this.stairsModel.group.visible && this.stairsSealed();
        if (this.stairsSeal.group.visible) this.stairsSeal.update(this.time);
        this.updateWayUp();
        for (const [square, web] of this.webModels) web.visible = this.visibleCells.has(square);
        for (const { ward, room } of this.wards ?? []) {
            ward.visible = this.revealed.has(`room:${room}`) && [...this.visibleCells].some((k) => this.roomIndex[+k.split(',')[0]][+k.split(',')[1]] === room);
            ward.children.forEach((ring, k) => (ring.material.opacity = 0.35 + 0.15 * Math.sin(this.time * 2 + k)));
            ward.rotation.y += dt * 0.2;
        }
        const lit = this.inLitRoom(this.cell.i, this.cell.j) ? 1 : 0;
        this.ambientLit += (lit - this.ambientLit) * Math.min(1, dt * 3);
        const { dark, lit: bright } = this.bandLight ?? { dark: AMBIENT_DARK, lit: AMBIENT_LIT }; // the depth band's light
        this.ambient.color.lerpColors(dark.sky, bright.sky, this.ambientLit);
        this.ambient.groundColor.lerpColors(dark.ground, bright.ground, this.ambientLit);
        this.ambient.intensity = THREE.MathUtils.lerp(dark.intensity, bright.intensity, this.ambientLit);
        for (const light of this.torchLights) {
            const torch = light.userData.torch;
            light.intensity = torch ? 2.6 + Math.sin(this.time * 9 + torch.phase) * 0.2 + Math.sin(this.time * 23 + torch.phase) * 0.12 : 0;
        }
        for (const entry of this.cellObjects) if (entry.update && entry.object.visible) entry.update(dt, this.time);
        let marketSeen = false;
        for (const { merchant, model } of this.merchantModels ?? []) {
            const seen = this.isVisible(merchant.i, merchant.j);
            model.group.visible = seen;
            marketSeen ||= seen;
            if (seen) model.update(dt);
        }
        if (this.guildModel) {
            const seen = market.guild.cells.some(([i, j]) => this.isVisible(i, j));
            this.guildModel.group.visible = seen;
            marketSeen ||= seen;
        }
        this.lanternLight.intensity = marketSeen ? 1.6 + Math.sin(this.time * 3) * 0.1 : 0;
    },

    // E: take the Off Switch, descend on the stairs, climb the way up, trade with a merchant beside you, enter the Training Guild, see to
    // something of the boss's (a coffin, a lever, a candle stand, a bookcase), or search.
    interact() {
        if (this.dead || this.won) return;
        const { stairs } = this.plan;
        if (this.me.meat) return this.throwMeat();
        const coffin = this.coffinInReach();
        if (coffin && this.stairsSealed()) return this.shutCoffin(coffin); // also from on top of the stairs, which are shut
        const offSwitch = this.switchInReach();
        if (offSwitch) return this.takeSwitch(offSwitch);
        if (this.cell.i === stairs.i && this.cell.j === stairs.j && !this.move) {
            if (this.stairsSealed()) return this.refuseStairs();
            return this.carrying() ? this.refuseDescent() : this.descend();
        }
        if (this.onWayUp() && !this.move) return this.ascend();
        const merchant = this.plan.market?.merchants.find((m) => canReach(this.dungeon, this.cell, m));
        if (merchant) return this.openShop(merchant);
        if (this.atGuild()) return this.openGuild();
        if (coffin) return this.shutCoffin(coffin);
        this.search();
    },

    // ---- The market and the Training Guild ----

    openShop(merchant) {
        if (this.shopOpen) return;
        this.shopStall = merchant;
        this.face(merchant.i - this.cell.i, merchant.j - this.cell.j);
        this.showShop();
    },

    openGuild() {
        if (this.shopOpen) return;
        this.shopStall = null; // the guild
        this.face(...this.plan.market.guild.dir);
        this.audio.play('door');
        this.showShop();
    },

    showShop() {
        this.shopOpen = true;
        this.heldKeys = [];
        this.audio.play('shopBell');
        this.boughtThisVisit = false;
        this.rollAdvancement();
        this.renderShop();
        this.dom.shop.hidden = false;
    },

    closeShop() {
        if (this.shopOpen && !this.boughtThisVisit) this.achieve('windowShopper');
        this.shopOpen = false;
        this.dom.shop.hidden = true;
        this.lastFrame = performance.now(); // don't count the time spent shopping
    },

    renderShop() {
        const merchant = this.shopStall;
        const stalls = merchant ? merchant.sells : ['guild'];
        this.offers = shopOffers(this.hero, this.depth).filter((offer) => stalls.includes(offer.stall));
        const garbage = merchant ? garbageOffer(this.hero) : null; // every stall buys garbage
        if (garbage) this.offers.push(garbage);
        const info = merchant ? STALLS[merchant.kind] : GUILD;
        document.getElementById('shop-title').textContent = merchant && merchant.sells.length > 1 ? `${info.title} (and more)` : info.title;
        this.dom.shop.querySelector('.shop-greeting').textContent = info.greeting;
        this.dom.shopGold.textContent = formatMoney(this.hero.money);
        this.dom.shopList.replaceChildren(
            ...this.offers.map((offer, index) => {
                const button = document.createElement('button');
                button.dataset.item = index;
                button.disabled = !offer.available;
                if (offer.training) button.classList.add('training');
                const title = document.createElement('span');
                title.className = 'item-name';
                title.textContent = `${offerKey(index) ?? '·'}. ${offer.name}`;
                const price = document.createElement('span');
                price.className = 'item-price';
                price.textContent = offer.sale !== undefined ? `+${formatMoney(offer.sale) || '0'}` : formatMoney(offer.price);
                const description = document.createElement('span');
                description.className = 'item-description';
                description.textContent = offer.available || !offer.reason ? offer.description : `${offer.description} ${offer.reason}.`;
                button.append(iconImage(offerIcon(offer, this.hero), 'icon shop-icon'), title, price, description);
                return button;
            })
        );
    },

    buyItem(index) {
        const offer = this.offers[index];
        if (!offer) return;
        const price = offer.price;
        const message = buyOffer(offer, this.hero);
        if (!message) return this.audio.play('denied');
        this.boughtThisVisit = true;
        this.achieve('shopper');
        if (offer.id === 'harden') this.achieve('hardened');
        if (offer.id.startsWith('weapon-')) this.setHeroModel(); // put the new weapon in the hero's hand
        if (this.hero.money === 0 && !offer.sale) this.achieve('broke');
        if (offer.training) {
            this.audio.play('levelUp');
            this.log(`${message} (${formatMoney(price)} for training, leaving ${formatMoney(this.hero.money)})`, 'good');
            this.showToast('Skill level up!', message);
        } else {
            this.audio.play('buy');
            // Money is one purse: bigger coins are changed for smaller ones as needed (1 SGP = 20
            // SSP, 1 SSP = 50 SBP), and the log shows what's left so the change is plain to see.
            if (offer.sale !== undefined) this.log(`${message} (You now have ${formatMoney(this.hero.money)}.)`, 'gold');
            else this.log(`${message} (${formatMoney(price)}, leaving ${formatMoney(this.hero.money)})`, 'gold');
        }
        this.warrior.setTorchRadius(lightRadius(this.hero) * SQUARE_SIZE);
        this.refreshView(); // a brighter light shows more in 3D
        this.renderShop();
        this.updateHud();
    },

    // Chapter 21: compare the uses (advancementRoll) with a d20 for every skill not yet ready.
    rollAdvancement() {
        for (const [key, skill] of Object.entries(SKILLS)) {
            const state = this.hero.skills[key]; // undefined for skills not yet learned
            if (!state || state.ready || state.level >= skill.maxLevel || state.checks === 0) continue;
            if (advancementRoll(state).ready) {
                state.ready = true;
                this.audio.play('ready');
                this.log(`You feel ready to advance in ${skill.short}. Seek out the Training Guild.`, 'good');
            }
        }
        this.updateHud();
    },
};
