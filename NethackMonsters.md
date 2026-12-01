NetHack 3.6.7 (the standard canonical release) contains **385 distinct monster species** organized across **61 ASCII symbol classes** (`a`–`z`, `A`–`Z`, plus punctuation symbols like `@`, `&`, `;`, `:`, `'`, `~`).

### How NetHack Calculates Monster Spawns & Hit Points

Unlike original Rogue's fixed dungeon-depth ranges, NetHack determines spawns and stats dynamically:

* **Base Level & Spawn Depth:** Every monster has a **Base Monster Level** (ranging from Level 0 to Level 70+). In standard dungeon branches, random spawns are capped at roughly $\frac{\text{Player XL} + \text{Dungeon Depth}}{2}$ (with minimum depth floors for high-level creatures, and special themed branches like the Gnomish Mines, Ludios, the Quest, and Gehennom overriding normal generation).
* **Hit Points (HP):** Standard monsters roll `Base Level` × `d8` (so a Level 5 monster has `5d8` HP, or **5–40 HP**). Level 0 monsters roll `1d4` (**1–4 HP**). Unique bosses, Quest nemeses, and demon lords have fixed HP pools (e.g., Rodney has 140 HP; Demogorgon has 200 HP) or elevated base levels (`30d8`–`70d8`).

---

### Part 1: Lowercase Monster Classes (`a`–`z`)

#### `a` — Ants and Insects

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Giant ant** | 2 | 2–16 | Fast (`18` speed); spawns in packs; standard early-game swarm threat. |
| **Killer bee** | 1 | 1–8 | Flying, very fast (`18`), venomous sting (`1d3` + poison); spawns in hives around a queen. |
| **Soldier ant** | 3 | 3–24 | Fast, venomous sting (`3d4` + poison); lethal to low-level characters without poison resistance. |
| **Fire ant** | 3 | 3–24 | Fast, fiery bite (`2d4` fire damage); fire-resistant; spawns in packs. |
| **Giant beetle** | 5 | 5–40 | Slow (`6`), high AC (`4`), heavy bite (`3d6`); tough carapace. |
| **Queen bee** | 9 | 9–72 | Flying, venomous sting (`1d8` + poison), lays eggs; commands swarms of killer bees. |

#### `b` — Blobs and Acidic Creatures

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Acid blob** | 1 | 1–8 | Passive acid splash (`1d8` acid damage when struck in melee); immobile; corrodes weapons. |
| **Quivering blob** | 5 | 5–40 | Slow (`1`), poisonous touch (`1d8`); resistant to sleep and poison. |
| **Gelatinous cube** | 6 | 6–48 | Engulfs items on the floor, paralytic touch (`2d4` + paralysis); immune to cold, shock, sleep, and paralysis. |

#### `c` — Cockatrices

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Chickatrice** | 4 | 4–32 | **Stoning Touch/Hiss:** Touching it bare-handed or being hit by its hissing petrifies you instantly without stone resistance. |
| **Cockatrice** | 5 | 5–40 | **Stoning Touch/Hiss:** Can be wielded as a petrifying weapon if wearing gloves; its corpse also turns creatures to stone. |
| **Pyrolisk** | 6 | 6–48 | **Fiery Gaze:** Blasts fire (`2d6`) at anything in line of sight instead of petrifying; fire-resistant. |

#### `d` — Dogs and Canines

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Jackal** | 0 | 1–4 | Weak early pack predator; low damage (`1d2`). |
| **Fox** | 0 | 1–4 | Fast (`15`) early-game carnivore. |
| **Coyote** | 1 | 1–8 | Pack hunter slightly stronger than a jackal (`1d4`). |
| **Werejackal** | 2 | 2–16 | **Lycanthropy:** Summons jackals, shifts between human and jackal form, infects players with lycanthropy. |
| **Little dog** | 2 | 2–16 | Common starting pet; eats tripe/corpses, steals items from shops for its owner. |
| **Dog** | 4 | 4–32 | Grown pet dog; strong early-game ally (`1d6` bite). |
| **Large dog** | 6 | 6–48 | Fully grown war-hound (`2d4` bite); capable of handling mid-early dungeon threats. |
| **Dingo** | 4 | 4–32 | Wild fast canine (`16` speed) found in mid-early levels. |
| **Wolf** | 5 | 5–40 | Pack hunter (`2d4` bite) common in wooded or cold levels. |
| **Werewolf** | 5 | 5–40 | **Lycanthropy:** Summons wolves, shifts forms, infects with wolf lycanthropy. |
| **Warg** | 7 | 7–56 | Large evil wolf (`2d6` bite); often ridden by goblins or orcs. |
| **Winter wolf cub** | 5 | 5–40 | Cold-resistant (`1d8` bite + `1d8` frost breath). |
| **Winter wolf** | 7 | 7–56 | Cold-resistant, breathes frost (`2d6` cold damage), `2d6` bite. |
| **Hell hound pup** | 7 | 7–56 | Fire-resistant, breathes fire (`2d6`), spawns in Gehennom. |
| **Cerberus** *(Unique)* | 12 | 12–96 | Three-headed guard hound of Gehennom; `3×(2d6)` bites, fire breath (`2d6`), sees invisible. |
| **Hell hound** | 12 | 12–96 | Fast (`14`), fire-resistant, heavy bite (`3d6`) + fire breath (`2d6`). |

#### `e` — Eyes and Spheres

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Gas spore** | 1 | 1–8 | **Explodes on Death:** Deals `4d6` massive explosion damage to all adjacent squares when killed. |
| **Floating eye** | 2 | 2–16 | **Passive Paralysis Gaze:** Hitting it in melee while unblinded freezes you for up to dozens of turns. |
| **Freezing sphere** | 6 | 6–48 | **Explodes on Hit:** Detonates in a burst of freezing cold (`4d6` cold damage), shattering potions. |
| **Flaming sphere** | 6 | 6–48 | **Explodes on Hit:** Detonates in a burst of fire (`4d6` fire damage), burning scrolls. |
| **Shocking sphere** | 6 | 6–48 | **Explodes on Hit:** Detonates in a burst of electricity (`4d6` shock damage), destroying rings/wands. |
| **Beholder** *(Unimplemented/Stub)* | — | — | Defined in code headers but never spawns in standard NetHack 3.6.7. |

