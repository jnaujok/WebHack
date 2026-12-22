# Character requests for blender-harness

Request files for Jeffrey's text-to-3D character harness (`bh batch`), written to its user guide
(`docs/CHARACTER-REQUESTS.md` in the harness repo; checked against the 2026-12-21 guide). Each
`*.yaml` is a batch the harness reads; each `*.game.yaml` beside it holds the game-side notes (where
the result goes, props, what to check) and is never read by the harness. None of them set `gpu`:
Jeffrey picks the GPU backend per run.

This is the complete set, written 2026-12-21. It replaces the 2026-12-20 heroes, monsters and lich
requests and the rogue request (still in git history).

All requests use `style: stylised` and real heights (`height_mm`), so the models match each other and
stand at the right size with no scaling. Hands are always empty and asked open with the thumb and
fingers apart, as the guide's concept pictures now want: weapons, shields and the torch are attached
in the game at the grip points.

| Batch | Characters | Budget |
|---|---|---|
| `2026-12-21-heroes.yaml` | warrior, mage, cleric, rogue: a male and a female of each (8) | 20000 |
| `2026-12-21-humanoids-shallow.yaml` | goblin, kobold, skeleton, imp, hill orc, ghoul: male and female (12) | 8000 |
| `2026-12-21-humanoids-deep.yaml` | leprechaun, owlbear, ogre, human mummy, gargoyle, rock troll, vampire, lich (in a robe), troll boss (20000): male and female (18) | 8000 |
| `2026-12-21-quadrupeds.yaml` | every four-legged monster, old and new (22) | 8000 |
| `2026-12-21-winged.yaml` | bat, giant bat, vampire bat, raven (4) | 8000 |

The Dungeon Crawler Carl creatures, added 2026-12-22, are three small batches of their own (6 more
characters): `2026-12-22-carl-quadrupeds.yaml` (frenzied gerbil, danger dingo, bad llama),
`2026-12-22-carl-winged.yaml` (feral goose) and `2026-12-22-carl-humanoids.yaml` (tuskling knight,
male and female). The scatterer, brood guardian, literal fire ant, brindled vespa, brindle grub and
mind horror have too many legs, or none, so they keep the game's own models.

64 characters in the complete set; at the guide's 5 to 15 minutes each, about 5 to 16 hours of machine time.

## Using a result

Copy the job's `out/character.glb` to the `target` in the `.game.yaml`, under
`public/assets/models/generated/`, and restart the game:

- Heroes: `heroes/<class>-male.glb` and `heroes/<class>-female.glb` (all eight are in the game since
  2026-12-21, from the harness's `models/heroes`). The player picks the body when making a hero.
- Humanoid monsters: `monsters/<key in kebab case>-male.glb` and `-female.glb`. Each monster is drawn
  as one or the other, fixed by its id so everyone in a shared dungeon sees the same; if only one of
  the pair exists it is used for both, and the older one-body file (`hill-orc.glb`) after that.
- Creatures: `monsters/<key in kebab case>.glb`.

Recolouring (guide 5.8): a GLB with a tint mask lets the player pick skin, hair, clothes and trim
colours at hero creation (`src/tint.js`, adapted from the harness's `tint.js`). The requests give each
outfit one main and one second colour and hair unlike the clothes, so the mask finds all four. A
hood worn up hides the hair, so the mages' hair can't be recoloured. Older casts can get a mask with
`bh tint` without a GPU.

Check `ok`, `failed` and the pose previews first (guide section 4.2): H6 or H7 alone is usually fine
for a monster, H2 to H5 means ask again with another `seed`.

## Which characters fit now

Humanoids have 46 bones: three-joint thumb, index, middle and ring fingers on each hand (the ring
finger carries the little finger too), grip points (`RightHandGrip`, `LeftHandGrip`) and a Grip pose:
the game holds weapons and the torch at the grip points and closes every finger joint round them
(`holdInHand` in `src/generated-characters.js`). Four-legged (`body: quadruped`, 25 bones with a tail)
and winged (`body: winged`, 43 bones) creatures came with milestone M7.

- Asked without the parts the rig can't move yet: the kobold's tail, the imp's wings and tail, and the
  vampire's cape. The imp keeps its arms, since it fights with a mace.
- The owlbear, ogre, rock troll and troll boss are squat or very wide, which the guide says rig less
  well: check `pose_walk_12.png` before using them.
- New in the game with this set (stand-in models until theirs arrive): bat, giant bat, raven, fox,
  coyote, dingo, large dog, jaguar, lynx, panther, tiger, rothe, pony, horse, warhorse, gray unicorn
  and titanothere, all from NetHack's monster list.
- Still refused by the harness (six or eight legs): giant ant, soldier ant, giant beetle, giant
  spider, scorpion. They keep the game's own models.

**Staying as they are (8):** slime, acid blob, ochre jelly, gelatinous cube, floating eye, yellow
mold and gas spore have no limbs, so the game's own squash-and-wobble models fit them better than a
skeleton would. The large mimic is a treasure chest from the Fantasy Props kit.

Not requested yet: the five market traders and other NPCs. They are humanoid, so they can go in a
later batch.
