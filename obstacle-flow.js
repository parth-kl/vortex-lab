/* Two-dimensional Hess–Smith panels for inviscid flow around solid outlines.
 * Reference: Hess and Smith (1967), sections 3.1–3.5,
 * https://doi.org/10.1016/0376-0421(67)90003-6
 */
(() => {
  const inverseTau = 1 / (2 * Math.PI);
  const maxPanels = 100;
  const minEdge = 1e-6;
  const cache = new WeakMap();

  function segment(x, y, endX, endY) {
    const dx = endX - x;
    const dy = endY - y;
    return {
      x, y, endX, endY, dx, dy, length2: dx * dx + dy * dy,
      minX: Math.min(x, endX), maxX: Math.max(x, endX),
      minY: Math.min(y, endY), maxY: Math.max(y, endY),
    };
  }

  function boxesTouch(a, b, margin) {
    return a.minX <= b.maxX + margin && a.maxX >= b.minX - margin
      && a.minY <= b.maxY + margin && a.maxY >= b.minY - margin;
  }

  function distanceSquared(edge, x, y) {
    const t = edge.length2 ? Math.max(0, Math.min(1, ((x - edge.x) * edge.dx + (y - edge.y) * edge.dy) / edge.length2)) : 0;
    return (x - edge.x - t * edge.dx) ** 2 + (y - edge.y - t * edge.dy) ** 2;
  }

  function edgesTouch(a, b, margin) {
    if (!boxesTouch(a, b, margin)) return false;
    const fromA = a.dx * (b.y - a.y) - a.dy * (b.x - a.x);
    const toA = a.dx * (b.endY - a.y) - a.dy * (b.endX - a.x);
    const fromB = b.dx * (a.y - b.y) - b.dy * (a.x - b.x);
    const toB = b.dx * (a.endY - b.y) - b.dy * (a.endX - b.x);
    if (Math.min(fromA, toA) <= 0 && Math.max(fromA, toA) >= 0
      && Math.min(fromB, toB) <= 0 && Math.max(fromB, toB) >= 0) return true;
    if (!margin) return false;
    const margin2 = margin * margin;
    return distanceSquared(a, b.x, b.y) <= margin2 || distanceSquared(a, b.endX, b.endY) <= margin2
      || distanceSquared(b, a.x, a.y) <= margin2 || distanceSquared(b, a.endX, a.endY) <= margin2;
  }

  function outlineContains(outline, x, y, margin) {
    if (x < outline.minX - margin || x > outline.maxX + margin
      || y < outline.minY - margin || y > outline.maxY + margin) return false;
    const margin2 = margin * margin;
    let inside = false;
    for (const edge of outline.edges) {
      if (x >= edge.minX - margin && x <= edge.maxX + margin && y >= edge.minY - margin && y <= edge.maxY + margin
        && distanceSquared(edge, x, y) <= margin2) return true;
      if ((edge.y > y) !== (edge.endY > y) && x < edge.x + (y - edge.y) * edge.dx / edge.dy) inside = !inside;
    }
    return inside;
  }

  function getOutline(obstacle) {
    const { points, trailingEdge } = obstacle;
    if (points.length < 3 || points.length > maxPanels || points.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y))) {
      throw new Error('The outline needs at least three finite, distinct points.');
    }
    const outline = { edges: [], minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, perimeter: 0, trailingEdge };
    let twiceArea = 0;
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      const edge = segment(a.x, a.y, b.x, b.y);
      edge.length = Math.sqrt(edge.length2);
      if (edge.length < minEdge) throw new Error('The outline has points that are too close together.');
      outline.edges.push(edge);
      outline.perimeter += edge.length;
      outline.minX = Math.min(outline.minX, a.x);
      outline.maxX = Math.max(outline.maxX, a.x);
      outline.minY = Math.min(outline.minY, a.y);
      outline.maxY = Math.max(outline.maxY, a.y);
      twiceArea += a.x * b.y - a.y * b.x;
    }
    if (twiceArea < 1e-10) throw new Error('The outline must enclose an area and run counterclockwise.');
    for (let i = 0; i < outline.edges.length; i++) {
      for (let j = i + 2; j < outline.edges.length; j++) {
        if (i === 0 && j === outline.edges.length - 1) continue;
        if (edgesTouch(outline.edges[i], outline.edges[j], 0)) throw new Error('The outline crosses itself.');
      }
    }
    if (trailingEdge != null && (!Number.isInteger(trailingEdge) || trailingEdge < 0 || trailingEdge >= points.length)) {
      throw new Error('The airfoil trailing edge is outside the outline.');
    }
    return outline;
  }

  function outlineCollision(a, b) {
    const clearance = 1e-6;
    if (!boxesTouch(a, b, clearance)) return false;
    if (outlineContains(a, b.edges[0].x, b.edges[0].y, clearance)
      || outlineContains(b, a.edges[0].x, a.edges[0].y, clearance)) return true;
    return a.edges.some(edge => b.edges.some(other => edgesTouch(edge, other, clearance)));
  }

  function makePanels(outlines) {
    const panels = [];
    const trailingEdges = [];
    for (const outline of outlines) {
      const first = panels.length;
      const vortexIndex = outline.trailingEdge == null ? -1 : trailingEdges.length;
      let outgoing = -1;
      for (let i = 0; i < outline.edges.length; i++) {
        if (i === outline.trailingEdge) outgoing = panels.length;
        const edge = outline.edges[i];
        const count = outline.edges.length <= 8 ? Math.ceil(16 * edge.length / outline.perimeter) : 1;
        const tx = edge.dx / edge.length;
        const ty = edge.dy / edge.length;
        const length = edge.length / count;
        for (let j = 0; j < count; j++) {
          if (panels.length === maxPanels) throw new Error('This field exceeds 100 boundary panels. Simplify an outline or remove a solid.');
          const x = edge.x + j * length * tx;
          const y = edge.y + j * length * ty;
          panels.push({
            x, y, centerX: x + .5 * length * tx, centerY: y + .5 * length * ty,
            tx, ty, nx: ty, ny: -tx, length, minDistance2: (length * 1e-7) ** 2, vortexIndex,
          });
        }
      }
      if (outgoing >= 0) {
        const incoming = outgoing === first ? panels.length - 1 : outgoing - 1;
        trailingEdges.push({ incoming, outgoing });
      }
    }
    return { panels, trailingEdges };
  }

  // Velocities of a unit source sheet in the panel's tangent/outside-normal basis.
  function influence(panel, x, y, result) {
    const dx = x - panel.x;
    const dy = y - panel.y;
    const s = dx * panel.tx + dy * panel.ty;
    const normal = dx * panel.nx + dy * panel.ny;
    const tail = s - panel.length;
    const normal2 = normal * normal;
    const a = Math.max(panel.minDistance2, s * s + normal2);
    const b = Math.max(panel.minDistance2, tail * tail + normal2);
    result[0] = .5 * inverseTau * Math.log(a / b);
    result[1] = inverseTau * Math.atan2(normal * panel.length, s * tail + normal2);
  }

  function buildSystem(panels, trailingEdges) {
    const size = panels.length + trailingEdges.length;
    const coefficients = new Float64Array(size * size);
    const sample = new Float64Array(2);

    function addRow(row, index, dx, dy) {
      const target = panels[index];
      for (let j = 0; j < panels.length; j++) {
        const panel = panels[j];
        if (j === index) {
          sample[0] = 0;
          sample[1] = .5;
        } else influence(panel, target.centerX, target.centerY, sample);
        const along = panel.tx * dx + panel.ty * dy;
        const normal = panel.nx * dx + panel.ny * dy;
        coefficients[row * size + j] += sample[0] * along + sample[1] * normal;
        if (panel.vortexIndex >= 0) {
          // A positive vortex is the source velocity rotated counterclockwise.
          coefficients[row * size + panels.length + panel.vortexIndex] += sample[1] * along - sample[0] * normal;
        }
      }
    }

    for (let i = 0; i < panels.length; i++) addRow(i, i, panels[i].nx, panels[i].ny);
    for (let i = 0; i < trailingEdges.length; i++) {
      const { incoming, outgoing } = trailingEdges[i];
      addRow(panels.length + i, incoming, panels[incoming].tx, panels[incoming].ty);
      addRow(panels.length + i, outgoing, panels[outgoing].tx, panels[outgoing].ty);
    }
    return factorize(coefficients, size);
  }

  // Pivoted LU: geometry is factored once even if the incident field is time dependent.
  function factorize(matrix, size) {
    const swaps = new Uint16Array(size);
    for (let col = 0; col < size; col++) {
      let pivot = col;
      for (let row = col + 1; row < size; row++) {
        if (Math.abs(matrix[row * size + col]) > Math.abs(matrix[pivot * size + col])) pivot = row;
      }
      if (Math.abs(matrix[pivot * size + col]) < 1e-11) throw new Error('The solid boundaries are too close or degenerate for the flow solver.');
      swaps[col] = pivot;
      if (pivot !== col) {
        for (let j = 0; j < size; j++) {
          const swap = matrix[col * size + j];
          matrix[col * size + j] = matrix[pivot * size + j];
          matrix[pivot * size + j] = swap;
        }
      }
      for (let row = col + 1; row < size; row++) {
        const factor = matrix[row * size + col] / matrix[col * size + col];
        matrix[row * size + col] = factor;
        for (let j = col + 1; j < size; j++) matrix[row * size + j] -= factor * matrix[col * size + j];
      }
    }

    return rhs => {
      for (let i = 0; i < size; i++) {
        const swap = rhs[i];
        rhs[i] = rhs[swaps[i]];
        rhs[swaps[i]] = swap;
      }
      for (let i = 0; i < size; i++) {
        for (let j = 0; j < i; j++) rhs[i] -= matrix[i * size + j] * rhs[j];
      }
      for (let i = size - 1; i >= 0; i--) {
        for (let j = i + 1; j < size; j++) rhs[i] -= matrix[i * size + j] * rhs[j];
        rhs[i] /= matrix[i * size + i];
      }
    };
  }

  function velocityCorrection(panels, trailingEdges, solveSystem, baseVelocity) {
    const strengths = new Float64Array(panels.length + trailingEdges.length);
    const tangentVelocities = new Float64Array(panels.length);
    const sample = new Float64Array(2);
    for (let i = 0; i < panels.length; i++) {
      const panel = panels[i];
      sample.fill(0);
      baseVelocity(panel.centerX, panel.centerY, sample);
      const u = sample[0];
      const v = sample[1];
      // Equations can have undefined regions. Do not propagate a single NaN through the solve.
      if (!Number.isFinite(u) || !Number.isFinite(v)) continue;
      strengths[i] = -(u * panel.nx + v * panel.ny);
      tangentVelocities[i] = u * panel.tx + v * panel.ty;
    }
    for (let i = 0; i < trailingEdges.length; i++) {
      const { incoming, outgoing } = trailingEdges[i];
      strengths[panels.length + i] = -tangentVelocities[incoming] - tangentVelocities[outgoing];
    }
    if (strengths.every(value => value === 0)) return (x, y, out) => out;
    solveSystem(strengths);
    if (strengths.some(value => !Number.isFinite(value))) return (x, y, out) => out;

    const active = [];
    for (let i = 0; i < panels.length; i++) {
      const panel = panels[i];
      const source = strengths[i];
      const vortex = panel.vortexIndex < 0 ? 0 : strengths[panels.length + panel.vortexIndex];
      if (source !== 0 || vortex !== 0) active.push({ panel, source, vortex });
    }
    return (x, y, out) => {
      let u = 0;
      let v = 0;
      for (const { panel, source, vortex } of active) {
        influence(panel, x, y, sample);
        const tangent = source * sample[0] + vortex * sample[1];
        const normal = source * sample[1] - vortex * sample[0];
        u += tangent * panel.tx + normal * panel.nx;
        v += tangent * panel.ty + normal * panel.ny;
      }
      out[0] += u;
      out[1] += v;
      return out;
    };
  }

  function prepare(obstacles) {
    const cached = cache.get(obstacles);
    if (cached) return cached;
    const outlines = obstacles.map(getOutline);
    for (let i = 0; i < outlines.length; i++) {
      for (let j = 0; j < i; j++) {
        if (outlineCollision(outlines[i], outlines[j])) throw new Error('Solid outlines must have a gap between them.');
      }
    }
    const { panels, trailingEdges } = makePanels(outlines);
    const solveSystem = buildSystem(panels, trailingEdges);

    function inside(x, y, margin = 0) {
      return outlines.some(outline => outlineContains(outline, x, y, Math.max(1e-9, margin)));
    }

    function crosses(x, y, endX, endY, margin = 0) {
      const path = segment(x, y, endX, endY);
      for (const outline of outlines) {
        if (!boxesTouch(path, outline, margin)) continue;
        for (const edge of outline.edges) {
          if (edgesTouch(path, edge, margin)) return true;
        }
      }
      return false;
    }

    const prepared = { inside, crosses, solve: baseVelocity => velocityCorrection(panels, trailingEdges, solveSystem, baseVelocity) };
    cache.set(obstacles, prepared);
    return prepared;
  }

  globalThis.ObstacleFlow = { prepare };
})();
