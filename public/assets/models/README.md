# 3D models (Quaternius)

These are the browser-loadable parts of the Quaternius kits whose zip files sit in the project root. Load them with `src/models.js`. The game preloads what it needs with `preloadModels`, then builds copies with `getModel`:

```js
import { preloadModels, getModel } from './models.js';
await preloadModels(['fantasy-props/Chest_Wood.gltf']);
const chest = getModel('fantasy-props/Chest_Wood.gltf'); // real size: 1.28 m wide
```

## Scale

The game works in metres (a grid square is 2 m), and so do these kits, so **always use models at scale 1**. Never fit or stretch them to a size. The one deliberate exception is the troll boss: the whole Orc model, sword included, is scaled up uniformly by 1.35 to make a 2.5 m giant, so its proportions stay the Orc's own. Measured sizes:

- **Characters:** the animation mannequin is 1.83 m, the Orc 1.85 m, the Elf 1.9 m and the Superhero bodies 1.82 m. Among the creatures, the Imp is 1.68 m and the Puglin 0.93 m.
- **Fantasy Props:** 0.14–0.26 m potions, a 0.2 m coin pile, a 0.9 m barrel, a 1.28 m chest and a 1.13 m sword.
- **Modular Dungeon:** 2 × 2 m wall tiles (0.44 m thick) and 2 × 2 m floor tiles, matching the grid. Its columns and arches are 4 m tall, so walls are two tiles high. Its arch (4.1 m) and door (2.4 m) are too wide for the game's 2 m doorways and aren't used. Its props are chunky (its barrel is 1.35 m tall).
- **RPG Items (2019):** **not to scale.** Its potion is 0.96 m tall and its axe 2.15 m, so don't use it beside the others without measuring and rescaling.

When OBJ models load, their `.mtl` colours are treated as the linear values Blender writes, and its default specular (Ks 0.5) is dropped, since the kits are matte. `trimToBones(mesh, bones)` keeps only part of a skinned body: the outfits are cut for a slimmer body than the free kits include, so the warrior and the merchant keep just their own heads and the outfit supplies the rest.

`characterClips(path)` adapts the animation library to any character: it keeps the bone rotations and scales the hip height. It drops the bone positions, which would stretch a creature to the mannequin's proportions. `attachSkinned(character, path)` dresses a character in an outfit or hair from the kits.

## Used by the game

- **The dungeon:** Modular Dungeon walls (two tiles high), floor tiles and wall torches. Doorways are a lintel tile over the game's own pair of doors.
- **The hero, by class.** Each keeps only its own head, and the left arm plays the torch-holding part of Idle_Torch_Loop over the other animations.
  - **Warrior:** the Superhero_Male head, with Hair_SimpleParted and Hair_Beard, in the Ranger outfit. Bronze sword, and the wooden shield on his back.
  - **Mage:** the Superhero_Female head in the hooded female Ranger outfit, with a staff.
  - **Cleric:** the Superhero_Male head, with Hair_Buzzed and Hair_Beard, in the Peasant outfit. War hammer and shield.
  - **Built from primitives:** the kits have no staff or war hammer at true size, so these are made to the book's measurements: a 72" (1.83 m) staff and a war hammer about 2.5 ft (0.76 m) long.
- **Goblins:** the Puglin, animated.
- **Imps:** the Imp (1.68 m) with its own spiked mace, animated.
- **NetHack monsters, from kit characters:**
  - **Kobold:** the Puglin, recoloured rust-red.
  - **Hill orc:** the female Orc with the bronze sword.
  - **Ghoul:** the Superhero_Male body, recoloured grey-green.
- **NetHack monsters, built from primitives at real-world sizes:**
  - Jackal (0.45 m at the shoulder), wolf (0.8 m) and sewer rat.
  - Giant ant and soldier ant (0.5 m tall, about 1 m long) and giant beetle (1.5 m long).
  - Acid blob, floating eye, yellow mold, gas spore, and the owlbear (2.5 m).
- **Deeper NetHack monsters, from kit characters:**
  - **Leprechaun:** the Puglin, recoloured green.
  - **Ogre and rock troll:** the male Orc scaled up uniformly (1.25× and 1.3×) as deliberate giants, each with a 0.9 m club.
  - **Human mummy:** the Superhero_Male body, recoloured.
  - **Gargoyle:** the Imp in flat stone grey.
  - **Vampire:** a base body in the Peasant outfit.
  - **Lich:** a base body in the hooded Ranger outfit.
  - **Large mimic:** the Fantasy Props wooden chest (1.28 m) that grows teeth and eyes.
