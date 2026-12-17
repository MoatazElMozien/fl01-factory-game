# FL-01 Factory

A 3D factory game of the **FL-01 flashlight plant** (IME 411 Facilities Planning, E-JUST), built at true scale from the team's Revit model and driven by the project's own numbers: takt 182.6 s, cycle times, the from-to chart, the route sheets and the BOMs.

## ▶ Play
**https://moatazelmozien.github.io/fl01-factory-game/play/**

The first version (drive in, park, walk the site) is still at https://moatazelmozien.github.io/fl01-factory-game/

## Modes
- **Start a shift:** pick a job and play a 7-hour shift compressed into about 20 minutes, graded at the end.
  - **CNC operator** (CN-1 Haas ST-25 + bar feeder, CN-2 Mini Mill): bars, programs O01101 / O01102, insert wear, alarms, mill loading, deburr and check (route 0101-0601).
  - **Packer** (PK-1, op 0708): retail box per variant, protective insert, SKU label FL01-ASM-B/M/P, 20 per master carton.
  - **Shift supervisor:** walk the floor and watch the plan.
  - Assembler and material handler: in development.
- **Sandbox:** explore freely and change the simulation speed.

## Controls
| | |
|---|---|
| Move | `W` `A` `S` `D`, `Shift` to run |
| Views | `Tab`: map (Factorio-style) / third person / first person |
| Map | mouse wheel zoom, click a machine, `Alt` info icons and from-to flow arrows |
| Look | click the view, then the mouse (right-drag also works), `Esc` frees the mouse |
| Jobs | `E` use, plus the keys shown on each control panel |
| Sound | `M` on/off |

## Play offline
Download the ZIP, then run `PLAY-Windows.bat` (Windows) or `play-mac-linux.sh`. Opening `index.html` directly does not work (browsers block loading the 3D model from disk).

## Project layout
- `game/`: source (TypeScript, three.js r187, Vite). `npm install` then `npm run build`.
- `play/`: the built game served by GitHub Pages.
- `tools/`: the CC0 asset downloader.
- Root `index.html`: v0 site experience.

## What comes from where
- **Revit model:** building, walls and openings, every piece of equipment and floor zone, car park, plaza and security pads.
- **Report:** department blocks, 4 m aisle, takt, cycle times, from-to trips, route sheets, BOMs, 20 units per master carton.
- **Illustrative (not in the report):** body diameter and slot tolerances, insert wear rate, bar quantities, road, gate and landscaping.

## Credits
FL-01 team: Mazen Mohamed, Eyad Mohamed, Doha Tamer, Lara Farahat, Moataz. Textures, skies and props: Poly Haven and ambientCG (CC0). Worker rig: three.js example character. Engine: three.js.
