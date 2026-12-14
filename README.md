<h1 align="center">Vortex Lab</h1>

<p align="center">
  Explore two-dimensional flow in your browser.<br>
  Pitch an airfoil, draw a boundary, or watch particles follow a velocity field you define.
</p>

<p align="center">
  <strong><a href="https://parth-kl.github.io/vortex-lab/">Open Vortex Lab ↗</a></strong>
  &nbsp; · &nbsp; <a href="#flow-gallery">Gallery</a>
  &nbsp; · &nbsp; <a href="#flow-models">Flow models</a>
  &nbsp; · &nbsp; <a href="#export">Export</a>
  &nbsp; · &nbsp; <a href="#run-locally">Run locally</a>
</p>

## Flow gallery

<table>
  <tr>
    <td width="50%" align="center">
      <a href="docs/wake.webp"><img src="docs/wake.webp" width="100%" alt="Alternating vortices shed behind a cylinder at Re = 100"></a>
      <br><strong>Vortex street</strong>
    </td>
    <td width="50%" align="center">
      <a href="docs/dipole.webp"><img src="docs/dipole.webp" width="100%" alt="Flow accelerating between two vortices spinning in opposite directions"></a>
      <br><strong>Counter-rotating vortex pair</strong>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/tunnel.webp"><img src="docs/tunnel.webp" width="100%" alt="Streamlines converging around a NACA 2412 airfoil in a wind tunnel"></a>
      <br><strong>Wind tunnel</strong>
    </td>
    <td width="50%" align="center">
      <a href="docs/jet.webp"><img src="docs/jet.webp" width="100%" alt="Particles tracing a winding jet through slower surrounding flow"></a>
      <br><strong>Meandering jet</strong>
    </td>
  </tr>
</table>

<details>
<summary><strong>Recreate the gallery in Vortex Lab</strong></summary>

All four animations came from the [live playground](https://parth-kl.github.io/vortex-lab/). Each uses **1× playback** and a three-second **1080p60 WebP** export. Open **View** to change the layers and palette.

**Vortex street** · Select **Cylinder wake**, set the speed to 2.5 m/s and the radius to 0.65 m, and show only **Vorticity**. In **Appearance**, start with Midnight and set the background to `#0e0f14`, positive vorticity to `#ff4322` and negative vorticity to `#fff3d5`.

**Counter-rotating vortex pair** · Start with **Empty field**. Place a clockwise vortex at (0, 1.21) and a counterclockwise vortex at (0, −1.21). Use Orchid, 1,000 tracers and 115% streamline thickness. Enable particles, streamlines and the speed map.

**Wind tunnel** · Start with **Uniform flow** at 2 m/s. In **Build → Solid boundaries**, paste the upper wall coordinates below. Use a 20 m chord, zero rotation and centre the outline at (0, 4). For the lower wall, negate each y coordinate and centre it at (0, −4). Place a NACA 2412 at the origin with a 6.8 m chord and −5° rotation, equivalent to 5° nose-up pitch.

```text
-10 4.15
-8 4.15
-7.6 4.13
-7.2 4.08
-6.8 3.96
-6.4 3.74
-6 3.41
-5.6 3.04
-5.2 2.72
-4.8 2.49
-4.4 2.39
-4 2.35
-3 2.35
-2 2.35
-1 2.35
0 2.35
1 2.35
2 2.35
3 2.35
4 2.35
4.6 2.39
5.2 2.51
6 2.78
7 3.14
8 3.5
10 4.22
10 5.65
4 5.65
-4 5.65
-10 5.65
```

Use 400 tracers, 200% streamline thickness and the pressure map. Start with Midnight and set the background to `#050c1e`, Vorticity + to `#ff8524`, Vorticity − to `#00eeff`, streamlines to `#def5ff` and particles to `#fff9db`.

**Meandering jet** · Start with **Empty field**. Choose **Enter equations → Streamfunction (ψ)** and paste the expression below. Select Glacier, enable particles and the speed map, and set the tracer count to 1,400.

```text
5*tanh(1.5*(y-1.5*sin(0.8*x)))+0.45*y
```

</details>

## Explore the flow

Choose **Airfoil** and turn on **Pressure**. Change the pitch, then use **Probe** to compare velocities above and below the wing. **Flow equation** shows the mathematics behind the active field.

- **Build** a scene with vortices, sources, sinks, walls and four-digit NACA profiles. Draw a closed outline or paste ordered coordinates, one `x y` pair per line.
- **Compare** particles with streamlines. Particles trace motion over time. Streamlines follow the velocity at one instant. The difference is easiest to see in **Cylinder wake**.
- **Define** a field using velocity components, a streamfunction or a velocity potential. Include `t` for time-dependent flow.

<details>
<summary><strong>Keyboard controls</strong></summary>

| Action | Shortcut |
| --- | --- |
| Move the crosshair | Focus the canvas and use the arrow keys |
| Apply the selected tool | Enter |
| Pause or resume | Space outside a control |
| Undo | Ctrl+Z or ⌘Z |
| Redo | Ctrl+Shift+Z or ⌘Shift+Z |

</details>

## Flow models

| Model | What the plot shows |
| --- | --- |
| [Potential flow](flow.js) | Analytical combinations of uniform flow, sources, sinks, doublets and vortices. The ideal cylinder has no viscous wake. |
| [Solid boundaries](obstacle-flow.js) | A panel method makes flow tangent to solid surfaces. NACA profiles use a trailing-edge Kutta condition. The inviscid model omits viscous drag, separation and stall. |
| [Cylinder wake](cylinder-wake.js) | One shedding cycle from a precomputed 2D lattice Boltzmann simulation at **Re = 100**. Speed and radius rescale that solution. The geometry stays fixed. |
| [Custom fields](equations.js) | The app evaluates velocity components directly or differentiates a supplied streamfunction or potential. The scalar layer shows speed when pressure is unavailable. |

The wind tunnel illustrates how walls affect an airfoil in confined flow. Its colours represent the pressure coefficient calculated by the panel method.

## Export

Choose **PNG** for a still or open **Animation export** to render a 16:9 clip. The default is a three-second 1080p60 WebM at High quality.

| Format | Use it for |
| --- | --- |
| WebM | Video playback on the web. Use `autoplay muted loop playsinline` for an embedded loop. |
| Animated WebP | Full-colour loops in a README or portfolio. Lossless export depends on browser support. |
| GIF | Broad compatibility. Choose 50 FPS for evenly spaced frames. |

<details>
<summary><strong>Timing, resolution and browser support</strong></summary>

- Choose 720p, 1080p, 1440p or 4K at 12, 25, 30, 50 or 60 FPS for 1–10 seconds.
- Rendering starts at the current simulation time and advances in fixed steps at the selected playback rate. The 16:9 frame can differ from the live canvas. Particles may jump when a loop restarts.
- WebM uses WebCodecs when available and can fall back to VP8 frames from the browser’s WebP encoder. For the widest support, use a current Chromium browser on HTTPS or localhost.
- Output limits are 256 MiB for GIF and 384 MiB for WebP or WebM. Peak memory use can be higher. You can cancel a render at any time.

</details>

## Run locally

Open [index.html](index.html) from a local checkout or serve the repository root with Python 3.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Visit [127.0.0.1:8000](http://127.0.0.1:8000/). The app uses plain HTML, CSS and JavaScript with no build step or backend.

GIF export uses [gifenc 1.0.3](vendor/gifenc-1.0.3.LICENSE.md), bundled under the MIT licence.
