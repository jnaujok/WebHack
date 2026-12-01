# Our own item icons

Icons for items the Ultimate RPG Items pack has none for, rendered in its style (128 px, transparent,
soft flat shading lit from above) by `/icon-studio.html` (`src/icon-studio.js`). Open that page on
the dev server to see them; `window.renderIcons()` returns each as a PNG data URL, to save over these.

| Icon | Made from |
| --- | --- |
| Staff | the game's own staff (`createStaff` in `src/player.js`), thickened so it reads at 128 px |
| Hood | the Ranger hood from Modular Character Outfits (CC0) |
| Cape, Socks, Earplugs, Bifocals | small models built in `src/icon-studio.js` |
| Lantern, Candle, Torch | Fantasy Props MegaKit (CC0) `Lantern_Wall`, `Candle_2`, `Torch_Metal`, with a flame added to the last two |

`src/icons.js` refers to these as `own/<Name>`.
