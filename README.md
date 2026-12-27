# WebHack

A browser-based 3D dungeon crawler inspired by NetHack. Roll a hero, descend through procedurally
generated dungeon levels, fight NetHack-style monsters in real time, collect loot and potions, and
spend your gold in the market between delves. It is built with [three.js](https://threejs.org/)
and served by a small Express server.

## Features

- **Four classes:** Warrior, Mage, Cleric and Rogue, each with its own skills, look and gear.
- **Procedural dungeons** built from modular 3D tiles, with doors, torches, traps and treasure.
- **Depth bands:** the dungeon changes every few floors. The Upper Halls (1-3) give way to the Crypts
  (4-6), the Drowned Caves (7-9), the Sunken Cathedral (10-12), the Foundry (13-14), the Steamworks (15),
  the Hive (16), the Overgrowth (17-18), the Hall of Mirrors (19), the Midway (20-21), Backstage (22-24) and
  the Lockup (25). Below that lie the Glacier, the Ember Deep, the Abyss and Dead Air, three floors each,
  over and over. Each has its own rooms, light and air.
- **NetHack bestiary:** kobolds, jackals, hill orcs, floating eyes, gelatinous cubes, liches and
  more, with stats drawn from NetHack (see [`NethackMonsters.md`](NethackMonsters.md)).
- **Creatures of their own on every stretch of the dungeon:** bookworms in the halls, zombies, bone hounds,
  tomb guards and barrow wights in the crypts (where little else is alive), eels, jellyfish and crocodiles in the flooded caves, and on down to boilermen,
  office drones, midway clowns, ice trolls and a test card that asks you to stand by. Whatever you meet has the health and bite for its floor.
- **Guests from Dungeon Crawler Carl:** frenzied gerbils, lava-spitting llamas, danger dingoes, feral
  geese and other creatures from Matt Dinniman's books.
- **Real-time combat and spells**, caltrops and traps, prayer, and stuns from heavy blows.
- **Water that fights back:** pools and puddles leave you Wet. The Shock spell (V, learned at the Training
  Guild) runs through a whole pool and hits everyone standing in it, you included; frost freezes it and fire
  boils it off.
- **A target banner** names the monster you're fighting and what it's doing right now (winding up a blow,
  stunned, wet).
- **Inventory and hotbar**, eight potion types, loot drops, and a market with five traders.
- **Character sheet, achievements and save slots** that persist in the browser. The achievements folder (J, or the
  folder button) keeps every one you've earned, to read whenever you like. Click one and the dungeon's announcer reads
  it to you.

## Download and play

Grab the file for your computer from the [latest release](https://github.com/jnaujok/WebHack/releases/latest)
(Windows, macOS on Apple Silicon or Intel, or Linux), unpack it, and double-click **WebHack**. It
carries its own copy of Node.js, so there is nothing else to install. A small window shows the
game's addresses and the game opens in your browser; close the window to stop it. Whoever runs it
also hosts the shared dungeon for friends on the same network. The `README.txt` inside the download
covers the first-run security prompts on Windows and macOS.

## Running from source

### Requirements

- [Node.js](https://nodejs.org/) 26 or later (the exact version is pinned in [`.nvmrc`](.nvmrc);
  run `nvm use` if you use nvm).
- A modern browser with WebGL.

### Getting started

```sh
git clone https://github.com/jnaujok/WebHack.git
cd WebHack
npm install
npm start
```

Then open <http://localhost:3000>.

The repository includes about 324 MB of 3D model assets, so the first clone takes a while.

## Floor bosses

A boss guards the stairs down on every floor, and the stairs stay sealed until it is dead. When its
squares light up red it is about to slam them: that blow goes straight through armor, so step off (or
parry it), then hit the boss while it is off balance. If everyone leaves its room, it walks home,
heals and goes back to sleep. Beating it opens the stairs, maps the floor, and earns a Boss Box and a
star. Floor 1 belongs to Grubb, the shop steward. On floor 2 Nibbles, a gerbil the size of a dog, charges in
straight lines and stuns itself on whatever it hits when you step aside. On floor 3 Mother Clutter hides
among five chests, and only one of them is breathing.

On floor 4 the Sexton's open coffins keep sending out skeletons until you shut them (E, or a blow). On
floor 5 the Widow Upstairs climbs out of sight and drops on marked squares, and her webs hold your feet
until you swing (Space). On floor 6 Lord and Lady Linen raise each other from the dead, so wear them down
evenly and finish both within ten seconds.

On floor 7 the Blockage heals while it soaks in its pool: pull the three drain levers (E, or a blow) to
empty it. On floor 8 Old Rime freezes the water and anyone standing in it, but she can't stop on ice:
stay on the far side of it when she charges and she ends up on her back. On floor 9 Hrungk, Grubb's boss,
heals all the time unless he is wet, and his room floods every half minute, so get up on the platform and
leave him in the water.

On floor 10 the Vicar of Night heals in the dark and barely feels your blows there, and he keeps snuffing out
his four candle stands: light them again (E, or a blow) and fight him where the light reaches. On floor 11
Professor Emeritus gets up again every time he falls, until you find and burn the three books that hold his soul
(search the glowing bookcases with E, and use them as cover from his frost bolts). On floor 12 the Showrunner
puts on a finale in three rounds: Nibbles' charge, Hrungk's flood and the Vicar's darkness.

On floor 13 the Foreman runs two conveyor belts away from a furnace: when he steps on one, pull a lever (E, or a
blow) to turn them around and he rides into the fire. He throws the switch on you too. On floor 14 the Unfinished,
an iron statue, barely feels a blow until you light a forge (E) with the statue beside it, and each forge burns out
in a few seconds. On floor 15 Brass Bertha's shell turns blows aside while four vents let off her steam: plug them
all (E), run clear of the blast, and hit what is left of her.

On floor 16 Queen Quota is as big as her last meals: sweep up the crumb piles (E) before her workers can carry them
to her, and she shrinks until every blow tells. On floor 17 Mother Mildew never moves, but her mold does: swing at a
square (or burn it) to clear it, don't stand still on it, and cut the four roots (E) that close her wounds. On floor
18 Buttercup runs down anyone who moves while her horn is lit: stand still and she trots up and puts her head down.
On floor 19 the Understudy wears your face and copies every step you take the other way around: walk it onto its own
spikes. It stops copying now and then to come at you itself. On floor 20 the Croupier calls a color every few seconds:
stand on it when the wheel stops, and knock him off it with a blow so that he pays instead of you. On floor 21 the
Ringmaster opens his cages: grab the meat out of a cage (E), throw it at him (E again, facing him), and his own beasts
turn on him.

On floor 22 the Eye in the Rafters freezes whoever its gaze finds: keep scenery between you, hide behind it when the Eye
opens wide, and strike from behind. From half health on stagehands carry the scenery off, unless you stop them. On floor
23 the Demolition Crew stomps cracks into the floor: don't linger on them, and make it charge at you across one. On floor
24 the Whole Union (Grubb, Hrungk and their president) passes a megaphone around, and only the one who has it can be hurt.
On floor 25 the Warden calls out house rules ("NOBODY MOVES!"): do as he says until the count runs out and he lowers his
shield. From half health on, a rule he puts politely is a lie: do the opposite.
From floor 26 on it is reruns: an earlier boss returns, as strong as you have become since, with one twist. It plays at
double speed, on ice (you slide a square further than you step), with the lights out (you see it only from two squares
away, or as it winds up), or with a guest star who joins in at half health. The dungeon's seed decides who and which.

### Winning

The Warden guards the Off Switch. Take it (E) and the way up opens where you came in: a ladder in a shaft of light, on
every floor. You can't go deeper with it. Climb all the way back to floor 1 with the Warden's staff after you, and walk
out into the daylight to win WebHack. Or leave it lying there and go on down. In the shared dungeon one crawler carries
the switch, whoever is with them can climb too, and everyone standing on floor 1 when it leaves the dungeon wins. If the
carrier falls, it lies where they fell.

## The shared dungeon (early test)

Open <http://localhost:3000/?online> to play in the shared dungeon. Everyone who opens it on the
same server lands in today's dungeon (or add `&seed=anything` to pick another one together). The
server runs the monsters and settles every blow, other players show up as heroes, and they can
attack you anywhere except the safe rooms (the market and the stairwell rooms). Walking into another
crawler is an "oof" that stops you for a second; keep pushing and you swing at them. The world doesn't
pause for the shop or the menus here.

Loot is first come, first served: potions on the floor, bodies and furniture go to whoever
gets there first.

Each floor collapses 15 minutes after it opens, taking anyone still on it. If you fall, you
watch the others (the arrow keys switch who) until the floor collapses, then roll a new hero.

The floor's boss gets tougher for every extra hero who joins the fight, and everyone still alive who
fought it gets the prizes.

The System AI announces arrivals, kills, deaths and the first one down the stairs, and hands out
prizes for them.

A new character starts on the deepest floor where other crawlers are still alive (or add
`&depth=N` to pick one), fast-forwarded through the floors they skipped: trained skills, better
armor and light, coin, draughts and loot boxes.

Leprechauns, prayers and potions work here as they do alone. The server rolls every blow, spell,
caltrop, trap and prayer itself, so no browser decides how hard its own hero hits.

Each dungeon has a leaderboard (deepest floor, then monsters killed) on the character sheet (C).
The server saves it in `data/leaderboard.json` (beside the program in a release, or set
`WEBHACK_DATA` to use another folder), so it survives restarts. Delete that file to start over.

## The Rogues' Gallery

**Rogues' Gallery** on the title screen (`/gallery.html`) shows every monster, alive and moving, in a
grid by the first floor it appears on. Click one for a closer look: drag to turn it, scroll to zoom.
Heights there are real; in the dungeon the smallest monsters are drawn bigger, so you can see them.

## Playing on a phone

On a touch screen the game shows an on-screen movement pad and action buttons.

- **Android (Chrome and others):** tapping **Enter the Dungeon** switches to full screen, with no
  browser bars. If you leave full screen, open the menu and tap **Full screen** to go back. You can
  also use **Add to Home screen** (or **Install app**) in the browser menu to get an app icon that
  always opens full screen.
- **iPhone and iPad (Safari):** Safari doesn't let web pages hide its bars, so add the game to your
  home screen instead. Open the game in Safari, tap the **Share** button, choose **Add to Home
  Screen**, then tap **Add**. Open WebHack from the new icon and it runs with no browser bars.
  Saved games live with the copy you play: the home-screen app has its own saves, separate from
  Safari's.

## Graphics

The dungeon is drawn in high dynamic range and finished like film: image-based lighting from a
torch-lit chamber, stone, wood, metal and cloth surfaces with generated normal and roughness maps,
ambient occlusion and contact shadows, haze that gathers around the torch, screen-space reflections
on water, glass and polished things, light that shines through skin, slime and wax, temporal anti-aliasing, motion blur, bloom and a filmic tone
curve. Press **G**, or use **Graphics** in the menu, to step through the levels:

| Level | What it draws |
| --- | --- |
| Low | The film finish and bloom only. Phones start here. |
| Medium | Adds surface detail, occlusion, contact shadows, shadows that soften with distance, torchlight in the haze, mirror images and light patterns in water, temporal anti-aliasing and motion blur. |
| High | Adds reflections and a sharper picture. Computers start here. |
| Ultra | More samples of everything, at up to twice the screen's resolution. |

On **Automatic** (the default) the game aims for 60 frames a second and lowers the resolution, then the
level, if the machine struggles. Add `?graphics=low` (or `medium`, `high`, `ultra`) to the address
to force a level. The code is in `src/render/`.

For checking the picture, `/render-test.html` shows one small chamber with something of every kind in it, a switch for
each part of the pipeline, and the pictures behind the picture (normals, roughness, occlusion, shadow map, light before
tone mapping). The game takes the same settings in its address: `?off=bloom,haze` switches parts off and `?view=normals`
shows a debug view; `?tone=aces` uses the ACES film curve in place of the game's own. The names are in `src/render/features.js`.

`node tools/gpu-timing.mjs` asks a real graphics card how long each part takes. How to run it is at the top of the file.

## Controls

| Key | Action |
| --- | --- |
| W A S D / arrow keys | Move |
| Space | Attack the square you're facing |
| E | Interact (take the stairs, trade, visit the Training Guild) |
| Q | Drink a potion |
| 1 – 0 | Use a hotbar slot |
| I / Tab | Inventory |
| C | Character sheet |
| O | Open loot boxes |
| F | Throw caltrops |
| T | Set a trap |
| P | Pray |
| Z | Cast Mystic Bolt (needs the Magecraft skill) |
| X | Cast Flame Spurt (needs the Fire Control skill) |
| H | Healing prayer (needs the Divine Healing skill) |
| M | Mute or unmute sound |
| G | Change the graphics level (Automatic, Low, Medium, High, Ultra) |
| Esc | Menu (save, load) |

The camera keeps its distance except in close combat: with a monster right beside you it moves in, and it goes back
afterwards. Zooming during a fight overrides it, and it stays back in boss fights so you can see the whole room.

While creating a hero, press **R** to reroll and **Enter** to begin. After dying, press **R** to
start again.

### On a phone or tablet

Touch screens get on-screen controls: a movement pad at the bottom left (hold it to keep walking,
slide your thumb to turn) and buttons at the bottom right for Attack, Use (E) and Drink (Q), plus
Bag, Hero and Menu. **More** shows the spells, prayers, caltrops, traps, loot boxes and sound
buttons. Tap a hot-list slot to use it, drag the dungeon to turn the camera and pinch to zoom. After
dying, tap the banner or Attack to start again. Add `?touch=1` to the address to show the controls
on any screen, or `?touch=0` to hide them.

## Running the tests

```sh
npm test               # run every test
npm test -- combat loot  # run only the named tests
```

Each file in [`tests/`](tests) is a plain Node script; [`tests/run.mjs`](tests/run.mjs) runs them
and reports which passed.

## Project layout

```
server.js           Express server: serves public/, src/ and node_modules/ on port 3000
public/             index.html, styles, textures and assets
  assets/models/    Quaternius 3D model kits (see the README there)
  assets/icons/     Item icons made for this game
  assets/voice/     The announcer reading the achievements (recorded by tools/announcer/)
src/                Game code (ES modules loaded directly by the browser)
  app.js            Game setup, input and the frame loop (the FloorMap class)
  shared.js         Constants and helpers shared by the game's modules
  level-builder.js  Building a level in 3D (also hero-sheet, fighting, abilities, hud, ...: one
                    module of FloorMap methods per part of the game)
  dungeon.js        Level generation
  combat.js         Combat rules
  monsters.js       Monster models (themed-monsters.js, deep-models.js: the depth bands' own creatures)
  gallery-page.js   The Rogues' Gallery (/gallery.html); gallery.js works out its grid
  inventory.js      Inventory and hotbar
  touch-controls.js On-screen controls for phones and tablets
  models.js         Model loading and animation helpers
  render-test.js    The rendering test scene (/render-test.html)
  render/           The drawing pipeline: surfaces, lighting, shadows and the film finish
  ...
server/             The shared dungeon's server: one room per floor (WebSockets at /play)
docs/               The shared dungeon's message protocol
tests/              Node test scripts
tools/announcer/    How the announcer's lines are recorded: lines.mjs, record.py, switch_off.py, then finish.mjs
```

## License

The WebHack source code is licensed under the [Apache License 2.0](LICENSE).

The 3D models in [`public/assets/models/`](public/assets/models) are by
[Quaternius](https://quaternius.com) and keep their own licenses, which are in each kit's
`LICENSE.txt`. Most kits are CC0 (public domain). The **Bestiary** and **Fantasy Races** kits are
under the Quaternius Asset License, which allows use in games but not redistributing the assets
on their own as assets. The Apache License does not apply to these files.

The announcer is not a real person. His voice was invented from a written description with
[Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS) (Apache License 2.0), using nobody's recordings.
The voice that says "System deactivated" is a stock one from [Kokoro-82M](https://github.com/hexgrad/kokoro) (Apache License 2.0).
A new or reworded achievement stays silent until it is recorded; see `tools/announcer/`.

NetHack is a separate game by the NetHack DevTeam. WebHack borrows its monsters and spirit but
contains no NetHack code.

Some monsters are a fan's tribute to the *Dungeon Crawler Carl* books by Matt Dinniman. WebHack is not
connected with or endorsed by him or his publishers.

## Making a release

Push a version tag and the [Release workflow](.github/workflows/release.yml) builds the downloads
for Windows, macOS (Apple Silicon and Intel) and Linux (x64 and arm64) and publishes them on a
GitHub Release:

```sh
git tag v1.0.0
git push origin v1.0.0
```

Each download is a single executable (a Node.js [single executable
application](https://nodejs.org/api/single-executable-applications.html) holding the launcher,
server, Express and ws) next to an `app` folder with the files the browser loads. To build one
yourself, run `npm run release -- --target linux-x64 --archive` (targets: `windows-x64`,
`macos-arm64`, `macos-x64`, `linux-x64`, `linux-arm64`); it lands in `dist/`. Build the macOS ones
on a Mac, which is the only place they can be signed.

The Mac downloads are signed with a Developer ID certificate and notarized when the repository has
these Actions secrets (without them they are signed ad hoc and macOS warns on first launch):

- `APPLE_CERTIFICATE_P12`: the Developer ID Application certificate exported as a .p12, base64-encoded
  (`base64 -i cert.p12 | gh secret set APPLE_CERTIFICATE_P12`), and `APPLE_CERTIFICATE_PASSWORD`.
- For notarization, either an App Store Connect API key (`APPLE_API_KEY` holding the .p8 file's
  text, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`) or an Apple ID (`APPLE_ID`, `APPLE_APP_PASSWORD`
  for an app-specific password, `APPLE_TEAM_ID`). To try the launcher without packaging, run
`node release/launcher.js`.

