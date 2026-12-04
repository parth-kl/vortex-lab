/* Build consistently oriented outlines for the panel solver. Coordinates are y-up. */
(() => {
  const maxVertices = 32;
  const number = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
  const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
  const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

  function bounds(points) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const { x, y } of points) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Every point needs finite x and y coordinates.');
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
    const width = maxX - minX;
    const height = maxY - minY;
    const size = Math.max(width, height);
    if (!Number.isFinite(size) || size <= 0) throw new Error('The outline needs distinct points and finite dimensions.');
    return { minX, minY, maxX, maxY, width, height, size };
  }

  function onSegment(a, b, p, eps) {
    return Math.abs(cross(a, b, p)) <= eps * distance(a, b)
      && p.x >= Math.min(a.x, b.x) - eps && p.x <= Math.max(a.x, b.x) + eps
      && p.y >= Math.min(a.y, b.y) - eps && p.y <= Math.max(a.y, b.y) + eps;
  }

  function edgesTouch(a, b, c, d, eps) {
    if (Math.max(a.x, b.x) + eps < Math.min(c.x, d.x) || Math.max(c.x, d.x) + eps < Math.min(a.x, b.x)
      || Math.max(a.y, b.y) + eps < Math.min(c.y, d.y) || Math.max(c.y, d.y) + eps < Math.min(a.y, b.y)) return false;
    const ac = cross(a, b, c);
    const ad = cross(a, b, d);
    const ca = cross(c, d, a);
    const cb = cross(c, d, b);
    return (ac * ad < 0 && ca * cb < 0)
      || onSegment(a, b, c, eps) || onSegment(a, b, d, eps)
      || onSegment(c, d, a, eps) || onSegment(c, d, b, eps);
  }

  function orientedOutline(input) {
    if (input.length < 3) throw new Error('Place at least three points to close an outline.');
    const { size } = bounds(input);
    const eps = Math.max(1e-6, size * 1e-5);
    const points = [];
    for (const p of input) {
      if (!points.length || distance(points.at(-1), p) > eps) points.push({ x: p.x, y: p.y });
    }
    if (distance(points[0], points.at(-1)) <= eps) points.pop();
    if (points.length < 3) throw new Error('An outline needs at least three distinct points.');

    let area = 0;
    const n = points.length;
    for (let i = 0; i < n; i++) {
      const a = points[i];
      const b = points[(i + 1) % n];
      area += cross(points[0], a, b);
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        if (edgesTouch(a, b, points[j], points[(j + 1) % n], eps)) {
          throw new Error('The outline crosses or touches itself. Use one simple perimeter.');
        }
      }
    }
    if (Math.abs(area) <= eps * size) throw new Error('The outline needs a nonzero area.');
    return area > 0 ? points : [points[0], ...points.slice(1).reverse()];
  }

  function polygon(input) {
    const points = orientedOutline(input);
    if (points.length > maxVertices) throw new Error(`Draw at most ${maxVertices} vertices.`);
    return { kind: 'polygon', label: 'Outline', points };
  }

  function wall(start, end, thickness) {
    const length = distance(start, end);
    if (!Number.isFinite(length) || length < 1e-5 || !Number.isFinite(thickness) || thickness < 1e-5) {
      throw new Error('A wall needs two distinct endpoints and a positive thickness.');
    }
    const nx = -(end.y - start.y) / length * thickness / 2;
    const ny = (end.x - start.x) / length * thickness / 2;
    return { kind: 'wall', label: 'Wall', points: orientedOutline([
      { x: start.x - nx, y: start.y - ny }, { x: end.x - nx, y: end.y - ny },
      { x: end.x + nx, y: end.y + ny }, { x: start.x + nx, y: start.y + ny },
    ]) };
  }

  function naca(input) {
    const code = String(input).trim().replace(/^NACA\s*/i, '');
    if (!/^\d{4}$/.test(code)) throw new Error('Enter a four-digit NACA code, such as 0012 or 2412.');
    const m = Number(code[0]) / 100;
    const p = Number(code[1]) / 10;
    const thickness = Number(code.slice(2)) / 100;
    if ((m > 0 && p === 0) || thickness === 0) throw new Error('Use a nonzero thickness and a nonzero camber position for a cambered section.');

    function surface(i, sign) {
      const x = (1 + Math.cos(i * Math.PI / (maxVertices / 2))) / 2;
      const f = x ** 2;
      // NACA TM X-3284 thickness series with the last coefficient adjusted to close the trailing edge.
      const yt = 5 * thickness * (.2969 * Math.sqrt(x) - .1260 * x - .3516 * f + .2843 * f * x - .1036 * f * f);
      const q = x < p ? p : 1 - p;
      const dy = m === 0 ? 0 : 2 * m * (p - x) / (q * q);
      const yc = m === 0 ? 0 : m * (x < p ? 2 * p * x - f : 1 - 2 * p + 2 * p * x - f) / (q * q);
      const theta = Math.atan(dy);
      return { x: x - .5 - sign * yt * Math.sin(theta), y: yc + sign * yt * Math.cos(theta) };
    }

    const points = [{ x: .5, y: 0 }];
    for (let i = 1; i < maxVertices / 2; i++) points.push(surface(i, 1));
    points.push({ x: -.5, y: 0 });
    for (let i = maxVertices / 2 - 1; i >= 1; i--) points.push(surface(i, -1));
    return { kind: 'airfoil', label: `NACA ${code}`, points: orientedOutline(points), trailingEdge: 0 };
  }

  function simplify(points) {
    if (points.length <= maxVertices) return points;
    const simplified = [...points];
    const limits = bounds(points);
    while (simplified.length > maxVertices) {
      let smallest = Infinity;
      let remove = -1;
      for (let i = 0; i < simplified.length; i++) {
        const p = simplified[i];
        if (p.x === limits.minX && !simplified.some((a, j) => j !== i && a.x === limits.minX)) continue;
        if (p.x === limits.maxX && !simplified.some((a, j) => j !== i && a.x === limits.maxX)) continue;
        const before = simplified[(i + simplified.length - 1) % simplified.length];
        const after = simplified[(i + 1) % simplified.length];
        const score = Math.abs(cross(before, p, after));
        if (score < smallest) {
          smallest = score;
          remove = i;
        }
      }
      simplified.splice(remove, 1);
    }
    return orientedOutline(simplified);
  }

  function parseCoordinates(text) {
    const lines = text.split(/\r?\n/);
    const points = [];
    let label = 'Imported outline';
    let hasHeader = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].replace(/[#;!].*$/, '').trim();
      if (!line) continue;
      const pair = line.split(/[\s,]+/);
      if (pair.length === 2 && pair.every(value => number.test(value))) {
        points.push({ x: Number(pair[0]), y: Number(pair[1]) });
        if (points.length > 512) throw new Error('Paste an outline with 512 coordinate pairs or fewer.');
      } else if (!hasHeader && points.length === 0 && /^[a-z]/i.test(line)) {
        hasHeader = true;
        if (!/^x[\s,]+y$/i.test(line)) label = line.slice(0, 64);
      } else {
        throw new Error(`Line ${i + 1} should contain two coordinates, x and y.`);
      }
    }
    if (points.length < 3) throw new Error('Paste at least three x, y coordinate pairs in perimeter order.');
    const { minX, minY, width, height } = bounds(points);
    if (!(width > 0)) throw new Error('The outline needs a positive width in x.');
    const midX = minX + width / 2;
    const midY = minY + height / 2;
    const relative = points.map(p => ({ x: (p.x - midX) / width, y: (p.y - midY) / width }));
    return { kind: 'outline', label, points: simplify(orientedOutline(relative)) };
  }

  function freehand(input) {
    if (input.length < 3) throw new Error('Draw a loop with enough room to enclose an area.');
    const points = simplify(orientedOutline(input));
    return { kind: 'polygon', label: 'Freehand outline', points };
  }

  function positionProfile(profile, x, y, chord, angleDeg) {
    if (![x, y, chord, angleDeg].every(Number.isFinite) || chord <= 0) throw new Error('Choose a positive chord and a finite rotation.');
    const radians = angleDeg * Math.PI / 180;
    const c = Math.cos(radians) * chord;
    const s = Math.sin(radians) * chord;
    const points = profile.points.map(p => ({ x: x + p.x * c - p.y * s, y: y + p.x * s + p.y * c }));
    const positioned = { ...profile, points: orientedOutline(points) };
    if (profile.kind === 'airfoil') positioned.placement = { profile, x, y, chord, angleDeg };
    return positioned;
  }

  function rotateAirfoil(obstacle, pitch) {
    const { profile, x, y, chord } = obstacle.placement;
    // The leading edge points left, so nose-up pitch is clockwise.
    return { ...obstacle, ...positionProfile(profile, x, y, chord, -pitch) };
  }

  function angleOfAttack(obstacle, flowAngle) {
    const angle = flowAngle - obstacle.placement.angleDeg;
    return ((angle + 180) % 360 + 360) % 360 - 180;
  }

  function contains(obstacle, x, y) {
    const p = { x, y };
    let inside = false;
    const { points } = obstacle;
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      if (onSegment(a, b, p, 1e-6)) return true;
      if ((a.y > y) !== (b.y > y) && x < a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y)) inside = !inside;
    }
    return inside;
  }

  function assertClear(obstacle, others) {
    const a = obstacle.points;
    for (const other of others) {
      const b = other.points;
      if (contains(other, a[0].x, a[0].y) || contains(obstacle, b[0].x, b[0].y)
        || a.some((p, i) => b.some((q, j) => edgesTouch(p, a[(i + 1) % a.length], q, b[(j + 1) % b.length], 1e-5)))) {
        throw new Error('Leave a gap between solid objects. Their outlines cannot touch or overlap.');
      }
    }
  }

  globalThis.ObstacleGeometry = {
    maxVertices, polygon, wall, naca, parseCoordinates, freehand, positionProfile,
    rotateAirfoil, angleOfAttack, contains, assertClear,
  };
})();
