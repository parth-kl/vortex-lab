/* Describe the current velocity model using the same elements as the renderer. */
(() => {
  const format = value => Number(value.toPrecision(7)).toString().replace('-', '−');

  function rightHandSide(input) {
    return input.slice(input.indexOf('=') + 1).trim();
  }

  function describeWake(scene, field) {
    const { re, period, strouhal, frames, minX, maxX, minY, maxY } = CylinderWakeData;
    const diameter = 2 * field.body.radius;
    const cycleSeconds = period * diameter / field.freestream;
    return {
      title: scene.preset.name,
      summary: 'The velocity field is a numerical map built from interpolated CFD samples.',
      expressions: [
        'V(x, y, t) = U∞ V̂(X, Y, τ)',
        'X = (x − x_c)/D,  Y = (y − y_c)/D',
        'τ = (∫ U∞/D dt) mod T',
        `Re = U∞D/ν = ${re},  T = ${format(period)},  St = ${format(strouhal)}`,
      ],
      details: [
        `D = ${format(diameter)} m and U∞ = ${format(field.freestream)} m/s. At this scale a shedding cycle takes ${format(cycleSeconds)} s.`,
        `The sampled velocity V̂ uses ${frames} phases over one cycle, with ${minX} ≤ X ≤ ${maxX} and ${minY} ≤ Y ≤ ${maxY}. The field blends into freestream outside this window.`,
      ],
    };
  }

  function describe(scene, field) {
    if (field.isWake) return describeWake(scene, field);

    const { preset, params, equation } = scene;
    const { body, elements } = field;
    const hasElements = elements.length > 0;
    const hasBase = !!equation || !!body || field.freestream !== 0;
    const solids = field.obstacles ?? [];
    if (!hasBase && !hasElements && !solids.length) {
      return {
        title: preset.name,
        summary: 'The velocity is zero throughout the field.',
        expressions: ['u(x, y, t) = 0', 'v(x, y, t) = 0'],
        details: [],
      };
    }

    const expressions = [];
    const details = ['P = (x, y) is the position in metres. V = (u, v) is the velocity in m/s.'];
    if (solids.length) {
      expressions.push('V_total(P, t) = V(P, t) + V_panels(P, t)', 'n · V_total = 0 at each boundary panel midpoint');
      details.push(`Solid boundaries: ${solids.map(item => item.label).join(', ')}. The panel strengths are solved numerically from the incident flow.`);
      if (solids.some(item => item.trailingEdge !== undefined)) details.push('The airfoil solver applies a Kutta condition at each specified trailing edge.');
      for (const solid of solids) {
        if (!solid.placement) continue;
        const pitch = format(-solid.placement.angleDeg);
        const incidence = !equation && field.freestream > 0
          ? ` Freestream angle of attack = ${format(ObstacleGeometry.angleOfAttack(solid, params.angle ?? 0))}°.`
          : '';
        details.push(`${solid.label} pitch = ${pitch}°.${incidence}`);
      }
    }
    const base = hasElements ? 'V₀' : 'V';
    if (!hasBase && !hasElements) expressions.push('V = (0, 0)');
    const circulation = preset.id === 'lifting' ? params.strength : 0;
    const spin = circulation ? ' + Γ_c/(2πq) (−r_y, r_x)' : '';
    if (hasElements) {
      expressions.push(hasBase ? 'V(P, t) = V₀(P, t) + ∑ᵢ Vᵢ(P)' : 'V(P) = ∑ᵢ Vᵢ(P)');
    }
    if (equation?.dynamic) details.push('t is the simulation time in seconds.');
    if (body) {
      expressions.push('r = (r_x, r_y) = P − C,  q = r_x² + r_y²,  k = R²/q');
      details.push(`Cylinder center C = (${format(body.x)}, ${format(body.y)}) m and radius R = ${format(body.radius)} m.`);
      if (circulation) details.push(`The cylinder circulation Γ_c is ${format(circulation)} m²/s.`);
    }

    if (equation?.mode === 'velocity') {
      const u = body ? 'w_x' : hasElements ? 'u₀' : 'u';
      const v = body ? 'w_y' : hasElements ? 'v₀' : 'v';
      expressions.push(`${u}(x, y, t) = ${rightHandSide(equation.first)}`, `${v}(x, y, t) = ${rightHandSide(equation.second)}`);
      if (body || hasElements) expressions.push(`${body ? 'W' : base} = (${u}, ${v})`);
    } else if (equation) {
      const streamfunction = equation.mode === 'stream';
      const symbol = streamfunction ? 'ψ' : 'φ';
      const components = streamfunction ? '(∂ψ/∂y, −∂ψ/∂x)' : '(∂φ/∂x, ∂φ/∂y)';
      expressions.push(`${symbol}(x, y, t) = ${rightHandSide(equation.first)}`, `${body ? 'W' : base}(x, y, t) = ${components}`);
      details.push('The simulation evaluates the spatial derivatives with centered differences at a step of 0.0001 m.');
    } else if (body) {
      expressions.push(`${base}(P) = U∞ (1 − k(r_x² − r_y²)/q, −2k r_x r_y/q)${spin}`);
      details.push(`U∞ = ${format(field.freestream)} m/s. The equations apply outside the cylinder.`);
    } else if (hasBase) {
      const angle = params.angle || 0;
      expressions.push(`${base}(P) = ${angle ? 'U∞ (cos θ∞, sin θ∞)' : '(U∞, 0)'}`);
      details.push(`U∞ = ${format(field.freestream)} m/s${angle ? ` and flow angle θ∞ = ${format(angle)}°` : ''}.`);
      if (angle) {
        const radians = angle * Math.PI / 180;
        const u = field.freestream * Math.cos(radians);
        const v = field.freestream * Math.sin(radians);
        const clean = value => Math.abs(value) < 1e-12 ? 0 : value;
        details.push(`${base} = (${format(clean(u))}, ${format(clean(v))}) m/s.`);
      }
    }

    const hasVortex = elements.some(item => item.kind === 'vortex');
    if (body && (equation || hasVortex)) expressions.push('P′ = C + k r');
    if (body && equation) {
      expressions.push(`${base}(P, t) = W(P, t) + k [W(P′, t) − 2r(r · W(P′, t))/q]${spin}`);
      details.push('The image correction makes the flow tangent to the cylinder. Where W(P′, t) is undefined, the correction is −k r(r · W(P, t))/q.');
      if (preset.id === 'wake') details.push('The authored equation supplies the flow around the cylinder from the wake preset.');
    }

    if (hasElements) {
      expressions.push('Δxᵢ = x − xᵢ,  Δyᵢ = y − yᵢ', 'dᵢ = Δxᵢ² + Δyᵢ² + aᵢ²');
      if (elements.some(item => item.kind === 'source')) {
        expressions.push('Source or sink   Vᵢ(P) = Qᵢ/(2π dᵢ) (Δxᵢ, Δyᵢ)');
      }
      if (hasVortex) {
        expressions.push(`Vortex   ${body ? 'Kᵢ' : 'Vᵢ'}(P) = Γᵢ/(2π dᵢ) (−Δyᵢ, Δxᵢ)`);
        if (body) {
          expressions.push('Vᵢ(P) = Kᵢ(P) + k [Kᵢ(P′) − 2r(r · Kᵢ(P′))/q]');
          details.push('The cylinder correction cancels the vortex contribution normal to the wall.');
        }
      }

      for (let i = 0; i < elements.length; i++) {
        const item = elements[i];
        const source = item.kind === 'source';
        const name = source ? (item.sign ?? Math.sign(item.strength)) < 0 ? 'Sink' : 'Source' : 'Vortex';
        details.push(`${name} ${i + 1} at (${format(item.x)}, ${format(item.y)}) m. ${source ? 'Q' : 'Γ'} = ${format(item.strength)} m²/s and a = ${format(item.core)} m.`);
      }
    }

    return {
      title: preset.id === 'empty' ? 'User-built field' : preset.name,
      summary: hasElements ? 'The velocities from the placed elements add at each point.' : 'The equations give the velocity components at each point.',
      expressions,
      details,
    };
  }

  globalThis.FieldEquations = { describe };
})();
