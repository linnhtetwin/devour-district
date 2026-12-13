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
- Camera that zooms out automatically as the hole grows, sized for phones and desktops
- Installable app (PWA) that works offline and offers new versions with an **Update** button
- Personal best scores and sound preferences saved in the browser
- Online leaderboard for Timed mode (weekly and all time), on Cloudflare D1

## Play

Open [dist/index.html](dist/index.html) in a desktop browser. If you prefer a local web server, run this from the project folder and open `http://127.0.0.1:8000/`.

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

For mobile play, open the deployed game URL in your phone's browser.

### Install as an app

The game is a Progressive Web App (PWA). It must be served over HTTPS (or from `localhost`) for this to work.

- **Android (Chrome):** tap **Install** in the top bar, or use the browser menu and choose **Install app** / **Add to Home screen**.
- **iPhone and iPad (Safari):** tap **Share**, then **Add to Home Screen**.
- **Desktop (Chrome, Edge):** click **Install** in the top bar or the install icon in the address bar.

Once installed, the game opens full screen and plays offline.

### Updates

Players are always on the latest version when they're online:

- **Opening the game** loads the latest files from the server. The offline copy is only used with no connection, or if the server takes more than 5 seconds to answer.
- **While the game is open**, it checks for a new version every 5 minutes, when you come back to it and when you return to the main menu. A new version is applied automatically at the next safe moment:
  - on the main menu, the game reloads straight away;
  - on the end screen, **Play again** (or R) reloads into the new version and starts the next game right away.
- A run in progress is never interrupted. A yellow **Update** button appears in the top bar if you want the new version immediately; it asks first, because updating ends the run.
- After an automatic update, a short "Updated to the latest version" message appears.

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move | WASD or arrow keys | Touch and drag anywhere in the city. Lift your finger to stop. |
| Pause or resume | Esc | Tap **Ⅱ** to pause, then tap **Resume**. |

- **Timed** starts a 90-second score challenge. Your timed personal best is stored in the browser.
- **Timeless** lets you explore and grow without a timer.
- **Camera zoom** is automatic. The camera pulls back smoothly as the hole grows, so the hole keeps about the same share of the screen and you can see what's around it, on phones as well as desktops.
- **Reduced motion** changes the zoom in one step at each level instead of animating it, and skips the glow, floating scores, and swallowing animations. It follows your device preference until you change it in the game. The camera still pans as you move.

## Combos, gold, and Frenzy

- **Combos:** Swallow objects in quick succession to build a combo. Every 8 bites raise the point multiplier, up to ×5. You have about 1.6 seconds between bites (a little longer at higher levels). The bar under the combo counter shows how long you have before it resets.
- **Scraps:** Objects much smaller than your hole (under 20% of its size) are scraps. They score less, don't add to your combo and don't keep it alive, so to build big combos you have to go after things your own size. Objects under 35% of your hole's size also score fewer points.
- **Gold items:** Glowing gold objects with a spinning marker are worth triple points. In Timed mode they also add 2 seconds to the clock.
- **Hunger:** If you go 1.8 seconds without a bite, the hole starts to shrink, down to 60% of its level size. A **HUNGRY!** warning appears, the rim flashes amber, and a SIZE bar shows in the HUD. Every bite refills it, and bigger objects refill more. Your level and score never go down, but a smaller hole can't swallow the bigger things until you refill it. The hole doesn't shrink during a Frenzy.
- **Frenzy:** A 20-bite combo starts a 5-second Frenzy. Points are multiplied by 1.5, the hole grows 15%, and you move faster. The next Frenzy needs 40 more bites in the same combo.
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

Start with cones, boxes, and other small props. Your score raises your level, and the hole grows every 2 or 3 levels (at levels 3, 6, 8, 11, 13, 16 and so on), unlocking larger objects. Levels in between don't make the hole bigger; the level-up message tells you which level grows it next. Level 13 starts at 1,000 points. Later levels continue with smaller increases in hole size.

## Deploy to Cloudflare

The game runs as a Cloudflare Worker with static assets, connected to this GitHub repository through Workers Builds: **every push to the `production` branch builds and releases the game**. Cloudflare serves the files in `dist` directly. Other requests, such as the leaderboard API under `/api`, go to [`server/worker.js`](server/worker.js), which uses the D1 database.

Cloudflare uploads everything in `dist`, so keep only files the game serves there. If you add a file the game loads, add it to the `CORE` list in [`dist/sw.js`](dist/sw.js) so it works offline.