#### `f` — Felines

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Kitten** | 2 | 2–16 | Common starting pet; fast (`18`), grows into a housecat and large cat. |
| **Housecat** | 4 | 4–32 | Grown pet feline (`1d6` bite); agile and fast. |
| **Jaguar** | 4 | 4–32 | Fast (`15`), clawed multi-attack (`1d4` bite + `2×1d3` claws). |
| **Lynx** | 5 | 5–40 | Fast (`15`), stealthy wild feline (`1d4` bite + `2×1d3` claws). |
| **Panther** | 5 | 5–40 | Fast (`15`), dangerous multi-attack feline (`1d6` bite + `2×1d4` claws). |
| **Large cat** | 6 | 6–48 | Fully grown pet cat (`2d4` bite); fast and deadly to early monsters. |
| **Tiger** | 6 | 6–48 | Heavy feline predator (`2d6` bite + `2×1d4` claws). |

#### `g` — Gremlins and Gargoyles

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Gremlin** | 5 | 5–40 | **Multiplies in Water:** Splits when wet; steals intrinsic resistances on hit; flees bright light. |
| **Gargoyle** | 6 | 6–48 | High AC (`-4`), stone-resistant (`2d6` claws + `2d4` bite). |
| **Winged gargoyle** | 9 | 9–72 | Flying, very high AC (`-2`), stone-resistant (`3d6` claws + `3d4` bite). |

#### `h` — Humanoids (Dwarves, Gnomes, Hobbits, Bugbears)

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Hobbit** | 1 | 1–8 | Small, peaceful unless provoked; carries slings and food. |
| **Dwarf** | 2 | 2–16 | Infravision, tunnels through rock with pick-axes; common in the Gnomish Mines. |
| **Bugbear** | 3 | 3–24 | Strong goblinoid (`2d4` weapon attack); often carries clubs or morningstars. |
| **Dwarf lord** | 4 | 4–32 | Armored dwarven leader; carries battle-axes, warhammers, and mithril coats. |
| **Dwarf king** | 6 | 6–48 | Heavy armor (`AC 0`), high melee output (`2d6`), commands dwarven squads. |
| **Mind flayer** | 9 | 9–72 | **Brain Extraction & Psychic Blast:** Grabs head to drain Intelligence (`1d4`) and erase map memory; telepathic. |
| **Master mind flayer** | 13 | 13–104 | **Deadly Psychic:** `2×` tentacle brain-drains per round, telepathic, sees invisible, casts psychic blasts. |

#### `i` — Imps and Minor Demons

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Manes** | 1 | 1–8 | Weakest infernal spirit (`3×1d3` claws); spawns in Gehennom. |
| **Homunculus** | 2 | 2–16 | **Sleep Bite:** Bite (`1d3`) puts targets to sleep; immune to sleep and poison. |
| **Imp** | 3 | 3–24 | **Teleport & Regenerate:** Blinks randomly, steals items, regenerates HP. |
| **Lemure** | 3 | 3–24 | Mindless, regenerating blob of damned flesh (`1d3` claws); poison/sleep immune. |
| **Quasit** | 3 | 3–24 | **Dexterity Drain:** Fast (`15`), invisible/blinking, claws reduce Dexterity (`1d2`). |
| **Tengu** | 6 | 6–48 | **Teleport:** Teleports at will; eating its corpse grants teleport control. |

#### `j` — Jellies

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Blue jelly** | 4 | 4–32 | **Passive Cold:** Deals `1d6` frost damage to anyone hitting it in melee; immobile. |
| **Spotted jelly** | 5 | 5–40 | **Passive Acid:** Splashes acid (`1d6`) when hit; divides when struck with iron/acid. |
| **Ochre jelly** | 6 | 6–48 | **Passive Acid:** Heavy acid splash (`2d6`), corrodes weapons, splits under certain attacks. |

#### `k` — Kobolds

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Kobold** | 0 | 1–4 | Weakest armed humanoid; often carries darts or short swords. |
| **Large kobold** | 1 | 1–8 | Slightly tougher kobold warrior (`1d6` weapon). |
| **Kobold lord** | 2 | 2–16 | Leader of kobold bands (`2d4` weapon). |
| **Kobold shaman** | 2 | 2–16 | **Clerical Spells:** Casts magic missiles, paralysis, and healing from afar. |

#### `l` — Leprechauns

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Leprechaun** | 5 | 5–40 | **Gold Theft & Teleport:** Steals your gold and teleports away; drops massive gold hoards if killed before escaping. |

#### `m` — Mimics

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Small mimic** | 7 | 7–56 | **Disguise & Stick:** Mimics an item, door, or stair; holds players fast on hit (`3d4`). |
| **Large mimic** | 8 | 8–64 | **Disguise & Stick:** Stronger mimic (`3d4` + sticky grasp); common in shops. |
| **Giant mimic** | 9 | 9–72 | **Disguise & Stick:** Heavy constricting mimic (`2×3d4`); immune to acid. |

#### `n` — Nymphs

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Wood nymph** | 3 | 3–24 | **Item Theft & Teleport:** Seduces/steals a random inventory item and teleports away; carries potions/wands. |
| **Water nymph** | 3 | 3–24 | **Item Theft & Teleport:** Appears near pools/fountains; steals items and teleports. |
| **Mountain nymph** | 3 | 3–24 | **Item Theft & Teleport:** Found in deeper levels; steals items and teleports. |

#### `o` — Orcs and Goblins

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Goblin** | 0 | 1–4 | Weak early humanoid (`1d4` weapon); infravision. |
| **Hobgoblin** | 1 | 1–8 | Tougher goblinoid soldier (`1d6` weapon). |
| **Orc** | 1 | 1–8 | Greedy humanoid (`1d8` weapon); travels in bands, hoards gold. |
| **Hill orc** | 2 | 2–16 | Stronger orc warrior (`1d6` weapon) with better armor. |
| **Mordor orc** | 3 | 3–24 | Elite orc soldier (`1d6` weapon); common in Orcus-town and deep mines. |
| **Uruk-hai** | 3 | 3–24 | Heavy orc warrior (`1d8` weapon); carries iron armor and crossbows. |
| **Orc shaman** | 3 | 3–24 | **Spellcaster:** Casts offensive magic missiles and curses. |
| **Orc-captain** | 5 | 5–40 | Heavy armored orc commander (`2d4` weapon); commands orcish warbands. |

#### `p` — Piercers

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Rock piercer** | 3 | 3–24 | **Ceiling Ambush:** Hangs disguised as a stalactite; drops onto the player for `2d6` damage. |
| **Iron piercer** | 5 | 5–40 | **Ceiling Ambush:** Drops from ceiling for `3d6` piercing damage; high AC (`0`). |
| **Glass piercer** | 7 | 7–56 | **Ceiling Ambush:** Translucent ceiling ambusher dealing `4d6` piercing damage. |

