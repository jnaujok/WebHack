# Character requests for blender-harness

Request files for Jeffrey's text-to-3D character harness (`bh batch`), written to its user guide
(`docs/CHARACTER-REQUESTS.md` in the harness repo; checked against M6, 2026-12-20). Each `*.yaml` is a batch the harness reads; each `*.game.yaml` beside it
holds the game-side notes (where the result goes, props, what to check) and is never read by the harness.
None of them set `gpu`: Jeffrey picks the GPU backend per run. Since M5 the same items can also go to
the harness's HTTP API (`POST /v1/batches`, on Jeffrey's local network), but a run still waits for
his confirmation, so these stay files he runs.

All requests use `style: stylised` and real heights (`height_mm`), so the models match each other and
stand at the right size with no scaling. Hands are always empty: weapons, shields and the torch are
attached in the game, as now.

| Batch | Characters | Budget | Machine time |
|---|---|---|---|
| `2026-12-20-heroes.yaml` | Warrior, Mage, Cleric | 20000 | about 20 minutes (done 2026-12-20) |
| `2026-12-20-monsters-shallow.yaml` | goblin, kobold, skeleton, imp, hill orc, ghoul | 8000 | 30 to 90 minutes |
| `2026-12-20-monsters-deep.yaml` | leprechaun, owlbear, ogre, human mummy, gargoyle, rock troll, vampire, lich, troll boss (20000) | 8000 | 45 minutes to 2 hours |

| `2026-12-20-lich-robe.yaml` | the lich again, in a long robe (M6 robes no longer tear in the walk) | 8000 | 5 to 15 minutes |

Times are the guide's 5 to 15 minutes per character once a GPU window opens, plus the wait for one.

## Using a result

Copy the job's `out/character.glb` to the `target` in the `.game.yaml`, under
`public/assets/models/generated/` (`heroes/<class>.glb` or `monsters/<monster key>.glb`), and restart
the game. It uses a generated model wherever its file is there and falls back to the current model
wherever it isn't, so the files can arrive one at a time. Check `ok`, `failed` and the pose previews
first (guide section 4.2): H6 or H7 alone is usually fine for a monster, H2 to H5 means ask again
with another `seed`.

## Which characters fit now

The harness makes humanoids and, since milestone M7, four-legged (`body: quadruped`) and winged
(`body: winged`) creatures. Humanoids now have 46 bones: three-joint thumb, index, middle and ring
fingers on each hand (the ring finger carries the little finger too), grip points (`RightHandGrip`, `LeftHandGrip`) and a Grip pose: the game holds weapons and the torch
at the grip points and closes the hands when a model has them (`holdInHand` in
`src/generated-characters.js`), so re-running the heroes and humanoid monsters gives them real fists.

**Humanoid (18):** the three heroes; goblin, kobold, skeleton, imp, hill orc, ghoul,
leprechaun, owlbear, ogre, human mummy, gargoyle, rock troll, vampire, lich and the troll boss.

- Asked without the parts the rig can't move yet: the kobold's tail, the imp's wings and tail, and the
  vampire's and lich's capes and robes. Since M6 robes hold up in the walk, so the lich has a second
  request in a long robe (`2026-12-20-lich-robe.yaml`). Re-run the imp with `body: winged` if its wings are wanted.
- The owlbear, ogre, rock troll and troll boss are squat or very wide, which the guide says rig less
  well: check `pose_walk_12.png` before using them.

**Creatures (M7):**

- In the game (2026-12-20 casts): sewer rat (the harness's giant rat) and vampire bat (its giant bat).
- Four-legged, requested in `2026-12-21-quadrupeds.yaml`: jackal, wolf, warg, winter wolf, hell hound
  pup, hell hound, leocrotta.
- Still refused by the harness (six or eight legs): giant ant, soldier ant, giant beetle, giant
  spider, scorpion. They keep the game's own models.

**Staying as they are (8):** slime, acid blob, ochre jelly, gelatinous cube, floating eye, yellow
mold and gas spore have no limbs, so the game's own squash-and-wobble models fit them better than a
skeleton would. The large mimic is a treasure chest from the Fantasy Props kit.

Not requested yet: the five market traders and other NPCs. They are humanoid, so they can go in a
later batch with the 2000 or 8000 budget.