- **Deeper NetHack monsters, built from primitives:** giant spider, scorpion, vampire bat, gelatinous cube (1.7 m), leocrotta, ochre jelly, warg, winter wolf, and the hell hound pup and hell hound.
  - These can be swapped for real models later, such as Quaternius's free CC0 Ultimate Animated Animal Pack for the wolf and jackal.
- **The troll boss:** the Orc warlord with the bronze sword, scaled up to 2.5 m.
- **The market's five stalls.** Each trader keeps only their own head; all props are Fantasy Props at real size.
  - **Apothecary:** the Elf in the Peasant outfit, with a bottle shelf, a cauldron and potions.
  - **Armorer:** a bearded base character in the Ranger outfit, with a training dummy, a shield and an anvil.
  - **Weaponsmith:** the male Orc, with a weapon stand, a grinding wheel and a bronze sword.
  - **Trapper:** the female Elf in the hooded Ranger outfit, with a cage, rope coils and a chain.
  - **Clothier:** the female base character in the Peasant outfit, with cloth banners, a bag, a pouch and candles.
- **The Training Guild's doorway:** the Modular Dungeon Arch (4.1 m, two wall squares) and Arch_Door at their own size, with two banners and a painted sign.
- **Pick-ups:** coins are Coin_Pile, or Coin_Pile_2 for 100 copper and up. The eight potion types use Potion_1, Potion_2, Potion_4 and SmallBottle at their real sizes, each glowing its own colour (see `src/potions.js`).

- **Room dressing (`src/decor.js`):** Fantasy Props furniture at real size, chosen by room theme.
  - **Storerooms:** barrels, crates, sacks.
  - **Libraries:** bookcases, a reading table, books.
  - **Dining halls:** a long table, chairs, a chandelier.
  - **Barracks:** beds, chests, weapon racks.
  - **Halls:** banners, candle stands, urns.
  - **Crypts and corners:** the Modular Dungeon cobweb.
  - **Built from primitives in `src/props.js`:** coffins, skulls and bones, stalagmites, rocks, puddles, the fountain, pool water and drips.

Skeletons and slimes, the stairs, traps and caltrops are still built from primitives, since the kits have nothing that fits. Fully metallic materials are toned down when loaded, because the torch-lit dungeon has no environment map for them to reflect.

`manifest.json` lists every model, and `listModels()` returns it.

## Kits

| Folder | Kit | Contents | Format |
|---|---|---|---|
| `bestiary/` | Bestiary – Dungeon Monsters | Imp, Puglin (rigged; the game animates them with the animation library) | GLB |
| `fantasy-races/` | Characters – Fantasy Races | Elf and Orc, male and female (rigged) | GLB |
| `base-characters/` | Universal Base Characters | Superhero male and female bodies; `hair/` holds hair and eyebrows rigged to the head bone | glTF |
| `character-outfits/` | Modular Character Outfits – Fantasy | `outfits/` holds whole Peasant and Ranger outfits; `parts/` holds them split into body, arms, legs, feet and head pieces | glTF |
| `animations/` | Universal Animation Library | 43 clips each, for the Universal humanoid rig; the `_RM` file is the root-motion version | GLB |
| `fantasy-props/` | Fantasy Props MegaKit | 94 props: chests, barrels, torches, potions, coins, furniture, books and more | glTF |
| `rpg-items/` | Ultimate RPG Items (2019) | 106 weapons, armour, shields, potions and other items, with flat-colour materials; `icons/` holds the kit's 107 item icons (transparent PNG), shrunk from 1000 px to 128 px; `src/icons.js` maps items, potions, boxes and shop offers to them (with our own renders, in `public/assets/icons`, for the few it lacks) | OBJ + MTL, PNG |
| `modular-dungeon/` | Modular Dungeon (2019) | 48 walls, floors, arches, doors, stairs, traps and dungeon props, with flat-colour materials | OBJ + MTL |

The Unity/Unreal FBX exports, Blender files and Unreal-only normal maps were left out; they are still in the zips. In `base-characters/`, `T_Eye_Normal_png.png` and `T_Hair_1_Normal_png.png` are copies of the kit's `T_Eye_Normal.png` and `T_Hair_1_Normal.png`, under the names the glTF files reference.

## Licences

Each folder has the kit's own `LICENSE.txt`.

- **CC0 (public domain):** fantasy-props, base-characters, character-outfits, animations, rpg-items, modular-dungeon.
- **Quaternius Asset License v1.0:** bestiary and fantasy-races. They are free to use in this game, commercial use included, with no credit required. They may **not** be redistributed as assets, so don't publish these raw files: not in a public repository, and not in an asset pack.
