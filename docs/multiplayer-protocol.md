# Shared dungeon protocol

The game server takes WebSocket connections at `/play` on the same port as the game (`ws://localhost:3000/play` under `npm start`). Each message is one JSON object, and its `t` field gives its type.

Each floor of each run is a **room**, keyed by the run's seed and the depth. The server builds the floor from those two values with `src/floor-plan.js`, the same code the browsers use, so everyone agrees on its rooms, monsters and potions without sending the map. A room exists while at least one player is on that floor.

The server runs the monsters for everyone (`src/monster-ai.js`) and settles their attacks (`src/combat-rules.js`). Each browser moves its own hero and reports every step. The server checks the step and corrects it if it is illegal.

## Browser to server

| `t` | Fields | Meaning |
| --- | --- | --- |
| `join` | `seed`, `depth` (1-99), `name`, `hero` (the character sheet), `token`?, `up`? | Enter a floor. Joining another floor leaves the current one, which is how stairs work. Joining the next depth down counts as taking the stairs, and is refused with `error` while the floor's boss lives (unless you have fallen). `token` (8-64 characters, kept with the hero) keeps one leaderboard row per hero across floors and reconnections. `up: true` climbs the open way up to the floor above: only from its square (`start`), and the Off Switch comes along if you carry it. Whoever carries it is refused the stairs down. |
| `move` | `i`, `j` | My hero stepped to this square. Refused (`correct`) onto a wall, a monster, a merchant or another living player. |
| `bump` | `id` | I walked into player `id`, who is next to me. They hear `bumped`. (The browser stops for a 1 s "oof"; pushing again soon after swings at them, except in a safe room.) |
| `attack` | `di`, `dj` | I swing at the square next to me in this direction. The server rolls the blow when it lands, 0.18 s later. |
| `cast` | `spell` (`mysticBolt` with `target`, a monster id; or `flameSpurt` or `shock` with `di`, `dj`) | Cast a spell. The server checks the skill, cooldown and fatigue, rolls the cast and the damage, and answers `cast`. |
| `parry` | | I raised my guard. A monster's blow landing in the next 0.4 s is parried (`missed` with `why: parried`), the monster staggers (`monster` `ev: staggered`), and my next swing at it within 1.5 s is a riposte: a sure hit with my weapon's parry bonus + 2 added (`struck` with `riposte: true`). |
| `caltrop` | `target`, `di`, `dj` | Hurl a caltrop at the first monster in line. The server rolls it when it lands. |
| `trap` | | Set a trap on my square. Only I hear when it springs. |
| `pray` | | Pray to turn the unholy in sight. The server rolls it and answers `prayed`. |
| `health` | `health` | My hero's health changed here (a potion, healing, a passive wound). 0 means I fell. |
| `pickup` | | Pick up everything on my square. |
| `search` | `body` (a body's id) or `prop` (a furniture index in the plan's decor) | Search it, if it is within reach. A locked chest answers `found` with `locked: true`. |
| `unlock` | `door` (a locked door's edge key) or `prop` (a locked chest's index), `how` (`key` or `pick`) | Try the lock, if it is within reach. A key must be on the sheet (the server takes it); a pick rolls the hero's Lock Picking odds, one try every 1.2 seconds. |
| `lid` | `id` | Shut the open coffin (or pull the lever, light the candles or the forge, search the bookcase, plug the vent, sweep up the crumbs, cut the root, or take the meat and shut the cage) with this monster id, if it is next to me. Everyone hears `monster` `ev: shut`. |
| `meat` | `di`, `dj` | Throw the meat I am carrying onto the square next to me that way (one of the two is 0, the other 1 or -1). Everyone hears `monster` `ev: meat`. |
| `switch` | | Take the Off Switch lying on my square or next to it. Walking over it doesn't. |
| `out` | | Walk out of floor 1 with the Off Switch, from the way up: that wins the game for everyone alive on the floor. |
| `buff` | `name`, `seconds` | I drank a potion with a lasting effect (stoneskin, fire resistance...). Capped at the potion's own length. |
| `sheet` | `hero` | My character sheet changed (gear, skills, coin). Checked once a second, and sent before every `cast`, `caltrop`, `trap` and `pray`. |
| `leave` | | Leave the floor. Closing the socket does the same. |
| `where` | `seed` | Which floors of this run have living players? Allowed before joining. |
| `scores` | `seed` | The run's leaderboard. Allowed before joining. |
| `ping` | `at` | Measure the delay. The server answers `pong` with the same `at`. |

