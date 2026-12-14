<h1 align="center">Vortex Lab</h1>

<p align="center">
  A 2D flow playground in your browser.<br>
  Pitch an airfoil, sketch a boundary, or turn an equation into moving particles.
</p>

<p align="center">
  <strong><a href="https://parth-kl.github.io/vortex-lab/">Open Vortex Lab ↗</a></strong>
  &nbsp; · &nbsp; <a href="#flow-gallery">Gallery</a> &nbsp; · &nbsp; <a href="#try-three-experiments">Experiments</a>
  &nbsp; · &nbsp; <a href="#run-locally">Run locally</a>
  &nbsp; · &nbsp; <a href="#export-a-clip">Export a clip</a>
</p>

<p align="center">
  <a href="https://parth-kl.github.io/vortex-lab/">
    <img src="docs/wake.webp" width="840" alt="Blue and amber bands curl into alternating vortices downstream of a cylinder.">
  </a>
  <br>
  <em>A von Kármán vortex street in the Cylinder wake preset at Re = 100.</em>
</p>

## Flow gallery

Each preview loops through 180 frames in 3 seconds at **60 FPS**. Select a preview to view it on its own.

| NACA 2412 · Pressure field | Tandem airfoils · Flow interaction |
| :---: | :---: |
| [![Streamlines bending around a pitched NACA 2412](docs/airfoil.webp)](docs/airfoil.webp) | [![Flow passing over two staggered airfoils](docs/tandem.webp)](docs/tandem.webp) |
| **Counter-rotating vortex pair** | **Taylor–Green cells** |
| [![Two opposing vortices accelerating flow between their cores](docs/dipole.webp)](docs/dipole.webp) | [![Particles orbiting a grid of alternating vortices](docs/cellular.webp)](docs/cellular.webp) |
| **Oscillating cells** | **Magnus effect** |
| [![A grid of vortices shifting from side to side](docs/oscillating.webp)](docs/oscillating.webp) | [![Asymmetric pressure field around a cylinder with circulation](docs/lifting.webp)](docs/lifting.webp) |

## Try three experiments

### 1. Where does the wake come from?

Open **Cylinder flow** and turn on **Streamlines**. Follow a line over the cylinder and watch it straighten out downstream. Switch to **Cylinder wake** and turn on **Particles**. Look just behind the cylinder for the first curl, then watch the next one form on the opposite side.

The first preset describes ideal flow. The second replays a viscous simulation. Pause the wake to see the difference between a streamline, which follows the velocity field at one instant, and a particle trail, which records motion over time.

### 2. Can you change the pitch and keep the same angle of attack?

Select **Airfoil** to load a NACA 2412. Try these two settings and compare the **Angle of attack** readout.

| Airfoil pitch | Flow angle | Angle of attack |
| ---: | ---: | ---: |
| +6° | 0° | 6° |
| 0° | +6° | 6° |

Positive pitch raises the nose. Positive flow angle turns the incoming velocity counterclockwise. Both increase the angle between the incoming flow and the chord. Turn on the pressure layer and compare the pattern **relative to the foil**.

### 3. Make a field spin

Choose **Enter equations → Velocity components (u, v)**. Enter just the expressions in the two boxes.

| u | v | What to look for |
| --- | --- | --- |
| `-y` | `x` | Counterclockwise circles. Use **Probe** at (1, 0) and (2, 0). The speed doubles. |
| `y` | `-x` | The circles stay the same. The particles reverse direction. |
| `x` | `-y` | A saddle. Particles approach along the vertical axis and leave along the horizontal axis. |

For a grid of counter-rotating cells, switch to **Streamfunction (ψ)** and paste this expression from the [demo collection](demo-setups.js).

```text
2.5*sin(0.72*x)*sin(0.72*y)
```

## Build your own scene

Start with **Uniform flow** and open **Build → Solid boundaries**. Place a four-digit NACA profile, draw a wall, trace a closed outline freehand, or paste coordinates. For a coordinate file, use one ordered outline with one `x y` pair per line. An optional `.dat` title line is fine.

Use **Flow equation** to inspect the field and **Probe** to sample local velocity. Toggle particles, streamlines, vectors and the scalar map independently.

