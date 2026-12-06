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
- **Layers** controls particles, streamlines, velocity vectors, and a scalar map. Use the probe to read the local velocity. Pause or step through the flow, undo edits, adjust the color palette, or export the view as a PNG or a 3-second looping GIF.

## Flow models

The analytical presets combine ideal flow elements such as sources, sinks, and vortices. User-placed solid boundaries use a 2D inviscid panel method. NACA airfoils include a trailing-edge Kutta condition. The model captures flow turning around geometry and omits viscous drag, separation, and stall.

**Cylinder wake** replays a precomputed 2D viscous shedding cycle at Reynolds number 100. Its controls rescale the playback while preserving that Reynolds number. The wake geometry is fixed.

When available, the pressure layer displays the dimensionless pressure coefficient. Custom fields without a pressure model use a speed map.
