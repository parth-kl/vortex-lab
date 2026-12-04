/* Analytical 2D fields and a sampled viscous cylinder wake. Coordinates are y-up. */
(() => {
  const tau = 2 * Math.PI;
  const flowSpeed = { key: 'speed', label: 'Freestream speed', min: 0, max: 4, step: .05, unit: 'm/s', digits: 2 };
  const flowAngle = { key: 'angle', label: 'Flow angle', min: -180, max: 180, step: 1, unit: '°', digits: 0 };
  const circulation = { key: 'strength', label: 'Circulation', min: -24, max: 24, step: .5, unit: 'm²/s', digits: 1 };
  const radius = { key: 'radius', label: 'Cylinder radius', min: .35, max: 1.4, step: .05, unit: 'm', digits: 2 };
  const density = { key: 'count', label: 'Tracer count', min: 100, max: 1400, step: 50, unit: '', digits: 0 };

  const presets = [
    {
      id: 'empty', name: 'Empty field', category: 'At rest', caption: 'Build from scratch',
      description: 'Place flow elements or enter an equation to build a field.',
      note: 'The base velocity is zero everywhere. Place a vortex to add circulation, a source to push fluid outward, or a sink to draw it inward. Their velocity contributions add together.',
      defaults: { speed: 0, strength: 0, radius: 0, count: 450 },
      sliders: [density],
    },
    {
      id: 'vortex', name: 'Free vortex', category: 'Regularized vortex', caption: 'Circulation',
      description: 'A rotating velocity field surrounds a movable vortex core.',
      note: 'Positive circulation goes counterclockwise. Far from its smoothed core, the tangential speed is Γ/(2πr). Adding freestream translates the velocity vectors by a constant, changing the streamline topology.',
      defaults: { speed: .25, strength: 18, radius: .35, count: 650 },
      sliders: [flowSpeed, circulation, { ...radius, label: 'Core radius', min: .1, max: .9 }, density],
    },
    {
      id: 'source', name: 'Source & sink', category: 'Superposition', caption: 'Source–sink pair',
      description: 'An equal source and sink in a freestream can enclose a Rankine oval.',
      note: 'The source sends fluid radially outward and the sink draws it inward at an equal rate per unit depth. With freestream, the stagnation streamline can form a closed Rankine oval. Drag the markers to investigate how the shape depends on separation and alignment.',
      defaults: { speed: 1.2, strength: 13, radius: .15, count: 650 },
      sliders: [flowSpeed, { ...circulation, label: 'Source strength', min: 0, max: 28 }, { ...radius, label: 'Core radius', min: .05, max: .5 }, density],
    },
    {
      id: 'cylinder', name: 'Cylinder flow', category: 'Potential flow', caption: 'Uniform + doublet',
      description: 'Uniform flow and a doublet produce the no-penetration boundary of a cylinder.',
      note: 'The doublet strength scales with U∞R². On the surface, the radial velocity vanishes and tangential speed reaches twice the freestream speed. The ideal pressure distribution is symmetric and gives zero net force.',
      defaults: { speed: 1.75, strength: 0, radius: .95, count: 650 },
      sliders: [flowSpeed, radius, density],
    },
    {
      id: 'lifting', name: 'Lifting cylinder', category: 'Potential flow', caption: 'Cylinder + circulation',
      description: 'Circulation shifts the stagnation points and changes surface pressure.',
      note: 'Adding circulation to the cylinder changes its tangential surface velocity while preserving no penetration. Increase |Γ| past 4πU∞R to move a stagnation point into the exterior field. An ideal lift per unit span follows from the circulation.',
      defaults: { speed: 1.65, strength: -12.5, radius: .95, count: 750 },
      sliders: [flowSpeed, circulation, radius, density],
    },
    {
      id: 'uniform', name: 'Uniform flow', category: 'Potential flow', caption: 'Freestream',
      description: 'Start with parallel flow, then add your own vortices.',
      note: 'The velocity is constant across the field, with magnitude U∞ and direction set by the flow angle. Superpose fixed vortices with the canvas tools to see where the combined field accelerates, turns, or stagnates.',
      defaults: { speed: 1.8, angle: 0, strength: 0, radius: 0, count: 600 },
      sliders: [flowSpeed, flowAngle, density],
    },
    {
      id: 'airfoil', name: 'Airfoil', category: 'Potential flow', caption: 'NACA 2412',
      description: 'Pitch the airfoil or turn the freestream to change its angle of attack.',
      note: 'The NACA 2412 airfoil has a 3 m chord. Positive pitch raises the nose. Positive flow angle turns the incoming velocity counterclockwise. Angle of attack measures the freestream direction relative to the chord. A panel solver makes the flow tangent to the surface and applies a Kutta condition at the trailing edge. The inviscid model omits boundary layers and stall.',
      defaults: { speed: 1.8, angle: 0, strength: 0, radius: 0, count: 600 },
      sliders: [flowSpeed, flowAngle, density],
    },
    {
      id: 'wake', name: 'Cylinder wake', category: 'CFD · Re 100', caption: 'Viscous shedding',
      description: 'Alternating vortices shed from a no-slip cylinder at Reynolds number 100.',
      note: 'This preset replays one established shedding cycle from a two-dimensional lattice-Boltzmann calculation. The alternating shear layers and reverse flow develop behind a no-slip cylinder. The computed Strouhal number is about 0.173. Speed and radius rescale the same Reynolds-100 solution. The far field outside the sampled window blends into the freestream.',
      defaults: { speed: 1.8, radius: .65, count: 450 },
      sliders: [{ ...flowSpeed, min: .2 }, { ...radius, min: .45, max: 1.1 }, density],
    },
  ];

  const customPreset = {
    id: 'equation', name: 'Equation field', category: 'Custom field', caption: 'User equations',
    description: 'Velocity is evaluated from your equations at each point in the field.',
    note: 'A streamfunction generates an incompressible velocity field. A velocity potential generates an irrotational field and is incompressible if the potential satisfies Laplace’s equation. Direct velocity components can describe any 2D field.',
    defaults: { speed: 0, strength: 0, radius: 0, count: 650 },
    sliders: [density],
  };

  function createScene(preset, bounds, equation) {
    const movable = [];
    const obstacles = [];
    if (preset.id === 'vortex') movable.push({ kind: 'vortex', x: 0, y: 0, preset: true });
    if (preset.id === 'source') {
      const separation = Math.min(1.55, bounds.xMax * .36);
      movable.push({ kind: 'source', x: -separation, y: 0, sign: 1, preset: true });
      movable.push({ kind: 'source', x: separation, y: 0, sign: -1, preset: true });
    }
    if (preset.id === 'airfoil') {
      obstacles.push(ObstacleGeometry.positionProfile(ObstacleGeometry.naca('2412'), 0, 0, 3, -5));
    }
    return { preset, movable, obstacles, params: { ...preset.defaults }, time: 0, wakeTime: 0, equation };
  }

  function baseFieldFor(scene, bounds) {
    const { preset, params, time, movable, equation } = scene;
    const wake = preset.id === 'wake';
    const hasBody = wake || preset.id === 'cylinder' || preset.id === 'lifting';
    const body = hasBody ? { x: wake ? -bounds.xMax + Math.min(bounds.xMax * .57, params.radius * 7.8) : 0, y: 0, radius: params.radius } : null;
    if (wake && !equation) {
      const sampled = CylinderWake.field(body, params.speed, scene.wakeTime);
      const inside = (x, y, margin = 0) => (x - body.x) ** 2 + y ** 2 < (body.radius + margin) ** 2;
      function velocity(x, y, output) {
        if (!inside(x, y)) return sampled.velocity(x, y, output);
        output[0] = 0;
        output[1] = 0;
        return output;
      }
      return { ...sampled, velocity, inside, body, elements: [], isWake: true, pressure: false, freestream: params.speed };
    }

    const angle = (params.angle || 0) * Math.PI / 180;
    const baseU = params.speed * Math.cos(angle);
    const baseV = params.speed * Math.sin(angle);
    const elements = movable.map(item => ({
      ...item,
      strength: item.preset ? params.strength * (item.sign ?? 1) : item.strength,
      core: item.preset ? params.radius : item.core,
    }));

    const bodyR2 = body ? body.radius ** 2 : 0;
    const spin = preset.id === 'lifting' ? params.strength / tau : 0;
    const kernels = elements.map(item => ({ ...item, factor: item.strength / tau, core2: item.core ** 2 }));

    function velocity(x, y, output) {
      const rx = body ? x - body.x : 0;
      const ry = body ? y - body.y : 0;
      const r2 = rx * rx + ry * ry;
      if (body && r2 < bodyR2) {
        output[0] = 0;
        output[1] = 0;
        return output;
      }

      let u = baseU;
      let v = baseV;
      if (equation) {
        equation.velocity(x, y, time, output);
        u = output[0];
        v = output[1];
      }
      let inversion = 0;
      let ix = 0;
      let iy = 0;
      if (body) {
        inversion = bodyR2 / r2;
        ix = body.x + rx * inversion;
        iy = body.y + ry * inversion;
        if (equation) {
          equation.velocity(ix, iy, time, output);
          const imageU = output[0];
          const imageV = output[1];
          if (Number.isFinite(imageU) && Number.isFinite(imageV)) {
            const projection = 2 * (rx * imageU + ry * imageV) / r2;
            u += inversion * (imageU - rx * projection);
            v += inversion * (imageV - ry * projection);
          } else {
            // Exterior-only equations can be undefined at the image point.
            const radial = (rx * u + ry * v) / r2;
            u -= inversion * rx * radial;
            v -= inversion * ry * radial;
          }
        } else {
          u -= baseU * inversion * (rx * rx - ry * ry) / r2;
          v -= baseU * inversion * 2 * rx * ry / r2;
        }
        u -= spin * ry / r2;
        v += spin * rx / r2;
      }

      for (const item of kernels) {
        const dx = x - item.x;
        const dy = y - item.y;
        const factor = item.factor / (dx * dx + dy * dy + item.core2);
        if (item.kind === 'source') {
          u += dx * factor;
          v += dy * factor;
          continue;
        }
        u -= dy * factor;
        v += dx * factor;

        // Subtract the vortex streamfunction at the inverted point. The sum
        // then has constant streamfunction on the cylinder, even for finite cores.
        if (body) {
          const imageX = ix - item.x;
          const imageY = iy - item.y;
          const imageFactor = item.factor / (imageX * imageX + imageY * imageY + item.core2);
          const imageU = -imageY * imageFactor;
          const imageV = imageX * imageFactor;
          const projection = 2 * (rx * imageU + ry * imageV) / r2;
          u += inversion * (imageU - rx * projection);
          v += inversion * (imageV - ry * projection);
        }
      }

      output[0] = u;
      output[1] = v;
      return output;
    }

    function inside(x, y, margin = 0) {
      return body !== null && (x - body.x) ** 2 + (y - body.y) ** 2 < (body.radius + margin) ** 2;
    }

    return { velocity, inside, body, elements, isCustom: !!equation, pressure: !equation && params.speed > .05, freestream: equation ? 0 : params.speed };
  }

  function fieldFor(scene, bounds) {
    const incident = baseFieldFor(scene, bounds);
    if (!scene.obstacles?.length) return incident;

    const boundary = ObstacleFlow.prepare(scene.obstacles);
    const addDisturbance = boundary.solve(incident.velocity);
    function velocity(x, y, output) {
      if (boundary.inside(x, y)) {
        output[0] = 0;
        output[1] = 0;
      } else {
        incident.velocity(x, y, output);
        addDisturbance(x, y, output);
      }
      return output;
    }
    return { ...incident, velocity, inside: boundary.inside, crosses: boundary.crosses, obstacles: scene.obstacles };
  }

  globalThis.FlowLab = { presets, emptyPreset: presets[0], customPreset, flowAngle, createScene, fieldFor };
})();
