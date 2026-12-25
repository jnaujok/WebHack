import * as THREE from 'three';
import { installSurfaces, lambert as matte } from './render/surfaces.js';
import { Pipeline } from './render/pipeline.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { HERO_MODEL_PATHS } from './player.js';
import { MONSTER_MODEL_PATHS, floorMonsterModelPaths, setHeadFit, HEAD_FIT_PATH } from './monsters.js';
import { preloadModels } from './models.js';
import { generatedModelPaths } from './generated-characters.js';
import { POTION_MODEL_PATHS } from './potions.js';
import { setCalling, setBody, raiseScore, lowerScore, applyClassBuild, clearPoints } from './character.js';
import { ITEM_MODEL_PATHS } from './items.js';
import { PROP_MODEL_PATHS } from './props.js';
import { offerIndex } from './shop.js';
import { hotbarSlotForKey, clearHotbar } from './inventory.js';
import { PIECES } from './decor.js';
import { createAudio } from './audio.js';
import { newSeed, seedFromSearch, dailySeed } from './random.js';
import { wantsOnline } from './net.js';
import { createHeroState, HERO_STATE_FIELDS } from './hero-state.js';
import { KIT, SQUARE_SIZE, TORCH_LIGHTS, AMBIENT_DARK, STEP_SECONDS, DIRECTIONS, isFinitePoint } from './shared.js';
import { heroSheetMethods } from './hero-sheet.js';
import { levelMethods } from './level-builder.js';
import { placeMethods } from './places.js';
import { movementMethods } from './movement.js';
import { fightingMethods } from './fighting.js';
import { abilityMethods } from './abilities.js';
import { rewardMethods } from './rewards.js';
import { saveMethods } from './save-menu.js';
import { bossMethods } from './boss-fight.js';
import { countryMethods } from './country-fight.js';
import { backstageMethods } from './backstage-fight.js';
import { pickupMethods } from './pickups.js';
import { inventoryMethods } from './inventory-ui.js';
import { hudMethods } from './hud.js';
import { onlineMethods } from './online.js';
import { waterMethods } from './water-play.js';
import { atmosphereMethods } from './atmosphere.js';
import { targetBannerMethods } from './target-banner.js';
import { wardenMethods } from './warden-fight.js';
import { climbMethods } from './climb-play.js';
import { isBoss } from './bosses.js';
import { closeUpDistance, createCloseUp } from './close-up.js';
import { lockMethods } from './lock-play.js';
import { setupTouchControls, wantsTouchControls } from './touch-controls.js';
import { canGoFullscreen, enterFullscreen, isFullscreen, isInstalledApp, wantsFullscreenOnEnter } from './fullscreen.js';

class FloorMap {
    constructor(container, audio) {
        this.dom = {
            hpFill: document.getElementById('hp-fill'),
            hpText: document.getElementById('hp-text'),
            stats: document.getElementById('stats'),
            gear: document.getElementById('gear'),
            potions: document.getElementById('potions'),
            fatigue: document.getElementById('fatigue'),
            fatigueFill: document.getElementById('fatigue-fill'),
            fatigueText: document.getElementById('fatigue-text'),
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
            achFolder: document.getElementById('ach-folder'),
            achievements: document.getElementById('achievements'),
            achievementsBody: document.getElementById('achievements-body'),
            achievementsCount: document.getElementById('achievements-count'),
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
        // The hero's place and timers (hero-state.js). Older code reads them as this.cell,
        // this.dead, this.buffs and so on: those names are views onto this object (see below).
        this.me = createHeroState();
        this.audio = audio ?? createAudio(); // the loading screen may have started it already
        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
        // No anti-aliasing on the canvas itself: the pipeline (render/pipeline.js) draws the scene off screen and does its own.
        this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });

        this.heldKeys = [];
        this.lastFrame = performance.now();
        this.time = 0; // game clock in seconds (stops while the shop is open)
        this.messages = [];

        // Every floor of this run follows from its seed: ?seed=... replays a dungeon, ?daily is today's.
        // ?online plays in the shared dungeon: today's unless a seed is given, so everyone meets.
        this.runSeed = seedFromSearch(location.search) ?? (wantsOnline(location.search) ? dailySeed() : newSeed());
        if (wantsOnline(location.search)) this.goOnline();

