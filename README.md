# Pixel Gridiron

A retro pixel-art American football game for phones. You call plays, throw slingshot-style passes, juke defenders and kick field goals, then run your franchise between games.

It is plain HTML5 canvas and JavaScript modules: no build step and no dependencies. All art and sound are generated in code.

## Play it

Serve the folder with any static web server and open it in a phone or desktop browser. ES modules don't load from `file://`, so you need a server.

```sh
npx serve .          # or: python3 -m http.server 8000
```

Turn the phone sideways. In iOS Safari or Android Chrome, "Add to Home Screen" gives a fullscreen landscape app.

## Controls

| Situation | Touch | Keyboard / mouse |
| --- | --- | --- |
| Before the snap | Tap **Quick pass**, **Deep pass** or **Run** (on 4th down also **Punt** / **Field goal**) | Click the buttons |
| Passing | Drag anywhere **backwards** and release to throw. The dotted arc shows where the ball lands; drag farther to throw farther. | Mouse drag |
| QB scramble | Tap once while the QB holds the ball | Click |
| Ball carrier | Hold and slide up/down to steer, flick up/down to juke, tap to dive | Arrow keys steer, A/Z juke, Space dive |
| Kicks | Drag back and release; angle aims, length sets power (red = over-kicked, less accurate). Watch the wind. | Mouse drag |

Your offense is played by hand. While the other team has the ball, your defense is simulated drive by drive (tap **Skip** to fast-forward).

## Season mode

- 12 fictional teams, an 11-week round-robin, then a 4-team playoff for the Gridiron Cup.
- Coaching credits: earn them by playing (more for wins and playoff wins). Spend them to train players' attributes, upgrade the offensive line or defense, or sign free agents (a new list after every game).
- Offseason: young players improve, veterans decline and retire, and rookies replace them.
- Progress saves automatically in the browser (localStorage).
- Settings: sound, difficulty (Rookie / Pro / Legend), quarter length (3, 4 or 6 minutes), control hints.

## Code map

| File | What it holds |
| --- | --- |
| `index.html` | Page shell, pixel-perfect canvas scaling, rotate hint |
| `js/main.js` | Boot, resolution scaling, pointer/keyboard input, main loop |
| `js/match.js` | The game on the field: formations, routes, AI, blocking, tackling, passing, kicking, clock, simulated opponent drives, HUD |
| `js/season.js` | Teams, players, ratings, schedule, standings, playoffs, upgrades, free agents, opponent drive simulation, saving |
| `js/scenes.js` | Title, team select, franchise hub (play / roster / team / standings / schedule), results, settings |
| `js/render.js` | Field and stadium pre-rendering, player and helmet sprites (pixel maps), projection constants |
| `js/font.js` | 5x7 bitmap font |
| `js/ui.js` | Immediate-mode pixel buttons, panels, rating bars |
| `js/audio.js` | WebAudio synthesised sound effects and crowd |

World coordinates are in yards: `x` runs 0 to 120 along the field (end zones 0–10 and 110–120) and `y` runs 0 to 53.3 across it. The user's offense always drives toward `x = 110`.

## Ideas for next features

Playable defense, player morale and fans, a draft, a salary cap, more play types (screens, play-action), timeouts and two-minute drills, stadium and weather variety, team customisation, and a native app wrapper (Capacitor) for the App Store and Play Store.