#### `q` — Quadrupeds

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Rothe** | 2 | 2–16 | Herd animal (`1d3` claw + `1d3` bite); spawns in groups in the Gnomish Mines. |
| **Mumak** | 5 | 5–40 | Massive elephant-like beast (`4d12` butt + `2d6` bite); tramples careless adventurers. |
| **Leocrotta** | 6 | 6–48 | Fast (`18`), powerful predator (`2d6` claws + `2d6` bite + `2d6` claws). |
| **Wumpus** | 8 | 8–64 | Clings to ceilings, drops to bite (`3d6`); homage to *Hunt the Wumpus*. |
| **Titanothere** | 12 | 12–96 | Prehistoric rhino-like giant (`2d8` claw + `2d8` claw + `2d6` trample). |
| **Baluchitherium** | 14 | 14–112 | Colossal hornless rhino (`5d4` claw + `5d4` claw); massive physical damage. |
| **Mastodon** | 20 | 20–160 | Towering prehistoric elephant (`4d8` butt + `4d8` trample); highest base level standard beast. |

#### `r` — Rodents

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Sewer rat** | 0 | 1–4 | Weakest pest (`1d3` bite); spawns in groups. |
| **Giant rat** | 1 | 1–8 | Large rodent (`1d3` bite); common early food source for pets. |
| **Rabid rat** | 2 | 2–16 | **Poison Bite:** Bite (`2d4`) inflicts poison; fast (`12`). |
| **Wererat** | 2 | 2–16 | **Lycanthropy:** Summons rats, shifts forms, infects with rat lycanthropy. |
| **Rock mole** | 3 | 3–24 | **Eats Metals:** Burrows through walls and eats metallic objects/gold off the floor. |
| **Woodchuck** | 3 | 3–24 | Burrows through dirt/rock (`1d6` bite); rarely spawns outside specific encounters. |

#### `s` — Spiders and Scorpions

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Cave spider** | 1 | 1–8 | Web-spinning arachnid (`1d2` bite); immune to webs. |
| **Centipede** | 2 | 2–16 | **Venomous Bite:** Bite (`1d3`) poisons the target. |
| **Giant spider** | 5 | 5–40 | **Webs & Poison:** Spins webs and delivers a strong venomous bite (`2d4` + poison). |
| **Scorpion** | 5 | 5–40 | **Venomous Sting:** Fast (`15`), claws (`2×1d2`) + venomous tail sting (`1d4` + poison). |

#### `t` — Trappers and Lurkers

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Lurker above** | 10 | 10–80 | **Ceiling Engulf:** Disguised as ceiling; drops and suffocates/digests (`1d8` per turn) until cut free. |
| **Trapper** | 12 | 12–96 | **Floor Engulf:** Disguised as floor tile; wraps around player and suffocates (`1d10` per turn). |

#### `u` — Unicorns and Horses

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Pony** | 3 | 3–24 | Herbivorous mount (`1d6` kick + `1d2` bite); can be saddled and ridden. |
| **White unicorn** | 4 | 4–32 | **Lawful:** Fast (`24`), accepts gems of its alignment, drops a **unicorn horn** (essential healing tool). |
| **Gray unicorn** | 4 | 4–32 | **Neutral:** Fast (`24`), drops a unicorn horn; cures status ailments when applied. |
| **Black unicorn** | 4 | 4–32 | **Chaotic:** Fast (`24`), drops a unicorn horn; teleports when threatened. |
| **Horse** | 5 | 5–40 | Standard steed (`1d8` kick + `1d3` bite); fast (`20`), rideable. |
| **Warhorse** | 7 | 7–56 | Heavy combat steed (`1d10` kick + `1d4` bite); fast (`24`), ideal late-game mount. |

#### `v` — Vortices

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Fog cloud** | 3 | 3–24 | **Engulf:** Blindly engulfs player (`1d6` passive damage); immune to sleep/poison/stoning. |
| **Dust vortex** | 4 | 4–32 | **Engulf & Blind:** Engulfs player (`2d8`) and blinds eyes with swirling dust. |
| **Ice vortex** | 5 | 5–40 | **Engulf & Freeze:** Engulfs player (`1d6` cold damage), freezes potions. |
| **Energy vortex** | 6 | 6–48 | **Engulf & Shock/Drain:** Engulfs player (`1d6` shock + drains energy/mana); dangerous on the Astral Plane. |
| **Steam vortex** | 7 | 7–56 | **Engulf & Scald:** Fast (`22`), engulfs player for heavy steam/fire damage (`1d8`). |
| **Fire vortex** | 8 | 8–64 | **Engulf & Burn:** Fast (`22`), engulfs player (`1d10` fire damage), burns scrolls/cloaks. |

#### `w` — Worms

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Baby long worm** | 8 | 8–64 | Young segmented worm (`1d4` bite); grows into a full long worm. |
| **Baby purple worm** | 8 | 8–64 | Young purple worm (`1d6` bite); cannot swallow whole yet. |
| **Long worm** | 8 | 8–64 | **Multi-Tile Body:** Leaves trailing body segments; attacking the tail splits it into two worms! |
| **Purple worm** | 15 | 15–120 | **Swallow Whole:** Engulfs and digests (`2d8` per turn) creatures whole; kills pets instantly if swallowed. |

#### `x` — Xan and Mythical Bugs

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Grid bug** | 0 | 1–4 | **Orthogonal Movement Only:** Can only move/attack North, South, East, or West (`1d1` shock); cannot move diagonally. |
| **Xan** | 7 | 7–56 | **Leg-Wounding Sting:** Fast (`18`), flying insect whose sting (`1d4`) wounds legs, reducing dexterity and preventing kicking/jumping. |

#### `y` — Lights

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Yellow light** | 3 | 3–24 | **Blinding Flash:** Explodes in a bright flash, blinding adjacent unshielded creatures for dozens of turns. |
| **Black light** | 5 | 5–40 | **Hallucination Flash:** Explodes in a dark burst that induces prolonged hallucination. |

#### `z` — Zruty

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Zruty** | 9 | 9–72 | Tough, mindless forest monster (`3d4` claws + `3d6` bite) with high AC (`3`). |

---

### Part 2: Uppercase Monster Classes (`A`–`Z`)

