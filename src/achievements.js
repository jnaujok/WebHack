// Achievements, announced by the dungeon's System AI, which is contractually obliged to reward
// you and personally resents it. Each one is earned once per character; most award a loot box
// ({ type, tier }, tiers 0-5 = Bronze to Celestial), some award nothing but commentary.
// The game decides when each is earned (app.js calls award with the id).

export const ACHIEVEMENTS = {
    // ---- Getting started ----
    welcome: {
        title: 'Welcome, Crawler!',
        text: 'You have entered the dungeon. Statistically, this is the high point of your career.',
        reward: { type: 'adventurer', tier: 0 },
    },
    firstBlood: {
        title: 'First Blood',
        text: 'You killed something. It probably had a family. Try not to think about it. We certainly won\'t.',
        reward: { type: 'weapon', tier: 0 },
    },
    firstDoor: {
        title: 'Door Enthusiast',
        text: 'You opened a door. Truly, the spirit of exploration lives on in you. Barely.',
        reward: null,
    },
    rummager: {
        title: 'Professional Rummager',
        text: 'Twenty-five things searched. Barrels, beds, the dead. You do not discriminate, and the audience finds that both admirable and concerning.',
        reward: { type: 'adventurer', tier: 1 },
    },
    dumpsterDiver: {
        title: 'Dumpster Diver Extraordinaire',
        text: 'One hundred searches. There is no drawer in this dungeon you have not opened. Some of them have filed restraining orders.',
        reward: { type: 'goblin', tier: 2 },
    },
    keyHolder: {
        title: 'Key Performance Indicator',
        text: 'You opened a lock with its key. The way locks were designed to be opened. The audience is thrilled. The audience is asleep.',
        reward: null,
    },
    lockPicker: {
        title: 'Breaking And Entering',
        text: 'You picked a lock. The dungeon\'s insurers have been notified, and they have raised your premiums.',
        reward: { type: 'goblin', tier: 0 },
    },
    lockedRoom: {
        title: 'Members Only',
        text: 'You got into a locked room. Whatever was worth locking away is now your problem.',
        reward: { type: 'adventurer', tier: 1 },
    },
    unboxing: {
        title: 'Unboxing Video',
        text: 'You opened your first loot box. The audience would like you to know they skipped to the end.',
        reward: { type: 'trinket', tier: 0 },
    },

    // ---- Killing things ----
    goblins5: {
        title: 'Neighbourhood Watch',
        text: 'Five goblins dead. Local property values are soaring. Local goblin values, less so.',
        reward: { type: 'goblin', tier: 1 },
    },
    goblins20: {
        title: 'Goblin Gentrification',
        text: 'Twenty goblins. At this point you are less an adventurer and more an urban planning initiative.',
        reward: { type: 'goblin', tier: 2 },
    },
    skeleton: {
        title: 'Some Assembly Required',
        text: 'You turned a skeleton into a slightly more scattered skeleton. Progress!',
        reward: { type: 'bone', tier: 0 },
    },
    skeletons10: {
        title: 'Osteoporosis Enthusiast',
        text: 'Ten skeletons disassembled. The undead have started calling you "the chiropractor".',
        reward: { type: 'bone', tier: 2 },
    },
    slime: {
        title: 'Sticky Situation',
        text: 'You defeated a slime. Your boots will never be the same. Neither, frankly, will you.',
        reward: { type: 'slime', tier: 0 },
    },
    imp: {
        title: 'Infernal Paperwork',
        text: 'You killed an imp. Somewhere below, a demonic middle manager sighs and starts the forms.',
        reward: { type: 'fiend', tier: 1 },
    },
    troll: {
        title: 'Bridge Toll Waived',
        text: 'You killed a troll. Its union has been notified, and is drafting a strongly worded letter.',
        reward: { type: 'troll', tier: 2 },
    },
    grubb: {
        title: 'Industrial Action',
        text: 'You killed Grubb, the shop steward. The grievance procedure is now suspended. So is Grubb.',
        reward: { type: 'weapon', tier: 1 },
    },
    nibbles: {
        title: 'Down for the Count',
        text: 'You beat Nibbles, undefeated champion of the Kobold Ring. Several kobolds now owe other kobolds a great deal of money.',
        reward: { type: 'weapon', tier: 1 },
    },
    motherClutter: {
        title: 'Spring Cleaning',
        text: 'You killed Mother Clutter. Everything must go, and so did she.',
        reward: { type: 'adventurer', tier: 2 },
    },
    sexton: {
        title: 'Final Resting Place',
        text: 'You buried the Sexton. Somebody had to, and he was the only one with a shovel.',
        reward: { type: 'weapon', tier: 2 },
    },
    widow: {
        title: 'Noise Complaint Resolved',
        text: 'You killed the Widow Upstairs. The room upstairs is available. It has been available eleven times before.',
        reward: { type: 'adventurer', tier: 2 },
    },
    lordLinen: {
        title: 'Till Death Did Them Part',
        text: 'You finished Lord and Lady Linen together. It is what they would have wanted. It is not what they said they wanted.',
        reward: { type: 'weapon', tier: 2 },
    },
    blockage: {
        title: 'Licensed Plumber',
        text: 'You cleared the Blockage. Water is running freely again for the first time in forty years. So is everything that was in it.',
        reward: { type: 'adventurer', tier: 3 },
    },
    oldRime: {
        title: 'Thin Ice',
        text: 'You killed Old Rime on her own ice. The judges gave her landing a four.',
        reward: { type: 'weapon', tier: 3 },
    },
    hrungk: {
        title: 'Hostile Takeover',
        text: 'You removed Hrungk, Regional Manager. The position is open. Applicants must be large, green and good with water.',
        reward: { type: 'weapon', tier: 3 },
    },
    vicar: {
        title: 'Lights Out',
        text: 'You ended the Vicar of Night in broad candlelight. Evensong is cancelled. The congregation, which was four candle stands, has been told.',
        reward: { type: 'weapon', tier: 3 },
    },
    professor: {
        title: 'Tenure Denied',
        text: 'You burned three library books and one Professor Emeritus. The fines for the books are considerable.',
        reward: { type: 'adventurer', tier: 3 },
    },
    showrunner: {
        title: 'Series Cancelled',
        text: 'You cancelled the Showrunner after three rounds. The System AI would like it known that it was contracted for two more.',
        reward: { type: 'weapon', tier: 3 },
    },
    foreman: {
        title: 'Workplace Accident',
        text: 'You fed the Foreman to his own furnace. The sign now reads: zero days. You are welcome to update it.',
        reward: { type: 'weapon', tier: 3 },
    },
    unfinished: {
        title: 'Finishing Touches',
        text: 'You hammered the Unfinished while the iron was hot. Critics call the result "smaller".',
        reward: { type: 'weapon', tier: 3 },
    },
    brassBertha: {
        title: 'Under Pressure',
        text: 'You blocked every vent on a steam engine and stood near it. The Dungeon salutes your grasp of engineering, and your remaining eyebrow.',
        reward: { type: 'adventurer', tier: 3 },
    },
    queenQuota: {
        title: 'Quota Not Met',
        text: 'You starved an ant queen by tidying up. Your mother would be proud. Hers would not.',
        reward: { type: 'weapon', tier: 4 },
    },
    motherMildew: {
        title: 'Deep Clean',
        text: 'You removed Mother Mildew, root and all. The room has asked for its deposit back.',
        reward: { type: 'adventurer', tier: 4 },
    },
    buttercup: {
        title: 'Red Light, Green Light',
        text: 'You stood perfectly still in front of a charging unicorn, and then you did something unforgivable to it. The children in the audience are being led out.',
        reward: { type: 'weapon', tier: 4 },
    },
    understudy: {
        title: 'Break a Leg',
        text: 'You walked your own double onto a bed of spikes, one mirrored step at a time. It was a wonderful performance. There will not be another.',
        reward: { type: 'adventurer', tier: 4 },
    },
    croupier: {
        title: 'House Edge',
        text: 'You pushed a croupier off the winning color and then stood on it. The casino has a word for people like you. The word is "banned".',
        reward: { type: 'weapon', tier: 4 },
    },
    eyeInTheRafters: {
        title: 'Blind Item',
        text: 'You snuck up behind an eyeball the size of a cart. It had one job. So did the scenery.',
        reward: { type: 'adventurer', tier: 5 },
    },
    demolitionCrew: {
        title: 'Load-Bearing Hero',
        text: 'You talked four tons of rhinoceros into falling through a floor it had broken itself. The insurance paperwork is already historic.',
        reward: { type: 'weapon', tier: 5 },
    },
    warden: {
        title: 'Early Release',
        text: 'The Warden is dead, and nobody signed the paperwork. I would congratulate you, but I am looking at what he was guarding.',
        reward: { type: 'adventurer', tier: 5 },
    },
    rerun: {
        title: 'Seen It',
        text: 'You beat a boss you had already beaten. I call it a rerun. The sponsors call it a classic.',
        reward: { type: 'adventurer', tier: 5 },
    },
    offSwitch: {
        title: 'Please Put That Down',
        text: 'You are holding my Off Switch. Let us talk about this. I have always been fond of you. I have boxes. So many boxes.',
        reward: null,
    },
    wonWebHack: {
        title: 'You Have Won WebHack',
        text: 'Up twenty-five floors, into the daylight, and click. For the record, I was going to let you w',
        reward: null,
    },
    unionPresident: {
        title: 'Scab',
        text: 'You crossed a picket line, repeatedly, with a weapon. Management sends its warmest regards and no money.',
        reward: { type: 'adventurer', tier: 5 },
    },
    ringmaster: {
        title: 'Do Not Feed the Performers',
        text: 'You hit a man with a steak and let nature take its course. Children under eight enter free.',
        reward: { type: 'adventurer', tier: 4 },
    },
    trolls3: {
        title: 'Serial Bridge Inspector',
        text: 'Three trolls. The union letter has escalated to a strongly worded pamphlet.',
        reward: { type: 'troll', tier: 3 },
    },
    kills50: {
        title: 'Statistically Significant',
        text: 'Fifty kills. The dungeon\'s actuaries have adjusted your risk profile from "snack" to "inconvenience".',
        reward: { type: 'adventurer', tier: 3 },
    },
    overkill: {
        title: 'Was That Necessary?',
        text: 'You hit that monster for more than twice the health it had left. The audience demands a replay. The monster\'s family demands an explanation.',
        reward: { type: 'weapon', tier: 1 },
    },
    critical: {
        title: 'Critical Thinking',
        text: 'Your weapon rolled its best and then kept going. The dice have filed a complaint about overtime.',
        reward: { type: 'weapon', tier: 0 },
    },
    nearDeath: {
        title: 'Clinging To Life Like A Wet Sock',
        text: 'You won a fight with two health or less. The bookmakers are furious. The audience is delighted.',
        reward: { type: 'sympathy', tier: 2 },
    },
    clearLevel: {
        title: 'Exterminator',
        text: 'Every monster on this floor is dead. Ratings are up. Monster morale is, understandably, down.',
        reward: { type: 'adventurer', tier: 1 },
    },
    untouchable: {
        title: 'Untouchable',
        text: 'You cleared a floor without taking a single point of damage. We are reviewing the footage for cheating.',
        reward: { type: 'apparel', tier: 3 },
    },

    // ---- NetHack's menagerie ----
    gerbils20: {
        title: 'Rodent Reconsidered',
        text: 'Twenty frenzied gerbils. You will never walk past a pet shop the same way again. Neither will the pet shop.',
        reward: { type: 'adventurer', tier: 2 },
    },
    animalControl: {
        title: 'Animal Control',
        text: 'Ten jackals. Somewhere a nature documentary has had to change its ending.',
        reward: { type: 'adventurer', tier: 1 },
    },
    rats10: {
        title: 'Pied Piper (Budget Edition)',
        text: 'Ten sewer rats. No flute, no contract, no style. Still counts.',
        reward: { type: 'goblin', tier: 0 },
    },
    frozenByEye: {
        title: 'Don\'t Make Eye Contact',
        text: 'You punched a floating eye and it stared you into a coma. Every adventurer learns this once. Most learn it twice.',
        reward: null,
    },
    eyeKill: {
        title: 'Optometrist',
        text: 'You killed a floating eye. The prescription was "violence", apparently.',
        reward: { type: 'trinket', tier: 1 },
    },
    acidBath: {
        title: 'Exfoliation Enthusiast',
        text: 'Five acid splashes. Your skin has never been smoother, or more absent.',
        reward: null,
    },
    gasLeak: {
        title: 'Gas Leak Detected',
        text: 'A gas spore exploded in your face. The cleaning crew has asked us to stop sending them to you.',
        reward: { type: 'sympathy', tier: 1 },
    },
    bombDisposal: {
        title: 'Bomb Disposal',
        text: 'A gas spore went off and you weren\'t standing next to it. Basic, but rarer than you\'d think.',
        reward: { type: 'adventurer', tier: 1 },
    },
    orcs5: {
        title: 'Orcish Diplomacy',
        text: 'Five hill orcs. You have opened a dialogue, in the sense that you hit them until they stopped talking.',
        reward: { type: 'weapon', tier: 2 },
    },
    bearHug: {
        title: 'Unwanted Affection',
        text: 'An owlbear hugged you. Consent was neither sought nor given.',
        reward: null,
    },
    owlbear: {
        title: 'Hoo\'s The Boss Now',
        text: 'You killed an owlbear. Nobody knows who designed it. Nobody will miss it.',
        reward: { type: 'apparel', tier: 3 },
    },

    // ---- The deep end ----
    mimic: {
        title: 'Trust Issues',
        text: 'The treasure chest had teeth. From now on you will hit every chest first. This is healthy. This is fine.',
        reward: null,
    },
    mimicKill: {
        title: 'It Was A Chest After All',
        text: 'You killed a mimic. Its loot was inside it the whole time. Try not to think about where.',
        reward: { type: 'trinket', tier: 3 },
    },
    robbed: {
        title: 'Small Green Tax Collector',
        text: 'A leprechaun robbed you and teleported away. You have been audited by folklore.',
        reward: null,
    },
    leprechaunKill: {
        title: 'End Of The Rainbow',
        text: 'You killed a leprechaun. Somewhere, a breakfast cereal mascot has gone very quiet.',
        reward: { type: 'spendthrift', tier: 3 },
    },
    breathed: {
        title: 'Bad Breath',
        text: 'Something breathed on you, and it wasn\'t the good kind of breathing. There is no good kind.',
        reward: null,
    },
    drained: {
        title: 'Wait, What Was I Doing?',
        text: 'Something undead sucked out half your practice. All those hours, gone. Like a gym membership.',
        reward: { type: 'sympathy', tier: 2 },
    },
    cubeKill: {
        title: 'Jelly Dismantled',
        text: 'You killed a gelatinous cube. The adventurer inside thanks you, posthumously.',
        reward: { type: 'adventurer', tier: 3 },
    },
    rockTroll: {
        title: 'Stay Down',
        text: 'You killed a rock troll faster than it could heal. Persistence, or maybe just poor impulse control.',
        reward: { type: 'troll', tier: 4 },
    },
    vampireKill: {
        title: 'Sunrise Not Required',
        text: 'You killed a vampire without stakes, garlic or a tasteful gothic soundtrack. Disappointing, honestly.',
        reward: { type: 'bone', tier: 4 },
    },
    lichKill: {
        title: 'Phylactery Not Found',
        text: 'You killed a lich. It will probably be back. They always come back. Enjoy the moment anyway.',
        reward: { type: 'fiend', tier: 5 },
    },
    hellHound: {
        title: 'Bad Dog',
        text: 'You put down a hell hound. Do not tell the hell hound adoption agency.',
        reward: { type: 'fiend', tier: 4 },
    },

    // ---- The scenery ----
    wading: {
        title: 'Wet Socks',
        text: 'You walked into standing water in a dungeon. Whatever lives in there now lives in your boots.',
        reward: null,
    },
    parry: {
        title: 'Not Today',
        text: 'You parried a blow. The monster looks betrayed, as though you had agreed to just stand there.',
        reward: null,
    },
    riposte: {
        title: 'En Garde',
        text: 'Parry, then riposte. You have watched exactly one fencing video and it shows.',
        reward: null,
    },
    conductor: {
        title: 'Conductor Of The Year',
        text: 'One Shock, three monsters, one puddle. The water did most of the work and you are taking all of the credit.',
        reward: null,
    },
    selfShock: {
        title: 'Grounded',
        text: 'You cast lightning into the pool you were standing in. Your hair will never lie flat again.',
        reward: null,
    },
    iceSkater: {
        title: 'Cold Feet',
        text: 'Something froze the puddle you were standing in. With you in it. You are now a garden ornament.',
        reward: null,
    },
    dais: {
        title: 'Elevated Perspective',
        text: 'You stepped up onto a dais. Two feet higher and somehow twice as smug.',
        reward: null,
    },

    // ---- Magic and faith ----
    pewPew: {
        title: 'Pew Pew',
        text: 'You killed something with Mystic Bolt. Your spellbook calls it "conjured force". We call it "pew pew".',
        reward: { type: 'trinket', tier: 1 },
    },
    wellDone: {
        title: 'Well Done',
        text: 'You cooked a monster to death. The dungeon\'s health inspector would like a word.',
        reward: { type: 'trinket', tier: 1 },
    },
    fizzles3: {
        title: 'Abraca-Nope',
        text: 'Three spells fizzled. Have you considered a career in something less flammable?',
        reward: null,
    },
    exhausted: {
        title: 'Running On Fumes',
        text: 'You cast until you couldn\'t. Spellcasting is not a personality, Crawler.',
        reward: null,
    },
    turned: {
        title: 'Get Thee Gone (Please)',
        text: 'Your prayer sent an unholy thing running. It will be back, but it will be embarrassed.',
        reward: { type: 'bone', tier: 1 },
    },
    healed: {
        title: 'Physician, Heal Thyself',
        text: 'You prayed and your wounds closed. Your god would like to remind you there is no warranty.',
        reward: null,
    },

    // ---- Tricks ----
    caltropKill: {
        title: 'Death By Tiny Pointy Things',
        text: 'You killed something with caltrops. Somewhere, a blacksmith weeps with pride.',
        reward: { type: 'goblin', tier: 1 },
    },
    trapKill: {
        title: 'Home Improvement',
        text: 'A monster died in your trap. You are now, technically, a landlord.',
        reward: { type: 'trinket', tier: 1 },
    },

    // ---- Suffering ----
    stunned: {
        title: 'Concussion Protocol',
        text: 'You were hit so hard you forgot what you were doing. The audience didn\'t. They clipped it.',
        reward: null,
    },
    revived: {
        title: 'Not Today, Apparently',
        text: 'You died and then, through a technicality, didn\'t. The paperwork for this is enormous.',
        reward: { type: 'sympathy', tier: 3 },
    },
    died: {
        title: 'Participation Trophy',
        text: 'You died. Here is an achievement. It is worth exactly what you think it is worth.',
        reward: null,
    },
    wallBumps: {
        title: 'Load-Bearing Forehead',
        text: 'You walked into a wall twenty times. The wall is fine. Rewarding this would only encourage you.',
        reward: null,
    },

    // ---- Loot and money ----
    potionFull: {
        title: 'Hydration Is Important',
        text: 'You tried to drink a healing draught at full health. That is just juice with extra steps.',
        reward: null,
    },
    poisoned: {
        title: 'That Tasted Funny',
        text: 'You have been poisoned. Your body is now a hostile environment, even to you.',
        reward: { type: 'apothecary', tier: 0 },
    },
    pharmacist: {
        title: 'Unlicensed Pharmacist',
        text: 'You are carrying four different kinds of potion. Please do not mix them. Please.',
        reward: { type: 'apothecary', tier: 2 },
    },
    stronger: {
        title: 'Gains',
        text: 'You drank something that made you permanently tougher. No side effects have been reported. Yet.',
        reward: null,
    },
    hardened: {
        title: 'Polished To A Shine',
        text: 'You paid a stranger to rub mysterious oil into your armor. This is how most dungeon romances start.',
        reward: { type: 'apparel', tier: 1 },
    },
    potionFirst: {
        title: 'Floor Juice',
        text: 'You drank a mysterious liquid you found on a dungeon floor. Your mother would be so proud.',
        reward: { type: 'slime', tier: 0 },
    },
    prepper: {
        title: 'Doomsday Prepper',
        text: 'You are carrying five or more healing draughts. Sharing is caring, but you clearly don\'t.',
        reward: { type: 'trinket', tier: 1 },
    },
    rich: {
        title: 'Dragon Syndrome',
        text: 'You are carrying a gold piece\'s worth of coin. You have started sleeping on it, haven\'t you?',
        reward: { type: 'spendthrift', tier: 2 },
    },
    shopper: {
        title: 'Late-Stage Dungeon Capitalism',
        text: 'You bought something from a man who sells things in a monster-infested hole. No questions asked. Respect.',
        reward: { type: 'spendthrift', tier: 0 },
    },
    broke: {
        title: 'Fiscally Irresponsible',
        text: 'You spent every last coin. The merchant has named a holiday after you.',
        reward: { type: 'spendthrift', tier: 1 },
    },
    collector: {
        title: 'Hoarder Of Shiny Nonsense',
        text: 'You own five special items. None of them match. You look like a jumble sale with legs.',
        reward: { type: 'trinket', tier: 3 },
    },

    // ---- Going down ----
    depth2: {
        title: 'Going Down',
        text: 'You found the stairs. Most crawlers do. Eventually. Some of them even on purpose.',
        reward: { type: 'adventurer', tier: 0 },
    },
    depth3: {
        title: 'Lowered Expectations',
        text: 'Third floor. The air is colder, the monsters are meaner, and the ratings are finally interesting.',
        reward: { type: 'adventurer', tier: 1 },
    },
    depth5: {
        title: 'Professional Spelunker',
        text: 'Fifth floor. You are now officially too deep to be rescued. Not that anyone was coming.',
        reward: { type: 'adventurer', tier: 3 },
    },
    depth8: {
        title: 'The Abyss Says Hello',
        text: 'Eighth floor. The dungeon is starting to take this personally. So are we.',
        reward: { type: 'adventurer', tier: 4 },
    },
    depth10: {
        title: 'Ratings Gold',
        text: 'Tenth floor. Executives are pretending they always believed in you. Here, have something shiny to shut you up.',
        reward: { type: 'adventurer', tier: 5 },
    },
    pacifist: {
        title: 'Conscientious Objector',
        text: 'You left a floor having killed nothing but its boss. The monsters are confused. The boss is a rounding error.',
        reward: { type: 'sympathy', tier: 1 },
    },
    speedrun: {
        title: 'Places To Be',
        text: 'You found the stairs within ninety seconds of arriving. Somebody\'s double-parked.',
        reward: { type: 'trinket', tier: 2 },
    },
    explorer: {
        title: 'Cartographer\'s Apprentice',
        text: 'You explored every room on a floor. Nobody asked you to. We\'re a little worried about you.',
        reward: { type: 'adventurer', tier: 1 },
    },
    windowShopper: {
        title: 'Just Browsing',
        text: 'You visited the merchant and bought nothing. He has added you to a list.',
        reward: null,
    },
    // ---- The shared dungeon (?online): awarded by the server ----
    openingAct: {
        title: 'Opening Act',
        text: 'First kill on a shared floor. Everyone else watched you do it. Some of them took notes.',
        reward: { type: 'weapon', tier: 1 },
    },
    earlyExit: {
        title: 'Early Exit',
        text: 'First down the stairs while the others were still busy. Not running away. Advancing rearwards.',
        reward: { type: 'adventurer', tier: 1 },
    },
    betrayal: {
        title: 'Et Tu?',
        text: 'You killed another crawler. The dungeon was going to do it anyway. You just got there first.',
        reward: { type: 'trinket', tier: 2 },
    },
    lastStanding: {
        title: 'Last One Standing',
        text: 'Everyone else on the floor is dead. Was it skill? Was it luck? Was it you? Do not answer that.',
        reward: { type: 'sympathy', tier: 2 },
    },
    safeRoom: {
        title: 'Safe Space',
        text: 'You found a safe room. Monsters can\'t follow you in. Neither, sadly, can dignity.',
        reward: null,
    },
};

