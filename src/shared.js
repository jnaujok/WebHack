// Constants and small helpers shared by the game's modules (app.js and the FloorMap method groups).
import * as THREE from 'three';

export const SQUARE_SIZE = 2; // metres per grid square
// Walls and floors come from the Modular Dungeon kit, at its own size: 2 x 2 m wall tiles (0.44 m
// thick) stacked two high, as the kit's 4 m columns and arches are, and 2 x 2 m floor tiles, which
// match the grid. A doorway is a full 2 m tile gap under a lintel tile, closed by a pair of doors.
export const KIT = {
    wall: 'modular-dungeon/Wall_Modular.obj',
    floor: 'modular-dungeon/Floor_Modular.obj',
    torch: 'modular-dungeon/Torch.obj', // 1.15 m wall torch
};
export const WALL_TILE = 2;
export const WALL_COURSES = 2;
export const WALL_HEIGHT = WALL_TILE * WALL_COURSES;
export const WALL_THICKNESS = 0.44;
export const FLOOR_THICKNESS = 0.26;
export const DOOR_HEIGHT = WALL_TILE;
export const DOOR_LEAF = 0.98; // each of the two door leaves
export const TORCH_HEIGHT = 2; // metres up the wall to the torch's bracket
export const WARM_LAYER = 31; // the camera layer used to draw one model at a time while warming up
export const WARM_BUDGET_MS = 3; // time per frame spent warming up models in the background
export const TORCH_LIGHTS = 6; // pooled lights for the nearest wall torches (a fixed count: no shader recompiles)
export const LIT_SIGHT = 20; // squares: what stands in a torch-lit room can be seen from this far, in a straight line
// Ambient light: a cold glow in the dark, a warm fill inside a torch-lit room.
export const AMBIENT_DARK = { sky: new THREE.Color(0x8090b0), ground: new THREE.Color(0x302820), intensity: 0.8 };
export const AMBIENT_LIT = { sky: new THREE.Color(0xffc488), ground: new THREE.Color(0x5a3a20), intensity: 2.6 };
// A depth band's ambient light (depth-bands.js), as three.js colours: { dark, lit }.
export function bandLight(band) {
    const light = ({ sky, ground, intensity }) => ({ sky: new THREE.Color(sky), ground: new THREE.Color(ground), intensity });
    return { dark: light(band.dark), lit: light(band.lit) };
}
export const STEP_SECONDS = 0.16; // time to walk from one square to the next
export const MONSTER_SIGHT = 6; // squares: monsters notice your torch from further away than you see them
export { SWORD_IMPACT_SECONDS } from './combat-rules.js';
export const FADE_SECONDS = 0.45; // black-out while moving between levels
export const STUN_SECONDS = 1.5; // reeling from a massive blow (failed willpower check)
export const HEAL_COOLDOWN = 4;
export const ACHIEVEMENT_SECONDS = 4.5; // how long each announcement stays up (real time)
export const SEE_THROUGH_OPACITY = 0.2; // walls between the camera and the hero fade to this
export { POISON_SECONDS, POISON_TICK } from './hero-state.js'; // venom's timing lives with the hero's state
export { TURN_UNDEAD_TARGET } from './ability-rules.js'; // the rule lives with prayer's other rules
// The timing of skills and spells lives with their rules too (the shared dungeon's server uses it).
export {
    CALTROP_RANGE, CALTROP_COOLDOWN, CALTROP_FLIGHT, SNARE_HOLD_SECONDS, PRAYER_COOLDOWN, SPELL_COOLDOWN, CASTING_WINDOW, BOLT_FLIGHT,
} from './ability-rules.js';
// Real-time adaptation of resting: the book heals 1 health per day of rest; here health creeps
// back slowly once nothing has hit you for a while.
export const REGEN_DELAY = 8;
export const REGEN_SECONDS = 4;
export const DEATH_SOUNDS = {
    goblin: 'goblinDie', skeleton: 'skeletonDie', slime: 'slimeDie', imp: 'impDie', troll: 'trollDie', grubb: 'trollDie', nibbles: 'beastDie', motherClutter: 'trollDie', mimicChild: 'trollDie', junkChest: 'clank',
    sexton: 'skeletonDie', openCoffin: 'clank', graveSkeleton: 'skeletonDie', widow: 'bugDie', lordLinen: 'skeletonDie', ladyLinen: 'skeletonDie',
    blockage: 'slimeDie', blockagePiece: 'slimeDie', drainLever: 'clank', oldRime: 'beastDie', rimeWolf: 'beastDie', hrungk: 'trollDie',
    vicar: 'impDie', vigilCandle: 'clank', professor: 'skeletonDie', soulShelf: 'clank', showrunner: 'impDie', pilotPup: 'beastDie',
    foreman: 'trollDie', beltLever: 'clank', unfinished: 'clank', coldForge: 'clank', brassBertha: 'bugDie', steamVent: 'clank',
    queenQuota: 'bugDie', quotaWorker: 'bugDie', crumbPile: 'slimeDie', motherMildew: 'slimeDie', rootKnot: 'slimeDie', buttercup: 'beastDie',
    understudy: 'goblinDie', croupier: 'goblinDie', ringmaster: 'trollDie', circusTiger: 'beastDie', circusDingo: 'beastDie', beastCage: 'clank',
    eyeInTheRafters: 'slimeDie', sceneryFlat: 'clank', sceneShifter: 'goblinDie', demolitionCrew: 'beastDie', unionPresident: 'trollDie', warden: 'trollDie', strikerGrubb: 'trollDie', strikerHrungk: 'trollDie',
    guestSteward: 'trollDie', guestGerbil: 'beastDie', guestDigger: 'goblinDie', guestSpider: 'beastDie',
    jackal: 'beastDie', sewerRat: 'ratDie', kobold: 'goblinDie', acidBlob: 'slimeDie', floatingEye: 'slimeDie',
    giantAnt: 'bugDie', hillOrc: 'trollDie', yellowMold: 'slimeDie', gasSpore: 'slimeDie', soldierAnt: 'bugDie',
    wolf: 'beastDie', giantBeetle: 'bugDie', ghoul: 'skeletonDie', owlbear: 'trollDie',
    leprechaun: 'goblinDie', giantSpider: 'bugDie', scorpion: 'bugDie', vampireBat: 'ratDie', ogre: 'trollDie',
    humanMummy: 'skeletonDie', gargoyle: 'hitBone', gelatinousCube: 'slimeDie', leocrotta: 'beastDie',
    ochreJelly: 'slimeDie', warg: 'beastDie', winterWolf: 'beastDie', hellHoundPup: 'beastDie', largeMimic: 'trollDie',
    rockTroll: 'trollDie', vampire: 'impDie', lich: 'skeletonDie', hellHound: 'beastDie',
    bat: 'ratDie', giantBat: 'ratDie', raven: 'ratDie', fox: 'beastDie', coyote: 'beastDie', dingo: 'beastDie',
    largeDog: 'beastDie', jaguar: 'beastDie', lynx: 'beastDie', panther: 'beastDie', tiger: 'beastDie',
    rothe: 'beastDie', pony: 'beastDie', horse: 'beastDie', warhorse: 'beastDie', grayUnicorn: 'beastDie',
    titanothere: 'trollDie',
    scatterer: 'bugDie', broodGuardian: 'bugDie', brindleGrub: 'slimeDie', dangerDingo: 'beastDie', badLlama: 'beastDie',
    mindHorror: 'slimeDie', tusklingKnight: 'trollDie', literalFireAnt: 'bugDie', brindledVespa: 'bugDie',
    frenziedGerbil: 'ratDie', feralGoose: 'beastDie',
    lichen: 'slimeDie', bookworm: 'bugDie', cryptHand: 'bugDie', barrowWight: 'skeletonDie', wailingShade: 'ghostDie',
    humanZombie: 'skeletonDie', boneHound: 'skeletonDie', flyingSkull: 'skeletonDie', windingSheet: 'ghostDie', corpseCandle: 'ghostDie', bloatedCorpse: 'slimeDie', tombGuard: 'skeletonDie',
    giantEel: 'beastDie', electricEel: 'beastDie', jellyfish: 'slimeDie', crocodile: 'trollDie', giantCrab: 'bugDie', drownedSailor: 'skeletonDie',
    hollowChorister: 'ghostDie', censerBearer: 'skeletonDie', glassGolem: 'skeletonDie',
    slagling: 'clank', bellowsHound: 'beastDie', ironSentry: 'clank', clockworkRat: 'clank', boilerman: 'clank', brassSpider: 'clank',
    officeDrone: 'bugDie', hiveGuard: 'bugDie', royalJelly: 'slimeDie', stranglerVine: 'slimeDie', sporeling: 'slimeDie', brambleBoar: 'beastDie',
    reflection: 'ghostDie', shardling: 'hitBone', midwayClown: 'goblinDie', carouselHorse: 'beastDie', balloonBeast: 'slimeDie',
    stagehand: 'ghostDie', wardrobeDummy: 'skeletonDie', stageLight: 'clank', turnkey: 'trollDie', jailHound: 'beastDie', oldLag: 'skeletonDie',
    iceTroll: 'trollDie', rimeStalker: 'beastDie', snowWisp: 'ghostDie', cinderling: 'impDie', magmaCrawler: 'slimeDie', salamander: 'beastDie',
    fathomWalker: 'trollDie', gulper: 'beastDie', lanternFish: 'slimeDie', staticGhost: 'ghostDie', laughTrack: 'goblinDie', testCard: 'clank',
};
export const HIT_SOUNDS = {
    skeleton: 'hitBone', slime: 'hitSlime', acidBlob: 'hitSlime', floatingEye: 'hitSlime', yellowMold: 'hitSlime',
    gasSpore: 'hitSlime', giantAnt: 'hitBone', soldierAnt: 'hitBone', giantBeetle: 'hitBone', ghoul: 'hitBone',
    giantSpider: 'hitBone', scorpion: 'hitBone', humanMummy: 'hitBone', gargoyle: 'clank', gelatinousCube: 'hitSlime',
    ochreJelly: 'hitSlime', largeMimic: 'clank', motherClutter: 'clank', mimicChild: 'clank', junkChest: 'clank', lich: 'hitBone',
    sexton: 'hitBone', openCoffin: 'clank', graveSkeleton: 'hitBone', widow: 'hitBone', lordLinen: 'hitBone', ladyLinen: 'hitBone',
    blockage: 'hitSlime', blockagePiece: 'hitSlime', drainLever: 'clank', vigilCandle: 'clank', soulShelf: 'clank', professor: 'hitBone',
    beltLever: 'clank', unfinished: 'clank', coldForge: 'clank', brassBertha: 'clank', steamVent: 'clank',
    queenQuota: 'hitBone', quotaWorker: 'hitBone', crumbPile: 'hitSlime', motherMildew: 'hitSlime', rootKnot: 'hitSlime', understudy: 'clank', beastCage: 'clank', eyeInTheRafters: 'hitSlime', sceneryFlat: 'clank',
    scatterer: 'hitBone', broodGuardian: 'hitBone', literalFireAnt: 'hitBone', brindledVespa: 'hitBone', brindleGrub: 'hitSlime',
    mindHorror: 'hitSlime', tusklingKnight: 'clank',
    lichen: 'hitSlime', cryptHand: 'hitBone', barrowWight: 'hitBone', wailingShade: 'whiff',
    boneHound: 'hitBone', flyingSkull: 'hitBone', windingSheet: 'whiff', corpseCandle: 'whiff', bloatedCorpse: 'hitSlime', tombGuard: 'clank', jellyfish: 'hitSlime', giantCrab: 'clank',
    hollowChorister: 'whiff', glassGolem: 'clank',
    slagling: 'clank', ironSentry: 'clank', clockworkRat: 'clank', boilerman: 'clank', brassSpider: 'clank', officeDrone: 'hitBone', hiveGuard: 'hitBone',
    royalJelly: 'hitSlime', stranglerVine: 'hitSlime', sporeling: 'hitSlime', reflection: 'clank', shardling: 'hitBone', carouselHorse: 'hitBone',
    balloonBeast: 'hitSlime', wardrobeDummy: 'hitBone', stageLight: 'clank', oldLag: 'hitBone', snowWisp: 'whiff', cinderling: 'whiff',
    magmaCrawler: 'clank', fathomWalker: 'clank', staticGhost: 'whiff', laughTrack: 'hitBone', testCard: 'clank',
};
// Explored squares within sight (the room you're in, and what your light reaches) are shown in
// 3D; the rest of the explored map is drawn on parchment (parchment.js).
export const CAMERA_OFFSET = new THREE.Vector3(0, 18, 7); // steep enough to see into 1-square corridors

export const DIRECTIONS = {
    ArrowUp: [0, -1], KeyW: [0, -1],
    ArrowDown: [0, 1], KeyS: [0, 1],
    ArrowLeft: [-1, 0], KeyA: [-1, 0],
    ArrowRight: [1, 0], KeyD: [1, 0],
};
export const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
export const signed = (n) => (n >= 0 ? `+${n}` : `${n}`);
export const cellKey = (i, j) => `${i},${j}`;
// A compass direction for a step of (di, dj) squares: north is up the map (-j).
export function compass(di, dj) {
    const names = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
    return names[(Math.round(Math.atan2(dj, di) / (Math.PI / 4)) + 8) % 8];
}

// Whether a vector's coordinates are all real numbers (not NaN or infinite).
export const isFinitePoint = (v) => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);

// A small item icon (or an empty placeholder of the same size, so lists stay aligned).
export function iconImage(src, className = 'icon') {
    const img = document.createElement(src ? 'img' : 'span');
    img.className = className;
    if (src) {
        img.src = src;
        img.alt = '';
        img.draggable = false;
    }
    return img;
}