#### `A` — Angelic Beings

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Couatl** | 8 | 8–64 | Flying, lawful, constricting serpent (`2d4` bite + `1d3` wrap); casts clerical spells. |
| **Aleax** | 10 | 10–80 | **Avatar of Vengeance:** Summoned by angry gods; mirrors the player's own stats and gear. |
| **Angel** | 14 | 14–112 | **Guardian:** Wields silver sabers and shields of reflection; resists fire, cold, shock, poison; casts spells. |
| **Ki-rin** | 16 | 16–128 | Lawful celestial steed (`2d4` kick + `2d4` bite + `2d6` butt); casts high-level clerical spells. |
| **Archon** | 19 | 19–152 | **Apex Celestial:** Blinding gaze, wields Demonbane/Sunsword, casts powerful spells, flies (`18` speed); one of the toughest non-unique monsters. |

#### `B` — Bats and Birds

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Bat** | 0 | 1–4 | Flying, erratic movement (`22` speed); low damage (`1d4`). |
| **Giant bat** | 2 | 2–16 | Flying, erratic movement (`22` speed); `1d6` bite. |
| **Raven** | 4 | 4–32 | **Blinding Peck:** Flying (`20` speed), pecks eyes (`1d6` + blindness). |
| **Vampire bat** | 5 | 5–40 | Flying, erratic (`20` speed), drains Strength or HP (`1d6`). |

#### `C` — Centaurs

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Plains centaur** | 4 | 4–32 | Fast (`18`), carries bows/arrows (`1d6` weapon + `1d6` kick). |
| **Forest centaur** | 5 | 5–40 | Fast (`18`), skilled archer (`1d8` weapon + `1d6` kick). |
| **Mountain centaur** | 6 | 6–48 | Fast (`20`), heavy melee/archery (`1d10` weapon + `1d6` kick + `1d6` butt). |

#### `D` — Dragons

*All adult dragons are flying, thick-skinned (`AC -1`), possess breath weapons (`4d6` damage) matching their element, and drop dragon scales when killed.*

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Baby gray dragon** | 12 | 12–96 | Young dragon (`2d6` bite); no breath weapon yet. |
| **Baby silver dragon** | 12 | 12–96 | Young dragon (`2d6` bite); cold-resistant. |
| **Baby red dragon** | 12 | 12–96 | Young dragon (`2d6` bite); fire-resistant. |
| **Baby white dragon** | 12 | 12–96 | Young dragon (`2d6` bite); cold-resistant. |
| **Baby orange dragon** | 12 | 12–96 | Young dragon (`2d6` bite); sleep-resistant. |
| **Baby black dragon** | 12 | 12–96 | Young dragon (`2d6` bite); disintegration-resistant. |
| **Baby blue dragon** | 12 | 12–96 | Young dragon (`2d6` bite); shock-resistant. |
| **Baby green dragon** | 12 | 12–96 | Young dragon (`2d6` bite); poison-resistant. |
| **Baby yellow dragon** | 12 | 12–96 | Young dragon (`2d6` bite); acid-resistant. |
| **Gray dragon** | 15 | 15–120 | **Magic Missile Breath:** Breathes magic missiles (`4d6`), casts spells; scales grant Magic Resistance. |
| **Silver dragon** | 15 | 15–120 | **Frost Breath:** Breathes cold (`4d6`), casts spells; scales grant Reflection. |
| **Red dragon** | 15 | 15–120 | **Fire Breath:** Breathes fire (`4d6`), casts spells; scales grant Fire Resistance. |
| **White dragon** | 15 | 15–120 | **Frost Breath:** Breathes cold (`4d6`), casts spells; scales grant Cold Resistance. |
| **Orange dragon** | 15 | 15–120 | **Sleep Breath:** Breathes sleep gas, casts spells; scales grant Sleep Resistance. |
| **Black dragon** | 15 | 15–120 | **Disintegration Breath:** Breathes an instant-kill disintegration beam (unless resisted or reflected). |
| **Blue dragon** | 15 | 15–120 | **Lightning Breath:** Breathes electricity (`4d6`), casts spells; scales grant Shock Resistance. |
| **Green dragon** | 15 | 15–120 | **Poison Gas Breath:** Breathes toxic gas (`4d6`), casts spells; scales grant Poison Resistance. |
| **Yellow dragon** | 15 | 15–120 | **Acid Breath:** Breathes acid (`4d6`), casts spells; scales grant Acid Resistance. |
| **Chromatic Dragon** *(Quest Nemesis)* | 16 | 16–128 | **Caveman Nemesis:** Breathes random elements, casts high-level spells, `3d8` bite + `2×1d8` claws. |
| **Ixoth** *(Quest Nemesis)* | 15 | 15–120 | **Knight Nemesis:** Ancient red dragon; breathes fire (`4d6`), casts spells, sees invisible. |

#### `E` — Elementals and Stalkers

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Stalker** | 8 | 8–64 | **Invisibility:** Naturally invisible, flying (`12` speed), heavy melee (`4d4`). |
| **Air elemental** | 8 | 8–64 | **Engulf & Whirlwind:** Fast (`36`), engulfs targets (`1d10`), throws items/creatures; common on Elemental Plane of Air. |
| **Fire elemental** | 8 | 8–64 | **Passive & Active Fire:** Deals `3d6` fire damage on attack and passive fire damage when struck; fire-immune. |
| **Earth elemental** | 8 | 8–64 | **Passes Through Rock:** Moves through solid stone walls (`4d6` crushing blow); slow (`6`). |
| **Water elemental** | 8 | 8–64 | **Engulf & Drown:** Swims rapidly, engulfs targets (`5d6` crushing water damage). |

#### `F` — Fungi and Molds

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Lichen** | 0 | 1–4 | Immobile, harmless plant (`0` damage); leaves non-perishable corpses. |
| **Brown mold** | 1 | 1–8 | **Passive Cold:** Deals `1d6` frost damage to melee attackers; immobile. |
| **Yellow mold** | 1 | 1–8 | **Passive Stun:** Releases stunning spores (`1d4`) when struck; immobile. |
| **Green mold** | 1 | 1–8 | **Passive Acid:** Splashes acid (`1d4`) when struck; immobile. |
| **Red mold** | 1 | 1–8 | **Passive Fire:** Burns melee attackers (`1d4` fire); immobile. |
| **Shrieker** | 3 | 3–24 | **Alarm Scream:** Emits a deafening shriek when hit, waking every monster on the level. |
| **Violet fungus** | 3 | 3–24 | **Hallucination & Holding:** Grabs adjacent players (`1d4`) and induces severe hallucination (`1d4`). |

