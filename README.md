# FL-01 Factory Game

> v0: the Site Experience. The full game (jobs, shift mode, sandbox, realistic assets) is being built on top of this.

A playable 3D walkthrough of the **FL-01 flashlight factory** (IME 411 Facilities Planning, E-JUST), built at true scale from the team's Revit model (56 × 24 m, 1,344 m²).

Drive in from the public road, pass the main gate and security, park in the 60° car park, walk through the staff entrance and watch the shift run: operators at their real Revit stations, machine status beacons, and a cart for every trip in the from-to chart, all driven by the project's simulation model.

## ▶ Play online
Open the GitHub Pages link of this repository (Settings → Pages).

## ▶ Play on your computer
1. **Code → Download ZIP**, then extract it.
2. **Windows:** double-click `PLAY-Windows.bat`  ·  **Mac / Linux:** run `./play-mac-linux.sh`
3. The game opens in your browser at `http://localhost:8080`.

> Opening `index.html` directly (file://) does not work: browsers block loading the 3D model from disk. The two scripts start a tiny local server for you.

## Controls
| | |
|---|---|
| **Drive** | `W` `S` throttle / brake · `A` `D` steer · `Space` handbrake · `C` camera · `E` get out · `R` reset car |
| **Walk** | `W` `A` `S` `D` move · click + mouse to look (drag also works) · `Shift` run · `V` first / third person · `E` use / drive |
| **Overview** | drag to orbit · right-drag to pan · scroll to zoom · `R` roof on/off |
| **Simulation** | 1× / 10× / 60× speed buttons at the top |

Beacons: 🟢 working · 🟠 waiting for material · 🔴 breakdown.

## What comes from where
- **Revit model:** building, walls and door openings, all equipment and floor zones, parking / plaza / security pads.
- **Report:** department blocks, 4 m main aisle, cycle times, from-to chart trips (simulation engine).
- **Added for the experience:** public road, gate, stall markings, fence, trees and landscaping.

## Files
- `index.html`, `js/app.js`: the experience (three.js r128)
- `js/core.js`: the factory simulation engine
- `factory-model.txt`: the Revit export (glTF, meshopt-compressed, base64)
- `data/factory_register.json`: equipment register exported from the Revit model

---
### بالعربي
- **أونلاين:** افتح لينك الـGitHub Pages بتاع الريبو.
- **على جهازك:** Code ← Download ZIP، فك الضغط، ودوس دبل كليك على `PLAY-Windows.bat`. اللعبة هتفتح في المتصفح.
- **ملحوظة:** لو فتحت `index.html` على طول مش هيشتغل، لأن المتصفح بيمنع تحميل الموديل من الهارد. عشان كده لازم تشغلها من الملفات اللي فوق.
