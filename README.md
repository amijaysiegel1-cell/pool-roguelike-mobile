# Pixel Gridiron

A retro pixel-art American football game for phones. It has a side-on stadium view and chunky sprites. You play both sides of the ball:

- **Offense:** call plays, throw slingshot passes and juke defenders.
- **Defense:** steer a defender and make tackles.
- **Special teams:** kick off, return kicks and kick field goals.

Between games you run a full franchise.

The game is plain HTML5 canvas and JavaScript modules, with no runtime dependencies. All art and sound are generated in code.

## Play it

**Single file:** `dist/index.html` is the whole game in one self-contained file. Open it in any browser, from disk or hosted. Rebuild it with:

```sh
./tools/build.sh     # esbuild bundle (fetched by npx) inlined into dist/index.html
```

**From source:** serve the folder with any static web server and open `index.html`. ES modules don't load from `file://`.

```sh
npx serve .          # or: python3 -m http.server 8000
```

Turn the phone sideways. In iOS Safari or Android Chrome, "Add to Home Screen" gives a fullscreen landscape app.

## Controls

| Situation | Touch | Keyboard / mouse |
| --- | --- | --- |
| Calling a play | Tap one of six offensive plays (dive, toss, quick, deep, play action, screen), or punt, field goal, kneel or timeout. On defense, pick one of five calls. | Click |
| Before the snap | Tap to hike. Dashed lines show your receivers' routes. | Click / Space |
| Passing | Drag anywhere **backwards** and release to throw. The dotted arc shows where the ball lands; drag farther to throw farther. | Mouse drag |
| QB scramble | Tap once while the QB holds the ball | Click |
| Ball carrier | Hold and slide up/down to steer, flick up/down to juke, tap to dive | Arrow keys steer, A/Z juke, Space dive |
| Defense | Drag to steer your defender. Tap to dive or jump for the ball. **Switch** jumps to the defender nearest the ball. | Arrow keys, Space, Tab |
| Kickoff / punt | Drag back to aim the kick. **Onside** toggles a short kick. | Mouse drag |
| Kick return | You control the returner. Tap **Fair catch** on a punt. Take a knee in the end zone for a touchback. | |
| Field goal / PAT | Drag back and release. The angle aims and the length sets power. Watch the wind. After a touchdown, choose the kick or a two-point try. | Mouse drag |

## Modes

- **Exhibition:** quick game, two-minute drill, comeback, goal-line stand, overtime thriller, field-goal challenge, and offense and defense practice. Pick any two of the 16 teams.
- **Franchise:**
  - **League:** 16 teams in two conferences, with 33-man rosters, ratings, potential, contracts and a salary cap.
  - **Season:** 10, 14 or 17 game seasons, playoffs and the Pixel Bowl. You can play or simulate each game.
  - **Your staff:** owner and fan approval (you can be fired), coaching credits, facility upgrades (training, medical, stadium, scouting) and coordinators for hire.
  - **Roster:** injuries, morale, depth charts, player training, trades with AI valuation and a trade deadline, and in-season free agents.
  - **Offseason:**
    - season awards (MVP, offensive and defensive player of the year, rookie of the year)
    - progression and retirements
    - re-signing players
    - a scouted draft with fogged grades
    - multi-day free agency with player interest
    - training camp
  - **History:** league leaders, the season history, the Hall of Fame and single-season records.
- **Team editor:** rename any team, change its abbreviation, helmet letter and stripe, and recolour the jersey, trim, helmet, pants and facemask from a 40-colour palette. In franchise mode you can also rename and renumber players.
- **Settings:**
  - **Gameplay:** difficulty, quarter length, played or simulated defense, auto-switch, overtime, fumbles, injuries, weather and kickoff time.
  - **Controls:** aim and steer sensitivity, inverted aim, landing marker, route preview, hints and left-handed layout.
  - **Audio:** master, effects and crowd volume.
  - **Display:** pixel size, screen shake, player names and FPS.
  - **Franchise:** season length, playoff teams, salary cap, firing, injury rate and progression speed.
  - **Data:** reset, delete, and export or import a save.

Progress saves in the browser (localStorage).

## Code map

| File | What it holds |
| --- | --- |
| `index.html` | Page shell, canvas scaling, rotate hint, text-entry overlay |
| `js/main.js` | Boot, resolution per scene, pointer/keyboard input, main loop, crash screen |
| `js/match.js` | The game on the field: formations, routes, AI on both sides, blocking, tackling, passing, kickoffs, punts, returns, field goals, clock, timeouts, simulated drives |
| `js/matchdraw.js` | Match drawing: camera, players, ball, effects, TV scoreboard, play-call cards, kick aiming, banners |
| `js/render.js` | Side-on perspective view, field and stadium textures, sprites, helmets |
| `js/data.js` | Teams, positions, ratings, roster generation, depth charts, settings and storage |
| `js/league.js` | Franchise engine: schedule, game simulation, standings, playoffs, awards, offseason, draft, free agency, trades, training, facilities, staff, saves |
| `js/franchise.js` | Franchise screens: hub tabs, offseason steps, player card |
| `js/scenes.js` | Title, exhibition, team select, match wrapper, results, settings, team editor |
| `js/base.js` | Shared screen helpers: headers, tabs, scrolling lists, toasts, backdrop |
| `js/font.js`, `js/ui.js` | 5x7 bitmap font, pixel buttons and panels |
| `js/audio.js` | WebAudio sound effects and crowd, with separate volume buses |
| `tools/` | Single-file build |

World coordinates are in yards: `x` runs 0 to 120 along the field (end zones 0–10 and 110–120) and `y` runs 0 to 53.3 across it. The team with the ball always drives toward `x = 110` in engine coordinates; the screen flips so you always attack to the right.