        this.init(container);
        this.createHero();
        this.startLevel(1);
        this.showCreation();
        this.renderer.setAnimationLoop(() => this.render());
    }

    init(container) {
        container.appendChild(this.renderer.domElement);

        this.controls = new OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.05;
        this.controls.enablePan = false; // the camera follows the player instead
        this.controls.minDistance = 4;
        this.controls.maxDistance = 70;
        this.closeUp = createCloseUp();

        // Only a faint ambient glow; the player's torch (a shadow-casting point light) does the rest.
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFShadowMap;
        this.ambient = new THREE.HemisphereLight(AMBIENT_DARK.sky, AMBIENT_DARK.ground, AMBIENT_DARK.intensity);
        this.ambientLit = 0; // 0 = dark, 1 = inside a torch-lit room (eased)
        this.scene.add(this.ambient);
        // The frame is drawn by the pipeline: high dynamic range, lit by an environment image in the
        // ambient light's colours, then anti-aliased, blurred by motion, bloomed and tone mapped.
        this.pipeline = new Pipeline(this.renderer, this.scene, this.camera, { ambient: this.ambient, search: location.search });
        this.pipeline.rebuild();
        this.pipeline.onLevel = () => this.updateGraphicsLabel();
        // Seen from outside, a torch-lit room glows: a fill light hangs over the nearest one in view.
        this.roomFill = new THREE.PointLight(0xffb070, 0, 1, 0);
        this.scene.add(this.roomFill);

        // Map materials are shared by every level.
        this.materials = {
            floor: matte({ map: this.loadTexture('/floor-texture.jpg') }),
            wall: matte({ map: this.loadTexture('/wall-texture.jpg') }),
            door: matte({ map: this.loadTexture('/door-texture.jpg') }),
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
            this.pipeline.rebuild();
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
        this.dom.achFolder.addEventListener('click', () => {
            this.dom.achFolder.blur(); // or Space would open it again instead of attacking
            this.toggleAchievements(true);
        });
        document.getElementById('achievements-close').addEventListener('click', () => this.toggleAchievements(false));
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
            else if (!this.creating && !this.shopOpen && !this.sheetOpen && !this.menuOpen && !this.boxesOpen && !this.achievementsOpen) this.useHotbar(slot);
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
            if (action === 'body' && key !== this.hero.body) {
                setBody(this.hero, key); // and a name to match
                this.setHeroModel();
                changed = true;
            }
            if (action === 'colours-reset') {
                this.hero.colours = {};
                this.warrior.setColours(this.hero.colours);
                changed = true;
            }
            if (action === 'clear') changed = !!clearPoints(this.hero);
            this.audio.play(changed ? 'step' : 'denied');
            this.hero.health = this.hero.maxHealth; // stamina changes max health while creating
            this.unspentWarned = false;
            this.renderCreation(button.dataset.focus);
            this.updateHud();
        });
        // Colour pickers recolour the hero as they move, without rebuilding the panel.
        this.dom.creationBody.addEventListener('input', (e) => {
            const region = e.target.dataset?.colour;
            if (!region) return;
            this.hero.colours = { ...this.hero.colours, [region]: e.target.value };
            this.warrior.setColours(this.hero.colours);
        });
        document.getElementById('creation-load').addEventListener('click', () => this.toggleMenu(true));
        document.getElementById('menu-resume').addEventListener('click', () => this.toggleMenu(false));
        document.getElementById('menu-new').addEventListener('click', () => this.newGame());
        document.getElementById('menu-graphics')?.addEventListener('click', () => this.cycleGraphics());
        this.updateGraphicsLabel();
        this.dom.menuSlots.addEventListener('click', (e) => {
            const button = e.target.closest('button[data-slot]');
            if (!button) return;
            if (button.dataset.op === 'save') this.saveGame(button.dataset.slot);
            else this.loadGame(button.dataset.slot);
        });
        // Browsers only start audio after a user gesture.
        window.addEventListener('pointerdown', () => this.audio.unlock());
        this.updateSoundLabel();
        // On phones and tablets: an on-screen movement pad and action buttons.
        this.touch = setupTouchControls(this);
        // The menu's Full screen button, for getting back into full screen after leaving it. Shown on
        // touch screens whose browser can do it, while the bars are showing.
        const fullscreenButton = document.getElementById('menu-fullscreen');
        if (fullscreenButton && this.touch && canGoFullscreen() && !isInstalledApp()) {
            const update = () => (fullscreenButton.hidden = isFullscreen());
            fullscreenButton.addEventListener('click', () => enterFullscreen().then(update));
            document.addEventListener('fullscreenchange', update);
            document.addEventListener('webkitfullscreenchange', update);
            update();
        }
    }

    onKeyDown(e) {
        this.audio.unlock();
        if (e.code === 'KeyM') {
            this.audio.toggleMute();
            this.updateSoundLabel();
            return;
        }
        if (e.code === 'KeyG' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target?.closest?.('input, textarea, select')) return this.cycleGraphics();
        if (this.menuOpen) {
            if (e.code === 'Escape') this.toggleMenu(false);
            return;
        }
        if (this.boxesOpen) {
            if (e.code === 'Escape' || e.code === 'KeyO' || e.code === 'Enter') this.toggleBoxes(false);
            e.preventDefault();
            return;
        }
        if (this.achievementsOpen) {
            if (e.code === 'Escape' || e.code === 'KeyJ') this.toggleAchievements(false);
            return; // the other keys scroll the list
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
        if (this.won) return e.code === 'KeyR' ? location.reload() : undefined; // the game is over, for the best of reasons
        if (e.code === 'KeyR' && this.dead && this.mayRollAgain()) location.reload();
        if (this.dead && this.net && DIRECTIONS[e.code]) return this.watchNext(DIRECTIONS[e.code][0] + DIRECTIONS[e.code][1]);
        if (e.code === 'KeyC') return this.toggleSheet(true);
        if (e.code === 'KeyJ') return this.toggleAchievements(true);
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
        if (e.code === 'KeyV') return this.castShock();
        if (e.code === 'KeyB') return this.raiseGuard();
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

    // Closes the camera in on a fight beside the hero, and puts it back afterwards (close-up.js).
    updateCloseUp(dt) {
        const foes = this.dead || this.watching ? [] : this.monsters
            .filter((m) => m.awake && !m.dead && !m.type.prop && !(m.type.disguise && !m.revealed) && (m.entered || this.heroSees(m)))
            .map((m) => ({ di: m.i - this.cell.i, dj: m.j - this.cell.j, boss: !!m.entered || isBoss(m.type) }));
        const arm = this.camera.position.clone().sub(this.controls.target);
        const distance = arm.length();
        const wanted = this.closeUp.update(distance, closeUpDistance(foes, SQUARE_SIZE, this.camera.aspect), this.time, dt);
        if (wanted !== distance && distance > 0) this.camera.position.copy(this.controls.target).addScaledVector(arm, wanted / distance);
    }

    // G, or the menu's Graphics button: automatic, low, medium, high, ultra.
    cycleGraphics() {
        const name = this.pipeline.cycle();
        this.updateGraphicsLabel();
        this.showToast(`Graphics: ${name}`, this.pipeline.governor.choice === 'auto' ? 'Lowers itself if the game runs slowly.' : 'Press G to change.');
    }

    updateGraphicsLabel() {
        const button = document.getElementById('menu-graphics');
        if (button) button.textContent = `Graphics: ${this.pipeline.levelName}`;
    }

    loadTexture(url) {
        const texture = new THREE.TextureLoader().load(url);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
        return texture;
    }

    render() {
        const now = performance.now();
        const dt = Math.min((now - this.lastFrame) / 1000, 0.1);
        this.lastFrame = now;
        this.pipeline.tick();

        // The world stands still while trading or moving between levels. Not in the shared dungeon:
        // nobody can pause it for everyone, so only the stairs and making a character stop the clock.
        const paused = this.transitioning || this.creating || this.won
            || (!this.net && (this.shopOpen || this.sheetOpen || this.menuOpen || this.boxesOpen || this.inventoryOpen || this.achievementsOpen));
        if (!paused) {
            this.time += dt;
            const due = this.events.filter((e) => e.at <= this.time);
            this.events = this.events.filter((e) => e.at > this.time);
            due.forEach((e) => e.run());

            if (this.move) {
                this.move.t = Math.min(this.move.t + dt / (this.move.seconds ?? STEP_SECONDS), 1);
                this.player.position.lerpVectors(this.move.from, this.move.to, this.move.t);
                if (this.move.t === 1) {
                    this.move = null;
                    this.slideOn();
                }
            }
            if (!this.move && this.heldKeys.length) {
                this.tryMove(...DIRECTIONS[this.heldKeys[this.heldKeys.length - 1]]);
            }

            this.updateMonsters(dt);
            this.updateProjectiles(dt);
            this.updateEffects(dt);
            this.updateWater();
            this.updateTargetBanner();
            this.updateFatigue(dt);
            this.updatePoison();
            this.updateItems(dt);
            this.regenerate(dt);
        }
        this.updateOnline(dt);

        // Turn towards the walking direction along the shortest way round.
        const turn = Math.atan2(Math.sin(this.facing - this.player.rotation.y), Math.cos(this.facing - this.player.rotation.y));
        this.player.rotation.y += turn * Math.min(1, dt * 14);
        this.warrior.update(dt, this.move !== null && !this.shopOpen);
        this.updateProps(dt);
        this.updateAtmosphere(dt);

        // Keep the orbit centred on the player while preserving the user's chosen angle/zoom. An
        // invalid position (NaN) is never followed: it would poison the camera for good.
        const followed = this.watching?.warrior.group ?? this.player; // a fallen hero watches another
        if (isFinitePoint(followed.position)) {
            const shift = followed.position.clone().sub(this.controls.target);
            this.controls.target.add(shift);
            this.camera.position.add(shift);
            this.updateCloseUp(dt);
        }

        this.controls.update();
        this.updateSeeThrough();
        this.updateHint();
        this.warmUpStep();
        this.pipeline.render(dt);
    }
}

// The rest of FloorMap's methods live in modules of their own, one per part of the game. They are
// added to the class here, as ordinary (non-enumerable) methods, before the game starts.
for (const methods of [heroSheetMethods, levelMethods, placeMethods, movementMethods, fightingMethods, abilityMethods, rewardMethods, saveMethods, pickupMethods, inventoryMethods, hudMethods, onlineMethods, waterMethods, targetBannerMethods, atmosphereMethods, lockMethods, bossMethods, countryMethods, backstageMethods, wardenMethods, climbMethods]) {
    for (const [name, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(methods))) {
        if (Object.hasOwn(FloorMap.prototype, name)) throw new Error(`FloorMap.${name} is defined twice`);
        Object.defineProperty(FloorMap.prototype, name, { ...descriptor, enumerable: false });
    }
}
// this.cell, this.dead, this.buffs... read and write the hero's state object (this.me), so the
// rules in hero-state.js and the multiplayer server work on the same data.
for (const name of HERO_STATE_FIELDS) {
    if (Object.hasOwn(FloorMap.prototype, name)) throw new Error(`FloorMap.${name} is defined twice`);
    Object.defineProperty(FloorMap.prototype, name, {
        get() {
            return this.me[name];
        },
        set(value) {
            this.me[name] = value;
        },
    });
}

// The title screen. The models load behind it straight away; "Enter the Dungeon" starts the game once
// they're in (or as soon as they are, if it's pressed early).
//
// Its music is on unless the player has muted it (the same setting as M in the game). It plays at once
// where the browser allows autoplay; otherwise the browser holds it until the first touch, click or key
// press, which the Enter button usually is. iOS only counts the end of a touch (or a click) as
// permission, so listen for those as well as pointerdown.
installSurfaces(); // before any model loads: from here on every material is a physically based surface
const audio = createAudio();
audio.setLoadingTheme(true);
const titleScreen = document.getElementById('loading');
const enterButton = document.getElementById('enter-dungeon');
const loadingStatus = document.getElementById('loading-status');
const loadingSound = document.getElementById('loading-sound');
const loadingPercent = document.getElementById('loading-percent');
const loadingFill = document.getElementById('loading-fill');
const loadingBar = document.getElementById('loading-bar');

const updateLoadingSound = () => {
    if (!loadingSound) return;
    loadingSound.textContent = audio.isMuted() ? '♪ Music off · tap to turn on'
        : audio.isStarted() ? '♪ Music on · tap to mute' : '♪ Music on · starts when you tap';
    loadingSound.setAttribute('aria-pressed', String(!audio.isMuted()));
};
const startLoadingMusic = (e) => {
    if (e.target === loadingSound) return; // the button handles its own taps
    audio.unlock();
    setTimeout(updateLoadingSound, 50); // the audio clock starts a moment after unlock()
};
const UNLOCK_EVENTS = ['pointerdown', 'touchend', 'click', 'keydown'];
loadingSound?.addEventListener('click', () => {
    if (!audio.isStarted()) {
        audio.unlock();
        if (audio.isMuted()) audio.toggleMute();
    } else {
        audio.toggleMute();
    }
    setTimeout(updateLoadingSound, 50);
});
for (const type of UNLOCK_EVENTS) window.addEventListener(type, startLoadingMusic);
audio.unlock(); // plays now if autoplay is allowed; otherwise waits for the first touch
const loadingSoundTimer = setInterval(updateLoadingSound, 500); // catches the browser letting it start
updateLoadingSound();

let entered = false;
let loaded = false;
let started = false;
function startGame() {
    if (!entered || !loaded || started) return;
    started = true;
    window.removeEventListener('keydown', pressEnterKey);
    for (const type of UNLOCK_EVENTS) window.removeEventListener(type, startLoadingMusic);
    clearInterval(loadingSoundTimer);
    audio.setLoadingTheme(false); // fades out; the dungeon's own music takes over
    const game = new FloorMap(document.getElementById('container'), audio);
    if (new URLSearchParams(location.search).has('debug')) window.webhack = game; // for looking around from the console
    titleScreen?.classList.add('leaving');
    setTimeout(() => titleScreen?.remove(), 700);
}
enterButton?.addEventListener('click', () => {
    entered = true;
    audio.unlock();
    // Phones: hide the browser bars. Browsers only allow it in answer to a tap, so it's asked here.
    const touch = wantsTouchControls(location.search, window.matchMedia?.('(pointer: coarse)').matches ?? false);
    if (wantsFullscreenOnEnter({ touch, installed: isInstalledApp(), supported: canGoFullscreen() })) enterFullscreen();
    if (!loaded) {
        enterButton.disabled = true;
        enterButton.textContent = 'Opening the gates…';
    }
    startGame();
});
// Enter (or Space) on the keyboard presses it too, unless a button has focus: that button
// (Enter the Dungeon itself, or the music toggle) keeps its own Enter and Space.
const pressEnterKey = (e) => {
    if ((e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') && !entered && !e.target?.closest?.('button, a, input, select, textarea')) {
        e.preventDefault();
        enterButton?.click();
    }
};
window.addEventListener('keydown', pressEnterKey);

// What each model downloads, so the loading percentage follows bytes; without it, it counts files.
const modelDownloads = await fetch('/model-downloads.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
// Where each generated humanoid's head is, for the hats some bosses wear over a borrowed body.
setHeadFit(await fetch(HEAD_FIT_PATH).then((r) => (r.ok ? r.json() : null)).catch(() => null));
// The Quaternius models are fetched before the first level is built (they're built synchronously
// after that). If any fail to load, those things fall back to their primitive models. So are the
// blender-harness characters in assets/models/generated/, whichever of them are there.
// Of the generated characters, only the heroes and the first floor's monsters are fetched now; the
// deeper floors' monsters follow in the background, floor by floor, and each floor waits for its
// own before it is built (descend). A monster whose model hasn't arrived uses its built-in one.
const generated = generatedModelPaths(modelDownloads);
const generatedHeroes = generated.filter((path) => path.includes('/heroes/'));
const generatedMonsters = generated.filter((path) => path.includes('/monsters/'));
const floorModels = (depth, seed) => floorMonsterModelPaths(depth, generatedMonsters, seed);
FloorMap.prototype.loadFloorModels = function loadFloorModels(depth) {
    return preloadModels(floorModels(depth, this.runSeed), undefined, modelDownloads);
};
async function loadDeeperModels() {
    for (let depth = 2; depth <= 40; depth++) await preloadModels(floorModels(depth), undefined, modelDownloads); // already-loaded paths cost nothing
}
await preloadModels([...new Set([...generatedHeroes, ...floorModels(1), ...Object.values(KIT), ...HERO_MODEL_PATHS, ...MONSTER_MODEL_PATHS, ...ITEM_MODEL_PATHS, ...PROP_MODEL_PATHS, ...POTION_MODEL_PATHS, ...Object.values(PIECES).map((p) => p.model).filter(Boolean)])], (fraction) => {
    const percent = Math.floor(fraction * 100);
    if (loadingPercent) loadingPercent.textContent = `${percent}%`;
    if (loadingFill) loadingFill.style.width = `${fraction * 100}%`;
    loadingBar?.setAttribute('aria-valuenow', String(percent));
}, modelDownloads);
loaded = true;
loadDeeperModels();
if (loadingStatus) loadingStatus.textContent = 'The dungeon awaits.';
if (loadingPercent) loadingPercent.textContent = '';
startGame();
