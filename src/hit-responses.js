// What comes out of a monster when it is hit: red blood from a wolf, olive from a goblin, insect
// ichor from an ant, bone chips and purple marrow from a skeleton, dust from a mummy, splinters
// from a mimic. Colours are sRGB, dense core to body to thin edge (after Alderford's creature
// table). No three.js: effects.js draws them; the test checks every monster has a row.
//   kind: 'blood' (beads that fly and splat), 'slime' (fewer, bigger, slower blobs), 'dust' (a
//   puff that hangs and fades), 'chips' (hard bits that bounce and settle).

const RED = [0x780919, 0xb81723, 0xe42c27];
const DARK_RED = [0x4a0510, 0x7a1020, 0xa82030];
const INSECT = [0x486908, 0x9bc313, 0xd9f642];
const TROLL = [0x054849, 0x0b9990, 0x35dbbd];
const EMBER = [0x7a1a05, 0xd04a10, 0xffb040];

export const HIT_RESPONSES = {
    goblin: { kind: 'blood', colors: [0x354805, 0x789412, 0xadca36] },
    skeleton: { kind: 'chips', colors: [0x361949, 0x713898, 0xd8d0b8] }, // purple marrow and bone
    slime: { kind: 'slime', colors: [0x2f6b1a, 0x5aa02c, 0x9ad84a] },
    imp: { kind: 'blood', colors: EMBER },
    jackal: { kind: 'blood', colors: RED },
    sewerRat: { kind: 'blood', colors: RED },
    kobold: { kind: 'blood', colors: [0x5a1a10, 0x8c2a18, 0xc04a2a] },
    acidBlob: { kind: 'slime', colors: [0x6a8a00, 0xb8e010, 0xeaff60] },
    floatingEye: { kind: 'slime', colors: [0x203a6a, 0x5080c0, 0xa0c8f0] },
    giantAnt: { kind: 'blood', colors: INSECT },
    hillOrc: { kind: 'blood', colors: [0x1e1812, 0x3e3026, 0x6a5040] }, // orcs bleed black
    yellowMold: { kind: 'dust', colors: [0x8a7a10, 0xd0c030, 0xfff080] }, // spores
    gasSpore: { kind: 'dust', colors: [0x5a5a5a, 0x8a8a8a, 0xc0c0c0] },
    soldierAnt: { kind: 'blood', colors: INSECT },
    wolf: { kind: 'blood', colors: RED },
    giantBeetle: { kind: 'blood', colors: INSECT },
    ghoul: { kind: 'blood', colors: [0x3a4a20, 0x6a7a30, 0x9aa050] }, // rot
    owlbear: { kind: 'blood', colors: RED },
    leprechaun: { kind: 'blood', colors: RED },
    giantSpider: { kind: 'blood', colors: INSECT },
    scorpion: { kind: 'blood', colors: INSECT },
    vampireBat: { kind: 'blood', colors: DARK_RED },
    ogre: { kind: 'blood', colors: RED },
    humanMummy: { kind: 'dust', colors: [0x6a5a40, 0xa08a60, 0xd0bc90] },
    gargoyle: { kind: 'chips', colors: [0x4a4a4a, 0x7a7a7a, 0xa8a8a8] }, // stone
    gelatinousCube: { kind: 'slime', colors: [0x2a7a7a, 0x5ac0c0, 0xa0f0f0] },
    leocrotta: { kind: 'blood', colors: RED },
    ochreJelly: { kind: 'slime', colors: [0x7a4a10, 0xc07a20, 0xf0b040] },
    warg: { kind: 'blood', colors: RED },
    winterWolf: { kind: 'blood', colors: [0x6a0a20, 0xa82838, 0xd8e8f8] }, // blood and rime
    hellHoundPup: { kind: 'blood', colors: EMBER },
    largeMimic: { kind: 'chips', colors: [0x4a2a10, 0x7a4a20, 0xb07a40] }, // splinters
    rockTroll: { kind: 'blood', colors: TROLL },
    vampire: { kind: 'blood', colors: DARK_RED },
    lich: { kind: 'dust', colors: [0x361949, 0x713898, 0xaf76d8] },
    hellHound: { kind: 'blood', colors: EMBER },
    bat: { kind: 'blood', colors: DARK_RED },
    fox: { kind: 'blood', colors: RED },
    coyote: { kind: 'blood', colors: RED },
    giantBat: { kind: 'blood', colors: DARK_RED },
    rothe: { kind: 'blood', colors: RED },
    pony: { kind: 'blood', colors: RED },
    raven: { kind: 'blood', colors: [0x3a0510, 0x701020, 0x202028] }, // blood and black feathers
    dingo: { kind: 'blood', colors: RED },
    jaguar: { kind: 'blood', colors: RED },
    grayUnicorn: { kind: 'blood', colors: [0x6a5a80, 0xa898c8, 0xf0ecff] }, // pearly, faintly violet
    lynx: { kind: 'blood', colors: RED },
    panther: { kind: 'blood', colors: RED },
    horse: { kind: 'blood', colors: RED },
    largeDog: { kind: 'blood', colors: RED },
    tiger: { kind: 'blood', colors: RED },
    warhorse: { kind: 'blood', colors: RED },
    titanothere: { kind: 'blood', colors: RED },
    scatterer: { kind: 'blood', colors: INSECT },
    broodGuardian: { kind: 'blood', colors: INSECT },
    brindleGrub: { kind: 'slime', colors: [0x8a7a50, 0xd8c890, 0xf4ecd0] }, // pale grub innards
    dangerDingo: { kind: 'blood', colors: RED },
    badLlama: { kind: 'blood', colors: EMBER },
    mindHorror: { kind: 'slime', colors: [0x6a2a5a, 0xc070a8, 0xf0b8d8] },
    tusklingKnight: { kind: 'blood', colors: RED },
    literalFireAnt: { kind: 'blood', colors: EMBER },
    brindledVespa: { kind: 'blood', colors: INSECT },
    frenziedGerbil: { kind: 'blood', colors: RED },
    feralGoose: { kind: 'blood', colors: RED },
    lichen: { kind: 'dust', colors: [0x4a6a50, 0x8ab890, 0xd8f0d0] },
    bookworm: { kind: 'slime', colors: [0x6a5a30, 0xc8b070, 0xf0e8c8] }, // paste
    cryptHand: { kind: 'blood', colors: [0x3a4a20, 0x6a7a30, 0x9aa050] },
    barrowWight: { kind: 'dust', colors: [0x20303a, 0x5a7a8a, 0xa8d0e0] }, // grave cold
    wailingShade: { kind: 'dust', colors: [0x3a4a6a, 0x8098c8, 0xd8e4ff] },
    humanZombie: { kind: 'blood', colors: [0x3a2a20, 0x6a5a38, 0x8a8a50] }, // rot
    boneHound: { kind: 'chips', colors: [0x6a6048, 0xb0a888, 0xe8e2cf] },
    flyingSkull: { kind: 'chips', colors: [0x6a6048, 0xb0a888, 0xe8e2cf] },
    windingSheet: { kind: 'dust', colors: [0x7a7060, 0xb8ac94, 0xe8e0cc] }, // linen and grave dust
    corpseCandle: { kind: 'dust', colors: [0x2050a0, 0x60b0ff, 0xe0f4ff] }, // cold sparks
    bloatedCorpse: { kind: 'slime', colors: [0x4a5a20, 0x8a9a40, 0xc0c870] },
    tombGuard: { kind: 'chips', colors: [0x4a4a44, 0x8a7a50, 0xe8e2cf] }, // rust and bone
    giantEel: { kind: 'blood', colors: DARK_RED },
    electricEel: { kind: 'blood', colors: [0x1a4a8a, 0x40a0f0, 0xf0ff80] }, // blood and sparks
    jellyfish: { kind: 'slime', colors: [0x7a4a9a, 0xc090e0, 0xf0d8ff] },
    crocodile: { kind: 'blood', colors: RED },
    giantCrab: { kind: 'blood', colors: [0x1a3a7a, 0x4070c0, 0x90b8f0] }, // crabs bleed blue
    drownedSailor: { kind: 'slime', colors: [0x1a4a48, 0x3a8a80, 0x90d0c0] }, // mostly seawater
    hollowChorister: { kind: 'dust', colors: [0x5a5048, 0xb0a490, 0xf0e8d0] },
    censerBearer: { kind: 'dust', colors: [0x4a3020, 0x9a7a50, 0xffb040] }, // ash and embers
    glassGolem: { kind: 'chips', colors: [0x2050c0, 0xc02840, 0xf0c040] }, // coloured glass
    grubb: { kind: 'blood', colors: TROLL },
    nibbles: { kind: 'blood', colors: RED },
    motherClutter: { kind: 'chips', colors: [0x4a2a10, 0x7a4a20, 0xb07a40] },
    mimicChild: { kind: 'chips', colors: [0x4a2a10, 0x7a4a20, 0xb07a40] },
    junkChest: { kind: 'chips', colors: [0x4a2a10, 0x7a4a20, 0xb07a40] },
    sexton: { kind: 'blood', colors: [0x3a4a20, 0x6a7a30, 0x9aa050] },
    graveSkeleton: { kind: 'chips', colors: [0x361949, 0x713898, 0xd8d0b8] },
    openCoffin: { kind: 'chips', colors: [0x4a2a10, 0x7a4a20, 0xb07a40] },
    widow: { kind: 'blood', colors: INSECT },
    lordLinen: { kind: 'dust', colors: [0x6a5a40, 0xa08a60, 0xd0bc90] },
    ladyLinen: { kind: 'dust', colors: [0x6a5a40, 0xa08a60, 0xd0bc90] },
    blockage: { kind: 'slime', colors: [0x2a7a7a, 0x5ac0c0, 0xa0f0f0] },
    blockagePiece: { kind: 'slime', colors: [0x2a7a7a, 0x5ac0c0, 0xa0f0f0] },
    drainLever: { kind: 'chips', colors: [0x4a5058, 0x8a5a30, 0x9aa0a8] },
    oldRime: { kind: 'blood', colors: [0x6a0a20, 0xa82838, 0xd8e8f8] },
    rimeWolf: { kind: 'blood', colors: [0x6a0a20, 0xa82838, 0xd8e8f8] },
    hrungk: { kind: 'blood', colors: TROLL },
    vicar: { kind: 'blood', colors: DARK_RED },
    vigilCandle: { kind: 'chips', colors: [0x3a3632, 0xe8dcc0, 0xffc860] },
    professor: { kind: 'dust', colors: [0x361949, 0x713898, 0xaf76d8] },
    soulShelf: { kind: 'chips', colors: [0x3a2418, 0x6a5228, 0x8a50ff] },
    showrunner: { kind: 'blood', colors: EMBER },
    pilotPup: { kind: 'blood', colors: EMBER },
    foreman: { kind: 'blood', colors: TROLL },
    beltLever: { kind: 'chips', colors: [0x4a5058, 0xd8a020, 0x9aa0a8] },
    unfinished: { kind: 'chips', colors: [0x5a5e66, 0x8a8e96, 0xff8a30] },
    coldForge: { kind: 'chips', colors: [0x6a3a2c, 0x34343a, 0xff6a18] },
    brassBertha: { kind: 'chips', colors: [0xc08a34, 0x4a4440, 0xffe0a0] },
    steamVent: { kind: 'chips', colors: [0x44464c, 0xa87c34, 0xe8f0f4] },
    queenQuota: { kind: 'chips', colors: [0x3a1a10, 0x7a3a20, 0xc89048] },
    quotaWorker: { kind: 'chips', colors: [0x3a1a10, 0x7a3a20, 0xc89048] },
    crumbPile: { kind: 'dust', colors: [0xd8b070, 0xa87838, 0xf0dca8] },
    motherMildew: { kind: 'dust', colors: [0xe0c848, 0xb89a28, 0x8a7a30] },
    rootKnot: { kind: 'slime', colors: [0x6a5a28, 0xb89a28, 0x4a3a20] },
    buttercup: { kind: 'blood', colors: DARK_RED },
    understudy: { kind: 'chips', colors: [0xe8f4ff, 0xa8c8e8, 0x6888b0] }, // it breaks like a mirror
    croupier: { kind: 'blood', colors: RED },
    ringmaster: { kind: 'blood', colors: TROLL },
    circusTiger: { kind: 'blood', colors: RED },
    circusDingo: { kind: 'blood', colors: RED },
    beastCage: { kind: 'chips', colors: [0x4a4c52, 0x8a5a2a, 0xc04a3a] },
    eyeInTheRafters: { kind: 'slime', colors: [0xf0ece4, 0x9fe8ff, 0xc03040] },
    sceneryFlat: { kind: 'chips', colors: [0x7a5838, 0x78b8e0, 0xe89a60] },
    sceneShifter: { kind: 'blood', colors: RED },
    demolitionCrew: { kind: 'blood', colors: DARK_RED },
    unionPresident: { kind: 'blood', colors: RED },
    warden: { kind: 'blood', colors: RED },
    guestSteward: { kind: 'blood', colors: TROLL },
    guestGerbil: { kind: 'blood', colors: RED },
    guestDigger: { kind: 'blood', colors: RED },
    guestSpider: { kind: 'blood', colors: TROLL },
    strikerGrubb: { kind: 'blood', colors: TROLL },
    strikerHrungk: { kind: 'blood', colors: TROLL },
    troll: { kind: 'blood', colors: TROLL },
    // The deep floors (deep-monsters.js)
    slagling: { kind: 'chips', colors: [0x5a1a08, 0xd04a10, 0xffc050] }, // slag
    bellowsHound: { kind: 'dust', colors: [0x3a2a20, 0xc06020, 0xffb060] }, // soot and sparks
    ironSentry: { kind: 'chips', colors: [0x2a2a2e, 0x5a5a62, 0xffb060] },
    clockworkRat: { kind: 'chips', colors: [0x6a4a18, 0xb08030, 0xf0d080] }, // cogs
    boilerman: { kind: 'chips', colors: [0x5a3018, 0xa06030, 0xe8e8e8] },
    brassSpider: { kind: 'chips', colors: [0x6a4a18, 0xc09038, 0xf8e0a0] },
    officeDrone: { kind: 'blood', colors: [0x8a6a08, 0xd8b020, 0xffe870] },
    hiveGuard: { kind: 'blood', colors: [0x8a6a08, 0xd8b020, 0xffe870] },
    royalJelly: { kind: 'slime', colors: [0xa06a10, 0xf0b030, 0xfff0a0] },
    stranglerVine: { kind: 'slime', colors: [0x1a4a10, 0x3a8a28, 0x90d860] }, // sap
    sporeling: { kind: 'dust', colors: [0x6a5030, 0xb08a50, 0xf0e0a0] }, // spores
    brambleBoar: { kind: 'blood', colors: [0x4a0510, 0x9a2020, 0x4a7a28] }, // blood and leaves
    reflection: { kind: 'chips', colors: [0x8090a8, 0xc0d0e8, 0xffffff] }, // glass
    shardling: { kind: 'chips', colors: [0x8090a8, 0xc0d0e8, 0xffffff] },
    midwayClown: { kind: 'dust', colors: [0xd02050, 0xf0c030, 0x40b0e0] }, // confetti
    carouselHorse: { kind: 'chips', colors: [0xa03040, 0xe8d8b0, 0xf0c040] }, // painted wood
    balloonBeast: { kind: 'chips', colors: [0xc02060, 0xff4090, 0xff90c0] }, // rubber
    stagehand: { kind: 'blood', colors: [0x101014, 0x303038, 0x60606a] }, // ink
    wardrobeDummy: { kind: 'dust', colors: [0x7a6a50, 0xc0a880, 0xf0e4c8] }, // sawdust
    stageLight: { kind: 'chips', colors: [0x3a3a40, 0xc0c8d8, 0xfff8d0] }, // bulb glass
    turnkey: { kind: 'blood', colors: [0x780919, 0xb81723, 0xe42c27] },
    jailHound: { kind: 'blood', colors: [0x780919, 0xb81723, 0xe42c27] },
    oldLag: { kind: 'dust', colors: [0x5a5a50, 0x9a9a88, 0xd0d0c0] },
    iceTroll: { kind: 'blood', colors: [0x204a7a, 0x4090d0, 0xc0f0ff] },
    rimeStalker: { kind: 'blood', colors: [0x6a0a20, 0xa82838, 0xe8f4ff] },
    snowWisp: { kind: 'dust', colors: [0xa0c8e8, 0xd8f0ff, 0xffffff] },
    cinderling: { kind: 'dust', colors: [0x7a1a05, 0xf06010, 0xffd060] },
    magmaCrawler: { kind: 'slime', colors: [0xa02000, 0xff6010, 0xffe080] }, // lava
    salamander: { kind: 'blood', colors: [0x7a1a05, 0xd04a10, 0xffb040] },
    fathomWalker: { kind: 'slime', colors: [0x0a2a3a, 0x207080, 0x80d0d8] }, // sea water
    gulper: { kind: 'blood', colors: [0x1a0a3a, 0x4a2a80, 0x9070d0] },
    lanternFish: { kind: 'blood', colors: [0x0a3a5a, 0x2090b0, 0x80fff0] },
    staticGhost: { kind: 'dust', colors: [0x404048, 0xa0a0a8, 0xffffff] }, // snow on the screen
    laughTrack: { kind: 'chips', colors: [0xc02040, 0xf0e8d8, 0xffffff] }, // teeth
    testCard: { kind: 'chips', colors: [0x20a0c0, 0xe0d020, 0xd03090] },
};

/** Anything without a row of its own (a new monster) bleeds plain red. */
export const DEFAULT_RESPONSE = { kind: 'blood', colors: RED };

/** The response for a monster type key. */
export function hitResponse(key) {
    return HIT_RESPONSES[key] ?? DEFAULT_RESPONSE;
}

/**
 * How much comes out: a grazing hit a few beads, a big one more, a kill the most. `share` is the
 * blow's damage as a share of the monster's full health.
 */
export function sprayCount(kind, share, killing) {
    const base = kind === 'slime' ? 5 : kind === 'dust' ? 10 : kind === 'chips' ? 7 : 7;
    const extra = Math.round(Math.min(1, Math.max(0, share)) * (kind === 'slime' ? 6 : 10));
    return base + extra + (killing ? base : 0);
}
