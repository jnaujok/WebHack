# Generated characters (blender-harness)

Characters made by Jeffrey's text-to-3D harness go here, one GLB each:

- `heroes/<class>.glb`: `warrior`, `mage` or `cleric` (the keys of `CALLINGS` in `src/character.js`).
- `monsters/<monster key>.glb`: a key of `MONSTER_TYPES` in `src/combat.js`, such as `goblin`, `hillOrc` or `troll`.

Copy a job's `out/character.glb` here under that name and restart the server. The requests that make
them, and where each result goes, are in `docs/character-requests/`.

The game preloads every GLB in `heroes/` and `monsters/` that the server lists in
`/model-downloads.json`, checks that it has the harness's shape (a skinned mesh, the 22 Mixamo-named
bones, Idle and Walk clips), and uses it in place of the built-in model. A missing file, or one
without that shape (reported once in the browser console), leaves the built-in model in place.
The harness's clips are Idle, Walk and Run; swings, flinches, the torch arm and falls are added by
`src/generated-characters.js`, and weapons, shields and the torch are attached by the game.