#### `G` — Gnomes

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Gnome** | 1 | 1–8 | Infravision, peaceful to fellow gnomes/dwarves; carries crossbows and candles. |
| **Gnome lord** | 3 | 3–24 | Armored gnomish leader (`1d8` weapon). |
| **Gnomish wizard** | 3 | 3–24 | **Spellcaster:** Casts offensive and defensive arcane spells. |
| **Gnome king** | 5 | 5–40 | Ruler of the Gnomish Mines (`2d6` weapon); carries magic items and gold. |

#### `H` — Giants and Ettins

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Giant** | 6 | 6–48 | **Boulder Thrower:** Throws boulders from afar, deals `2d10` melee damage; high Strength. |
| **Stone giant** | 6 | 6–48 | Throws boulders, high AC (`0`), `2d10` club/melee damage. |
| **Hill giant** | 8 | 8–64 | Throws boulders, `2d8` melee damage; common in Castle/mines. |
| **Fire giant** | 9 | 9–72 | Fire-resistant, throws boulders, `2d10` melee damage. |
| **Frost giant** | 10 | 10–80 | Cold-resistant, throws boulders, `2d12` melee damage. |
| **Ettin** | 10 | 10–80 | Two-headed giant (`2d8` + `3d6` dual-weapon attacks). |
| **Storm giant** | 16 | 16–128 | **Lightning & Boulders:** Shock-resistant, casts lightning bolts, `2d12` melee damage. |
| **Titan** | 16 | 16–128 | **High Spellcaster:** Flying (`18` speed), casts summon/curse/attack spells, `2×2d8` melee. |
| **Minotaur** | 15 | 15–120 | **Pure Physical Juggernaut:** Fast (`15`), `3d10` claw + `3d10` claw + `2d8` gore; no magic, pure lethal melee. |
| **Cyclops** *(Quest Nemesis)* | 18 | 18–144 | **Tourist Nemesis:** Throws boulders (`3d10`), `4d8` melee swing, sees invisible. |
| **Lord Surtur** *(Quest Nemesis)* | 20 | 20–160 | **Valkyrie Nemesis:** Fire-immune giant king (`2d10` weapon + `2d10` weapon), casts clerical spells. |

#### `I` — Jabberwock

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Jabberwock** | 15 | 15–120 | **Heavy Multi-Attack:** Fast (`12`), `2d10` bite + `2d10` bite + `2d4` claw + `2d4` claw; terrifying late-game physical damage. |

#### `K` — Keystone Kops

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Keystone Kop** | 1 | 1–8 | **Shopkeeper Police:** Spawns in squads when you rob or anger a shopkeeper; carries rubber hoses and cream pies. |
| **Kop Sergeant** | 2 | 2–16 | Leads Kop squads (`1d6` club/hose). |
| **Kop Lieutenant** | 3 | 3–24 | Armed with clubs and blinding cream pies (`1d8`). |
| **Kop Kaptain** | 4 | 4–32 | Commander of the Kops (`2d6`); spawns with flashlights and heavy clubs. |

#### `L` — Liches

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Lich** | 11 | 11–88 | **Undead Spellcaster:** Cold-touch (`1d10`), casts curses, summons nasties, teleports to stairs to heal. |
| **Demilich** | 14 | 14–112 | **Greater Undead Mage:** High magic resistance, casts destroy-armor and paralysis spells, regenerates. |
| **Master lich** | 17 | 17–136 | **Arch-Undead Mage:** `3d6` freezing touch, casts devastating curses, summons high-level monsters. |
| **Arch-lich** | 25 | 25–200 | **Apex Undead:** `5d6` freezing touch, 90% magic resistance, casts relentless curses, summons demons/dragons, teleports to stairs. |

#### `M` — Mummies

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Kobold mummy** | 3 | 3–24 | **Withering Touch:** Slow undead (`1d4` touch); immune to cold, sleep, poison. |
| **Gnome mummy** | 4 | 4–32 | Slow undead (`1d6` touch); resists cold/sleep/poison. |
| **Orc mummy** | 5 | 5–40 | Slow undead (`1d6` touch); found in tombs and Orcus-town. |
| **Dwarf mummy** | 5 | 5–40 | Slow undead (`1d6` touch); tough AC (`5`). |
| **Elf mummy** | 6 | 6–48 | Faster undead (`12` speed, `2d4` touch). |
| **Human mummy** | 6 | 6–48 | Standard tomb guardian (`2d4` + `2d4` claws); vulnerable to fire. |
| **Ettin mummy** | 7 | 7–56 | Massive undead (`2d6` + `2d6` claws); high damage for its level. |
| **Giant mummy** | 8 | 8–64 | Towering undead (`3d4` + `3d4` claws); heavily resistant to cold. |

#### `N` — Nagas

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Red naga hatchling** | 3 | 3–24 | Fire-resistant (`1d4` bite). |
| **Black naga hatchling** | 3 | 3–24 | Acid/stone-resistant (`1d4` bite). |
| **Golden naga hatchling** | 3 | 3–24 | Poison-resistant (`1d4` bite). |
| **Guardian naga hatchling** | 3 | 3–24 | Poison-resistant (`1d4` bite). |
| **Red naga** | 6 | 6–48 | **Fire Breath:** Breathes fire (`2d6`), `2d4` bite; fire-resistant. |
| **Black naga** | 8 | 8–64 | **Acid Spit:** Spits acid (`2d6`), `2d6` bite; immune to acid and stoning. |
| **Golden naga** | 10 | 10–80 | **Spellcaster:** Casts clerical spells, `2d6` bite; poison-resistant. |
| **Guardian naga** | 12 | 12–96 | **Venom Spit & Spells:** Spits blinding venom (`1d6`), casts spells, `1d6` bite + `1d6` hug. |

#### `O` — Ogres

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Ogre** | 5 | 5–40 | Heavy brute (`2d5` weapon); carries battle-axes or clubs. |
| **Ogre lord** | 7 | 7–56 | Armored ogre leader (`2d6` weapon); high physical damage. |
| **Ogre king** | 9 | 9–72 | Heavy armored ogre ruler (`3d5` weapon); commands ogre bands. |