| Action | Keyboard |
| --- | --- |
| Move the crosshair and use the selected tool | Focus the canvas, then use the arrow keys and **Enter** |
| Pause or resume | **Space** outside a control |
| Undo / redo | **Ctrl+Z** or **⌘Z** to undo. Add **Shift** to redo. |

## What the models show

| Scene | How it works | What to keep in mind |
| --- | --- | --- |
| Ideal flow | Analytical fields combine a freestream, sources, sinks, doublets and vortices. | The ideal cylinder has no viscous wake. |
| User-built solids | A 2D panel method enforces tangential flow at the surface. NACA profiles use a trailing-edge Kutta condition. | The model omits viscous drag, separation and stall, even at high pitch. |
| Cylinder wake | A precomputed 2D lattice Boltzmann simulation replays one shedding cycle. | Speed and radius rescale the same Re = 100 solution. The geometry is fixed. |
| Custom equations | Supply velocity components directly, or let the app differentiate a streamfunction or velocity potential. | Check the map legend. Fields without a pressure model display speed in place of the pressure coefficient. |

## Export a clip

Choose **PNG** for a still or open **Animation export** for motion. The default is a **3-second, 1080p, 60 FPS WebM** at High quality.

| Format | Best for | Tip |
| --- | --- | --- |
| WebM | Portfolio videos | Add `autoplay muted loop playsinline` to your HTML video element for continuous playback. |
| Animated WebP | Full-color loops | Lossless is available when the browser can encode VP8L frames. |
| GIF | Sharing in a README or chat | Choose 50 FPS for evenly spaced frames. GIF timing rounds to hundredths of a second. |

<details>
<summary><strong>Resolution, timing and browser support</strong></summary>

- Choose 720p, 1080p, 1440p or 4K, at 12, 25, 30, 50 or 60 FPS, for 1–10 seconds. Check the 16:9 framing if your live canvas has a different shape.
- Frames render at a fixed simulation timestep from the current simulation time. Playback rate affects the motion. Screen refresh rate does not. Particle initialization is repeatable for the same scene.
- WebP and GIF loop automatically. Particle positions may jump where the loop restarts. GIF uses 64, 128 or 256 colors at Low, Medium or High quality.
- A current Chromium browser on HTTPS or localhost offers the widest support. WebM uses WebCodecs for VP9 or VP8 when available, with a VP8 fallback via the browser’s WebP encoder.
- You can cancel an export. Output limits are 256 MiB for GIF and 384 MiB for WebP or WebM. Peak memory use can be higher. For a large scene, check a short 720p clip first.

</details>

<details>
<summary><strong>Reproduce all seven demo scenes</strong></summary>

Open Vortex Lab in a fresh tab. The demo script replaces the current scene and view settings. Review [demo-setups.js](demo-setups.js), paste its contents into the browser developer console, then run any of these commands individually.

```js
// Preview the cylinder wake without downloading anything
await vortexDemos.preview("wake")

// Export all seven scenes as 720p60 animated WebP files
await vortexDemos.exportAll()

// Export the same collection as 1080p60 WebM videos
await vortexDemos.exportAll(undefined, { format: "webm", resolution: 1080 })
```

The browser may ask you to allow multiple downloads. Use `vortexDemos.list()` to see scene IDs and `await vortexDemos.exportOne("tandem")` to save just the tandem airfoils.

</details>

## Run locally

Vortex Lab uses plain HTML, CSS and JavaScript. Open [index.html](index.html) from a local checkout, or run this command in the repository root with Python 3 installed.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open [127.0.0.1:8000](http://127.0.0.1:8000/). No package installation, build step or backend is required.

### Explore the source

- **Flow fields** — [presets](flow.js), [equation parser](equations.js) and [cylinder wake playback](cylinder-wake.js)
- **Solid boundaries** — [geometry and NACA profiles](obstacle-geometry.js) and [panel solver](obstacle-flow.js)
- **Visualization** — [canvas renderer](render.js), [wake streamlines](wake-streamlines.js) and [color themes](theme.js)
- **Recording** — [animation export](animation-export.js), [WebM](webm-export.js) and [GIF](gif-export.js)
