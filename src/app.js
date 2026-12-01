import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { generateDungeon, buildEdges, roomIndexGrid, canMove, edgeKey, ROOM, EMPTY } from './dungeon.js';
import { createWarrior, HERO_MODEL_PATHS } from './player.js';
import { createMonsterModel, MONSTER_MODEL_PATHS } from './monsters.js';
import { preloadModels, isLoaded, getMeshParts, getModel } from './models.js';
import { createParchmentMap } from './parchment.js';
import { createMysticBolt, createFlameJet, createHealGlow, createFizzle, createExplosion } from './effects.js';
import { ACHIEVEMENTS, award, achievementProgress } from './achievements.js';
import { ITEMS, TIERS, TIER_COLORS, boxName, rollBox, applyBox, itemBonus, useRevive } from './loot.js';
import { POTIONS, POTION_MODEL_PATHS, potionCount, addPotion, removePotion, drinkPermanent, randomPotionType } from './potions.js';
import {
    MONSTER_TYPES,
    monsterType,
    planLevel,
    spawnMonsters,
    scaleMonsterType,
    monsterDecision,
    canSee,
    canReach,
    placePotions,
    rollLoot,
} from './combat.js';
import {
    ABILITIES,
    SKILLS,
    ARMORS,
    LIGHTS,
    CALLINGS,
    SPELLS,
    FATIGUE,
    weaponOf,
    weaponBonus,
    weaponSkillLevel,
    setCalling,
    spellChance,
    mysticBolts,
    flameSpurt,
    rollHealing,
    rollCharacter,
    lightRadius,
    MAX_ARMOR_ENCHANT,
    skillSlots,
    brawnDamageBonus,
    staminaHealthBonus,
    agilityBonus,
    thoughtInitiativeBonus,
    dodgeScore,
    armorRank,
    swingCooldown,
    rollToHit,
    rollDamage,
    shockCheck,
    advancementRoll,
    missingPrerequisites,
    rollHeal,
    formatMoney,
    raiseScore,
    lowerScore,
    raiseBlocker,
    pointsLeft,
    categorySpent,
    categoryCap,
    applyClassBuild,
    clearPoints,
    skillState,
    skillLevel,
    slotsUsed,
    markUse,
    divineBonus,
    isUnholy,
    trapFor,
    firstAidRecovery,
} from './character.js';
import { createPotionModel, createGoldModel, ITEM_MODEL_PATHS } from './items.js';
import { createStairsModel, createMerchantModel, createGuildDoor, createTrapModel, createCaltropModel, createDecorProp, createPoolWater, createDrips, PROP_MODEL_PATHS } from './props.js';
import { SLOTS, readSave, writeSave, describeSave } from './save.js';
import { shopOffers, buyOffer, offerKey, offerIndex, garbageOffer } from './shop.js';
import { itemIcon, potionIcon, boxIcon, offerIcon } from './icons.js';
import {
    CATEGORIES, GOODS, HOTBAR_KEYS, SEARCHABLE, NOTHING_LINES, normalizeInventory, hotbarSlotForKey, listInventory, countOf, describe,
    canHotbar, assignHotbar, clearHotbar, hotbarKeyOf, takeOne, autoSlot, rollSearch, rollRemains, isEmptyFind, takeFind,
} from './inventory.js';
import { planMarket, STALLS, GUILD } from './market.js';
import { planTerrain, computeHeights, cornerHeights, isSloped, lowestFloor, POOL_DEPTH } from './terrain.js';
import { planDecor, THEMES, PIECES } from './decor.js';
import { createAudio } from './audio.js';

const SQUARE_SIZE = 2; // metres per grid square
// Walls and floors come from the Modular Dungeon kit, at its own size: 2 x 2 m wall tiles (0.44 m
// thick) stacked two high, as the kit's 4 m columns and arches are, and 2 x 2 m floor tiles, which
// match the grid. A doorway is a full 2 m tile gap under a lintel tile, closed by a pair of doors.
const KIT = {
    wall: 'modular-dungeon/Wall_Modular.obj',
    floor: 'modular-dungeon/Floor_Modular.obj',
    torch: 'modular-dungeon/Torch.obj', // 1.15 m wall torch
};
const WALL_TILE = 2;
const WALL_COURSES = 2;
const WALL_HEIGHT = WALL_TILE * WALL_COURSES;
const WALL_THICKNESS = 0.44;
const FLOOR_THICKNESS = 0.26;
const DOOR_HEIGHT = WALL_TILE;
const DOOR_LEAF = 0.98; // each of the two door leaves
const TORCH_ROOM_CHANCE = 0.45;
const TORCH_HEIGHT = 2; // metres up the wall to the torch's bracket
const WARM_LAYER = 31; // the camera layer used to draw one model at a time while warming up
const WARM_BUDGET_MS = 3; // time per frame spent warming up models in the background
const TORCH_LIGHTS = 6; // pooled lights for the nearest wall torches (a fixed count: no shader recompiles)
const LIT_SIGHT = 20; // squares: what stands in a torch-lit room can be seen from this far, in a straight line
// Ambient light: a cold glow in the dark, a warm fill inside a torch-lit room.
const AMBIENT_DARK = { sky: new THREE.Color(0x8090b0), ground: new THREE.Color(0x302820), intensity: 0.8 };
const AMBIENT_LIT = { sky: new THREE.Color(0xffc488), ground: new THREE.Color(0x5a3a20), intensity: 2.6 };
const STEP_SECONDS = 0.16; // time to walk from one square to the next
const MONSTER_SIGHT = 6; // squares: monsters notice your torch from further away than you see them
const SWORD_IMPACT_SECONDS = 0.18; // delay from pressing attack to the blade landing
const FADE_SECONDS = 0.45; // black-out while moving between levels
const STUN_SECONDS = 1.5; // reeling from a massive blow (failed willpower check)
const CALTROP_RANGE = 4; // squares a caltrop can be hurled
const CALTROP_COOLDOWN = 0.7;
const CALTROP_FLIGHT = 0.22; // seconds in the air
const SNARE_HOLD_SECONDS = 2.5;
const PRAYER_COOLDOWN = 12;
const SPELL_COOLDOWN = 0.9; // seconds between spells (a cast takes a turn segment)
const HEAL_COOLDOWN = 4;
const CASTING_WINDOW = 1; // damage taken this long before a spell goes off spoils it
const BOLT_FLIGHT = 0.28;
const ACHIEVEMENT_SECONDS = 4.5; // how long each announcement stays up (real time)
const SECOND_SAFE_ROOM_CHANCE = 0.5; // besides the merchant's room, which is always safe
const SEE_THROUGH_OPACITY = 0.2; // walls between the camera and the hero fade to this
// Venom lingers: 1 damage every POISON_TICK seconds for POISON_SECONDS (armor doesn't help).
const POISON_SECONDS = 10;
const POISON_TICK = 2;
const TURN_UNDEAD_TARGET = 12; // d20 + divine bonus needed to turn the undead (GM's call in the book)
// Real-time adaptation of resting: the book heals 1 health per day of rest; here health creeps
// back slowly once nothing has hit you for a while.
const REGEN_DELAY = 8;
const REGEN_SECONDS = 4;
const DEATH_SOUNDS = {
    goblin: 'goblinDie', skeleton: 'skeletonDie', slime: 'slimeDie', imp: 'impDie', troll: 'trollDie',
    jackal: 'beastDie', sewerRat: 'ratDie', kobold: 'goblinDie', acidBlob: 'slimeDie', floatingEye: 'slimeDie',
    giantAnt: 'bugDie', hillOrc: 'trollDie', yellowMold: 'slimeDie', gasSpore: 'slimeDie', soldierAnt: 'bugDie',
    wolf: 'beastDie', giantBeetle: 'bugDie', ghoul: 'skeletonDie', owlbear: 'trollDie',
    leprechaun: 'goblinDie', giantSpider: 'bugDie', scorpion: 'bugDie', vampireBat: 'ratDie', ogre: 'trollDie',
    humanMummy: 'skeletonDie', gargoyle: 'hitBone', gelatinousCube: 'slimeDie', leocrotta: 'beastDie',
    ochreJelly: 'slimeDie', warg: 'beastDie', winterWolf: 'beastDie', hellHoundPup: 'beastDie', largeMimic: 'trollDie',
    rockTroll: 'trollDie', vampire: 'impDie', lich: 'skeletonDie', hellHound: 'beastDie',
};
const HIT_SOUNDS = {
    skeleton: 'hitBone', slime: 'hitSlime', acidBlob: 'hitSlime', floatingEye: 'hitSlime', yellowMold: 'hitSlime',
    gasSpore: 'hitSlime', giantAnt: 'hitBone', soldierAnt: 'hitBone', giantBeetle: 'hitBone', ghoul: 'hitBone',
    giantSpider: 'hitBone', scorpion: 'hitBone', humanMummy: 'hitBone', gargoyle: 'clank', gelatinousCube: 'hitSlime',
    ochreJelly: 'hitSlime', largeMimic: 'clank', lich: 'hitBone',
};
// Explored squares within sight (the room you're in, and what your light reaches) are shown in
// 3D; the rest of the explored map is drawn on parchment (parchment.js).
const CAMERA_OFFSET = new THREE.Vector3(0, 18, 7); // steep enough to see into 1-square corridors

const DIRECTIONS = {
    ArrowUp: [0, -1], KeyW: [0, -1],
    ArrowDown: [0, 1], KeyS: [0, 1],
    ArrowLeft: [-1, 0], KeyA: [-1, 0],
    ArrowRight: [1, 0], KeyD: [1, 0],
};
const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const signed = (n) => (n >= 0 ? `+${n}` : `${n}`);
const cellKey = (i, j) => `${i},${j}`;
// A compass direction for a step of (di, dj) squares: north is up the map (-j).
function compass(di, dj) {
    const names = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
    return names[(Math.round(Math.atan2(dj, di) / (Math.PI / 4)) + 8) % 8];
}

// Whether a vector's coordinates are all real numbers (not NaN or infinite).
const isFinitePoint = (v) => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);

// A small item icon (or an empty placeholder of the same size, so lists stay aligned).
function iconImage(src, className = 'icon') {
    const img = document.createElement(src ? 'img' : 'span');
    img.className = className;
    if (src) {
        img.src = src;
        img.alt = '';
        img.draggable = false;
    }
    return img;
}

class FloorMap {
    constructor(container, audio) {
        this.dom = {
            hpFill: document.getElementById('hp-fill'),
            hpText: document.getElementById('hp-text'),
            stats: document.getElementById('stats'),
            gear: document.getElementById('gear'),
            potions: document.getElementById('potions'),
            log: document.getElementById('log'),
            banner: document.getElementById('banner'),
            damageFlash: document.getElementById('damage-flash'),
            healFlash: document.getElementById('heal-flash'),
            fade: document.getElementById('fade'),
            shop: document.getElementById('shop'),
            shopGold: document.getElementById('shop-gold'),
            shopList: document.getElementById('shop-list'),
            sheet: document.getElementById('sheet'),
            sheetBody: document.getElementById('sheet-body'),
            creation: document.getElementById('creation'),
            creationBody: document.getElementById('creation-body'),
            sound: document.getElementById('sound'),
            menu: document.getElementById('menu'),
            menuSlots: document.getElementById('menu-slots'),
            menuStatus: document.getElementById('menu-status'),
            achievement: document.getElementById('achievement'),
            boxes: document.getElementById('boxes'),
            boxesBody: document.getElementById('boxes-body'),
            inventory: document.getElementById('inventory'),
            inventoryTabs: document.getElementById('inventory-tabs'),
            inventoryBody: document.getElementById('inventory-body'),
            hotbar: document.getElementById('hotbar'),
            hint: document.getElementById('hint'),
        };
        this.inventoryTab = 'potions';
        this.announcements = []; // achievements waiting to be shown
        this.buffs = {}; // timed potion effects: name -> game time it wears off
        this.audio = audio ?? createAudio(); // the loading screen may have started it already
        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
        this.renderer = new THREE.WebGLRenderer({ antialias: true });

        this.heldKeys = [];
        this.lastFrame = performance.now();
        this.time = 0; // game clock in seconds (stops while the shop is open)
        this.messages = [];

        this.init(container);
        this.createHero();
        this.startLevel(1);
        this.showCreation();
        this.renderer.setAnimationLoop(() => this.render());
    }

    init(container) {
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        container.appendChild(this.renderer.domElement);

        this.controls = new OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.05;
        this.controls.enablePan = false; // the camera follows the player instead
        this.controls.minDistance = 4;
        this.controls.maxDistance = 70;

        // Only a faint ambient glow; the player's torch (a shadow-casting point light) does the rest.
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFShadowMap;
        this.ambient = new THREE.HemisphereLight(AMBIENT_DARK.sky, AMBIENT_DARK.ground, AMBIENT_DARK.intensity);
        this.ambientLit = 0; // 0 = dark, 1 = inside a torch-lit room (eased)
        this.scene.add(this.ambient);
        // Seen from outside, a torch-lit room glows: a fill light hangs over the nearest one in view.
        this.roomFill = new THREE.PointLight(0xffb070, 0, 1, 0);
        this.scene.add(this.roomFill);

        // Map materials are shared by every level.
        this.materials = {
            floor: new THREE.MeshLambertMaterial({ map: this.loadTexture('/floor-texture.jpg') }),
            wall: new THREE.MeshLambertMaterial({ map: this.loadTexture('/wall-texture.jpg') }),
            door: new THREE.MeshLambertMaterial({ map: this.loadTexture('/door-texture.jpg') }),
        };

        // The merchant's lantern: a permanent light (so the light count never changes and shaders
        // never recompile), moved to each level's shop and dark until the shop room is found.
        this.lanternLight = new THREE.PointLight(0xffb060, 0, 7, 0);
        this.scene.add(this.lanternLight);
        // Wall torches share a small pool of lights, given to the nearest torches in sight.
        this.torchLights = Array.from({ length: TORCH_LIGHTS }, () => {
            const light = new THREE.PointLight(0xff8a30, 0, 9, 0);
            this.scene.add(light);
            return light;
        });

        window.addEventListener('resize', () => {
            this.camera.aspect = window.innerWidth / window.innerHeight;
            this.camera.updateProjectionMatrix();
            this.renderer.setSize(window.innerWidth, window.innerHeight);
        });

        window.addEventListener('keydown', (e) => this.onKeyDown(e));
        window.addEventListener('keyup', (e) => {
            this.heldKeys = this.heldKeys.filter((code) => code !== e.code);
        });
        window.addEventListener('blur', () => (this.heldKeys = []));
        this.dom.shopList.addEventListener('click', (e) => {
            const button = e.target.closest('button[data-item]');
            if (button) this.buyItem(Number(button.dataset.item));
        });
        document.getElementById('shop-leave').addEventListener('click', () => this.closeShop());
        document.getElementById('sheet-close').addEventListener('click', () => this.toggleSheet(false));
        document.getElementById('boxes-close').addEventListener('click', () => this.toggleBoxes(false));
        document.getElementById('inventory-close').addEventListener('click', () => this.toggleInventory(false));
        this.dom.inventoryTabs.addEventListener('click', (e) => {
            const tab = e.target.closest('button[data-tab]');
            if (!tab) return;
            this.inventoryTab = tab.dataset.tab;
            this.inventorySelected = null;
            this.renderInventory();
        });
        this.dom.inventoryBody.addEventListener('click', (e) => {
            const item = e.target.closest('button[data-id]');
            if (item) {
                this.inventorySelected = item.dataset.id;
                return this.renderInventory();
            }
            const action = e.target.closest('button[data-action]')?.dataset.action;
            if (action === 'use' && this.inventorySelected) this.useItem(this.inventorySelected);
            if (action === 'unslot' && this.inventorySelected) {
                clearHotbar(this.hero, this.hero.hotbar.indexOf(this.inventorySelected));
                this.renderInventory();
                this.renderHotbar();
            }
        });
        // The hot list: click a slot to use it; with the inventory open, to put the selected item
        // there (right-click empties a slot).
        this.dom.hotbar.addEventListener('click', (e) => {
            const button = e.target.closest('button[data-slot]');
            if (!button) return;
            button.blur();
            const slot = Number(button.dataset.slot);
            if (this.inventoryOpen) this.assignSelected(slot);
            else if (!this.creating && !this.shopOpen && !this.sheetOpen && !this.menuOpen && !this.boxesOpen) this.useHotbar(slot);
        });
        this.dom.hotbar.addEventListener('contextmenu', (e) => {
            const button = e.target.closest('button[data-slot]');
            if (!button || !this.inventoryOpen) return;
            e.preventDefault();
            clearHotbar(this.hero, Number(button.dataset.slot));
            this.renderInventory();
            this.renderHotbar();
        });
        document.getElementById('creation-reroll').addEventListener('click', () => this.rerollHero());
        document.getElementById('creation-begin').addEventListener('click', () => this.beginAdventure());
        // Spending Additional Points: -/+ buttons per score, plus build/clear shortcuts.
        this.dom.creationBody.addEventListener('click', (e) => {
            const button = e.target.closest('button[data-action]');
            if (!button) return;
            const { action, key } = button.dataset;
            let changed = false;
            if (action === 'raise') changed = raiseScore(this.hero, key);
            if (action === 'lower') changed = lowerScore(this.hero, key);
            if (action === 'build') changed = !!applyClassBuild(this.hero);
            if (action === 'calling' && key !== this.hero.calling) {
                setCalling(this.hero, key);
                this.setHeroModel();
                changed = true;
            }
            if (action === 'clear') changed = !!clearPoints(this.hero);
            this.audio.play(changed ? 'step' : 'denied');
            this.hero.health = this.hero.maxHealth; // stamina changes max health while creating
            this.unspentWarned = false;
            this.renderCreation(button.dataset.focus);
            this.updateHud();
        });
        document.getElementById('creation-load').addEventListener('click', () => this.toggleMenu(true));
        document.getElementById('menu-resume').addEventListener('click', () => this.toggleMenu(false));
        document.getElementById('menu-new').addEventListener('click', () => this.newGame());
        this.dom.menuSlots.addEventListener('click', (e) => {
            const button = e.target.closest('button[data-slot]');
            if (!button) return;
            if (button.dataset.op === 'save') this.saveGame(button.dataset.slot);
            else this.loadGame(button.dataset.slot);
        });
        // Browsers only start audio after a user gesture.
        window.addEventListener('pointerdown', () => this.audio.unlock());
        this.updateSoundLabel();
    }