## Server to browser

| `t` | Fields | Meaning |
| --- | --- | --- |
| `welcome` | `id`, `seed`, `depth`, `start`, `players`, `monsters`, `items`, `remains`, `looted`, `surfaces`, `unlocked`, `webs`, `wayUp`, `carries` | You are in. `id` is your player id on this floor. A monster's `maxHp` is its full health (a boss has more against more heroes), and `entered` marks a boss whose fight has begun, `hidden` one lying among its chests, `aloft` one that has climbed out of sight, `down` one waiting for its partner to raise it, `furious` one that hits harder, `called` one that has called its help, `round` the round a fight in rounds has reached, and `shut` a closed coffin, a pulled lever, a lit candle stand or a searched bookcase. A boss waiting to get up by itself is `down` too. `webs` lists the squares with webs on (`'i,j'`). `surfaces` is the water still frozen, boiled off or drained, as in `surface`, and any flood still standing (state `flood`). `unlocked` is `{ doors, props }`: the locks opened so far. `wayUp` says whether the way up is open, and `carries` whether you have the Off Switch. |
| `joined` | `player` (`id`, `name`, `i`, `j`, `dead`, `calling`, `weapon`) | Someone arrived. |
| `left` | `id` | Someone left. |
| `moved` | `id`, `i`, `j` | Another player stepped. |
| `correct` | `i`, `j` | Your step was refused, so go back to this square. |
| `steps` | `m`: `[[monster id, i, j], ...]` | Monsters that moved this tick, batched 20 times a second. |
| `monster` | `ev` (`woke`, `attack`, `breath`, `swell`, `reveal`, `staggered`, and for a boss `entrance`, `slam`, `call`, `health`, `calmed`, `charge`, `charged`, `hide`, `emerge`, `found`, `pry`, `opened`, `shut`, `climb`, `drop`, `landed`, `fell`, `rise`, `furious`, `cooled`, `frost`, `flood`, `flooded`, `angered`, `bolt`, `snuff`, `flit`, `round`, `belt`, `turn`, `marked`, `load`, `emptied`, `fed`, `thinner`, `rule`, `verdict`, `mold`, `scrubbed`, `glare`, `gallop`, `nuzzle`, `copies`, `improvises`, `pricked`, `wheel`, `called`, `shoved`, `payout`, `maul`, `meat`, `eaten`, `gaze`, `haul`, `offstage`, `cracks`, `gaveway`, `passed`, `strike`, `backtowork`), `id`, `target`?, `squares`?, `facing`?, `hp`?, `maxHp`? | A monster began something. Draw the wind-up. `slam` will hit `squares` (`[[i, j], ...]`) after the boss's wind-up (`src/bosses.js`), and leaves it open: blows on it then can't miss. `health` is a boss gaining health, because another hero joined the fight or because it is healing (twice a second while it does). `calmed` means every hero left it, so it is home, healed and asleep. `charge` marks the line it will run down (`squares`, `bounced`? for the shorter wind-up of a second charge), and `charged` says how the run ended: its new `i`, `j` and `hp`, and `charge`: `{ crash, steps, bounces, slips }` (`slips`: it lost its feet on ice). A boss that hides among chests sends `hide` (`moves`: `[[id, i, j], ...]`, where she and the chests lie now), `emerge` (she came out) or `found` (a blow found her). `call` lists in `gone` the chests that were really her children. `shut` and `opened` are about a coffin (`id` is the coffin's), a lever, a candle stand (`shut` means lit) or one of the Professor's bookcases (`shut` means searched), and `pry` is the boss starting to open one. A boss that `climb`s is out of reach until it `landed` (its new `i`, `j`; or `again` when it goes straight back up for another drop); `drop` marks the `squares` it will land on. Of two linked bosses, one that `fell` waits 10 seconds for the other to raise it (`rise`), and `furious` and `cooled` say when the healthier one hits harder. `frost` marks the water (`squares`) that will freeze, which the server reports as `surface`. `flood` marks the squares water will crash over, and `flooded` says it has: it stands there for the boss's `flood.stands` seconds. `angered` means it passed half health and will act differently. `bolt` marks the line (`squares`) a frost bolt will fly down. `snuff` is a boss starting to put out candles (`opened` follows for each one), `flit` one that is suddenly at `i`, `j`, and `round` the next `round` of its fight (counted from 0), whose guest follows as `spawned`. `belt` means the Foreman's belts moved monsters a square (`moves`), and `burnt` that his own furnace had him (his new `hp`); `turn` that he turned the belts toward the furnace himself. `marked` marks `squares` for the attack named in `what` (`hurl`: molten metal, which burns there for a while; `steam`; `spores`, whose mold follows as `mold`; or `blast`: Brass Bertha's shell, whose cost to her follows as `health`). `load` means a worker ant picked up a crumb and `emptied` that a pile ran out; `fed` (`by`: a worker's id, or the pile's) and `thinner` give the queen's `bulk` and `hp`. `mold` grew on `squares` and `scrubbed` is gone from them. `glare` means Buttercup's horn is lit: after `warn` seconds whoever moves in the next `holds` is run down (`gallop`, at `target`; her place is `i`, `j`), and if nobody does she comes to stand beside someone (`nuzzle`). `rule`: the Warden calls out `rule` (`{ key, polite }`, src/warden.js) to take in for `reads` seconds and keep for `holds`; `verdict`: the ids of the players who got it `right` and `wrong`. From floor 26 on the boss and its twist follow from the seed (`src/reruns.js`), so nothing is sent about them; sliding on ice is two ordinary `move`s. |
| `carried` | `i`, `j`, `by`? | The Foreman's belts moved me here. `by` (his id) means his furnace burned me on the way. Others hear `moved`. |
| `webs` | `spun`?, `gone`? (`[[i, j], ...]`) | A boss spun webs on these squares, or these came down (walked into, cut or burned). Walking into one holds the hero's feet for 2.5 s or until they swing. |
| `spawned` | `monsters`: `[{ id, type, i, j, hp, awake }, ...]` | Monsters that were not on the floor before: a boss called for help, or its coffins sent out a skeleton. |
| `swing` | `id`, `di`, `dj` | Another player swung. Draw it. |
| `bumped` | `by` | Another player walked into you. |
| `struck` | `by`, `monster` or `player`, `hit`, `damage`, `hp`, `source`?, ... | A blow landed. Blows on monsters go to everyone (with the monster's `hp`); misses and blows on players go only to the attacker. `safe` means the target stood in a safe room. `source` (`bolt`, `flame`, `shock`, `caltrop`, `trap`, `thorns`, `blast`) marks a skill, spell or item rather than a weapon; `refused` means a caltrop was not thrown. |
| `hurt` | `kind` (`blow`, `slam`, `charge`, `drop`, `frost`, `flood`, `breath`, `blast`, `acid`, `spores`, `shock`, `bolt`, `hurl`, `embers`, `steam`, `furnace`, `spores`, `mold`, `gallop`, `shards`, `spikes`, `wheel`, `gaze`, `stare`, `stomp`, `hole`, `squeal`), `by` (monster) or `player` and `name`, `damage`, `absorbed`, `health`, `revived`? | Something landed on you. `health` is the server's count. `acid` and `spores` come from hitting such a monster. |
| `paralysed` | `seconds`, `why` (`gaze`, `spores`, `shock`, `ice`), `by` | Hitting a monster froze you, a Shock locked you up (`by` is the caster), or the water froze around your boots. |
| `cast` | `spell`, `success`, `roll`, `chance`, `count`?, `target`?, `di`?, `dj`?, or `refused` (`unknown`, `cooldown`, `tired`, `target`, `room`) | The server's roll for your spell. The fatigue is spent either way. |
| `bolt` | `by`, `target`, `count` | Another player cast Mystic Bolt. Draw it. |
| `flame` | `by`, `i`, `j`, `seconds` | Another player set a square on fire. Draw it. |
| `shock` | `by`, `from` `[i, j]`, `di`, `dj`, `at`? `[i, j]`, `squares` `[[i, j], ...]`, `monsters`, `players`, `stunned`? | Someone cast Shock (you too). It struck `at` (none: it ran out in the dark) and ran through the wet `squares` into these monsters and players. Damage follows as `struck` and `hurt`; `stunned` monsters lock up for a moment. |
| `surface` | `changes`: `[[i, j, state, seconds], ...]` | Water changed: `ice` (frost) or `dry` (fire) for `seconds`, or back to `water` (ice melted). |
| `sprung` | `i`, `j`, `refused`? | Your trap went off (its damage follows as `struck`), or it could not be set there. |
| `prayed` | `answered`, `roll`, `bonus`, `turned` (monster ids), or `refused` | The server's roll for your prayer. Turned monsters flee for 3 s + your Prayer level. |
| `missed` | `id` (monster) or `player`, `why` (`reach`, `safe`, `dodged`, `absorbed`, `breath`, `parried`) | An attack on you didn't land. |
| `died` | `id`, `by` | A monster died. `by` is the player who killed it (null for a blast), and its body (or coin) is for whoever gets there first. |
| `robbed` | `id`, `amount` | A leprechaun took this much of your coin. Its body has it back. |
| `blink` | `id`, `i`, `j` | A monster vanished to another square (a thief making off). |
| `items` | `items`: `[{ id, kind, amount, i, j, potionType }]` | Things dropped on the floor (a gas spore's coin). |
| `remains` | `id`, `i`, `j`, `name` | A body to search. What it holds stays on the server. |
| `got` | `items` | You were first: these are yours. |
| `gone` | `ids` | These items were picked up. |
| `found` | `body` or `prop`, `name`, `find` | What your search turned up, or `find: null` if someone got there first. |
| `searched` | `body` or `prop` | Someone else searched it. |
| `unlocked` | `door` or `prop`, `by` (a player id), `how` (`key` or `pick`), `key` (the key used) | A lock was opened. If it was your key, your own copy goes now. |
| `unlockFailed` | `door` or `prop`, `why` (`pick`, `key`, `skill`, `open`, `reach` or `busy`) | Your try at a lock failed. |
| `fallen` | `id`, `by` | A player died. |
| `error` | `error` | The last message was refused. |
| `floors` | `floors`: `[{ depth, players }]`, deepest first | The answer to `where`. A new character starts on the deepest one, caught up by src/catch-up.js. |
| `scores` | `seed`, `rows`: `[{ rank, name, calling, depth, kills, bosses, crawlers, fallen, won?, you? }]` | The run's top 10: those who got out with the Off Switch (`won`) in the order they did, then deepest floor first, then monsters killed, then who got there first. `you` marks your own row. |
| `switch` | `by`, `name` | Someone took the Off Switch: the way up is open. The floor's `gone` follows the item itself, and `items` says where it lies when it is dropped (`kind: offSwitch`). |
| `held` | `collapseIn` | The floor will stand longer, for whoever has the switch. |
| `hunters` | `type` | To the carrier: more of the Warden's staff are coming (they arrive as `spawned`). |
| `won` | `by`, `name`, `winners` | `by` walked out with the switch, and the players in `winners` have won. |
| `pong` | `at` | The answer to `ping`. |

Players can fight each other anywhere except the safe rooms (the market and the stairwell rooms).

## Water

Pools and puddles (from the floor plan, `src/water.js`) soak whoever stands in them, monsters and players alike, for 10 s after they step out. Shock runs down the caster's line to the first monster, exposed player or water. In water it reaches everyone standing in the same connected pool, the caster included; wet victims take an extra d6 and lock up for 1.2 s. A cold breath or frost bolt freezes every pool its line crosses for 25 s (ice carries no Shock, and anyone standing in it is stuck for 1.5 s); fire boils off the square it hits for 40 s, which can cut a pool in two, and melts ice.

## The browser

`?online` in the address turns it on (src/net.js and src/online.js); the run's seed is today's unless `?seed=` is given. The browser joins its floor when the adventure starts and again on every new floor. It stops running the monsters itself and follows `steps`, `monster`, `struck` and `died` instead. It keeps its own hero's health and sends changes, and the server's count wins whenever a wound arrives.

## Who decides what

The server rolls every blow, spell, caltrop, trap, prayer, passive defence (acid, gazes, spores) and toe-ring sting, and decides every kill. The browser still keeps its own hero's character sheet, health from potions and healing, and fatigue recovery, and the server takes its word for those.

## Floors and death

Each floor collapses 15 minutes after its room opens. A player who falls stays on the floor as a spectator: the view follows another living player (the arrow keys pick who) until the floor collapses, or until nobody is left to watch, and then they may roll a new hero.