### Build settings (once)

In the Cloudflare dashboard, open **Workers & Pages**, select the Worker, then **Settings → Build**:

| Setting | Value |
| --- | --- |
| Git branch (production) | `production` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler d1 migrations apply devour-district --remote && npx wrangler deploy` |
| Non-production branch deploy command | `npx wrangler versions upload` |
| Root directory | *(leave empty)* |

- **Build command** runs [`tools/build.js`](tools/build.js), which sets `VERSION` in `sw.js` from a hash of the game files. Players get the **Update** button exactly when the game changes, so you don't need to change it yourself.
- **Deploy command** first applies any new [`migrations`](migrations) to the live database, then releases the new version. If a migration fails, the release stops, so new code never goes live without its tables. If the migration step fails with an authentication or permission error, the build's API token needs **D1: Edit**: edit it under **My Profile → API Tokens** (it's named after Workers Builds). Or deploy with only `npx wrangler deploy` and run `npm run db:migrate` yourself whenever a migration is added.
- Pushes to other branches upload a preview version without touching the database tables. **Previews share the live database**, so scores posted on a preview link land on the real leaderboard.

### Leaderboard setup (once)

1. Sign in: `npx wrangler login`
2. Create the database: `npx wrangler d1 create devour-district`. Copy the `database_id` it prints into [`wrangler.toml`](wrangler.toml).
3. In `wrangler.toml`, set `name` to your Worker's name, as shown in the Cloudflare dashboard. Workers Builds fails if they differ.
4. Create the tables: `npm run db:migrate`
5. Set a private secret for signing run tickets and hashing player IDs: `npx wrangler secret put IP_SALT` (enter any long random text). Without it, anyone reading this code could make their own tickets.
6. Commit `wrangler.toml` and push to `production`. The database ID isn't secret.

The D1 database is connected to the Worker as `DB` by `wrangler.toml`. If the database isn't set up, the game still works. The leaderboard just says it's unavailable.

### Manual deploy

`npm run deploy` deploys from your computer instead of through Git. Change `VERSION` at the top of `dist/sw.js` first, or players won't be offered the update.

### How the leaderboard works

- Only **Timed** games count. On the **Time's up** screen, players enter a name and tap **Post**. The screen warns that the name is public and suggests a nickname. Names are 2–16 letters or numbers in any script (Myanmar included), plus spaces and `. _ ' -`. Links and other symbols are refused.
- The leaderboard has **This week** (weeks start Monday, UTC) and **All time** tabs. It shows the top 5, your own entry and the bottom 3, with "⋯" for the players in between, plus the total number of players. A board of 9 players or fewer is shown whole. The top three get gold, silver and bronze medals. Each device keeps one entry with its best score, so two players can share a nickname. Changing your name renames your entry.
- **Anti-cheat is basic.** When a Timed game starts, the server hands out a signed run ticket. A score is only accepted with a genuine ticket that's between 85 seconds and 2 hours old, and it must pass sanity limits. Each IP address can post 6 scores a minute (Cloudflare's rate limiter, set in `wrangler.toml`; IP addresses are never stored). A determined player can still post a fake score, so check the board now and then.
- **Your rank** is counted from whichever end of the board is closer, up to 1,000 players each way on the end screen and 200 on the leaderboard. Only a player in the middle of a much bigger board sees "1,000+" or "200+".

### Staying on the D1 free plan

