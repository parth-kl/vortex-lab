# Vortex Lab

Vortex Lab is a browser playground for exploring two-dimensional aerodynamics. Sketch a solid, place a vortex, or enter your own velocity equations and watch how the flow responds.

**[Open the live playground](https://parth-kl.github.io/vortex-lab/)**

## Run locally

Open `index.html` in a modern browser, or serve this directory over HTTP. The site uses plain HTML, CSS, and JavaScript. No build, backend, or package installation is required.

```sh
python -m http.server 8000
```

With the server running, open [localhost:8000](http://localhost:8000).

## Try it

- **Airfoil** loads a NACA 2412. Change **Flow angle** to turn the incoming stream, or **Airfoil pitch** to rotate the selected foil around its mid-chord. The angle-of-attack readout follows both controls.
- **Solid boundaries** lets you place a four-digit NACA airfoil, draw a wall, click or sketch a closed outline, or paste an ordered list of coordinates.
- **Enter equations** accepts velocity components, a streamfunction, or a velocity potential. For a first example, set the velocity components to `u = -y` and `v = x` to see solid-body rotation.
- **Layers** controls particles, streamlines, velocity vectors, and a scalar map. Use the probe to read the local velocity. Pause or step through the flow, undo edits, adjust the color palette, or export the view as a PNG or animation.
- **Animation export** supports WebM, animated WebP and GIF, with 720p, 1080p, 1440p or 4K (16:9); 12, 25, 30, 50 or 60 FPS; durations from 1 to 10 seconds; and Low, Medium or High quality. Lossless WebP is enabled only if the browser actually emits lossless VP8L frames. The default is 1080p60 WebM, three seconds, High quality.

## Animation exports

Exports render every frame directly at the selected resolution with a fixed simulation timestep, independently of screen refresh rate and real-time playback performance. They start at the current simulation time and honor the playback-rate setting. Particle initialization is repeatable for the same scene. The fixed 16:9 export framing can differ from the live canvas aspect ratio.

| Format | Recommended use | Encoding |
| --- | --- | --- |
| WebM | Websites and portfolios | VP9 or VP8 via WebCodecs when available; otherwise complete VP8 keyframes from the browser's WebP encoder. Both paths preserve the requested frame count. |
| Animated WebP | README showcases and looping images | Browser-encoded full-color frames, assembled into an infinitely looping WebP with millisecond delays. |
| GIF | Broad compatibility | 64, 128 or 256 colors depending on quality. 50 FPS avoids the uneven 10/20 ms delays of 60 FPS GIFs. |

Use a current Chromium browser for the widest encoding support; WebCodecs requires a secure context (HTTPS or localhost). WebM does not contain an intrinsic loop flag: use `<video autoplay muted loop playsinline>` on your site. WebP and GIF loop automatically; the physical flow and particle positions at the ends of a clip are not necessarily identical. High-resolution or long exports can be expensive. Export can be cancelled; a 256 MiB GIF / 384 MiB WebP or WebM safety limit prevents runaway output size (peak working memory can be higher).


To recreate the seven demo setups, paste `demo-setups.js` into the browser console on Vortex Lab, then run `await vortexDemos.exportAll()` (720p60 WebP). For 1080p60 WebM, run `await vortexDemos.exportAll(undefined, {format: "webm", resolution: 1080})`. Browser permission for multiple downloads may be required.

## Flow models

The analytical presets combine ideal flow elements such as sources, sinks, and vortices. User-placed solid boundaries use a 2D inviscid panel method. NACA airfoils include a trailing-edge Kutta condition. The model captures flow turning around geometry and omits viscous drag, separation, and stall.

**Cylinder wake** replays a precomputed 2D viscous shedding cycle at Reynolds number 100. Its controls rescale the playback while preserving that Reynolds number. The wake geometry is fixed.

When available, the pressure layer displays the dimensionless pressure coefficient. Custom fields without a pressure model use a speed map.