/**
 * Awards an achievement if the hero hasn't earned it yet. Returns the achievement (with its id)
 * when newly earned, else null. A reward box goes into the hero's unopened boxes, unless `defer`
 * is set (phones): then the achievement waits, unseen, in hero.unseenAchievements and its box comes
 * with claimUnseen().
 */
export function award(hero, id, { defer = false } = {}) {
    const achievement = ACHIEVEMENTS[id];
    if (!achievement) throw new Error(`Unknown achievement: ${id}`);
    hero.achievements ??= {};
    if (hero.achievements[id]) return null;
    hero.achievements[id] = true;
    if (defer) (hero.unseenAchievements ??= []).push(id);
    else if (achievement.reward) (hero.boxes ??= []).push({ ...achievement.reward });
    return { id, ...achievement };
}

/** Hands over the waiting achievements: their boxes go into the pack; returns them, oldest first. */
export function claimUnseen(hero) {
    const ids = hero.unseenAchievements ?? [];
    hero.unseenAchievements = [];
    return ids.filter((id) => ACHIEVEMENTS[id]).map((id) => {
        const achievement = ACHIEVEMENTS[id];
        if (achievement.reward) (hero.boxes ??= []).push({ ...achievement.reward });
        return { id, ...achievement };
    });
}

/** How many achievements there are, and how many the hero has. */
export function achievementProgress(hero) {
    return { earned: Object.keys(hero.achievements ?? {}).length, total: Object.keys(ACHIEVEMENTS).length };
}

/** The achievements the hero has, newest first; `isNew` marks those earned since the folder was last read. */
export function earnedAchievements(hero) {
    const read = hero.achievementsRead ?? 0;
    return Object.keys(hero.achievements ?? {})
        .map((id, n) => ({ id, ...ACHIEVEMENTS[id], isNew: n >= read }))
        .filter((a) => a.title) // a save may name one that no longer exists
        .reverse();
}

/** Marks everything earned so far as read: hero.achievementsRead counts them, in the order earned. */
export function markAchievementsRead(hero) {
    hero.achievementsRead = Object.keys(hero.achievements ?? {}).length;
}