#### `P` — Puddings and Oozes

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Gray ooze** | 3 | 3–24 | **Rust & Dissolve:** Corrodes metal weapons/armor on contact (`2d8` acid); immune to cold, fire, shock, acid. |
| **Brown pudding** | 5 | 5–40 | **Divides:** Splits into two puddings when hit by iron weapons or electricity; immune to cold/shock/acid. |
| **Green slime** | 6 | 6–48 | **Slime Transformation:** Touch infects you with **slime**—turning you into a green slime within turns unless burned off with fire! |
| **Black pudding** | 10 | 10–80 | **Divides & Corrodes:** Corrodes weapons (`3d8` acid), splits when hit with iron/shock; immune to almost all elements. |

#### `Q` — Quantum Mechanics

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Quantum mechanic** | 7 | 7–56 | **Heisenberg Teleport:** Fast (`12`), hitting you (`1d4`) teleports you randomly across the level; carries rings/potions. |

#### `R` — Rust Monsters and Disenchanters

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Rust monster** | 5 | 5–40 | **Passive & Active Rust:** Rusts your metallic armor and weapons both when it hits you and when you strike it with metal! |
| **Disenchanter** | 12 | 12–96 | **Drains Enchantments:** Strips `+1` enchantment off your weapons/armor/rings on contact (`4d4`). |

#### `S` — Snakes

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Garter snake** | 1 | 1–8 | Harmless, fast (`15`) early snake (`1d2` bite). |
| **Snake** | 4 | 4–32 | Fast (`15`), constricting/biting serpent (`1d6`). |
| **Water moccasin** | 4 | 4–32 | **Venomous Bite:** Swims in water/moats; delivers a toxic bite (`1d6` + poison). |
| **Python** | 6 | 6–48 | **Constrictor:** Grabs and squeezes targets (`1d4` bite + `2d4` constriction). |
| **Pit viper** | 6 | 6–48 | **Venomous Bite:** Fast (`15`), `2×` venomous bites (`1d4` + poison) per turn. |
| **Cobra** | 6 | 6–48 | **Blinding Venom Spit:** Spits blinding poison from afar + venomous bite (`2d4`). |

#### `T` — Trolls

*All trolls regenerate HP rapidly every turn and can **revive from their own corpses** repeatedly unless eaten, stoned, dissolved, or burned.*

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Troll** | 7 | 7–56 | Regenerates and revives; `4d2` weapon + `2d6` claw + `2d6` bite. |
| **Ice troll** | 9 | 9–72 | Cold-resistant, regenerates/revives (`2d6` claw + `2d6` cold bite). |
| **Rock troll** | 9 | 9–72 | High AC (`0`), regenerates/revives (`3d6` weapon + `2d6` claw + `2d6` bite). |
| **Water troll** | 11 | 11–88 | Swims, regenerates/revives (`2d8` claw + `2d8` claw + `2d6` bite). |
| **Olog-hai** | 13 | 13–104 | Armored elite war-troll (`3d6` weapon + `2d8` claw + `2d8` bite); regenerates/revives. |

#### `U` — Umber Hulks

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Umber hulk** | 9 | 9–72 | **Confusing Gaze & Tunneling:** Looking at it confuses you; tunnels through solid rock (`3d4` claws + `2d5` mandibles). |

#### `V` — Vampires

*Vampires fly, regenerate, drain Experience Levels (`1d4`), and shift into bats/fog clouds.*

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Vampire** | 10 | 10–80 | Level-draining bite (`1d6` + drain), `1d6` claw; vulnerable to silver. |
| **Vampire lord** | 12 | 12–96 | Stronger undead noble (`1d8` claw + `1d8` level-draining bite); casts spells. |
| **Vampire mage** | 20 | 20–160 | **Arcane Vampire:** High-level spellcaster + `1d8` level-draining bite; spawns in Gehennom. |
| **Vlad the Impaler** *(Unique)* | 14 | 14–112 | **Tower Boss:** Holds the **Candelabrum of Invocation**; `2d10` weapon + `1d10` level-draining bite. |

#### `W` — Wraiths and Barrow Wights

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Barrow wight** | 3 | 3–24 | **Level Drain:** Undead guardian (`1d4` level-draining touch); casts clerical spells. |
| **Wraith** | 6 | 6–48 | **Level Drain & Corpse:** Drains Experience Levels (`1d6`); eating its corpse grants you `+1` Experience Level! |
| **Nazgul** | 13 | 13–104 | **Ringwraith:** Curses items, drains levels (`1d4`), breathes sleep gas; spawns with a ring. |

#### `X` — Xorns

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Xorn** | 8 | 8–64 | **Phases Through Walls:** Walks effortlessly through solid rock; `3×1d3` claws + `4d6` bite; immune to fire/cold/shock. |

#### `Y` — Apes and Yetis

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Monkey** | 2 | 2–16 | **Steals Items:** Fast (`12`), snatches items from your pack and flees. |
| **Ape** | 4 | 4–32 | Strong jungle primate (`2×1d4` fists + `1d6` bite). |
| **Owlbear** | 5 | 5–40 | **Bear Hug:** `2×1d6` claws + `2d8` crushing hug that holds you in place. |
| **Yeti** | 5 | 5–40 | Cold-resistant (`2×1d6` claws + `1d6` bite). |
| **Carnivorous ape** | 6 | 6–48 | Aggressive pack primate (`2×1d4` fists + `1d8` bite). |
| **Sasquatch** | 7 | 7–56 | Fast (`15`), elusive forest giant (`2×1d6` fists + `1d8` kick). |

#### `Z` — Zombies

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Kobold zombie** | 0 | 1–4 | Slow mindless undead (`1d4` punch). |
| **Gnome zombie** | 1 | 1–8 | Slow undead (`1d5` punch). |
| **Orc zombie** | 2 | 2–16 | Slow undead (`1d6` punch); common in graveyards. |
| **Dwarf zombie** | 2 | 2–16 | Slow undead (`1d6` punch). |
| **Elf zombie** | 3 | 3–24 | Slightly faster undead (`1d7` punch). |
| **Human zombie** | 4 | 4–32 | Classic undead (`1d8` punch); spawns in packs in graveyards. |
| **Ettin zombie** | 6 | 6–48 | Heavy two-headed undead (`2×1d10` punches). |
| **Giant zombie** | 8 | 8–64 | Towering undead (`2×2d8` punches). |
| **Ghoul** | 3 | 3–24 | **Paralysis Claws:** Claws (`1d2`) paralyze living targets; eats corpses. |
| **Skeleton** | 12 | 12–96 | **Slowing Touch:** Found in the Castle/Gehennom; `2d6` weapon + `1d6` slowing touch; immune to piercing/slashing resistance quirks. |