    onKeyDown(e) {
        this.audio.unlock();
        if (e.code === 'KeyM') {
            this.audio.toggleMute();
            this.updateSoundLabel();
            return;
        }
        if (this.menuOpen) {
            if (e.code === 'Escape') this.toggleMenu(false);
            return;
        }
        if (this.boxesOpen) {
            if (e.code === 'Escape' || e.code === 'KeyO' || e.code === 'Enter') this.toggleBoxes(false);
            e.preventDefault();
            return;
        }
        if (this.inventoryOpen) {
            this.inventoryKey(e);
            return;
        }
        if (e.code === 'Escape' && !this.shopOpen && !this.sheetOpen) {
            this.toggleMenu(true);
            return;
        }
        if (this.creating) {
            if (e.code === 'KeyR') this.rerollHero();
            if (e.code === 'Enter') this.beginAdventure();
            if (e.code === 'Enter' || e.code === 'KeyR') e.preventDefault();
            return; // other keys (Tab, Space on a focused button) keep their normal meaning here
        }
        if (this.shopOpen) {
            if (e.code === 'Escape' || e.code === 'KeyE') this.closeShop();
            const index = e.key.length === 1 ? offerIndex(e.key) : null;
            if (index !== null && index < this.offers.length) this.buyItem(index);
            e.preventDefault();
            return;
        }
        if (this.sheetOpen) {
            if (e.code === 'Escape' || e.code === 'KeyC') this.toggleSheet(false);
            e.preventDefault();
            return;
        }
        if (this.transitioning) return;
        if (e.code === 'KeyR' && this.dead) location.reload();
        if (e.code === 'KeyC') return this.toggleSheet(true);
        if (e.code === 'KeyI' || e.code === 'Tab') {
            e.preventDefault();
            return this.toggleInventory(true);
        }
        const slot = hotbarSlotForKey(e.code);
        if (slot !== null) return this.useHotbar(slot); // some things (smelling salts) work while held
        if (this.time < this.stunnedUntil) return; // reeling from a massive blow
        if (e.code === 'KeyF') return this.throwCaltrop();
        if (e.code === 'KeyT') return this.setTrap();
        if (e.code === 'KeyP') return this.pray();
        if (e.code === 'KeyZ') return this.castMysticBolt();
        if (e.code === 'KeyX') return this.castFlameSpurt();
        if (e.code === 'KeyH') return this.layOnHands();
        if (e.code === 'KeyO') return this.openBoxes();
        if (e.code === 'KeyQ') this.drinkPotion();
        if (e.code === 'KeyE') this.interact();
        if (e.code === 'Space') {
            e.preventDefault();
            this.playerAttack();
            return;
        }
        if (!DIRECTIONS[e.code]) return;
        e.preventDefault();
        if (!this.heldKeys.includes(e.code)) this.heldKeys.push(e.code);
        if (!this.move) this.tryMove(...DIRECTIONS[e.code]); // respond to quick taps too
    }

    loadTexture(url) {
        const texture = new THREE.TextureLoader().load(url);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
        return texture;
    }

    // ---- The hero: persists from level to level ----

    createHero() {
        this.hero = this.newHero();
        this.setHeroModel();
        this.totalKills = 0;
        this.attackReadyAt = 0;
        this.lastHitAt = -Infinity;
        this.stunnedUntil = 0;
        this.regenTimer = 0;
        this.dead = false;
        this.facing = 0; // target heading in radians; 0 faces +z (towards the default camera)
        this.facingDir = [0, 1]; // grid direction the warrior faces; Space attacks this square
    }

    // A freshly rolled DragonSpawn character, plus the game's own state (current health, draughts).
    newHero(calling = 'warrior') {
        const hero = rollCharacter(Math.random, calling);
        hero.health = hero.maxHealth;
        hero.potions = 1;
        hero.caltrops = 0;
        hero.snares = 0;
        return this.normalizeHero(hero);
    }

    // (Re)builds the hero's 3D model for the current class, keeping its place in the world.
    setHeroModel() {
        const old = this.player;
        this.warrior = createWarrior({ torchRadius: lightRadius(this.hero) * SQUARE_SIZE, calling: this.hero.calling, weapon: this.hero.weapon });
        this.player = this.warrior.group;
        if (old) {
            this.player.position.copy(old.position);
            this.player.rotation.copy(old.rotation);
            this.scene.remove(old);
        }
        this.scene.add(this.player);
    }

    // Old saves predate classes and spells: they were all warriors.
    normalizeHero(hero) {
        hero.calling ??= 'warrior';
        hero.weapon ??= CALLINGS[hero.calling].weapon;
        hero.fatigue ??= FATIGUE.rested;
        hero.casts ??= {};
        hero.achievements ??= {};
        hero.boxes ??= [];
        hero.items ??= [];
        hero.enchant ??= 0;
        hero.stats ??= {};
        hero.flasks ??= {};
        hero.armorEnchant ??= 0;
        return normalizeInventory(hero); // the bag and the hot list
    }

    // ---- Character creation and the character sheet ----

    showCreation() {
        this.creating = true;
        this.renderCreation();
        this.dom.creation.hidden = false;
    }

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
        const missingStart = calling.skills
            .filter((key) => skillLevel(hero, key) === 0)
            .map((key) => `${SKILLS[key].short} (needs ${missingPrerequisites(SKILLS[key], 1, hero.scores, hero).join(', ')})`);
        if (missingStart.length) classes.append(el('p', 'points-warning', `Not yet trained: ${missingStart.join('; ')}. Raise those scores, or roll again.`));

