# Shared dungeon protocol

The game server takes WebSocket connections at `/play` on the same port as the game (`ws://localhost:3000/play` under `npm start`). Each message is one JSON object, and its `t` field gives its type.

Each floor of each run is a **room**, keyed by the run's seed and the depth. The server builds the floor from those two values with `src/floor-plan.js`, the same code the browsers use, so everyone agrees on its rooms, monsters and potions without sending the map. A room exists while at least one player is on that floor.

The server runs the monsters for everyone (`src/monster-ai.js`) and settles their attacks (`src/combat-rules.js`). Each browser moves its own hero and reports every step. The server checks the step and corrects it if it is illegal.

## Browser to server

| `t` | Fields | Meaning |
| --- | --- | --- |
| `join` | `seed`, `depth` (1-99), `name`, `hero` (the character sheet) | Enter a floor. Joining another floor leaves the current one, which is how stairs work. |
| `move` | `i`, `j` | My hero stepped to this square. |
| `leave` | | Leave the floor. Closing the socket does the same. |
| `ping` | `at` | Measure the delay. The server answers `pong` with the same `at`. |

## Server to browser

| `t` | Fields | Meaning |
| --- | --- | --- |
| `welcome` | `id`, `seed`, `depth`, `start`, `players`, `monsters` | You are in. `id` is your player id on this floor. |
| `joined` | `player` (`id`, `name`, `i`, `j`, `dead`) | Someone arrived. |
| `left` | `id` | Someone left. |
| `moved` | `id`, `i`, `j` | Another player stepped. |
| `correct` | `i`, `j` | Your step was refused, so go back to this square. |
| `steps` | `m`: `[[monster id, i, j], ...]` | Monsters that moved this tick, batched 20 times a second. |
| `monster` | `ev` (`woke`, `attack`, `breath`, `swell`, `reveal`), `id`, `target`? | A monster began something. Draw the wind-up. |
| `hurt` | `by`, `damage`, `absorbed`, `health` | A monster's blow or breath landed on you. |
| `missed` | `id`, `why` (`reach`, `dodged`, `absorbed`, `breath`) | A monster's attack on you didn't land. |
| `died` | `id` | A monster died. |
| `fallen` | `id`, `by` | A player died. |
| `error` | `error` | The last message was refused. |
| `pong` | `at` | The answer to `ping`. |

## Not yet

Players' attacks on monsters, loot, potions, PvP, the floor timer and the announcer come in later steps of phase 3. Those steps also depend on the open design questions in the scoping doc: PvP rules, death and floor persistence.
