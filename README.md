# Devour District

Devour District is a single-player browser game made with plain HTML, CSS, and JavaScript. Steer a small hole through a city, swallow objects that fit, and grow big enough to devour cars, trains, and buildings.

![Devour District gameplay screenshot](game-preview.png)

## Features

- Procedurally generated, explorable city districts
- Timed 90-second challenges and untimed exploration
- Cars, pedestrians, trains, boats, aircraft, and swallowable buildings
- Combo multipliers, gold bonuses, hunger, Frenzy mode, and unlock progression
- Dynamic day and night lighting and shadows
- Keyboard and touch controls with responsive desktop and mobile layouts
- Personal best scores and sound preferences saved in the browser

## Play

Open [dist/index.html](dist/index.html) in a desktop browser. If you prefer a local web server, run this from the project folder and open `http://127.0.0.1:8000/`.

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

For mobile play, open the deployed game URL in your phone's browser.

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move | WASD or arrow keys | Touch and drag anywhere in the city. Lift your finger to stop. |
| Pause or resume | Esc | Tap **Ⅱ** to pause, then tap **Resume**. |

- **Timed** starts a 90-second score challenge. Your timed personal best is stored in the browser.
- **Timeless** lets you explore and grow without a timer.
- **Reduced motion** keeps the zoom fixed and skips the glow, floating scores, and swallowing animations. It follows your device preference until you change it in the game. The camera still pans as you move.

## Combos, gold, and Frenzy

- **Combos:** Swallow objects in quick succession to build a combo. Every 5 bites raise the point multiplier, up to ×8. The bar under the combo counter shows how long you have before it resets.
- **Gold items:** Glowing gold objects with a spinning marker are worth triple points. In Timed mode they also add 3 seconds to the clock.
- **Hunger:** If you go 2.5 seconds without a bite, the hole starts to shrink, down to 65% of its level size. A **HUNGRY!** warning appears, the rim flashes amber, and a SIZE bar shows in the HUD. Every bite refills it, and bigger objects refill more. Your level and score never go down, but a smaller hole can't swallow the bigger things until you refill it. The hole doesn't shrink during a Frenzy.
- **Frenzy:** A 12-bite combo starts a 6-second Frenzy. Points are doubled, the hole grows 20%, and you move faster.
- **Unlocks:** The HUD shows the next object type you'll be able to swallow and the level that unlocks it.
- **Final countdown:** The clock turns red and ticks during the last 10 seconds.
- **Sound:** Sound effects are generated in the browser. Use **Sound on/off** in the top bar to mute them. The setting is saved.
- On the end screen, press **R** to play again.

## How the city works

The city generates nearby blocks as you explore and unloads distant blocks. Objects you swallow stay gone if you return during the same run. Cars and pedestrians follow local routes and speed away when the hole approaches.

Streets have lane markings, crosswalks and sidewalks. Lots are lawns, paved plazas, parks, parking lots or freight yards. A river with road bridges runs north to south every nine columns. The Central Line, a double-track electrified railway with stations and level crossings, runs east to west every six rows. Passenger and freight trains run on both tracks, sound their horn as they approach, and can be swallowed one car at a time.

Ships, tugboats, sailboats and speedboats sail the river in two lanes and pass under the bridges. City Airport sits two blocks north of the start, and more airports appear further out. Each has a terminal with jet bridges, hangars, a control tower, parked planes and a runway. Planes take off and land in turn. Airliners also cruise high over the city, casting shadows, but fly out of reach. Planes on the ground can be swallowed.

Time passes during a run. Timed mode runs from 6 AM to 10 PM. Timeless mode cycles through a full day every 4 minutes. Shadows follow the sun. At dusk the streetlights, headlights and windows turn on. The HUD shows the current place and time.

The street grid and Kenney sprites share a fixed-angle, tilted camera. Controls follow screen directions as the camera pans.

Start with cones, boxes, and other small props. Your score grows the hole and unlocks larger objects. Level 7 starts at 560 points and lets you swallow freight depots. Later levels continue with smaller increases in hole size.

## Deploy to Cloudflare Pages

Use **Direct Upload** in Cloudflare Pages and upload `dist`. Keep `index.html` at the root of the uploaded folder and preserve the `assets` subfolder. The game files are ready to serve as static files. The source ZIPs in `dist/objects` are optional for deployment. [Cloudflare Pages Direct Upload guide](https://developers.cloudflare.com/pages/get-started/direct-upload/)

## Project files

| File or folder | Purpose |
| --- | --- |
| [`dist/index.html`](dist/index.html) and [`dist/styles.css`](dist/styles.css) | Game screen, menus, and responsive layout |
| [`dist/game.js`](dist/game.js) | Controls, camera, level progression, city generation, and gameplay |
| [`dist/terrain.js`](dist/terrain.js) | WebGL terrain rendering. The game uses a CSS terrain fallback when WebGL is unavailable. |
| `dist/assets/` | Kenney sprite atlas, frame data, and [asset credits](dist/assets/kenney-credits.txt) |
| `dist/objects/` | Original Kenney CC0 ZIPs |
| [`tools/bake_kenney.py`](tools/bake_kenney.py) | Converts selected Kenney OBJ models into the sprite atlas |
| [`tools/procedural_models.py`](tools/procedural_models.py) | Builds the low-poly boat, plane, airport and mall meshes for the atlas |
| [`game-preview.png`](game-preview.png) | Gameplay screenshot shown in this README |

## License

See [LICENSE](LICENSE) for the project license and [asset credits](dist/assets/kenney-credits.txt) for third-party asset attribution.

## Update the Kenney assets

The game uses 33 models from six CC0 Kenney packs, plus 10 boats, planes, airport buildings and the downtown mall built by [`tools/procedural_models.py`](tools/procedural_models.py), because the Kenney packs have no watercraft or aircraft. The browser loads a single WebP sprite atlas and its frame data. The original archives are used when regenerating the atlas.

After changing the model selection in `tools/bake_kenney.py`, run the script with Python, NumPy, and Pillow installed. It regenerates `dist/assets/kenney.webp` and `dist/assets/kenney-frames.js`.

```sh
python tools/bake_kenney.py
```
