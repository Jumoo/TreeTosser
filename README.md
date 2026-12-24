# Tree Tosser

A browser game about firing Christmas trees out of a netting machine and
landing them the right way up.

Play it at **https://toss.jumoo.co.uk**.

![A Christmas tree mid-flip over the snow, heading for the 96 m target, with a STUNT BONUS popup](docs/screenshot.png)

## How to play

- **↑ ↓** set the angle.
- **Hold Space** and let go to fire. The power meter swings up and down while you hold it.
- **← →** spin the tree in flight. The faster and further it goes, the harder it is to control.
- Land trunk-first and square to the slope to plant it. Star-first sticks too, but scores nothing.

### Modes

- **Levels**: twelve levels in three worlds, each with its own target, wind,
  obstacles and thing to fire. One star for landing in the zone, two for
  landing upright, three for the level's challenge. Two stars unlock the next level.
  Easy, Normal and Hard change the target size, the wind and how many throws you get, and keep separate stars.
- **Target**: five rounds, each with a target distance. Points for how close
  you land, how cleanly you land, and how far the target is.
- **Distance**: score the distance you reach, plus a stunt bonus for full flips.

Scores and the leaderboard are kept in your browser's local storage.
**Nerdy Things** on the title screen has sliders for the physics. Levels ignore them, so everyone plays the same ones.

### Installing it

The game installs as an app and then works offline.

- **Android, Windows, Mac (Chrome or Edge)**: use the install option in the address bar or browser menu.
- **iPhone and iPad**: Share, then **Add to Home Screen**.

## Running it locally

There is no build step. Serve the folder and open it:

```
python -m http.server 8123
```

Then go to http://localhost:8123.

### How it fits together

- `index.html`: the game. Physics, input, sound and the HUD, all on a flat plane.
- `levels.js`: the levels, their obstacles, and the level map. To add or change a level, edit `LEVELS`.
- `scene3d.js`: the 3D view of that plane, drawn with [three.js](https://threejs.org) on a canvas behind the HUD.
- `models3d.js`: the models, built in code from simple shapes.
- `sw.js`: offline play. If you add a file the game loads, add it to `FILES` in here.
- `manifest.webmanifest` and `icons`: what the installed app looks like. The PNGs are rendered from `icon.svg`.
- `vendor/three`: the parts of three.js the game uses (MIT). `entry.js` says how to rebuild it.

Browsers without WebGL get the original flat drawing. Add `?flat` to the address to see it.

## The Android app

`app` wraps the game with [Capacitor](https://capacitorjs.com). It needs Node 24, Java 21 and the Android SDK.

```
cd app
npm install
npm run apk
```

That copies the game into `app/www` and builds `app/android/app/build/outputs/apk/debug/app-debug.apk`.

- `app/native.js`: the bits only the app needs, such as the back button and the share sheet.
- `app/build-www.js`: copies the game. If you add a file the game loads, add it to `GAME` in here.

## Licence

[GNU AGPL v3](LICENSE). You can use, change and share it, but if you share or host a changed version, you have to release your source under the same licence.

Copyright (c) 2026 Jumoo