The free plan allows 5 million rows read and 100,000 rows written a day, and 5 GB of storage ([current limits](https://developers.cloudflare.com/d1/platform/pricing/)). Since September 2026, queries fail for the rest of the day once a limit is reached, so the leaderboard is built to use as little as possible:

| Action | Database cost |
| --- | --- |
| Starting a Timed game | Nothing. The run ticket is signed by the Worker, not stored. |
| Posting a new best | About 4 rows written (weekly and all-time entries, each with its rank index), plus 1 per board the first time a player joins it, for the player count |
| Posting a score that isn't a new best | No rows written, only the rank lookups |
| Opening the leaderboard | About 9 rows read (the top 5, the bottom 3 and the player count), shared by everyone who opens it within 30 seconds in the same Cloudflare location. Switching tabs within 30 seconds doesn't ask again. |
| Your own row | 1 row read plus the rank count (at most 200 rows each way, and usually far fewer), only for players who have posted and aren't already shown |
| Storage | One row per player for all time, and one for the current week. A weekly cron (Monday 00:05 UTC) deletes finished weeks. |

As a rough guide, 20,000 new bests a day would use under 100,000 writes, and reads stay far below 5 million at any realistic traffic. To check usage, open **Storage & Databases → D1** in the Cloudflare dashboard, or run `npx wrangler d1 info devour-district`.

### Moderation

Run these from this folder. Use `--remote` for the live database.

```sh
# Latest new bests
npx wrangler d1 execute devour-district --remote --command "SELECT period, name, score, datetime(updated_at / 1000, 'unixepoch') AS posted FROM bests ORDER BY updated_at DESC LIMIT 30"

# Remove a name from the leaderboard (all periods)
npx wrangler d1 execute devour-district --remote --command "DELETE FROM bests WHERE name = 'Offensive Name'"
```

### Test the leaderboard locally

`npm run dev` starts the game with the leaderboard at `http://127.0.0.1:8788`, using a local SQLite database in `.local/` (Node.js 22.5 or later). `npm run dev -- --min-run-seconds=5` lets you post a score without playing a full 90 seconds. `npm test` runs the API tests.

## Project files

| File or folder | Purpose |
| --- | --- |
| [`dist/index.html`](dist/index.html) and [`dist/styles.css`](dist/styles.css) | Game screen, menus, and responsive layout |
| [`dist/game.js`](dist/game.js) | Controls, camera, level progression, city generation, and gameplay |
| [`dist/pwa.js`](dist/pwa.js) | Registers the service worker, and shows the Install and Update buttons |
| [`dist/sw.js`](dist/sw.js) | Service worker: offline cache and versioned updates |
| [`dist/manifest.webmanifest`](dist/manifest.webmanifest) and `dist/icons/` | App name, colors and home screen icons |
| [`dist/leaderboard.js`](dist/leaderboard.js) | Name entry on the end screen and the leaderboard window |
| [`dist/terrain.js`](dist/terrain.js) | WebGL terrain rendering. The game uses a CSS terrain fallback when WebGL is unavailable. |
| `dist/assets/` | Kenney sprite atlas, frame data, and [asset credits](dist/assets/kenney-credits.txt) |
| [`tools/bake_kenney.py`](tools/bake_kenney.py) | Converts selected Kenney OBJ models into the sprite atlas |
| [`server/worker.js`](server/worker.js) and [`server/leaderboard.js`](server/leaderboard.js) | Cloudflare Worker: serves the game and the leaderboard API |
| [`migrations`](migrations) | D1 database tables |
| [`tools/build.js`](tools/build.js) | Cloudflare build step: sets the offline version |
| [`wrangler.toml`](wrangler.toml) and [`package.json`](package.json) | Cloudflare deployment settings and npm commands |
| [`tools/dev-server.js`](tools/dev-server.js), [`tools/d1-shim.js`](tools/d1-shim.js) and [`tools/leaderboard.test.js`](tools/leaderboard.test.js) | Local server with the leaderboard, and its tests |
| [`tools/make_icons.py`](tools/make_icons.py) | Draws the app icons in `dist/icons` (needs Pillow) |
| [`tools/procedural_models.py`](tools/procedural_models.py) | Builds the low-poly boat, plane, airport and mall meshes for the atlas |
| [`game-preview.png`](game-preview.png) | Gameplay screenshot shown in this README |

## License

See [LICENSE](LICENSE) for the project license and [asset credits](dist/assets/kenney-credits.txt) for third-party asset attribution.

## Update the Kenney assets

The game uses 33 models from six CC0 Kenney packs, plus 10 boats, planes, airport buildings and the downtown mall built by [`tools/procedural_models.py`](tools/procedural_models.py), because the Kenney packs have no watercraft or aircraft. The browser loads a single WebP sprite atlas and its frame data.

The original ZIPs aren't in the repository, to keep it and the deployed site small. To regenerate the atlas, download these packs from [kenney.nl](https://kenney.nl/assets) and put the ZIPs in a `kenney-source` folder at the root of the project (it's ignored by git): Car Kit, City Kit (Commercial), City Kit (Industrial), City Kit (Roads), City Kit (Suburban) and Train Kit.

After changing the model selection in `tools/bake_kenney.py`, run the script with Python, NumPy, and Pillow installed. It regenerates `dist/assets/kenney.webp` and `dist/assets/kenney-frames.js`.

```sh
python tools/bake_kenney.py
```