        this.dom.creationBody.replaceChildren(intro, classes, summary, this.characterSheet({ showBase: true, allocate: true }));
        // Keep keyboard focus on the button that was pressed (the panel is rebuilt on every change).
        if (focus) this.dom.creationBody.querySelector(`[data-focus="${focus}"]`)?.focus();
    }

    rerollHero() {
        this.hero = this.newHero(this.hero.calling);
        this.audio.play('coin');
        this.renderCreation();
        this.updateHud();
    }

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
        this.log(`${this.hero.name} enters the dungeon. Find the stairs down, guarded by a troll.`);
        const tips = [];
        if (skillLevel(this.hero, 'magecraft')) tips.push('Z casts Mystic Bolt');
        if (skillLevel(this.hero, 'fireControl')) tips.push('X casts Flame Spurt');
        if (skillLevel(this.hero, 'prayer')) tips.push('P turns the unholy');
        if (skillLevel(this.hero, 'divineHealing')) tips.push('H heals');
        if (tips.length) this.log(`${tips.join(', ')}. Spells and prayers tire you; rest to recover.`);
        this.log('Press C for your character sheet, M to mute.');
        this.achieve('welcome');
        this.updateHud();
    }

    toggleSheet(open) {
        this.sheetOpen = open;
        if (open) {
            this.heldKeys = [];
            this.dom.sheetBody.replaceChildren(this.characterSheet({ showBase: false }));
        } else {
            this.lastFrame = performance.now();
        }
        this.dom.sheet.hidden = !open;
    }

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
            if (state.level < skill.maxLevel && missing.length) next += ` · needs ${missing.join(', ')}`;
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
    }

    // ---- Levels: everything below lives in this.levelGroup and is rebuilt on each descent ----

    // Builds a level: a new random one, or (when loading) exactly the saved one.
    startLevel(depth, saved = null) {
        if (this.levelGroup) this.disposeLevel();
        this.levelGroup = new THREE.Group();
        this.scene.add(this.levelGroup);
        this.depth = depth;

        // Fog of war: every map piece belongs to one or more regions (a whole room, or a single
        // corridor square) and stays hidden until one of those regions is revealed.
        this.instanced = []; // [{ mesh, pieces: [{ matrix, cells, regions, removed }] }]
        this.cellObjects = []; // ramps, risers, dressing: [{ object, cells, regions, update? }]
        this.fadeables = []; // things that turn see-through when they block the view: [{ object, box, faded }]
        this.wards = [];
        this.revealed = new Set();
        this.visibleCells = new Set(); // "i,j" squares shown in 3D right now
        this.doorPanels = new Map(); // door edge key -> its two leaves (removed once walked through)
        this.torches = [];
        this.events = []; // scheduled callbacks: { at, run }
        this.monsters = [];
        this.items = [];
        this.remains = []; // slain monsters' bodies, waiting to be searched
        this.searchables = []; // furniture that can be searched (decor.js props)
        this.traps = [];
        this.projectiles = [];
        this.effects = []; // spell effects: { group, update(dt) -> alive }
        this.fires = []; // Flame Spurt burning on a square: { i, j, until, nextBurn, burn }
        this.levelKills = saved?.levelKills ?? 0;
        this.move = null;
        this.heldKeys = [];

        if (saved) {
            this.dungeon = { ...saved.dungeon, doorEdges: new Set(saved.dungeon.doorEdges) };
            this.cell = { ...saved.cell };
            this.plan = saved.plan;
        } else {
            this.dungeon = generateDungeon();
            const startRoom = this.dungeon.rooms[0];
            this.cell = { i: startRoom.x + (startRoom.width >> 1), j: startRoom.y + (startRoom.height >> 1) };
            this.plan = planLevel(this.dungeon, 0, this.cell);
        }
        this.roomIndex = roomIndexGrid(this.dungeon);
        const half = (this.dungeon.gridSize * SQUARE_SIZE) / 2;
        this.toWorld = (v) => v * SQUARE_SIZE - half; // vertex units -> world coordinates

        // Safe rooms: the merchant's, and sometimes one more (never the troll's).
        if (!this.plan.safeRooms) {
            const safe = this.plan.shopRoom !== null ? [this.plan.shopRoom] : [];
            const others = this.dungeon.rooms.map((_, n) => n).filter((n) => n !== this.plan.bossRoom && n !== this.plan.startRoom && !safe.includes(n));
            if (others.length && (Math.random() < SECOND_SAFE_ROOM_CHANCE || !safe.length)) safe.push(others[Math.floor(Math.random() * others.length)]);
            this.plan.safeRooms = safe;
        }
        this.levelStartTime = this.time;
        this.levelDamage = 0;
        // The market (the shop room): five merchants' stalls and the Training Guild's doorway.
        if (this.plan.shopRoom !== null && !this.plan.market) this.plan.market = planMarket(this.dungeon, this.plan.shopRoom);
        // Height and dressing (older saves get them now, kept clear of anything already standing).
        const keep = [[this.cell.i, this.cell.j]];
        for (const m of this.plan.market?.merchants ?? []) keep.push([m.i, m.j]);
        for (const [i, j] of this.plan.market?.guild?.cells ?? []) keep.push([i, j], [i - this.plan.market.guild.dir[0], j - this.plan.market.guild.dir[1]]);
        for (const thing of [...(saved?.monsters ?? []), ...(saved?.items ?? []), ...(saved?.traps ?? [])]) keep.push([thing.i, thing.j]);
        this.plan.terrain ??= planTerrain(this.dungeon, this.plan);
        this.plan.decor ??= planDecor(this.dungeon, this.plan, keep);
        this.dungeon.blocked = new Set(this.plan.decor.blocked.map(([i, j]) => cellKey(i, j)));
        this.pools = new Set(this.plan.decor.pools.map(([i, j]) => cellKey(i, j)));
        this.heights = computeHeights(this.dungeon, this.plan.terrain, this.plan.decor.pools);
        this.plan.litRooms ??= this.dungeon.rooms
            .map((_, n) => n)
            .filter((n) => n === this.plan.bossRoom || n === this.plan.shopRoom || Math.random() < TORCH_ROOM_CHANCE);
        this.createFloorPlan();
        this.createTorches();
        this.parchment = createParchmentMap({ dungeon: this.dungeon, plan: this.plan, squareSize: SQUARE_SIZE, renderer: this.renderer });
        this.parchment.mesh.position.y = lowestFloor(this.heights) - 0.04; // just under every floor
        this.levelGroup.add(this.parchment.mesh);
        this.createDecor();
        this.createProps();
        this.createSafeWards();
        if (saved) {
            this.createMonsters(saved.monsters);
            for (const { kind, amount, i, j, potionType } of saved.items) this.addItem(kind, i, j, amount, potionType ?? 'healing');
            for (const { i, j } of saved.traps) this.addTrap(i, j);
            for (const { i, j, name, find } of saved.remains ?? []) this.addRemains(i, j, name, find);
            for (const region of saved.revealed) this.reveal(region, { quiet: true });
            for (const key of saved.openDoors) this.openDoor(key);
        } else {
            this.createMonsters();
            this.createItems();
            const flask = itemBonus(this.hero, 'startPotions');
            if (flask && depth > 1) {
                this.hero.potions += flask;
                this.log('Your hip flask has somehow refilled itself. You decide not to ask.', 'good');
            }
        }
        this.placeHero();
        this.updateHud();
        this.precompileLevel();
    }

    // Compiles every shader the level needs now, while it loads (about a tenth of a second).
    // three.js otherwise compiles a shader the first time each kind of thing comes into view, which
    // froze the game for up to a second mid-walk. Models and their textures are sent to the GPU
    // afterwards, in the background (queueWarmUp): uploading all ~250 textures here blocked loading
    // for 20 seconds or more.
    precompileLevel() {
        const hidden = [];
        this.scene.traverse((object) => {
            if (!object.visible) {
                hidden.push(object);
                object.visible = true;
            }
        });
        this.renderer.compile(this.scene, this.camera);
        for (const object of hidden) object.visible = false;
        this.queueWarmUp();
    }

    // The first time a model is drawn, the GPU driver also does work of its own (its geometry is
    // sent over, its shaders finished), which hitched the game for 0.1-0.5 s at a time. Drawing a
    // whole warm-up frame at load took seconds, so instead one copy of each geometry (shaders are
    // already compiled above) is drawn in the background, one a frame (warmUpStep).
    queueWarmUp() {
        const seen = new Set();
        this.warmQueue = [];
        this.scene.traverse((object) => {
            if (object.isLight) object.layers.enable(WARM_LAYER); // lit as in the real frame
            if (!object.isMesh && !object.isPoints) return;
            const id = `${object.geometry?.uuid}|${object.isSkinnedMesh ? 's' : object.isInstancedMesh ? 'i' : ''}`;
            if (seen.has(id)) return;
            seen.add(id);
            this.warmQueue.push(object);
        });
        this.warmCamera ??= new THREE.PerspectiveCamera();
        this.warmCamera.layers.set(WARM_LAYER);
    }

    // Draws a queued model into a single pixel of the screen (the real frame, drawn straight after,
    // covers it): one a frame, a few more while frames are quick, until the queue is empty.
    warmUpStep() {
        if (!this.warmQueue?.length) return;
        const started = performance.now();
        const renderer = this.renderer;
        this.warmCamera.copy(this.camera, false);
        this.warmCamera.layers.set(WARM_LAYER);
        const shadows = renderer.shadowMap.autoUpdate;
        renderer.shadowMap.autoUpdate = false; // the shadow pass would redraw the whole level
        renderer.setScissorTest(true);
        renderer.setScissor(0, 0, 1, 1);
        for (let drawn = 0; this.warmQueue.length && drawn < 4 && (drawn === 0 || performance.now() - started < WARM_BUDGET_MS); drawn++) {
            const object = this.warmQueue.pop();
            let attached = false;
            for (let o = object; o; o = o.parent) if (o === this.scene) attached = true;
            if (!attached) continue; // gone since (a monster that died, a level that ended)
            const saved = [];
            for (let o = object; o; o = o.parent) {
                saved.push([o, o.visible]);
                o.visible = true;
            }
            const culled = object.frustumCulled;
            const count = object.isInstancedMesh ? object.count : null;
            object.frustumCulled = false;
            if (count === 0) object.count = 1;
            object.layers.enable(WARM_LAYER);
            renderer.render(this.scene, this.warmCamera);
            object.layers.disable(WARM_LAYER);
            object.frustumCulled = culled;
            if (count === 0) object.count = 0;
            for (const [o, visible] of saved) o.visible = visible;
        }
        renderer.setScissorTest(false);
        renderer.shadowMap.autoUpdate = shadows;
    }

    openDoor(key) {
        const leaves = this.doorPanels.get(key);
        if (!leaves || leaves[0].removed) return false;
        for (const leaf of leaves) leaf.removed = true;
        return true;
    }

    // Frees the GPU resources of the previous level. Shared map materials and the preloaded models'
    // geometry and materials (flagged userData.shared, see models.js) are kept for the next level.
    disposeLevel() {
        const shared = new Set(Object.values(this.materials));
        this.levelGroup.traverse((object) => {
            if (object.geometry && !object.geometry.userData.shared) object.geometry.dispose();
            const materials = Array.isArray(object.material) ? object.material : [object.material];
            for (const m of materials) if (m && !shared.has(m) && !m.userData.shared) m.dispose();
            if (object.isInstancedMesh) object.dispose();
            if (object.isSkinnedMesh) object.skeleton.dispose();
        });
        this.parchment.dispose();
        this.scene.remove(this.levelGroup);
    }

    placeHero() {
        this.player.position.copy(this.cellToWorld(this.cell.i, this.cell.j));
        this.controls.target.copy(this.player.position);
        this.camera.position.copy(this.player.position).add(CAMERA_OFFSET);
        this.revealAround(this.cell.i, this.cell.j);
        this.refreshView();
    }

    descend() {
        this.transitioning = true;
        this.audio.play('descend');
        this.rollAdvancement(); // the end of an adventure is when the book checks for advancement
        this.dom.fade.classList.add('active');
        if (this.levelKills === 0) this.achieve('pacifist');
        if (this.time - this.levelStartTime < 90) this.achieve('speedrun');
        setTimeout(() => {
            this.startLevel(this.depth + 1);
            const depthAchievements = { 2: 'depth2', 3: 'depth3', 5: 'depth5', 8: 'depth8', 10: 'depth10' };
            if (depthAchievements[this.depth]) this.achieve(depthAchievements[this.depth]);
            this.log(`You descend to depth ${this.depth}. The air grows colder...`);
            if (writeSave('auto', this.snapshot())) this.log('Game autosaved.');
            this.dom.fade.classList.remove('active');
            this.transitioning = false;
        }, FADE_SECONDS * 1000);
    }

    regionOf(i, j) {
        const room = this.roomIndex[i][j];
        return room >= 0 ? `room:${room}` : `cell:${i},${j}`;
    }

    // One InstancedMesh per kit part (a part is a geometry with its materials); every placement
    // shares it. Only pieces in sight are drawn: refreshView packs them at the front and sets the
    // instance count, so hidden pieces cost nothing. Each piece belongs to the regions of the
    // squares it borders and is never shown before one of them is explored.
    // Walls, posts and doors (fadeable) also get a translucent twin: pieces standing between the
    // camera and the hero are drawn there instead, at SEE_THROUGH_OPACITY (see updateSeeThrough).
    addInstanced(parts, placements, { castShadow = true, fadeable = castShadow } = {}) {
        if (placements.length === 0) return [];
        const dummy = new THREE.Object3D();
        // The parts' combined bounds, for testing which pieces block the camera.
        const bounds = new THREE.Box3();
        for (const { geometry } of parts) {
            if (!geometry.boundingBox) geometry.computeBoundingBox();
            bounds.union(geometry.boundingBox);
        }
        const pieces = placements.map(({ x, y, z, rotY = 0, cells }) => {
            dummy.position.set(x, y, z);
            dummy.rotation.set(0, rotY, 0);
            dummy.updateMatrix();
            const regions = [...new Set(cells.map(([i, j]) => this.regionOf(i, j)))];
            const box = fadeable ? bounds.clone().applyMatrix4(dummy.matrix) : null;
            return { matrix: dummy.matrix.clone(), cells: cells.map(([i, j]) => cellKey(i, j)), regions, removed: false, shown: false, faded: false, box };
        });
        for (const { geometry, material } of parts) {
            const mesh = new THREE.InstancedMesh(geometry, material, pieces.length);
            mesh.count = 0;
            mesh.frustumCulled = false; // bounds would be computed from the packed instances
            mesh.castShadow = castShadow;
            mesh.receiveShadow = true;
            let twin = null;
            if (fadeable) {
                const seeThrough = [material].flat().map((m) => {
                    const copy = m.clone();
                    Object.assign(copy, { transparent: true, opacity: SEE_THROUGH_OPACITY, depthWrite: false });
                    copy.userData.shared = false;
                    return copy;
                });
                twin = new THREE.InstancedMesh(geometry, seeThrough.length === 1 ? seeThrough[0] : seeThrough, pieces.length);
                twin.count = 0;
                twin.frustumCulled = false;
                twin.castShadow = castShadow; // still blocks the torch's light
                this.levelGroup.add(twin);
            }
            this.instanced.push({ mesh, pieces, twin });
            this.levelGroup.add(mesh);
        }
        return pieces;
    }

    // Registers something (already placed in the world) that turns see-through when it blocks the
    // camera's view of the hero. Its bounds are taken once, where it stands.
    addFadeable(object) {
        object.updateMatrixWorld(true);
        const entry = { object, box: new THREE.Box3().setFromObject(object), faded: false };
        this.fadeables.push(entry);
        return entry;
    }

    // Whether an object and all its parents are visible.
    shownInWorld(object) {
        for (let o = object; o; o = o.parent) if (!o.visible) return false;
        return true;
    }

    // Swaps an object's meshes to their own see-through copies of their materials, or back.
    setFaded(entry, faded) {
        entry.faded = faded;
        entry.object.traverse((o) => {
            if (!o.isMesh) return;
            if (faded) {
                o.userData.solidMaterial = o.material;
                o.userData.fadedMaterial ??= [o.material].flat().map((m) => {
                    const copy = m.clone();
                    Object.assign(copy, { transparent: true, opacity: Math.min(m.opacity ?? 1, SEE_THROUGH_OPACITY), depthWrite: false });
                    copy.userData.shared = false;
                    return copy;
                });
                o.material = o.userData.fadedMaterial.length === 1 ? o.userData.fadedMaterial[0] : o.userData.fadedMaterial;
            } else if (o.userData.solidMaterial) {
                o.material = o.userData.solidMaterial;
            }
        });
    }

    // Writes an instanced mesh's pieces: shown ones into the solid mesh, or into the translucent
    // twin while they block the camera's view of the hero.
    packInstanced({ mesh, pieces, twin }) {
        let solid = 0;
        let faded = 0;
        for (const piece of pieces) {
            if (!piece.shown) continue;
            if (twin && piece.faded) twin.setMatrixAt(faded++, piece.matrix);
            else mesh.setMatrixAt(solid++, piece.matrix);
        }
        mesh.count = solid;
        mesh.instanceMatrix.needsUpdate = true;
        if (twin) {
            twin.count = faded;
            twin.instanceMatrix.needsUpdate = true;
        }
    }

    // Each frame: which walls stand between the camera and the hero? Rays run from the camera to
    // the hero's head, chest, feet and either side; any wall piece they pass through (bounds padded a little)
    // turns see-through, and turns solid again once it no longer blocks.
    updateSeeThrough() {
        if (!this.instanced?.length) return;
        // With an invalid camera or hero position every ray would miss and the walls would flicker
        // solid; keep this frame's fading as it was instead.
        if (!isFinitePoint(this.camera.position) || !isFinitePoint(this.player.position)) return;
        const origin = this.camera.position;
        // Head, chest and feet, plus either side of the hero (along the camera's right), so the
        // see-through gap is wider than one wall tile.
        const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0).setY(0).normalize();
        const targets = [
            ...[1.7, 1.0, 0.3].map((h) => this.player.position.clone().add(new THREE.Vector3(0, h, 0))),
            ...[-1.1, 1.1].map((side) => this.player.position.clone().add(new THREE.Vector3(0, 1.0, 0)).addScaledVector(right, side)),
        ];
        const rays = targets.map((t) => ({ ray: new THREE.Ray(origin.clone(), t.clone().sub(origin).normalize()), distance: origin.distanceTo(t) }));
        const hit = new THREE.Vector3();
        const padded = new THREE.Box3();
        for (const entry of this.instanced) {
            if (!entry.twin) continue;
            let changed = false;
            for (const piece of entry.pieces) {
                let faded = false;
                if (piece.shown) {
                    padded.copy(piece.box).expandByScalar(0.15);
                    faded = rays.some(({ ray, distance }) => ray.intersectBox(padded, hit) && origin.distanceTo(hit) < distance - 0.3);
                }
                if (faded !== piece.faded) {
                    piece.faded = faded;
                    changed = true;
                }
            }
            if (changed) this.packInstanced(entry);
        }
        // Everything else in the way (a banner on the near wall, a bookcase, a merchant and their
        // stall, the guild's doorway) fades too.
        for (const entry of this.fadeables) {
            const faded = this.shownInWorld(entry.object) && rays.some(({ ray, distance }) => ray.intersectBox(entry.box, hit) && origin.distanceTo(hit) < distance - 0.3);
            if (faded !== entry.faded) this.setFaded(entry, faded);
        }
    }

    // The kit's parts, or plain boxes if the kit failed to load.
    kitParts(path, fallback) {
        return isLoaded(path) ? getMeshParts(path) : [fallback()];
    }

    // A room's theme (decor.js), or the plain hall look for corridors.
    themeOf(i, j) {
        const room = this.roomIndex[i]?.[j] ?? -1;
        return room >= 0 ? (this.plan.decor?.themes[room] ?? 'hall') : 'hall';
    }

    // The kit's parts with their materials tinted for a theme (one set of copies per theme per level).
    themedParts(parts, theme, which) {
        const tint = THEMES[theme]?.[which] ?? 0xffffff;
        if (tint === 0xffffff) return parts;
        this.themeParts ??= new Map();
        const cacheKey = `${theme}:${which}:${parts[0]?.geometry.uuid}`;
        if (!this.themeParts.has(cacheKey)) {
            const color = new THREE.Color(tint);
            this.themeParts.set(cacheKey, parts.map(({ geometry, material }) => ({
                geometry,
                material: [material].flat().map((m) => {
                    const copy = m.clone();
                    copy.color.multiply(color);
                    copy.userData.shared = false;
                    return copy;
                }).reduce((all, m, k, list) => (list.length === 1 ? m : list), null),
            })));
        }
        return this.themeParts.get(cacheKey);
    }

    // Lowest floor height among the squares a wall, post or door borders.
    baseOf(cells) {
        return Math.min(...cells.map(([i, j]) => Math.min(...cornerHeights(this.dungeon, this.heights, i, j))));
    }

    // Something that isn't instanced (a ramp, a riser, a piece of dressing), shown like the map
    // pieces: once one of its squares is explored, in 3D while one of them is in sight.
    addCellObject(object, cells, update = null) {
        this.levelGroup.add(object);
        object.visible = false;
        const keys = cells.map(([i, j]) => cellKey(i, j));
        const regions = [...new Set(cells.map(([i, j]) => this.regionOf(i, j)))];
        const entry = { object, cells: keys, regions, update };
        this.cellObjects.push(entry);
        return entry;
    }

    createFloorPlan() {
        const { dungeon, toWorld, materials, heights } = this;
        const { walls, doors, posts } = buildEdges(dungeon);
        const { stairs } = this.plan;
        const floorParts = this.kitParts(KIT.floor, () => ({
            geometry: new THREE.BoxGeometry(SQUARE_SIZE, FLOOR_THICKNESS, SQUARE_SIZE),
            material: materials.floor,
        }));
        const wallParts = this.kitParts(KIT.wall, () => ({
            geometry: new THREE.BoxGeometry(WALL_TILE, WALL_TILE, WALL_THICKNESS),
            material: materials.wall,
        }));
        const wallMaterial = [wallParts[0].material].flat();
        const postMaterial = wallMaterial.find((m) => m.name === 'Wall_Dark') ?? wallMaterial[0];
        const rampMaterial = [floorParts[0].material].flat()[0];

        // Floors: a kit tile per flat square at its height, themed by room. Sloping corridor squares
        // get a tilted tile whose corners meet their neighbours (no tile on the stairwell).
        const floorsByTheme = new Map();
        dungeon.grid.forEach((column, i) =>
            column.forEach((tile, j) => {
                if (tile === EMPTY || (i === stairs.i && j === stairs.j)) return;
                const corners = cornerHeights(dungeon, heights, i, j);
                if (isSloped(corners)) return this.addRamp(i, j, corners, rampMaterial, this.themedParts(floorParts, this.themeOf(i, j), 'floor'));
                const theme = this.themeOf(i, j);
                if (!floorsByTheme.has(theme)) floorsByTheme.set(theme, []);
                floorsByTheme.get(theme).push({ x: toWorld(i + 0.5), y: heights[i][j] - FLOOR_THICKNESS / 2, z: toWorld(j + 0.5), cells: [[i, j]] });
            })
        );
        for (const [theme, floors] of floorsByTheme) this.addInstanced(this.themedParts(floorParts, theme, 'floor'), floors, { castShadow: false });

        // Risers: the stone face where a dais or a pool changes the floor's height inside a room.
        for (let i = 0; i < dungeon.gridSize; i++) {
            for (let j = 0; j < dungeon.gridSize; j++) {
                for (const [di, dj] of [[1, 0], [0, 1]]) {
                    if (dungeon.grid[i][j] !== ROOM || dungeon.grid[i + di]?.[j + dj] !== ROOM) continue;
                    const a = heights[i][j];
                    const b = heights[i + di][j + dj];
                    if (Math.abs(a - b) < 0.05) continue;
                    const rise = Math.abs(a - b);
                    const riser = new THREE.Mesh(new THREE.BoxGeometry(di ? 0.08 : SQUARE_SIZE, rise, dj ? 0.08 : SQUARE_SIZE), postMaterial);
                    riser.position.set(toWorld(i + 0.5 + di * 0.5), Math.min(a, b) + rise / 2, toWorld(j + 0.5 + dj * 0.5));
                    riser.receiveShadow = true;
                    this.addCellObject(riser, [[i, j], [i + di, j + dj]]);
                }
            }
        }

        // Walls: kit tiles centred on square edges, WALL_COURSES high from the lowest floor they
        // border, tinted for the room they face. Doorways keep only the upper courses.
        const tileAt = ({ x, z, alongZ, cells }, course, offset = 0, y = (course + 0.5) * WALL_TILE) => ({
            x: toWorld(x) + (alongZ ? 0 : offset),
            y: this.baseOf(cells) + y,
            z: toWorld(z) + (alongZ ? offset : 0),
            rotY: alongZ ? Math.PI / 2 : 0,
            cells,
        });
        const courses = [...Array(WALL_COURSES).keys()];
        const wallsByTheme = new Map();
        const wallTheme = (cells) => {
            const inRoom = cells.find(([i, j]) => this.roomIndex[i][j] >= 0);
            return inRoom ? this.themeOf(...inRoom) : 'hall';
        };
        for (const w of walls) {
            const theme = wallTheme(w.cells);
            if (!wallsByTheme.has(theme)) wallsByTheme.set(theme, []);
            wallsByTheme.get(theme).push(...courses.map((c) => tileAt(w, c)));
        }
        for (const d of doors) wallsByTheme.get('hall')?.push(...courses.slice(1).map((c) => tileAt(d, c))) ?? wallsByTheme.set('hall', courses.slice(1).map((c) => tileAt(d, c)));
        for (const [theme, tiles] of wallsByTheme) this.addInstanced(this.themedParts(wallParts, theme, 'wall'), tiles);

        // Corner posts close the gaps where tiles meet at outside corners. They stand a hair proud of
        // the tiles' faces so the two never share a plane (no z-fighting).
        // (Tinted like the walls they join, so they don't stand out as stripes.)
        const postParts = [{ geometry: new THREE.BoxGeometry(WALL_THICKNESS + 0.03, WALL_HEIGHT, WALL_THICKNESS + 0.03), material: postMaterial }];
        const postsByTheme = new Map();
        for (const p of posts) {
            const theme = wallTheme(p.cells);
            if (!postsByTheme.has(theme)) postsByTheme.set(theme, []);
            postsByTheme.get(theme).push({ x: toWorld(p.x), y: this.baseOf(p.cells) + WALL_HEIGHT / 2, z: toWorld(p.z), cells: p.cells });
        }
        for (const [theme, list] of postsByTheme) this.addInstanced(this.themedParts(postParts, theme, 'wall'), list);

        // Doors: a pair of leaves filling the 2 m doorway, mirrored so the pair is symmetric from
        // either side (hinges outside, handles meeting in the middle). A box shows its back face
        // un-mirrored, so the right leaf's back face (-z, vertices 20-23) is flipped, and the left
        // leaf flips everything but its back face.
        const leafOffset = DOOR_LEAF / 2 + 0.01;
        const flipU = (geometry, keep) => {
            const uv = geometry.attributes.uv;
            for (let k = 0; k < uv.count; k++) if (keep(k)) uv.setX(k, 1 - uv.getX(k));
            return geometry;
        };
        const backFace = (k) => k >= 20 && k < 24;
        const rightLeaf = flipU(new THREE.BoxGeometry(DOOR_LEAF, DOOR_HEIGHT, 0.12), backFace);
        const leftLeaf = flipU(new THREE.BoxGeometry(DOOR_LEAF, DOOR_HEIGHT, 0.12), (k) => !backFace(k));
        const lefts = this.addInstanced([{ geometry: leftLeaf, material: materials.door }], doors.map((d) => tileAt(d, 0, -leafOffset, DOOR_HEIGHT / 2)));
        const rights = this.addInstanced([{ geometry: rightLeaf, material: materials.door }], doors.map((d) => tileAt(d, 0, leafOffset, DOOR_HEIGHT / 2)));
        doors.forEach(({ cells: [[i1, j1], [i2, j2]] }, index) => {
            this.doorPanels.set(edgeKey(i1, j1, i2, j2), [lefts[index], rights[index]]);
        });
        this.wallEdges = walls;
    }

    // A sloping corridor square. With the kit loaded, it is a copy of the kit's floor tile bent onto
    // the slope: every vertex is raised by the four corner heights blended across the square, so
    // the ramp has the same stone slabs as the flat floors. Without it, a plain sloping surface.
    addRamp(i, j, [h00, h10, h01, h11], material, kitParts = null) {
        if (isLoaded(KIT.floor) && kitParts) {
            const tile = new THREE.Group();
            const half = SQUARE_SIZE / 2;
            for (const { geometry, material: partMaterial } of kitParts) {
                const bent = geometry.clone();
                bent.userData.shared = false; // this copy belongs to the level
                const position = bent.attributes.position;
                for (let k = 0; k < position.count; k++) {
                    const u = THREE.MathUtils.clamp((position.getX(k) + half) / SQUARE_SIZE, 0, 1);
                    const v = THREE.MathUtils.clamp((position.getZ(k) + half) / SQUARE_SIZE, 0, 1);
                    const lift = (h00 * (1 - u) + h10 * u) * (1 - v) + (h01 * (1 - u) + h11 * u) * v;
                    position.setY(k, position.getY(k) - FLOOR_THICKNESS / 2 + lift);
                }
                position.needsUpdate = true;
                bent.computeVertexNormals();
                bent.computeBoundingSphere();
                const mesh = new THREE.Mesh(bent, partMaterial);
                mesh.receiveShadow = true;
                tile.add(mesh);
            }
            tile.position.set(this.toWorld(i + 0.5), 0, this.toWorld(j + 0.5));
            this.addCellObject(tile, [[i, j]]);
            return;
        }
        const x0 = this.toWorld(i);
        const x1 = this.toWorld(i + 1);
        const z0 = this.toWorld(j);
        const z1 = this.toWorld(j + 1);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute([x0, h00, z0, x0, h01, z1, x1, h10, z0, x1, h11, z1], 3));
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 0, 1, 1], 2));
        geometry.setIndex([0, 1, 2, 2, 1, 3]);
        geometry.computeVertexNormals();
        const ramp = new THREE.Mesh(geometry, material);
        ramp.receiveShadow = true;
        this.addCellObject(ramp, [[i, j]]);
    }

    // The rooms' dressing: furniture and pieces (decor.js), pools of standing water, a fountain's
    // spray, and water dripping from the ceiling in caves, crypts and flooded rooms.
    createDecor() {
        const decor = this.plan.decor;
        for (const placed of decor.props) {
            const piece = PIECES[placed.piece];
            if (!piece) continue;
            const { group, update } = createDecorProp(piece);
            group.position.copy(this.cellToWorld(placed.i, placed.j)).add(new THREE.Vector3(placed.dx, placed.y, placed.dz));
            group.rotation.y = placed.turn;
            this.addCellObject(group, [[placed.i, placed.j]], update);
            this.addFadeable(group); // furniture and wall hangings fade like walls when they block the view
        }
        // Almost everything can be searched (inventory.js SEARCHABLE), once; plan.looted keeps
        // the props already searched (by index), so it is saved with the level.
        this.plan.looted ??= [];
        const looted = new Set(this.plan.looted);
        decor.props.forEach((placed, index) => {
            if (SEARCHABLE[placed.piece] && !looted.has(index)) this.searchables.push({ index, piece: placed.piece, i: placed.i, j: placed.j, name: SEARCHABLE[placed.piece].name });
        });
        for (const [i, j] of decor.pools) {
            const water = createPoolWater();
            water.group.position.copy(this.cellToWorld(i, j)).add(new THREE.Vector3(0, POOL_DEPTH - 0.06, 0));
            this.addCellObject(water.group, [[i, j]], water.update);
        }
        this.dungeon.rooms.forEach((r, n) => {
            if (!THEMES[decor.themes[n]]?.drips) return;
            const floor = [];
            for (let i = r.x; i < r.x + r.width; i++) {
                for (let j = r.y; j < r.y + r.height; j++) if (this.roomIndex[i][j] === n && !this.dungeon.blocked.has(cellKey(i, j))) floor.push([i, j]);
            }
            const spots = [];
            for (let k = 0; k < Math.min(5, Math.ceil(floor.length / 8)); k++) {
                const [i, j] = floor[Math.floor(Math.random() * floor.length)];
                const at = this.cellToWorld(i, j).add(new THREE.Vector3((Math.random() - 0.5) * 1.4, 0, (Math.random() - 0.5) * 1.4));
                spots.push([at.x, this.pools.has(cellKey(i, j)) ? at.y + POOL_DEPTH - 0.05 : at.y, at.z]);
            }
            const ceiling = (this.plan.terrain?.levels[n] ?? 0) + WALL_HEIGHT - 0.1;
            const drips = createDrips(spots, ceiling, () => this.dripSound(n));
            this.addCellObject(drips.group, floor, drips.update);
        });
    }

    dripSound(room) {
        if (this.roomIndex[this.cell.i][this.cell.j] !== room || this.time < (this.nextDripSound ?? 0)) return;
        this.nextDripSound = this.time + 0.6;
        this.audio.play('drip');
    }

    // Wall torches in the lit rooms (always including the troll's), spaced out along the walls
    // that face onto rock. Each burns in the kit torch; the light pool lights the nearest ones.
    createTorches() {
        if (!isLoaded(KIT.torch)) return;
        const lit = new Set(this.plan.litRooms);
        const byRoom = new Map();
        for (const wall of this.wallEdges) {
            if (wall.cells.length !== 1) continue; // only walls with rock behind them
            const [i, j] = wall.cells[0];
            const room = this.roomIndex[i][j];
            if (room < 0 || !lit.has(room)) continue;
            if (!byRoom.has(room)) byRoom.set(room, []);
            byRoom.get(room).push(wall);
        }
        for (const walls of byRoom.values()) {
            const chosen = [];
            for (const wall of walls.sort(() => Math.random() - 0.5)) {
                if (chosen.length >= Math.max(2, Math.round(walls.length / 5))) break;
                if (chosen.some((c) => Math.hypot(c.x - wall.x, c.z - wall.z) < 2.5)) continue;
                chosen.push(wall);
            }
            for (const wall of chosen) this.addTorch(wall);
        }
    }

    addTorch({ x, z, cells: [[i, j]] }) {
        const model = getModel(KIT.torch);
        model.traverse((o) => {
            for (const m of [o.material ?? []].flat()) {
                if (m.name === 'Fire') m.emissive?.setRGB(1, 0.42, 0.08); // flames glow in the dark
            }
        });
        // Face into the room: from the wall line towards the square's centre.
        const inward = new THREE.Vector2(i + 0.5 - x, j + 0.5 - z).normalize();
        const wallX = this.toWorld(x) + inward.x * WALL_THICKNESS / 2;
        const wallZ = this.toWorld(z) + inward.y * WALL_THICKNESS / 2;
        // The bracket reaches 0.29 m back (-z) from the torch's origin.
        const floor = this.floorAt(i, j);
        model.position.set(wallX + inward.x * 0.29, floor + TORCH_HEIGHT, wallZ + inward.y * 0.29);
        model.rotation.y = Math.atan2(inward.x, inward.y);
        model.visible = false;
        this.levelGroup.add(model);
        const flame = new THREE.Vector3(wallX + inward.x * 0.3, floor + TORCH_HEIGHT + 0.8, wallZ + inward.y * 0.3);
        this.torches.push({ model, cell: cellKey(i, j), flame, phase: Math.random() * 10 });
    }

    // Decides what is drawn in 3D: the room you stand in, plus the explored squares your light
    // reaches in a straight line. Everything else explored goes onto the parchment map.
    refreshView() {
        const { i, j } = this.cell;
        const radius = lightRadius(this.hero);
        const visible = new Set([cellKey(i, j)]);
        const room = this.roomIndex[i][j];
        if (room >= 0) {
            const r = this.dungeon.rooms[room];
            for (let x = r.x; x < r.x + r.width; x++) for (let y = r.y; y < r.y + r.height; y++) visible.add(cellKey(x, y));
        }
        const { grid, gridSize } = this.dungeon;
        const reach = Math.ceil(radius); // radii can be fractional (in squares)
        for (let x = Math.max(0, i - reach); x <= Math.min(gridSize - 1, i + reach); x++) {
            for (let y = Math.max(0, j - reach); y <= Math.min(gridSize - 1, j + reach); y++) {
                if (grid[x][y] === EMPTY || !this.revealed.has(this.regionOf(x, y))) continue;
                if (canSee(this.dungeon, this.cell, { i: x, j: y }, radius)) visible.add(cellKey(x, y));
            }
        }
        // Torch-lit rooms can be seen into from afar, wherever there is a straight line of sight.
        let glowing = null;
        for (const n of this.plan.litRooms) {
            const r = this.dungeon.rooms[n];
            if (n === room || !this.revealed.has(`room:${n}`)) continue;
            let seen = false;
            for (let x = r.x; x < r.x + r.width; x++) {
                for (let y = r.y; y < r.y + r.height; y++) {
                    if (canSee(this.dungeon, this.cell, { i: x, j: y }, LIT_SIGHT)) {
                        visible.add(cellKey(x, y));
                        seen = true;
                    }
                }
            }
            const distance = Math.hypot(r.x + r.width / 2 - i, r.y + r.height / 2 - j);
            if (seen && (!glowing || distance < glowing.distance)) glowing = { r, distance };
        }
        if (glowing) {
            const { r } = glowing;
            this.roomFill.position.set(this.toWorld(r.x + r.width / 2), 5, this.toWorld(r.y + r.height / 2));
            this.roomFill.distance = (Math.hypot(r.width, r.height) * SQUARE_SIZE) / 2 + 5;
            this.roomFill.intensity = 3;
        } else {
            this.roomFill.intensity = 0;
        }
        this.visibleCells = visible;

        for (const entry of this.instanced) {
            for (const piece of entry.pieces) {
                piece.shown = !piece.removed && piece.cells.some((c) => visible.has(c)) && piece.regions.some((r) => this.revealed.has(r));
            }
            this.packInstanced(entry);
        }

        for (const entry of this.cellObjects) {
            entry.object.visible = entry.cells.some((c) => visible.has(c)) && entry.regions.some((r) => this.revealed.has(r));
        }

        // The map shows every explored square, even those in view: the 3D floor there covers it,
        // and this way it only changes when new squares are explored (see parchment.js).
        const remembered = new Set();
        for (let x = 0; x < gridSize; x++) {
            for (let y = 0; y < gridSize; y++) {
                if (grid[x][y] !== EMPTY && this.revealed.has(this.regionOf(x, y))) remembered.add(cellKey(x, y));
            }
        }
        this.parchment.update(remembered, this.items.filter((it) => !it.collected));

        // The pooled lights go to the torches in sight nearest the hero.
        const hero = this.cellToWorld(i, j);
        const inSight = this.torches.filter((t) => (t.model.visible = visible.has(t.cell)));
        inSight.sort((a, b) => a.flame.distanceToSquared(hero) - b.flame.distanceToSquared(hero));
        this.torchLights.forEach((light, k) => {
            light.userData.torch = inSight[k] ?? null;
            if (inSight[k]) light.position.copy(inSight[k].flame);
        });
    }

    isVisible(i, j) {
        return this.visibleCells.has(cellKey(i, j));
    }

    inLitRoom(i, j) {
        const room = this.roomIndex[i][j];
        return room >= 0 && this.plan.litRooms.includes(room);
    }

    // Whether the hero can see a square (a monster on it): within reach of the hero's own light, or
    // anywhere in an explored torch-lit room in a straight line.
    heroSees({ i, j }) {
        if (canSee(this.dungeon, this.cell, { i, j }, lightRadius(this.hero))) return true;
        return this.inLitRoom(i, j) && this.revealed.has(this.regionOf(i, j)) && canSee(this.dungeon, this.cell, { i, j }, LIT_SIGHT);
    }

    // Stairs down, the market's merchants and the Training Guild. All appear once their room has
    // been explored.
    createProps() {
        const { stairs, market } = this.plan;
        this.stairsModel = createStairsModel(SQUARE_SIZE);
        this.stairsModel.group.position.copy(this.cellToWorld(stairs.i, stairs.j));
        this.levelGroup.add(this.stairsModel.group);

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
    }

    merchantAt(i, j) {
        return this.plan.market?.merchants.find((m) => m.i === i && m.j === j) ?? null;
    }

    isMerchant(i, j) {
        return !!this.merchantAt(i, j);
    }

    // Standing in front of the guild's doorway (one of its two squares).
    atGuild() {
        const guild = this.plan.market?.guild;
        return !!guild && guild.cells.some(([i, j]) => i === this.cell.i && j === this.cell.j);
    }

    updateProps(dt) {
        const { stairs, market } = this.plan;
        this.stairsModel.group.visible = this.isVisible(stairs.i, stairs.j);
        for (const { ward, room } of this.wards ?? []) {
            ward.visible = this.revealed.has(`room:${room}`) && [...this.visibleCells].some((k) => this.roomIndex[+k.split(',')[0]][+k.split(',')[1]] === room);
            ward.children.forEach((ring, k) => (ring.material.opacity = 0.35 + 0.15 * Math.sin(this.time * 2 + k)));
            ward.rotation.y += dt * 0.2;
        }
        const lit = this.inLitRoom(this.cell.i, this.cell.j) ? 1 : 0;
        this.ambientLit += (lit - this.ambientLit) * Math.min(1, dt * 3);
        this.ambient.color.lerpColors(AMBIENT_DARK.sky, AMBIENT_LIT.sky, this.ambientLit);
        this.ambient.groundColor.lerpColors(AMBIENT_DARK.ground, AMBIENT_LIT.ground, this.ambientLit);
        this.ambient.intensity = THREE.MathUtils.lerp(AMBIENT_DARK.intensity, AMBIENT_LIT.intensity, this.ambientLit);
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
    }

    // E: descend on the stairs, trade with a merchant beside you, or enter the Training Guild.
    interact() {
        if (this.dead) return;
        const { stairs } = this.plan;
        if (this.cell.i === stairs.i && this.cell.j === stairs.j && !this.move) return this.descend();
        const merchant = this.plan.market?.merchants.find((m) => canReach(this.dungeon, this.cell, m));
        if (merchant) return this.openShop(merchant);
        if (this.atGuild()) return this.openGuild();
        this.search();
    }

    // ---- The market and the Training Guild ----

    openShop(merchant) {
        if (this.shopOpen) return;
        this.shopStall = merchant;
        this.face(merchant.i - this.cell.i, merchant.j - this.cell.j);
        this.showShop();
    }

    openGuild() {
        if (this.shopOpen) return;
        this.shopStall = null; // the guild
        this.face(...this.plan.market.guild.dir);
        this.audio.play('door');
        this.showShop();
    }

    showShop() {
        this.shopOpen = true;
        this.heldKeys = [];
        this.audio.play('shopBell');
        this.boughtThisVisit = false;
        this.rollAdvancement();
        this.renderShop();
        this.dom.shop.hidden = false;
    }

    closeShop() {
        if (this.shopOpen && !this.boughtThisVisit) this.achieve('windowShopper');
        this.shopOpen = false;
        this.dom.shop.hidden = true;
        this.lastFrame = performance.now(); // don't count the time spent shopping
    }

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
    }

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
    }

    // Chapter 21: compare floor(uses / level^2) with a d20 for every skill not yet ready.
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
    }

    showToast(title, text) {
        const toast = document.getElementById('toast');
        toast.querySelector('strong').textContent = title;
        toast.querySelector('span').textContent = text;
        this.pulse(toast);
    }

    // ---- Movement and fog of war ----

    // The middle of a square, on its floor (floors are at different heights: see terrain.js).
    cellToWorld(i, j) {
        return new THREE.Vector3(this.toWorld(i + 0.5), this.heights?.[i]?.[j] ?? 0, this.toWorld(j + 0.5));
    }

    floorAt(i, j) {
        return this.heights?.[i]?.[j] ?? 0;
    }

    // The area the player stands in keeps full tint; everything explored elsewhere is dimmed.
    tryMove(di, dj) {
        if (this.dead) return;
        const { i, j } = this.cell;
        this.face(di, dj); // turn even when blocked, so Space can be aimed at walls' neighbours

        // Walking into a monster attacks it; walking into the merchant opens the shop.
        if (this.monsterAt(i + di, j + dj)) return this.playerAttack();
        const merchant = this.merchantAt(i + di, j + dj);
        if (merchant) {
            if (canMove(this.dungeon, i, j, di, dj)) this.openShop(merchant);
            return;
        }
        const guild = this.plan.market?.guild;
        if (guild && this.atGuild() && di === guild.dir[0] && dj === guild.dir[1]) return this.openGuild();
        if (!canMove(this.dungeon, i, j, di, dj)) {
            if (this.count('wallBumps') === 20) this.achieve('wallBumps');
            return;
        }
        if (this.time < (this.heldUntil ?? 0)) return; // pinned by an owlbear's hug

        // Walking through a door opens it for good.
        if (this.openDoor(edgeKey(i, j, i + di, j + dj))) {
            this.audio.play('door');
            this.achieve('firstDoor');
        }
        if (this.isSafe(i + di, j + dj) && !this.isSafe(i, j)) {
            this.achieve('safeRoom');
            const boxes = this.hero.boxes.length;
            this.log(`You enter a safe room. Monsters can't follow you in.${boxes ? ` Press O to open your ${boxes} loot box${boxes > 1 ? 'es' : ''}.` : ''}`, 'good');
        }

        this.cell = { i: i + di, j: j + dj };
        this.audio.play('step');
        // Wading through a pool is slower, and splashy.
        const wading = this.pools.has(cellKey(this.cell.i, this.cell.j));
        if (wading) {
            this.audio.play('splash');
            this.achieve('wading');
        }
        if (this.plan.terrain?.dais.some(([a, b]) => a === this.cell.i && b === this.cell.j)) this.achieve('dais');
        this.move = {
            from: this.player.position.clone(),
            to: this.cellToWorld(this.cell.i, this.cell.j),
            t: 0,
            seconds: wading ? STEP_SECONDS * 1.7 : STEP_SECONDS,
        };
        this.collectItemsAt(this.cell.i, this.cell.j);
        this.revealAround(this.cell.i, this.cell.j);
        this.refreshView();

        const { stairs } = this.plan;
        if (this.cell.i === stairs.i && this.cell.j === stairs.j) {
            this.log('Stone steps lead down into darkness. Press E to descend.');
        }
    }

    face(di, dj) {
        this.facingDir = [di, dj];
        this.facing = Math.atan2(di, dj);
    }

    reveal(region, { quiet = false } = {}) {
        if (this.revealed.has(region)) return false;
        this.revealed.add(region); // shown by the next refreshView
        if (!quiet && this.plan.market && region === `room:${this.plan.market.room}`) {
            const names = this.plan.market.merchants.map((m) => STALLS[m.kind].name.toLowerCase());
            const guild = this.plan.market.guild ? ', and the doors of the Training Guild' : '';
            this.log(`A market! An ${names.join(', ')}${guild}. Walk up to a stall (or press E beside it) to trade.`, 'gold');
        }
        return true;
    }

    // Entering a room lights up the whole room plus the first corridor square behind each of its
    // doors. In a corridor you see your own square and the corridor squares next to it.
    revealAround(i, j) {
        const roomNumber = this.roomIndex[i][j];
        if (roomNumber >= 0) {
            if (!this.reveal(this.regionOf(i, j))) return;
            if (this.dungeon.rooms.every((_, n) => this.revealed.has(`room:${n}`))) this.achieve('explorer');
            const room = this.dungeon.rooms[roomNumber];
            for (let x = room.x; x < room.x + room.width; x++) {
                for (let y = room.y; y < room.y + room.height; y++) this.revealCorridorsNextTo(x, y);
            }
        } else {
            this.reveal(this.regionOf(i, j));
            this.revealCorridorsNextTo(i, j);
        }
        this.updateHud();
    }

    // Rooms are never revealed from outside: you have to step in to see them.
    revealCorridorsNextTo(i, j) {
        for (const [di, dj] of NEIGHBOURS) {
            if (canMove(this.dungeon, i, j, di, dj) && this.dungeon.grid[i + di][j + dj] !== ROOM) {
                this.reveal(this.regionOf(i + di, j + dj));
            }
        }
    }

    // ---- Monsters and combat (real time) ----

    // New monsters for the level, or the saved survivors ({ type, i, j, hp, awake }) when loading.
    createMonsters(saved = null) {
        const list = saved
            ? saved.map((m, id) => ({ ...m, id, type: scaleMonsterType(monsterType(m.type), this.depth) }))
            : spawnMonsters(this.dungeon, this.plan, this.cell, this.depth).filter((m) => !this.isSafe(m.i, m.j));
        this.monsters = list.map((m) => {
            const model = createMonsterModel(m.type.key, m.type.stepSeconds);
            model.group.position.copy(this.cellToWorld(m.i, m.j));
            model.group.rotation.y = Math.random() * Math.PI * 2;
            model.group.visible = false;
            this.levelGroup.add(model.group);
            return {
                ...m,
                model,
                facing: model.group.rotation.y,
                move: null,
                busyUntil: this.time + Math.random(), // stagger first decisions
                attackReadyAt: 0,
                dead: false,
            };
        });
    }

    monsterAt(i, j) {
        return this.monsters.find((m) => !m.dead && m.i === i && m.j === j);
    }

    schedule(delay, run) {
        this.events.push({ at: this.time + delay, run });
    }

    playerAttack() {
        if (this.dead || this.time < this.attackReadyAt || this.time < this.stunnedUntil) return;
        const { hero } = this;
        this.attackReadyAt = this.time + swingCooldown(hero);
        this.warrior.attack();
        this.audio.play('swing');

        // The blow lands a moment later, on whatever is in the faced square at that point.
        this.schedule(SWORD_IMPACT_SECONDS, () => {
            if (this.dead) return;
            const [di, dj] = this.facingDir;
            const target = this.monsterAt(this.cell.i + di, this.cell.j + dj);
            if (!target || !canReach(this.dungeon, this.cell, target)) return;
            const { type } = target;
            target.awake = true;
            const weapon = weaponOf(hero);
            markUse(hero, weapon.skill); // a use of the skill: one check mark
            if (weapon.blade) markUse(hero, 'bladecraft');

            // Simplified combat: d20 + attack bonus must beat the target's dodge. Against the
            // undead, the divine bonus of prayer is added.
            const unholy = isUnholy(type);
            const enchant = hero.enchant ?? 0;
            const bonus = weaponBonus(hero) + enchant + itemBonus(hero, 'toHit') + (unholy ? divineBonus(hero) : 0);
            const toHit = rollToHit(bonus, type.dodge);
            if (!toHit.hit) {
                this.audio.play('whiff');
                this.log(`You miss the ${type.name} (${toHit.roll}${signed(bonus)} vs dodge ${type.dodge}).`);
                return;
            }
            const damage = rollDamage(
                {
                    sides: weapon.sides,
                    bonus:
                        weaponBonus(hero) + enchant + brawnDamageBonus(hero.scores.brawn) + itemBonus(hero, 'damage') + (unholy ? itemBonus(hero, 'unholyDamage') : 0),
                    rerolls: weaponSkillLevel(hero), // open-ended damage
                },
                type.armor
            );
            if (damage.openEnded) {
                this.audio.play('critical');
                this.achieve('critical');
            }
            if (damage.afterArmor === 0) {
                this.audio.play('clank');
                this.log(`Your blow glances off the ${type.name}'s hide (${damage.total} vs armor ${type.armor}).`);
                this.touched(target);
                return;
            }
            this.audio.play((HIT_SOUNDS[type.key] ?? 'hitFlesh'));
            const flourish = damage.openEnded ? ' A tremendous blow!' : '';
            this.damageMonster(target, damage.afterArmor, `You hit the ${type.name} for ${damage.afterArmor}.${flourish}`);
            this.touched(target);
        });
    }

    // What happens to you for hitting certain monsters in melee (NetHack's passive defenses).
    touched(target) {
        const { passive, name } = target.type;
        if (!passive || this.dead) return;
        const { hero } = this;
        if (passive.kind === 'acid') {
            // Acid eats through half your armor.
            const damage = rollDamage({ sides: passive.sides }, Math.floor(this.heroArmor() / 2));
            if (this.count('acidSplashes') === 5) this.achieve('acidBath');
            if (damage.afterArmor === 0) return this.log(`The ${name} splashes you with acid, but your armor takes it.`);
            this.damagePlayer(damage, { name: `${name}'s acid` });
        } else if (passive.kind === 'paralyze' && !target.dead) {
            this.paralyze(passive.seconds, `You meet the ${name}'s gaze... and cannot move!`);
            this.achieve('frozenByEye');
        } else if (passive.kind === 'spores') {
            const damage = rollDamage({ sides: passive.sides }, 0);
            this.damagePlayer(damage, { name: `cloud of ${name} spores` });
            if (!this.dead) this.paralyze(passive.seconds, 'The spores make your head spin!');
        }
    }

    // Frozen in place: no moving, attacking or casting (unlike a stun from a heavy blow, earplugs don't help).
    paralyze(seconds, message) {
        if (this.buffed('freeAction')) return this.log('Your potion of free action keeps you moving!', 'good');
        this.stunnedUntil = Math.max(this.stunnedUntil, this.time + seconds);
        this.move = null;
        this.heldKeys = [];
        this.audio.play('stun');
        this.log(message, 'bad');
    }

    // A gas spore bursts: its dice hit everything next to it, the hero included.
    explode(spore) {
        const { explodes, name } = spore.type;
        this.audio.play('explosion');
        this.addEffect(createExplosion(spore.model.group.position.clone().add(new THREE.Vector3(0, 1, 0))));
        this.pulse(this.dom.damageFlash);
        const near = (a) => Math.max(Math.abs(a.i - spore.i), Math.abs(a.j - spore.j)) <= 1;
        if (!this.dead && near(this.cell)) {
            const damage = rollDamage(explodes, 0);
            this.log(`The ${name} explodes!`, 'bad');
            this.achieve('gasLeak');
            this.damagePlayer(damage, { name: `${name}'s blast` });
        } else {
            this.log(`The ${name} explodes at a safe distance.`, 'good');
            this.achieve('bombDisposal');
        }
        for (const other of this.monsters) {
            if (other === spore || other.dead || !near(other)) continue;
            const damage = rollDamage(explodes, 0);
            this.damageMonster(other, damage.afterArmor, `The blast catches the ${other.type.name} for ${damage.afterArmor}.`, 'blast');
        }
    }

    monsterAttack(monster) {
        const { type } = monster;
        if (type.explodes) {
            // A gas spore swells, then bursts on its own.
            monster.busyUntil = this.time + 10;
            this.log(`The ${type.name} swells alarmingly!`, 'bad');
            monster.model.attack(type.windup);
            this.schedule(type.windup, () => !monster.dead && this.damageMonster(monster, monster.hp, `The ${type.name} bursts.`, 'self'));
            return;
        }
        monster.attackReadyAt = this.time + type.attackCooldown;
        monster.busyUntil = this.time + type.windup + 0.25;
        monster.model.attack(type.windup);
        if (type.name === 'troll') this.audio.play('windup');

        // Telegraphed: the blow only lands if the player is still within reach after the wind-up.
        this.schedule(type.windup, () => {
            if (monster.dead || this.dead) return;
            if (!canReach(this.dungeon, monster, this.cell)) {
                this.log(`You step out of the ${type.name}'s reach.`);
                return;
            }
            if (this.isSafe(this.cell.i, this.cell.j)) {
                this.log(`The ${type.name}'s blow stops dead at the safe room's threshold.`);
                return;
            }
            const { hero } = this;
            const dodge = dodgeScore(hero, type); // Bladecraft parries blades; prayer wards off the unholy
            const toHit = rollToHit(type.attack, dodge);
            if (!toHit.hit) {
                markUse(hero, 'dodging'); // avoiding a blow is a use of Dodging
                this.audio.play('dodge');
                this.log(`You dodge the ${type.name} (${toHit.total} vs dodge ${dodge}).`);
                return;
            }
            const armor = type.acid ? Math.floor(this.heroArmor() / 2) : this.heroArmor();
            const damage = rollDamage(type.damage, armor);
            if (damage.afterArmor === 0) {
                this.audio.play('clank');
                this.log(`Your armor turns the ${type.name}'s blow.`);
                return;
            }
            this.damagePlayer(damage, type, monster);
            if (this.dead) return;
            if (type.poison) this.poisonHero(type);
            if (type.paralyze && !this.dead) this.paralyze(type.paralyze, `The ${type.name}'s claws numb you. You can't move!`);
            if (type.drain && !this.dead) this.drainSkill(type);
            if (type.steals && !this.dead) this.stealCoin(monster);
            if (type.hold && !this.dead && this.buffed('freeAction')) {
                this.log(`The ${type.name} grabs for you, but you slip free.`, 'good');
            } else if (type.hold && !this.dead) {
                this.heldUntil = this.time + type.hold;
                this.log(`The ${type.name} crushes you in a hug! You can't break free yet.`, 'bad');
                this.achieve('bearHug');
            }
        });
    }

    damagePlayer(damage, type, attacker = null) {
        const { hero } = this;
        const before = hero.health;
        hero.health = Math.max(0, hero.health - damage.afterArmor);
        this.levelDamage += damage.afterArmor;
        // The Pendant of One More Try: the first killing blow leaves you on half health instead.
        if (hero.health === 0) {
            const saved = useRevive(hero);
            if (saved) {
                hero.health = Math.ceil(hero.maxHealth / 2);
                this.log(`The ${type.name} should have killed you, but your ${saved} crumbles to dust instead.`, 'good');
                this.achieve('revived');
            }
        }
        const thorns = itemBonus(hero, 'thorns');
        if (thorns && attacker && !attacker.dead) {
            this.schedule(0.05, () => !attacker.dead && this.damageMonster(attacker, thorns, `Petty retribution: your toe ring stings the ${type.name} for ${thorns}.`, 'thorns'));
        }
        this.lastHitAt = this.time;
        (this.recentHits ??= []).push({ at: this.time, amount: damage.afterArmor }); // spoils spells being cast
        this.warrior.hurt();
        this.audio.play('playerHurt');
        this.pulse(this.dom.damageFlash);
        const absorbed = damage.absorbed ? ` (armor stops ${damage.absorbed})` : '';
        const acid = type.acid ? ' Acid eats through your armor!' : '';
        this.log(`The ${type.name} hits you for ${damage.afterArmor}${absorbed}.${acid}`, 'bad');
        if (hero.health === 0) {
            this.dead = true;
            this.move = null;
            this.warrior.die();
            this.audio.play('playerDie');
            this.audio.setIntensity(0);
            this.log(`${hero.name} dies...`, 'bad');
            this.achieve('died');
            this.showBanner(
                'You have fallen',
                `${hero.name} reached depth ${this.depth} · ${this.totalKills} kills · ${formatMoney(hero.money)} · Press R to roll a new character`
            );
        } else {
            // Massive damage: more than half the remaining health needs a willpower check.
            const shock = shockCheck(damage.afterArmor, before, hero.scores.willpower);
            if (shock.stunned && (itemBonus(hero, 'stunImmune') || this.buffed('freeAction'))) {
                this.log('A staggering blow! Your enchanted earplugs keep you steady.');
            } else if (shock.stunned) {
                this.achieve('stunned');
                this.stunnedUntil = this.time + STUN_SECONDS;
                this.move = null;
                this.heldKeys = [];
                this.audio.play('stun');
                this.log(`The blow staggers you! (willpower check failed: ${shock.roll} vs ${hero.scores.willpower})`, 'bad');
            }
        }
        this.updateHud();
    }

    updateMonsters(dt) {
        const isBlocked = (i, j) =>
            (i === this.cell.i && j === this.cell.j) || this.isMerchant(i, j) || !!this.monsterAt(i, j) || this.isSafe(i, j);
        const heroSafe = this.isSafe(this.cell.i, this.cell.j);
        let hunting = 0;

        for (const m of this.monsters) {
            if (m.dead) {
                m.model.group.visible = this.isVisible(m.i, m.j);
                m.model.update(dt, this.camera, false);
                if (m.model.isGone() && m.model.group.parent) this.levelGroup.remove(m.model.group);
                continue;
            }

            if (m.type.regen && m.hp < m.type.maxHp) m.hp = Math.min(m.type.maxHp, m.hp + m.type.regen * dt);
            if (m.move) {
                m.move.t = Math.min(m.move.t + dt / m.type.stepSeconds, 1);
                m.model.group.position.lerpVectors(m.move.from, m.move.to, m.move.t);
                if (m.move.t === 1) m.move = null;
            }

            if (!this.dead && this.time >= m.busyUntil && this.time < (m.fleeUntil ?? 0)) {
                this.fleeStep(m, isBlocked); // turned by prayer: run from the hero
            } else if (!this.dead && this.time >= m.busyUntil && m.type.disguise && !m.revealed) {
                // A mimic lies still as a "treasure chest" until the hero comes next to it.
                if (Math.max(Math.abs(m.i - this.cell.i), Math.abs(m.j - this.cell.j)) <= 1) this.revealMimic(m);
                else m.busyUntil = this.time + 0.3;
            } else if (!this.dead && this.time >= m.busyUntil && m.type.inert) {
                m.busyUntil = this.time + 1; // molds and blobs just sit there
            } else if (!this.dead && this.time >= m.busyUntil && m.awake && !heroSafe && this.canBreathe(m)) {
                this.monsterBreath(m);
            } else if (!this.dead && this.time >= m.busyUntil) {
                const wasAwake = m.awake;
                const sight = Math.max(1, MONSTER_SIGHT - itemBonus(this.hero, 'stealth'));
                const action = heroSafe ? { kind: 'wait' } : monsterDecision(this.dungeon, m, this.cell, isBlocked, sight);
                if (!wasAwake && m.awake && m.type.name === 'troll') this.audio.play('trollRoar');
                if (!wasAwake && m.awake && m.type.name === 'imp') this.audio.play('impCackle');
                if (action.kind === 'attack' && m.type.noAttack) {
                    m.busyUntil = this.time + 0.5; // a floating eye just stares
                } else if (action.kind === 'attack') {
                    m.facing = Math.atan2(this.cell.i - m.i, this.cell.j - m.j);
                    if (this.time >= m.attackReadyAt) this.monsterAttack(m);
                    else m.busyUntil = this.time + 0.1;
                } else if (action.kind === 'move') {
                    const { di, dj } = action;
                    m.move = { from: m.model.group.position.clone(), to: this.cellToWorld(m.i + di, m.j + dj), t: 0 };
                    m.i += di;
                    m.j += dj;
                    m.facing = Math.atan2(di, dj);
                    m.busyUntil = this.time + m.type.stepSeconds;
                    this.checkTrap(m);
                } else {
                    m.busyUntil = this.time + 0.25;
                }
            }
            if (m.awake && Math.abs(m.i - this.cell.i) + Math.abs(m.j - this.cell.j) < 12) hunting++;

            const turn = Math.atan2(Math.sin(m.facing - m.model.group.rotation.y), Math.cos(m.facing - m.model.group.rotation.y));
            m.model.group.rotation.y += turn * Math.min(1, dt * 10);
            // You only see monsters that your light reaches with nothing in between.
            m.model.group.visible = this.heroSees(m);
            m.model.update(dt, this.camera, m.move !== null);
        }
        // War drums fade in while monsters are hunting you.
        if (!this.dead) this.audio.setIntensity(hunting / 2);
    }

    regenerate(dt) {
        const { hero } = this;
        const recovery = firstAidRecovery(hero, REGEN_DELAY);
        const safe = this.isSafe(this.cell.i, this.cell.j);
        // Safe rooms: recover sooner and twice as fast.
        const delay = safe ? Math.min(2, recovery.delay) : recovery.delay;
        const { amount } = recovery;
        if (this.dead || hero.health >= hero.maxHealth || this.time - this.lastHitAt < delay) {
            this.regenTimer = 0;
            return;
        }
        this.regenTimer += dt;
        const tick = safe ? REGEN_SECONDS / 2 : REGEN_SECONDS;
        if (this.regenTimer >= tick) {
            this.regenTimer -= tick;
            hero.health = Math.min(hero.maxHealth, hero.health + amount);
            markUse(hero, 'firstAid'); // binding wounds is a use of First Aid
            this.updateHud();
        }
    }

    // ---- Learned skills: caltrops, traps and prayer ----

    // The first monster along the facing direction within range, if the hero can see it.
    targetInLine(range) {
        const [di, dj] = this.facingDir;
        let { i, j } = this.cell;
        for (let step = 0; step < range; step++) {
            const monster = this.monsterAt(i + di, j + dj);
            if (monster) return this.heroSees(monster) ? monster : null;
            if (!canMove(this.dungeon, i, j, di, dj)) return null;
            i += di;
            j += dj;
        }
        return null;
    }

    throwCaltrop() {
        const { hero } = this;
        if (this.dead || this.time < (this.caltropReadyAt ?? 0)) return;
        if (!hero.caltrops) return this.log('You have no caltrops. The trapper sells them.');
        const target = this.targetInLine(CALTROP_RANGE);
        if (!target) return this.log('No foe in sight to hurl a caltrop at.');
        hero.caltrops--;
        this.caltropReadyAt = this.time + CALTROP_COOLDOWN;
        markUse(hero, 'caltrops');
        this.warrior.attack();
        this.audio.play('throw');

        const model = createCaltropModel();
        const from = this.player.position.clone().add(new THREE.Vector3(0, 1.2, 0));
        const to = target.model.group.position.clone().add(new THREE.Vector3(0, 0.8, 0));
        model.group.position.copy(from);
        this.levelGroup.add(model.group);
        this.projectiles.push({ model, from, to, t: 0 });

        this.schedule(CALTROP_FLIGHT, () => {
            if (target.dead) return;
            const level = skillLevel(hero, 'caltrops');
            const bonus = level > 0 ? SKILLS.caltrops.attack[level - 1] : 0;
            const { type } = target;
            target.awake = true;
            const toHit = rollToHit(bonus, type.dodge);
            if (!toHit.hit) return this.log(`Your caltrop misses the ${type.name}.`);
            const damage = rollDamage({ sides: 2, bonus }, type.armor);
            this.audio.play('caltropHit');
            if (damage.afterArmor === 0) return this.log(`The caltrop bounces off the ${type.name}.`);
            this.damageMonster(target, damage.afterArmor, `Your caltrop strikes the ${type.name} for ${damage.afterArmor}.`, 'caltrop');
        });
        this.updateHud();
    }

    updateProjectiles(dt) {
        for (const p of this.projectiles) {
            p.t = Math.min(p.t + dt / CALTROP_FLIGHT, 1);
            p.model.group.position.lerpVectors(p.from, p.to, p.t);
            p.model.group.position.y += Math.sin(Math.PI * p.t) * 0.6; // a small arc
            p.model.group.rotation.x += dt * 20;
            p.model.group.rotation.y += dt * 13;
        }
        for (const p of this.projectiles.filter((p) => p.t === 1)) this.levelGroup.remove(p.model.group);
        this.projectiles = this.projectiles.filter((p) => p.t < 1);
    }

    setTrap() {
        const { hero } = this;
        const trap = trapFor(hero);
        if (this.dead || this.move) return;
        if (!trap) return this.log('You need the Trap Laying skill to set traps.');
        if (!hero.snares) return this.log('You have no rope left for traps. The trapper sells it.');
        const { i, j } = this.cell;
        const { stairs } = this.plan;
        if (this.traps.some((t) => t.i === i && t.j === j) || (stairs.i === i && stairs.j === j)) {
            return this.log("You can't set a trap here.");
        }
        const limit = Math.max(1, Math.ceil(skillLevel(hero, 'trapLaying') / 2));
        if (this.traps.length >= limit) return this.log(`You can only keep ${limit} trap${limit > 1 ? 's' : ''} set at your skill level.`);
        hero.snares--;
        this.addTrap(i, j);
        this.audio.play('trapSet');
        this.log(`You set a ${trap.name} (${trap.count}d${trap.sides}). Lure something onto it.`);
        this.updateHud();
    }

    addTrap(i, j) {
        const model = createTrapModel();
        model.group.position.copy(this.cellToWorld(i, j));
        this.levelGroup.add(model.group);
        this.traps.push({ i, j, model });
    }

    // Traps need no attack roll (as the book says). It doesn't say whether armor stops them; a
    // snare takes the legs rather than the breastplate, so here armor is ignored. Snares and
    // worse also hold the monster in place for a moment.
    checkTrap(monster) {
        const trapIndex = this.traps.findIndex((t) => t.i === monster.i && t.j === monster.j);
        if (trapIndex < 0) return;
        const [placed] = this.traps.splice(trapIndex, 1);
        const trap = trapFor(this.hero) ?? SKILLS.trapLaying.traps[0];
        this.schedule(monster.type.stepSeconds * 0.6, () => {
            this.levelGroup.remove(placed.model.group);
            if (monster.dead) return;
            markUse(this.hero, 'trapLaying');
            this.audio.play('snap');
            if (trap.holds) monster.busyUntil = this.time + SNARE_HOLD_SECONDS;
            const damage = rollDamage({ sides: trap.sides, count: trap.count }, 0);
            const held = trap.holds ? ' and holds it fast' : '';
            this.damageMonster(monster, damage.afterArmor, `Your ${trap.name} springs on the ${monster.type.name} for ${damage.afterArmor}${held}!`, 'trap');
        });
    }

    // ---- Spells (Magecraft) and the healing devotion ----

    hasSpells(hero = this.hero) {
        return Object.values(SPELLS).some((spell) => skillLevel(hero, spell.skill) > 0);
    }

    // Common checks before casting: knows it, not too soon, not exhausted. Returns the spell or null.
    readySpell(key, readyAt) {
        const { hero } = this;
        const spell = SPELLS[key];
        if (this.dead) return null;
        if (skillLevel(hero, spell.skill) === 0) {
            this.log(`You don't know ${spell.name}. The Training Guild can teach ${SKILLS[spell.skill].name}.`);
            return null;
        }
        if (this.time < (readyAt ?? 0)) return null;
        if (hero.fatigue + this.spellFatigue(spell) > FATIGUE.exhausted) {
            this.achieve('exhausted');
            this.audio.play('denied');
            this.log('You are too exhausted. Rest a moment to recover.', 'bad');
            return null;
        }
        return spell;
    }

    // Spends the fatigue and rolls for success (devotions never fail). Damage taken while casting
    // spoils the spell, and every success makes the next cast of it more reliable.
    castSucceeds(key) {
        const { hero } = this;
        const spell = SPELLS[key];
        hero.fatigue += this.spellFatigue(spell);
        this.lastCastAt = this.time;
        this.warrior.cast();
        if (spell.devotion) return true;
        const hurt = (this.recentHits ?? []).filter((h) => this.time - h.at <= CASTING_WINDOW).reduce((sum, h) => sum + h.amount, 0);
        const chance = spellChance(hero.casts[key] ?? 0, hurt);
        const roll = 1 + Math.floor(Math.random() * 100);
        if (roll > chance) {
            if (this.count('fizzles') === 3) this.achieve('fizzles3');
            this.audio.play('fizzle');
            this.addEffect(createFizzle(this.player.position.clone().add(new THREE.Vector3(0, 1.4, 0))));
            this.log(`${spell.name} fizzles (${roll} vs ${chance}%${hurt ? `, spoiled by ${hurt} damage` : ''}).`, 'bad');
            this.updateHud();
            return false;
        }
        hero.casts[key] = (hero.casts[key] ?? 0) + 1;
        markUse(hero, spell.skill);
        return true;
    }

    spellFatigue(spell) {
        return Math.max(1, spell.fatigue - itemBonus(this.hero, 'fatigueDiscount'));
    }

    addEffect(effect) {
        this.levelGroup.add(effect.group);
        this.effects.push(effect);
    }

    // Z: Mystic Bolt. The bolts never miss a foe in sight; they strike as a single attack (the sum
    // of their dice against the target's armor). The nearest visible foe is the target.
    castMysticBolt() {
        const spell = this.readySpell('mysticBolt', this.spellReadyAt);
        if (!spell) return;
        const target = this.monsters
            .filter((m) => !m.dead && this.heroSees(m))
            .sort((a, b) => Math.hypot(a.i - this.cell.i, a.j - this.cell.j) - Math.hypot(b.i - this.cell.i, b.j - this.cell.j))[0];
        if (!target) return this.log('No foe in sight for your Mystic Bolt.');
        this.spellReadyAt = this.time + SPELL_COOLDOWN;
        this.facing = Math.atan2(target.i - this.cell.i, target.j - this.cell.j);
        if (!this.castSucceeds('mysticBolt')) return;
        this.audio.play('castBolt');
        const count = mysticBolts(this.hero);
        const from = this.player.position.clone().add(new THREE.Vector3(0, 1.35, 0));
        const aim = () => target.model.group.position.clone().add(new THREE.Vector3(0, 1, 0));
        for (let k = 0; k < count; k++) {
            this.schedule(k * 0.05, () => {
                const curve = (k % 2 ? 1 : -1) * (0.3 + 0.15 * Math.floor(k / 2));
                this.addEffect(createMysticBolt(from, aim(), { seconds: BOLT_FLIGHT, curve }));
            });
        }
        this.schedule(BOLT_FLIGHT, () => {
            if (target.dead) return;
            const { type } = target;
            const damage = rollDamage({ sides: 4, count }, type.armor);
            this.audio.play('boltHit');
            if (damage.afterArmor === 0) return this.damageMonster(target, 0, `Your ${count} bolts splash off the ${type.name}'s armor (${damage.total} vs ${type.armor}).`);
            this.audio.play((HIT_SOUNDS[type.key] ?? 'hitFlesh'));
            this.damageMonster(target, damage.afterArmor, `${count} mystic bolts strike the ${type.name} for ${damage.afterArmor}.`, 'bolt');
        });
        this.updateHud();
    }

    // X: Flame Spurt. A jet of fire into the square ahead, which burns on for a while: anything
    // standing in it is burned once a second (1d6 + level, less armor).
    castFlameSpurt() {
        const spell = this.readySpell('flameSpurt', this.spellReadyAt);
        if (!spell) return;
        const [di, dj] = this.facingDir;
        if (!canMove(this.dungeon, this.cell.i, this.cell.j, di, dj)) return this.log('There is no room for the flame there.');
        this.spellReadyAt = this.time + SPELL_COOLDOWN;
        if (!this.castSucceeds('flameSpurt')) return;
        this.audio.play('flame');
        const fire = flameSpurt(this.hero);
        const i = this.cell.i + di;
        const j = this.cell.j + dj;
        const from = this.player.position.clone().add(new THREE.Vector3(di * 0.4, 1.3, dj * 0.4));
        const to = this.cellToWorld(i, j).add(new THREE.Vector3(0, 0.5, 0));
        this.addEffect(createFlameJet(from, to, fire.seconds));
        this.fires.push({ i, j, until: this.time + fire.seconds, nextBurn: this.time + 0.15, fire });
        this.updateHud();
    }

    burnFires() {
        for (const flame of this.fires) {
            if (this.time < flame.nextBurn) continue;
            flame.nextBurn += 1;
            const target = this.monsterAt(flame.i, flame.j);
            if (!target) continue;
            const { type } = target;
            const damage = rollDamage({ sides: flame.fire.sides, bonus: flame.fire.bonus }, type.armor);
            this.audio.play('burn');
            this.damageMonster(target, damage.afterArmor, damage.afterArmor ? `The flames burn the ${type.name} for ${damage.afterArmor}.` : `The ${type.name}'s armor shrugs off the flames.`, 'flame');
        }
        this.fires = this.fires.filter((f) => this.time < f.until);
    }

    // H: the healing devotion (the GM's call: the book leaves Devotion: Healing blank).
    layOnHands() {
        const { hero } = this;
        if (hero.health >= hero.maxHealth && skillLevel(hero, 'divineHealing')) return this.log('You are not wounded.');
        const spell = this.readySpell('layOnHands', this.healReadyAt);
        if (!spell) return;
        this.healReadyAt = this.time + HEAL_COOLDOWN;
        this.castSucceeds('layOnHands');
        markUse(hero, 'divineHealing');
        const healed = Math.min(rollHealing(hero), hero.maxHealth - hero.health);
        hero.health += healed;
        this.audio.play('heal');
        this.pulse(this.dom.healFlash);
        this.addEffect(createHealGlow(this.player));
        this.log(`You pray for healing, and ${healed} health returns.`, 'good');
        this.achieve('healed');
        this.updateHud();
    }

    updateEffects(dt) {
        this.burnFires();
        for (const effect of this.effects) effect.alive = effect.update(dt);
        for (const effect of this.effects.filter((e) => !e.alive)) this.levelGroup.remove(effect.group);
        this.effects = this.effects.filter((e) => e.alive);
    }

    // Fatigue wears off once you stop casting for a few seconds.
    updateFatigue(dt) {
        const { hero } = this;
        if (hero.fatigue <= FATIGUE.rested || this.time - (this.lastCastAt ?? -Infinity) < FATIGUE.recoveryDelay) return;
        const before = Math.round(hero.fatigue);
        hero.fatigue = Math.max(FATIGUE.rested, hero.fatigue - FATIGUE.perSecond * dt);
        if (Math.round(hero.fatigue) !== before) this.updateHud();
    }

    pray() {
        const { hero } = this;
        if (this.dead) return;
        const level = skillLevel(hero, 'prayer');
        if (level === 0) return this.log('You know no prayers. The Training Guild can teach Devotion: Prayer.');
        if (this.time < (this.prayReadyAt ?? 0)) return this.log('You have prayed too recently.');
        this.prayReadyAt = this.time + PRAYER_COOLDOWN;
        markUse(hero, 'prayer');
        this.audio.play('pray');
        const bonus = divineBonus(hero);
        const roll = 1 + Math.floor(Math.random() * 20);
        const undead = this.monsters.filter((m) => !m.dead && isUnholy(m.type) && this.heroSees(m));
        if (roll + bonus < TURN_UNDEAD_TARGET) {
            return this.log(`Your prayer goes unanswered (${roll}${signed(bonus)} vs ${TURN_UNDEAD_TARGET}).`);
        }
        if (!undead.length) return this.log('Your prayer is heard, and you feel at peace. Nothing unholy is near.', 'good');
        for (const m of undead) {
            m.fleeUntil = this.time + 3 + level;
            m.awake = true;
        }
        const fled = undead.length === 1 ? `The ${undead[0].type.name} flees` : `${undead.length} unholy foes flee`;
        this.log(`Divine radiance! ${fled} from you (${roll}${signed(bonus)}).`, 'good');
        this.achieve('turned');
    }

    // A turned monster steps to whichever neighbouring square is farthest from the hero.
    fleeStep(monster, isBlocked) {
        let best = null;
        for (const [di, dj] of NEIGHBOURS) {
            const i = monster.i + di;
            const j = monster.j + dj;
            if (!canMove(this.dungeon, monster.i, monster.j, di, dj) || isBlocked(i, j)) continue;
            const distance = Math.abs(i - this.cell.i) + Math.abs(j - this.cell.j);
            if (!best || distance > best.distance) best = { di, dj, distance };
        }
        if (!best || best.distance <= Math.abs(monster.i - this.cell.i) + Math.abs(monster.j - this.cell.j)) {
            monster.busyUntil = this.time + 0.3; // cornered: cower
            return;
        }
        monster.move = { from: monster.model.group.position.clone(), to: this.cellToWorld(monster.i + best.di, monster.j + best.dj), t: 0 };
        monster.i += best.di;
        monster.j += best.dj;
        monster.facing = Math.atan2(best.di, best.dj);
        monster.busyUntil = this.time + monster.type.stepSeconds;
        this.checkTrap(monster);
    }

    // Shared by sword, caltrops and traps: wound a monster, and handle its death and loot.
    damageMonster(target, amount, message, source = 'weapon') {
        const { type } = target;
        target.awake = true;
        if (amount <= 0) return this.log(message);
        const hpBefore = target.hp;
        if (type.disguise && !target.revealed) this.revealMimic(target);
        target.hp -= amount;
        target.model.hurt(Math.max(target.hp, 0) / type.maxHp);
        if (target.hp > 0) return this.log(message);
        target.dead = true;
        target.model.die();
        this.audio.play((DEATH_SOUNDS[type.key] ?? 'goblinDie'));
        const loot = rollLoot(type);
        if (type.explodes) {
            // Nothing left of it to search: its coin scatters on the floor.
            this.addItem('gold', target.i, target.j, loot.money + (target.stolen ?? 0));
            if (loot.potion) this.addItem('potion', target.i, target.j, 1, randomPotionType(this.depth));
        } else {
            // The body stays where it fell, with its coin (and anything it stole) on it: search it with E.
            this.addRemains(target.i, target.j, type.name, rollRemains({ money: loot.money + (target.stolen ?? 0), potion: loot.potion }, this.depth));
        }
        if (target.stolen) this.log(`The ${type.name}'s body still has the ${formatMoney(target.stolen)} it stole from you. Search it (E)!`, 'gold');
        this.levelKills++;
        this.totalKills++;
        this.log(`${message} The ${type.name} dies!`, 'good');
        this.killAchievements(target, source, amount >= hpBefore * 2);
        if (type.explodes) this.explode(target);
        if (this.monsters.every((m) => m.dead)) {
            this.log(`Depth ${this.depth} cleared! Take the stairs down.`, 'good');
            this.achieve('clearLevel');
            if (this.levelDamage === 0) this.achieve('untouchable');
        }
        this.updateHud();
    }

    revealMimic(m) {
        if (m.revealed) return;
        m.revealed = true;
        m.awake = true;
        m.busyUntil = this.time + 0.4;
        m.model.setRevealed?.(true);
        this.audio.play('trollRoar');
        this.log(`The treasure chest grows teeth! It's a ${m.type.name}!`, 'bad');
        this.achieve('mimic');
    }

    // Breath (and the lich's frost bolt) reaches down a straight row or column with a clear line.
    canBreathe(m) {
        const { breath } = m.type;
        if (!breath || this.time < (m.breathReadyAt ?? 0)) return false;
        const adjacent = Math.abs(m.i - this.cell.i) + Math.abs(m.j - this.cell.j) === 1;
        const lined = m.i === this.cell.i || m.j === this.cell.j;
        return !adjacent && lined && canSee(this.dungeon, m, this.cell, breath.range);
    }

    monsterBreath(m) {
        const { type } = m;
        const { breath } = type;
        m.breathReadyAt = this.time + breath.cooldown;
        m.busyUntil = this.time + type.windup + 0.6;
        m.facing = Math.atan2(this.cell.i - m.i, this.cell.j - m.j);
        m.model.attack(type.windup);
        const what = breath.spell ? 'begins a chilling incantation' : 'draws a deep breath';
        this.log(`The ${type.name} ${what}... get out of line!`, 'bad');
        this.schedule(type.windup, () => {
            if (m.dead || this.dead) return;
            const from = m.model.group.position.clone().add(new THREE.Vector3(0, 1.1, 0));
            const to = this.player.position.clone().add(new THREE.Vector3(0, 1, 0));
            this.addEffect(createFlameJet(from, to, 0.6, { cold: breath.element === 'cold' }));
            this.audio.play('flame');
            if (!this.canBreathe({ ...m, breathReadyAt: 0 })) return this.log(`You dodge out of the ${breath.element === 'fire' ? 'flames' : 'frost'}!`, 'good');
            const damage = rollDamage({ count: breath.count, sides: breath.sides }, 0);
            // Elemental Control - Fire protects its mage against fire (the book's protection table).
            const fire = skillLevel(this.hero, 'fireControl');
            if (breath.element === 'fire' && fire) {
                const ward = SKILLS.fireControl.protection[fire - 1];
                damage.afterArmor = Math.max(0, damage.afterArmor - ward);
                this.log(`Your control of fire turns aside ${ward} damage.`, 'good');
            }
            if (breath.element === 'fire' && this.buffed('fireWard')) {
                damage.afterArmor = Math.floor(damage.afterArmor / 2);
                this.log('Your fire resistance potion halves the burn.', 'good');
            }
            this.achieve('breathed');
            const label = breath.spell ? `${type.name}'s frost bolt` : `${type.name}'s ${breath.element === 'fire' ? 'fiery' : 'freezing'} breath`;
            if (damage.afterArmor > 0) this.damagePlayer(damage, { name: label });
        });
    }

    // DragonSpawn has no experience levels to drain, so a draining touch takes half the uses
    // (progress towards the next training) of the hero's most-practised skill.
    drainSkill(type) {
        const entries = Object.entries(this.hero.skills).filter(([, state]) => state.checks > 0);
        if (!entries.length) return;
        const [key, state] = entries.sort((a, b) => b[1].checks - a[1].checks)[0];
        const lost = Math.ceil(state.checks / 2);
        state.checks -= lost;
        this.log(`The ${type.name}'s touch drains you: ${lost} uses of ${SKILLS[key].short} are lost.`, 'bad');
        this.achieve('drained');
    }

    // A leprechaun's hit takes a share of the hero's coin, and it vanishes elsewhere on the floor.
    stealCoin(m) {
        const taken = Math.floor(this.hero.money * m.type.steals);
        if (taken <= 0) return;
        this.hero.money -= taken;
        m.stolen = (m.stolen ?? 0) + taken;
        this.audio.play('coin');
        this.log(`The ${m.type.name} snatches ${formatMoney(taken)} and vanishes with a cackle!`, 'bad');
        this.achieve('robbed');
        const free = [];
        this.dungeon.grid.forEach((col, i) => col.forEach((tile, j) => {
            if (tile === ROOM && !this.dungeon.blocked.has(cellKey(i, j)) && !this.monsterAt(i, j) && !this.isSafe(i, j) && Math.abs(i - this.cell.i) + Math.abs(j - this.cell.j) > 8) free.push([i, j]);
        }));
        if (!free.length) return;
        const [i, j] = free[Math.floor(Math.random() * free.length)];
        m.i = i;
        m.j = j;
        m.move = null;
        m.awake = false;
        m.model.group.position.copy(this.cellToWorld(i, j));
        this.updateHud();
    }

    killAchievements(target, source, overkill) {
        if (source === 'self') return; // the gas spore did that itself
        const name = target.type.name;
        this.achieve('firstBlood');
        const ofType = this.count(`kills_${name}`);
        const total = this.count('kills');
        if (name === 'goblin' && ofType >= 5) this.achieve('goblins5');
        if (name === 'goblin' && ofType >= 20) this.achieve('goblins20');
        if (name === 'skeleton') this.achieve('skeleton');
        if (name === 'skeleton' && ofType >= 10) this.achieve('skeletons10');
        if (name === 'slime') this.achieve('slime');
        if (name === 'imp') this.achieve('imp');
        if (name === 'troll') this.achieve('troll');
        if (name === 'troll' && ofType >= 3) this.achieve('trolls3');
        if (name === 'jackal' && ofType >= 10) this.achieve('animalControl');
        if (name === 'floating eye' && source !== 'self') this.achieve('eyeKill');
        if (name === 'hill orc' && ofType >= 5) this.achieve('orcs5');
        if (name === 'owlbear') this.achieve('owlbear');
        if (name === 'sewer rat' && ofType >= 10) this.achieve('rats10');
        if (name === 'leprechaun') this.achieve('leprechaunKill');
        if (name === 'large mimic') this.achieve('mimicKill');
        if (name === 'rock troll') this.achieve('rockTroll');
        if (name === 'vampire') this.achieve('vampireKill');
        if (name === 'lich') this.achieve('lichKill');
        if (name === 'gelatinous cube') this.achieve('cubeKill');
        if (name === 'hell hound') this.achieve('hellHound');
        if (total >= 50) this.achieve('kills50');
        if (overkill) this.achieve('overkill');
        if (this.hero.health <= 2) this.achieve('nearDeath');
        const byMethod = { bolt: 'pewPew', flame: 'wellDone', caltrop: 'caltropKill', trap: 'trapKill' };
        if (byMethod[source]) this.achieve(byMethod[source]);
    }

    // ---- Achievements, loot boxes and safe rooms ----

    // Counts something for achievements (kept with the character); returns the new count.
    count(key, n = 1) {
        const { stats } = this.hero;
        stats[key] = (stats[key] ?? 0) + n;
        return stats[key];
    }

    // Awards an achievement (once per character) and queues the System AI's announcement.
    achieve(id) {
        const earned = award(this.hero, id);
        if (!earned) return;
        const reward = earned.reward ? `Reward: ${boxName(earned.reward)}` : 'Reward: nothing. Absolutely nothing';
        const title = /[!?.]$/.test(earned.title) ? earned.title : `${earned.title}!`;
        this.log(`Achievement: ${title} ${reward}.`, 'gold');
        this.announcements.push(earned);
        if (!this.announcing) this.nextAnnouncement();
        this.updateHud();
    }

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
        const reward = box.querySelector('.ach-reward');
        reward.textContent = next.reward ? `Reward: ${boxName(next.reward)}` : 'Reward: the satisfaction of a job done. Barely.';
        reward.className = `ach-reward${next.reward ? '' : ' none'}`;
        reward.style.color = next.reward ? TIER_COLORS[next.reward.tier] : '';
        box.hidden = false;
        box.style.animation = 'none';
        void box.offsetWidth; // restart the slide-in
        box.style.animation = '';
        this.audio.play('achievement');
        setTimeout(() => this.nextAnnouncement(), ACHIEVEMENT_SECONDS * 1000);
    }

    // Checks achievements about what the hero is carrying (cheap; run whenever the HUD updates).
    inventoryAchievements() {
        const { hero } = this;
        if (hero.potions >= 5) this.achieve('prepper');
        if (hero.money >= 10000) this.achieve('rich');
        if (hero.items.length >= 5) this.achieve('collector');
    }

    isSafe(i, j) {
        const room = this.roomIndex?.[i]?.[j] ?? -1;
        return room >= 0 && (this.plan.safeRooms ?? []).includes(room);
    }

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
    }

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
    }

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
                li.append(iconImage(potionIcon(type)), document.createTextNode(`${count} × ${POTIONS[type].name.toLowerCase()}${hotbarKeyOf(hero, `potion:${type}`) ? ` (key ${hotbarKeyOf(hero, `potion:${type}`)})` : ''}`));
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
    }

    toggleBoxes(open) {
        this.boxesOpen = open;
        this.dom.boxes.hidden = !open;
        if (open) this.heldKeys = [];
        else this.lastFrame = performance.now();
    }

    // ---- Saving and loading ----

    snapshot() {
        const removedDoors = [...this.doorPanels].filter(([, leaves]) => leaves[0].removed).map(([key]) => key);
        return {
            depth: this.depth,
            hero: structuredClone(this.hero),
            totalKills: this.totalKills,
            level: {
                dungeon: { ...this.dungeon, doorEdges: [...this.dungeon.doorEdges], blocked: undefined }, // blocked comes from plan.decor
                plan: this.plan,
                cell: this.cell,
                levelKills: this.levelKills,
                revealed: [...this.revealed],
                openDoors: removedDoors,
                monsters: this.monsters.filter((m) => !m.dead).map(({ type, i, j, hp, awake }) => ({ type: type.key, i, j, hp, awake })),
                items: this.items.filter((it) => !it.collected).map(({ kind, amount, i, j, potionType }) => ({ kind, amount, i, j, potionType })),
                traps: this.traps.map(({ i, j }) => ({ i, j })),
                remains: this.remains.map(({ i, j, name, find }) => ({ i, j, name, find })),
            },
        };
    }

    restore(data) {
        this.hero = this.normalizeHero(structuredClone(data.hero));
        this.setHeroModel();
        this.totalKills = data.totalKills;
        this.dead = false;
        this.creating = false;
        this.dom.creation.hidden = true;
        this.dom.banner.hidden = true;
        this.stunnedUntil = 0;
        this.attackReadyAt = 0;
        this.lastHitAt = -Infinity;
        this.warrior.revive();
        this.warrior.setTorchRadius(lightRadius(this.hero) * SQUARE_SIZE);
        this.startLevel(data.depth, data.level);
        this.lastFrame = performance.now();
    }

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
    }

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
    }

    saveGame(slotId) {
        const ok = writeSave(slotId, this.snapshot());
        this.audio.play(ok ? 'coin' : 'denied');
        this.dom.menuStatus.textContent = ok ? 'Game saved.' : "Couldn't save: this browser's storage is unavailable or full.";
        this.renderMenu();
    }

    loadGame(slotId) {
        const data = readSave(slotId);
        if (!data) return;
        this.restore(data);
        this.toggleMenu(false);
        this.messages = [];
        this.log(`Game loaded: ${this.hero.name} at depth ${this.depth}.`, 'good');
        this.audio.play('descend');
    }

    newGame() {
        this.toggleMenu(false);
        if (!this.creating) location.reload(); // a fresh dungeon and a fresh character
    }

    // ---- Items: health potions and gold ----

    createItems() {
        for (const { i, j } of placePotions(this.dungeon, this.plan, this.cell)) this.addItem('potion', i, j, 1, randomPotionType(this.depth));
    }

    addItem(kind, i, j, amount = 1, potionType = 'healing') {
        const model = kind === 'gold' ? createGoldModel(amount) : createPotionModel(potionType);
        model.group.position.copy(this.cellToWorld(i, j));
        model.group.visible = false;
        this.levelGroup.add(model.group);
        const color = kind === 'gold' ? null : `#${POTIONS[potionType].glow.toString(16).padStart(6, '0')}`;
        this.items.push({ kind, amount, i, j, model, collected: false, potionType, color });
    }

    // Walking onto a square picks up everything lying on it.
    collectItemsAt(i, j) {
        for (const item of this.items) {
            if (item.collected || item.i !== i || item.j !== j) continue;
            item.collected = true;
            item.model.collect();
            if (item.kind === 'gold') {
                const amount = Math.round(item.amount * (1 + itemBonus(this.hero, 'goldPercent') / 100));
                this.hero.money += amount;
                this.audio.play('coin');
                this.log(`You pick up ${formatMoney(amount)}.`, 'gold');
            } else {
                addPotion(this.hero, item.potionType);
                this.audio.play('potion');
                const potion = POTIONS[item.potionType];
                autoSlot(this.hero, `potion:${item.potionType}`);
                const key = hotbarKeyOf(this.hero, `potion:${item.potionType}`);
                this.log(`You pick up ${/^[aeiou]/i.test(potion.name) ? 'an' : 'a'} ${potion.name.toLowerCase()}${key ? ` (key ${key})` : ' (I: inventory)'}.`, 'good');
            }
        }
        this.updateHud();
    }

    buffed(name) {
        return this.time < (this.buffs[name] ?? 0);
    }

    // Armor rank right now: the hero's (armor, hardening, items) plus a stoneskin elixir.
    heroArmor() {
        return armorRank(this.hero) + (this.buffed('stoneskin') ? POTIONS.stoneskin.armor : 0);
    }

    // A potion other than a healing draught (from the hot list or the inventory).
    drinkFlask(type) {
        const { hero } = this;
        const potion = POTIONS[type];
        if (this.dead) return;
        if (!removePotion(hero, type)) return this.log(`You have no ${potion.name.toLowerCase()}. The apothecary may sell one.`);
        this.audio.play('drink');
        let message;
        if (type === 'antidote') {
            const cured = this.time < (this.poisonUntil ?? 0);
            this.poisonUntil = 0;
            this.buffs.antidote = this.time + potion.seconds;
            message = cured ? 'The antidote burns going down, and the poison is gone.' : 'You drink the antidote. Venom can\'t touch you for a minute.';
        } else if (type === 'tonic') {
            hero.fatigue = FATIGUE.rested;
            message = 'The tonic fizzes behind your eyes. You feel rested, alert and vaguely minty.';
        } else if (potion.seconds) {
            this.buffs[type] = this.time + potion.seconds;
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
    }

    // Venom: an immediate sting, then 1 damage every couple of seconds until it wears off or an
    // antidote cures it. Armor doesn't stop what is already in you.
    poisonHero(type) {
        if (this.buffed('antidote')) return this.log(`Your antidote neutralises the ${type.name}'s venom.`, 'good');
        const venom = rollDamage(type.poison, 0);
        this.damagePlayer(venom, { name: `${type.name}'s venom` });
        if (this.dead) return;
        if (this.time >= (this.poisonUntil ?? 0)) this.nextPoisonTick = this.time + POISON_TICK;
        this.poisonUntil = this.time + POISON_SECONDS;
        const antidote = hotbarKeyOf(this.hero, 'potion:antidote');
        this.log(`You are poisoned! (An antidote${antidote ? `, key ${antidote},` : ''} cures it.)`, 'bad');
        this.achieve('poisoned');
    }

    updatePoison() {
        if (this.dead || this.time >= (this.poisonUntil ?? 0)) return;
        if (this.time < this.nextPoisonTick) return;
        this.nextPoisonTick += POISON_TICK;
        this.damagePlayer({ afterArmor: 1, absorbed: 0, total: 1 }, { name: 'poison in your veins' });
    }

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
    }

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
    }

    // ---- Searching: furniture and the bodies of the slain ----

    addRemains(i, j, name, find) {
        const { group } = createDecorProp(PIECES.bones);
        group.position.copy(this.cellToWorld(i, j)).add(new THREE.Vector3((Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.5));
        group.rotation.y = Math.random() * Math.PI * 2;
        group.visible = false;
        this.levelGroup.add(group);
        this.remains.push({ i, j, name, find, model: group });
    }

    // Whether a thing on square (i, j) is within arm's reach: on the hero's square, or on a
    // neighbouring one with no wall between (furniture that fills its square still counts).
    withinReach(i, j) {
        const { cell } = this;
        if (cell.i === i && cell.j === j) return true;
        const di = i - cell.i;
        const dj = j - cell.j;
        return Math.abs(di) + Math.abs(dj) === 1 && canMove({ ...this.dungeon, blocked: null }, cell.i, cell.j, di, dj);
    }

    // What E would search right now: the thing faced first, then bodies, then anything in reach.
    searchTarget() {
        if (this.dead || this.creating || !this.dungeon) return null;
        const candidates = [...this.remains.map((r) => ({ ...r, body: r })), ...this.searchables].filter((t) => this.withinReach(t.i, t.j));
        if (!candidates.length) return null;
        const [fi, fj] = this.facingDir;
        const score = (t) => (t.i === this.cell.i + fi && t.j === this.cell.j + fj ? 0 : t.body ? 1 : t.i === this.cell.i && t.j === this.cell.j ? 2 : 3);
        return candidates.sort((a, b) => score(a) - score(b))[0];
    }

    search() {
        const target = this.searchTarget();
        if (!target) return;
        const { hero } = this;
        let find;
        if (target.body) {
            find = target.body.find;
            this.remains = this.remains.filter((r) => r !== target.body);
            this.levelGroup.remove(target.body.model);
        } else {
            find = rollSearch(target.piece, this.depth);
            this.plan.looted.push(target.index);
            this.searchables = this.searchables.filter((s) => s.index !== target.index);
        }
        if (target.i !== this.cell.i || target.j !== this.cell.j) this.face(target.i - this.cell.i, target.j - this.cell.j);
        hero.lootStats.searched++;
        const what = target.body ? `the ${target.name}'s body` : `the ${target.name}`;
        if (isEmptyFind(find)) {
            this.audio.play('step');
            const line = NOTHING_LINES[Math.floor(Math.random() * NOTHING_LINES.length)].replaceAll('{name}', target.body ? `${target.name}'s body` : target.name);
            this.log(`You search ${what}. ${line}`);
        } else {
            find = { ...find, money: Math.round(find.money * (1 + itemBonus(hero, 'goldPercent') / 100)) };
            const gained = takeFind(hero, find);
            const parts = gained.map(({ id, count }) => {
                const key = hotbarKeyOf(hero, id);
                const name = id === 'tool:rope' ? `rope for ${count} trap${count > 1 ? 's' : ''}` : `${count > 1 ? `${count} × ` : ''}${describe(id).name}`;
                return key ? `${name} (key ${key})` : name;
            });
            if (find.money) parts.push(formatMoney(find.money));
            this.audio.play(find.money ? 'coin' : 'potion');
            this.log(`You search ${what} and find ${parts.join(', ')}.`, find.money ? 'gold' : 'good');
        }
        if (hero.lootStats.searched >= 25) this.achieve('rummager');
        if (hero.lootStats.searched >= 100) this.achieve('dumpsterDiver');
        this.updateHud();
    }

    // A line over the hot list saying what E does here (searching only; the rest is in the help).
    updateHint(force = false) {
        const target = this.searchTarget();
        const text = target ? `E: search ${target.body ? `the ${target.name}'s body` : `the ${target.name}`}` : '';
        if (!force && text === this.hintText) return;
        this.hintText = text;
        this.dom.hint.textContent = text;
        this.dom.hint.hidden = !text;
    }

    // ---- The inventory and the hot list ----

    // A number key: use whatever is in that hot list slot.
    useHotbar(slot) {
        const id = this.hero.hotbar[slot];
        if (!id) return this.log(`Hot list slot ${HOTBAR_KEYS[slot]} is empty. Fill it from your inventory (I).`);
        this.useItem(id);
    }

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
    }

    useGood(key, good) {
        const { hero } = this;
        const { use } = good;
        let message;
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
    }

    toggleInventory(open) {
        this.inventoryOpen = open;
        this.heldKeys = [];
        if (open) this.renderInventory();
        else this.lastFrame = performance.now();
        this.dom.inventory.hidden = !open;
        this.dom.hotbar.classList.toggle('assigning', open);
    }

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
    }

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
    }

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
        this.dom.inventoryBody.replaceChildren(list, detail);
    }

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
    }

    // ---- HUD ----

    pulse(element) {
        element.classList.remove('active');
        void element.offsetWidth; // restart the CSS animation
        element.classList.add('active');
    }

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
    }

    showBanner(title, subtitle) {
        this.dom.banner.querySelector('h1').textContent = title;
        this.dom.banner.querySelector('p').textContent = subtitle;
        this.dom.banner.hidden = false;
    }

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
    }

    updateSoundLabel() {
        this.dom.sound.textContent = this.audio.isMuted() ? 'Sound off (M)' : 'Sound on (M)';
    }

    render() {
        const now = performance.now();
        const dt = Math.min((now - this.lastFrame) / 1000, 0.1);
        this.lastFrame = now;

        // The world stands still while trading or moving between levels.
        if (!this.shopOpen && !this.transitioning && !this.creating && !this.sheetOpen && !this.menuOpen && !this.boxesOpen && !this.inventoryOpen) {
            this.time += dt;
            const due = this.events.filter((e) => e.at <= this.time);
            this.events = this.events.filter((e) => e.at > this.time);
            due.forEach((e) => e.run());

            if (this.move) {
                this.move.t = Math.min(this.move.t + dt / (this.move.seconds ?? STEP_SECONDS), 1);
                this.player.position.lerpVectors(this.move.from, this.move.to, this.move.t);
                if (this.move.t === 1) this.move = null;
            }
            if (!this.move && this.heldKeys.length) {
                this.tryMove(...DIRECTIONS[this.heldKeys[this.heldKeys.length - 1]]);
            }

            this.updateMonsters(dt);
            this.updateProjectiles(dt);
            this.updateEffects(dt);
            this.updateFatigue(dt);
            this.updatePoison();
            this.updateItems(dt);
            this.regenerate(dt);
        }

        // Turn towards the walking direction along the shortest way round.
        const turn = Math.atan2(Math.sin(this.facing - this.player.rotation.y), Math.cos(this.facing - this.player.rotation.y));
        this.player.rotation.y += turn * Math.min(1, dt * 14);
        this.warrior.update(dt, this.move !== null && !this.shopOpen);
        this.updateProps(dt);

        // Keep the orbit centred on the player while preserving the user's chosen angle/zoom. An
        // invalid position (NaN) is never followed: it would poison the camera for good.
        if (isFinitePoint(this.player.position)) {
            const shift = this.player.position.clone().sub(this.controls.target);
            this.controls.target.add(shift);
            this.camera.position.add(shift);
        }

        this.controls.update();
        this.updateSeeThrough();
        this.updateHint();
        this.warmUpStep();
        this.renderer.render(this.scene, this.camera);
    }
}