---

### Part 3: Special Symbol Classes (`@`, `&`, `;`, `:`, `'`, `~`)

#### `@` — Humans, Elves, Shopkeepers, and Quest Characters

*Most `@` creatures use weapons, armor, wands, and potions just like the player.*

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Straw golem / Paper golem / Wax golem** | — | — | *(Listed under `'` Golems below).* |
| **Human** | 0 | 1–4 | Generic baseline human (rarely spawns directly). |
| **Wererat / Werejackal / Werewolf (Human form)** | 2–5 | 2–40 | **Lycanthropes:** Shifts between `@` human form and animal form. |
| **Elf** | 10 | 10–80 | Fast (`12`), infravision, sleep-resistant; carries elven mithril and bows. |
| **Woodland-elf / Green-elf / Grey-elf** | 4–6 | 4–48 | Elven sub-races (`12` speed) armed with elven daggers, spears, and bows. |
| **Elf-lord** | 8 | 8–64 | Elite elven commander (`2×` weapon attacks); carries high-grade elven gear. |
| **Elvenking** | 9 | 9–72 | Ruler of the elves (`2×` weapon attacks); wears crystal plate or mithril. |
| **Doppelganger** | 9 | 9–72 | **Shapeshifter:** Mimics other monsters (`1d12` weapon); sees invisible. |
| **Shopkeeper** | 12 | 12–96 | **Deadly Merchant:** Fast (`18`), carries wands of striking/magic missile, high-level potions, and massive melee (`4d4`). |
| **Prisoner** | 12 | 12–96 | Chained NPCs found in Fort Ludios and the Castle. |
| **Oracle** | 12 | 12–96 | Peaceful sage in Sokoban/Delphi who sells major and minor consultations. |
| **Aligned priest** | 12 | 12–96 | Temple guardian; casts high-level clerical spells, carries holy water and robes. |
| **High priest** | 25 | 25–200 | **Astral Plane Guardian:** Casts deadly clerical spells, `2×` heavy mace swings, magic resistant. |
| **Soldier** | 6 | 6–48 | Armed with rifles/crossbows, grenades (potions), and daggers; found in Fort Ludios and the Castle. |
| **Sergeant** | 8 | 8–64 | Squad leader (`1d8` weapon); carries whistles and wands. |
| **Nurse** | 11 | 11–88 | **Healer:** Hitting an unarmored player **heals your HP and raises your Max HP** instead of hurting you! |
| **Lieutenant** | 10 | 10–80 | Officer (`2×` weapon attacks); leads military platoons. |
| **Captain** | 12 | 12–96 | Commander (`2×` weapon attacks); carries bugles, wands, and heavy armor. |
| **Watchman** | 3 | 3–24 | Town guard in Minetown; peaceful unless you commit crimes. |
| **Watch captain** | 10 | 10–80 | Commander of the Minetown watch; carries silver sabers and whistles. |
| **Medusa** *(Unique)* | 20 | 20–160 | **Petrifying Gaze:** Looking at her without a blindfold or reflection turns you to stone instantly; `2d4` claw + `1d8` snake-hair poison bite. |
| **Wizard of Yendor ("Rodney")** *(Unique)* | 30 | **140** (Fixed) | **Primary Antagonist:** Steals the Amulet of Yendor, casts Double Trouble (clones himself), curses inventory, teleports, and **resurrects repeatedly** until you ascend! |
| **Croesus** *(Unique)* | 20 | 20–160 | **King of Fort Ludios:** Guards massive gold vaults; carries heavy armor and magical weapons. |
| **Charon** *(Unique)* | 76 | **140** (Fixed) | **Ferryman of the Styx:** Peaceful boatman in Gehennom; takes gold to ferry you across water; lethal if provoked. |
| **Quest Leaders (13)** | 12–20 | 12–160 | *Lord Carnarvon, Pelias, Shaman Karnov, Earendil, Elwing, Hippocrates, King Arthur, Grand Master, Arch Priest, Orion, Master of Thieves, Lord Sato, Twoflower.* |
| **Quest Nemeses (13)** | 14–20 | 14–160 | *The Minion of Huhetotl, Thoth Amon, Chromatic Dragon, Goblin King, Cyclops, Ixoth, Master Kaen, Nalzok, Scorpius, Master Assassin, Ashikaga Takauji, Lord Surtur, The Dark One.* (Each guards their class's Quest Artifact). |
| **Quest Guardians (13)** | 10 | 10–80 | *Neanderthal, High-elf, Apprentice, Warrior, Student, Chieftain, Page, Abbot, Acolyte, Hunter, Thug, Ninja, Ronin.* |

#### `&` — Major Demons and Devils

*Demons are fire- and poison-resistant, can gate in other demons, and rule Gehennom.*

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Water demon** | 8 | 8–64 | Emerges from fountains; grants wishes if befriended, otherwise `1d3` claws + `1d3` bite. |
| **Succubus / Incubus** | 6 | 6–48 | **Seduction:** Removes your armor, drains or grants Experience Levels/attributes, teleports. |
| **Horned devil** | 6 | 6–48 | `1d4` weapon + `1d4` claw + `1d4` bite + `1d3` tail sting. |
| **Erinys** | 7 | 7–56 | **Poison Whip:** Flying fury (`2d4` weapon + `2d4` venomous whip). |
| **Barbed devil** | 8 | 8–64 | `2×2d4` claws + `3d4` tail sting; sharp spines (`AC 0`). |
| **Marilith** | 7 | 7–56 | **Six-Armed Demon:** `6×2d4` weapon/claw attacks per turn; gates in other demons. |
| **Vrock** | 8 | 8–64 | Vulture-demon (`2×1d4` claws + `2×1d8` talons + `1d4` beak). |
| **Hezrou** | 9 | 9–72 | Toad-demon (`2×1d3` claws + `4d4` bite); gates demons. |
| **Bone devil** | 9 | 9–72 | **Poison Sting:** `1d4` weapon + `2d4` venomous tail sting. |
| **Ice devil** | 11 | 11–88 | **Freezing Touch:** Cold-immune (`1d4` claws + `2d4` bite + `3d4` freezing tail). |
| **Nalfeshnee** | 11 | 11–88 | Boar-headed demon (`2×1d4` claws + `2d4` bite); casts clerical spells. |
| **Pit fiend** | 13 | 13–104 | **Hug & Whip:** `2×2d4` weapon/whip + `2d4` crushing hug; gates demons. |
| **Balrog** | 16 | 16–128 | **Fire Whip & Broadsword:** `2×3d6` weapon + `2×2d6` fiery whip; gates demons. |
| **Juiblex** *(Unique Demon Lord)* | 50 | **140** (Fixed) | **Lord of Oozes:** Engulfs targets (`4d10` acid), spits lethal disease/sickness (`3d6`); guards his swamp in Gehennom. |
| **Yeenoghu** *(Unique Demon Lord)* | 56 | **140** (Fixed) | **Lord of Gnolls:** Triple-headed flail (`3d6` + confusion/paralysis), `2d8` bite, gates demons. |
| **Orcus** *(Unique Demon Lord)* | 66 | **140** (Fixed) | **Prince of the Undead:** Wields the **Wand of Death**, summons undead/demons, casts curses; rules Orcus-town. |
| **Geryon** *(Unique Demon Lord)* | 72 | **140** (Fixed) | **Arch-Devil:** `2×3d6` claws + `2d4` venomous sting; gates devils. |
| **Dispater** *(Unique Demon Lord)* | 78 | **140** (Fixed) | **Lord of Dis:** Wields iron staff (`4d6`), casts curses, gates devils. |
| **Baalzebub** *(Unique Demon Lord)* | 89 | **140** (Fixed) | **Lord of the Flies:** `2d6` venomous bite + `2d6` gaze, gates demons. |
| **Asmodeus** *(Unique Demon Lord)* | 105 | **140** (Fixed) | **Overlord of Gehennom:** Breathes frost (`6d6`), casts powerful curses, gates devils; demands massive bribes or fights to the death. |
| **Demogorgon** *(Unique Demon Prince)* | 106 | **200** (Fixed) | **Most Dangerous Demon:** Two-headed (`2×` rot/disease tentacle touch + `1d4` gaze); inflicts fatal terminal illness on hit unless cured immediately. |
| **Death / Pestilence / Famine** *(Unique Riders)* | 30 | **120** (Fixed) | **The Three Riders of the Apocalypse:** Guard the **Astral Plane** altars; **revive infinitely** seconds after death! Death drains max HP/life (`8d8`), Pestilence inflicts fatal illness (`2d6`), Famine drains nutrition to instant starvation (`2d6`). |
| **Mail daemon** | 56 | **140** (Fixed) | Peaceful messenger that delivers in-game mail scrolls when system mail arrives. |
| **Djinni** | 7 | 7–56 | Emerges from magic lamps or smoky potions; grants wishes if blessed or peaceful. |
| **Sandestin** | 13 | 13–104 | Planar shapeshifter (`2×2d6` weapon); rarely encountered outside specific polymorphs/summons. |

#### `;` — Sea Monsters

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Jellyfish** | 3 | 3–24 | Swimming (`1d4` venomous sting); confined to water. |
| **Piranha** | 5 | 5–40 | Fast (`12`) aquatic swarm predator (`2d6` bite). |
| **Shark** | 7 | 7–56 | Fast (`12`) oceanic predator (`5d6` bite); patrols moats and Medusa's island. |
| **Giant eel** | 5 | 5–40 | **Drowning Wrap:** Grabs swimmers (`3d6` bite) and pulls them underwater to drown! |
| **Electric eel** | 7 | 7–56 | **Shock & Drown:** Grabs swimmers and delivers `4d6` electrical shocks while drowning them. |
| **Kraken** | 20 | 20–160 | **Leviathan of the Deep:** `2×2d4` tentacles + `2d6` hugging wrap (drowns) + `5d4` beak; ruler of water tiles. |

#### `:` — Lizards and Reptiles

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Newt** | 0 | 1–4 | Harmless, tiny amphibian (`1d2` bite); great early pet food. |
| **Gecko** | 1 | 1–8 | Small lizard (`1d3` bite). |
| **Iguana** | 2 | 2–16 | Medium lizard (`1d4` bite). |
| **Baby crocodile** | 3 | 3–24 | Young aquatic reptile (`1d4` bite). |
| **Lizard** | 5 | 5–40 | **Cures Stoning/Confusion:** Carrying or eating a lizard corpse cures cockatrice petrification and confusion! |
| **Chameleon** | 6 | 6–48 | **Shapeshifter:** Changes into a different random monster every few turns! |
| **Crocodile** | 6 | 6–48 | Swims in moats/water (`4d2` bite + `1d12` tail). |
| **Salamander** | 8 | 8–64 | **Fiery Reptile:** `2d8` weapon + `1d6` fire touch + `2d6` hugging wrap; fire-immune. |

#### `'` — Golems

*All golems are mindless, non-breathing constructs immune to sleep, poison, and disease.*

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Straw golem** | 3 | 3–24 | Weakest construct (`2×1d2`); vulnerable to fire. |
| **Paper golem** | 3 | 3–24 | Fragile construct (`1d3`); burns easily. |
| **Wax golem** | 3 | 3–24 | Melts under fire (`2d4` punch); shock-immune. |
| **Rope golem** | 4 | 4–32 | **Choking Wrap:** Grabs and chokes (`2×1d4` + `6d1` constriction). |
| **Gold golem** | 5 | 5–40 | Drops gold coins when destroyed (`2×2d3`); fire/shock-immune. |
| **Leather golem** | 6 | 6–48 | Durable construct (`2×1d6`); shock-immune. |
| **Wood golem** | 7 | 7–56 | Sturdy construct (`3d4`); vulnerable to fire. |
| **Flesh golem** | 9 | 9–72 | **Healed by Lightning:** Electricity heals it instead of hurting it (`2×2d8`). |
| **Clay golem** | 11 | 11–88 | Heavy construct (`3d10` punch); immune to magic missiles. |
| **Stone golem** | 14 | 14–112 | Towering statue (`3d8` punch); high AC (`3`), immune to fire/cold/shock. |
| **Glass golem** | 16 | 16–128 | **Reflective Construct:** `2×2d8` slashing edges; immune to magic. |
| **Iron golem** | 18 | 18–144 | **Poison Gas Breath:** Breathes toxic gas (`4d6`), `4d10` crushing blow; drops iron chains/armor. |

#### `~` — Long Worm Tail

| Monster | Base Lvl | HP Range | Special Abilities & Notes |
| --- | --- | --- | --- |
| **Long worm tail** | — | — | Not an independent species, but the trailing segments of a `w` **Long worm**; striking a tail segment severs it into a brand-new adult long worm. |