// Music for the loading screen. Browsers only start audio after a tap or key press, so the first one
// anywhere starts it; the button turns it on and off (the same setting as M in the game).
const audio = createAudio();
audio.setLoadingTheme(true);
const loadingSound = document.getElementById('loading-sound');
const updateLoadingSound = () => {
    if (!loadingSound) return;
    loadingSound.textContent = audio.isMuted() ? '♪ Music off · tap to turn on'
        : audio.isStarted() ? '♪ Music on · tap to mute' : '♪ Tap anywhere for music';
    loadingSound.setAttribute('aria-pressed', String(!audio.isMuted() && audio.isStarted()));
};
const startLoadingMusic = (e) => {
    if (e.target === loadingSound) return; // the button handles its own taps
    audio.unlock();
    setTimeout(updateLoadingSound, 50); // the audio clock starts a moment after unlock()
};
loadingSound?.addEventListener('click', () => {
    if (!audio.isStarted()) {
        audio.unlock();
        if (audio.isMuted()) audio.toggleMute();
    } else {
        audio.toggleMute();
    }
    setTimeout(updateLoadingSound, 50);
});
window.addEventListener('pointerdown', startLoadingMusic);
window.addEventListener('keydown', startLoadingMusic);
updateLoadingSound();

// What each model downloads, so the loading percentage follows bytes; without it, it counts files.
const modelDownloads = await fetch('/model-downloads.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
const loadingPercent = document.getElementById('loading-percent');
const loadingFill = document.getElementById('loading-fill');
const loadingBar = document.getElementById('loading-bar');
// The Quaternius models are fetched before the first level is built (they're built synchronously
// after that). If any fail to load, those things fall back to their primitive models.
await preloadModels([...new Set([...Object.values(KIT), ...HERO_MODEL_PATHS, ...MONSTER_MODEL_PATHS, ...ITEM_MODEL_PATHS, ...PROP_MODEL_PATHS, ...POTION_MODEL_PATHS, ...Object.values(PIECES).map((p) => p.model).filter(Boolean)])], (fraction) => {
    const percent = Math.floor(fraction * 100);
    if (loadingPercent) loadingPercent.textContent = `${percent}%`;
    if (loadingFill) loadingFill.style.width = `${fraction * 100}%`;
    loadingBar?.setAttribute('aria-valuenow', String(percent));
}, modelDownloads);
window.removeEventListener('pointerdown', startLoadingMusic);
window.removeEventListener('keydown', startLoadingMusic);
audio.setLoadingTheme(false); // fades out; the dungeon's own music takes over
document.getElementById('loading')?.remove();
new FloorMap(document.getElementById('container'), audio);
