/* Canvas layers for the plot and preset thumbnails. */
(() => {
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const sample = [0, 0];
  const mid = [0, 0];
  const plane = () => document.createElement('canvas');

  function measure(width, height, thumbnail = false) {
    const compact = width < 650;
    const left = thumbnail ? 0 : compact ? 22 : 34;
    const right = width - (thumbnail ? 0 : compact ? 8 : 14);
    const top = thumbnail ? 0 : 10;
    const bottom = height - (thumbnail ? 0 : 23);
    const span = thumbnail ? 8 : width < 300 ? 8.5 : compact ? 11.8 : 16.7;
    const scale = Math.min((right - left) / span, (bottom - top) / (thumbnail ? 6 : 6.5));
    const cx = (right + left) / 2;
    const cy = (top + bottom) / 2;
    return {
      left, right, top, bottom, width, height, cx, cy, scale,
      xMax: (right - left) / (2 * scale), yMax: (bottom - top) / (2 * scale),
      x: x => cx + x * scale, y: y => cy - y * scale,
      toWorld: (x, y) => ({ x: (x - cx) / scale, y: (cy - y) / scale }),
    };
  }

  function grid(ctx, view) {
    const { width, height, left, right, top, bottom, xMax, yMax } = view;
    const paint = VortexTheme.palette.paint;
    ctx.fillStyle = paint.background;
    ctx.fillRect(0, 0, width, height);
    const wash = ctx.createLinearGradient(left, bottom, right, top);
    wash.addColorStop(0, paint.wash[0]);
    wash.addColorStop(.51, paint.wash[1]);
    wash.addColorStop(1, paint.wash[2]);
    ctx.fillStyle = wash;
    ctx.fillRect(left, top, right - left, bottom - top);
    ctx.font = '11px Consolas, monospace';
    ctx.textBaseline = 'middle';

    const tick = view.scale < 45 ? 2 : 1;
    for (let x = -Math.floor(xMax); x <= xMax; x += 1) {
      const pixel = Math.round(view.x(x)) + .5;
      line(ctx, pixel, top, pixel, bottom, x === 0 ? paint.gridAxis : paint.grid);
      if (x % tick === 0 && pixel < right - 35) {
        ctx.fillStyle = paint.axisLabels;
        ctx.textAlign = 'center';
        ctx.fillText(x, pixel, bottom + 13);
      }
    }
    for (let y = -Math.floor(yMax); y <= yMax; y += 1) {
      const pixel = Math.round(view.y(y)) + .5;
      line(ctx, left, pixel, right, pixel, y === 0 ? paint.gridAxis : paint.grid);
      if (y % tick === 0) {
        ctx.fillStyle = paint.axisLabels;
        ctx.textAlign = 'right';
        ctx.fillText(y, left - 7, pixel);
      }
    }
    ctx.fillStyle = paint.axisUnits;
    ctx.textAlign = 'right';
    ctx.fillText('x · m', right, bottom + 13);
    ctx.textAlign = 'left';
    ctx.fillText('y · m', left + 8, top + 10);
  }

  function line(ctx, x1, y1, x2, y2, color) {
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  function clip(ctx, view) {
    ctx.beginPath();
    ctx.rect(view.left, view.top, view.right - view.left, view.bottom - view.top);
    ctx.clip();
  }

  function fadeAroundVortices(ctx, view, field) {
    const paint = VortexTheme.palette.paint;
    for (const item of field.elements) {
      if (item.kind !== 'vortex' || item.strength === 0) continue;
      const x = view.x(item.x);
      const y = view.y(item.y);
      const radius = view.scale * 2.3;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
      const strength = Math.min(1, Math.abs(item.strength) / 16);
      const color = item.strength > 0 ? paint.positiveGlow : paint.negativeGlow;
      glow.addColorStop(0, `rgba(${color}, ${.25 * strength})`);
      glow.addColorStop(.39, `rgba(${color}, ${.16 * strength})`);
      glow.addColorStop(1, `rgba(${color}, 0)`);
      ctx.fillStyle = glow;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
  }

  // Draw the color grid as one image so adjacent cells cannot leave hairline seams.
  const scalarCanvas = plane();
  const scalarContext = scalarCanvas.getContext('2d');

  function scalarMap(ctx, view, field, limit) {
    const step = view.width > 800 ? 8 : 6;
    const cols = Math.ceil((view.right - view.left) / step);
    const rows = Math.ceil((view.bottom - view.top) / step);
    if (cols <= 0 || rows <= 0) return;
    if (scalarCanvas.width !== cols) scalarCanvas.width = cols;
    if (scalarCanvas.height !== rows) scalarCanvas.height = rows;
    const image = scalarContext.createImageData(cols, rows);
    const pixels = new Uint32Array(image.data.buffer);
    const hidden = [];
    const paint = VortexTheme.palette.paint;
    const colors = field.pressure ? paint.pressureMap : paint.speedMap;
    for (let row = 0, i = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++, i++) {
        const p = view.toWorld(view.left + (col + .5) * step, view.top + (row + .5) * step);
        if (field.inside(p.x, p.y)) {
          hidden.push(i);
          continue;
        }
        field.velocity(p.x, p.y, sample);
        const speed = Math.hypot(sample[0], sample[1]);
        if (!Number.isFinite(speed)) continue;
        const t = field.pressure ? (2 - (speed / field.freestream) ** 2 + 3) / 5 : speed / limit;
        const index = clamp(t, 0, 1) * (colors.length - 1);
        const a = colors[Math.floor(index)];
        const b = colors[Math.ceil(index)];
        const blend = index % 1;
        for (let c = 0; c < 3; c++) image.data[i * 4 + c] = a[c] + blend * (b[c] - a[c]);
        image.data[i * 4 + 3] = 255;
      }
    }

    // Pad the solid side with adjacent fluid colors for bilinear interpolation.
    // Only the final vector outline masks the map. Never sample velocity inside a solid.
    const source = hidden.length ? pixels.slice() : null;
    for (const i of hidden) {
      const left = i % cols > 0;
      const right = i % cols < cols - 1;
      pixels[i] = (left && source[i - 1]) || (right && source[i + 1]) ||
        source[i - cols] || source[i + cols] ||
        (left && (source[i - cols - 1] || source[i + cols - 1])) ||
        (right && (source[i - cols + 1] || source[i + cols + 1])) || 0;
    }
    scalarContext.putImageData(image, 0, 0);
    ctx.globalAlpha = .65;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(scalarCanvas, view.left, view.top, cols * step, rows * step);
    ctx.globalAlpha = 1;
  }

  function sampleGrid(view, field) {
    const cell = .13;
    const left = -view.xMax - cell;
    const bottom = -view.yMax - cell;
    const cols = Math.ceil(view.xMax * 2 / cell) + 3;
    const rows = Math.ceil(view.yMax * 2 / cell) + 3;
    const vectors = new Float32Array(cols * rows * 2);
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        field.velocity(left + col * cell, bottom + row * cell, sample);
        const i = (row * cols + col) * 2;
        vectors[i] = sample[0];
        vectors[i + 1] = sample[1];
      }
    }

    // Use the original velocity near solids so interpolation cannot blend across a boundary.
    const margin = cell * Math.SQRT2;
    return (x, y, output) => {
      const gx = (x - left) / cell;
      const gy = (y - bottom) / cell;
      if (gx < 0 || gy < 0 || gx >= cols - 1 || gy >= rows - 1 || field.inside(x, y, margin)) {
        return field.velocity(x, y, output);
      }
      const col = Math.floor(gx);
      const row = Math.floor(gy);
      const fx = gx - col;
      const fy = gy - row;
      const i = (row * cols + col) * 2;
      const j = i + cols * 2;
      const u0 = vectors[i] * (1 - fx) + vectors[i + 2] * fx;
      const v0 = vectors[i + 1] * (1 - fx) + vectors[i + 3] * fx;
      const u1 = vectors[j] * (1 - fx) + vectors[j + 2] * fx;
      const v1 = vectors[j + 1] * (1 - fx) + vectors[j + 3] * fx;
      output[0] = u0 * (1 - fy) + u1 * fy;
      output[1] = v0 * (1 - fy) + v1 * fy;
      if (!Number.isFinite(output[0]) || !Number.isFinite(output[1])) field.velocity(x, y, output);
      return output;
    };
  }

  function trace(view, field, x, y, direction, segment, maxLength) {
    const points = [];
    if (field.inside(x, y, .01)) return { points, closed: false };
    points.push(x, y);
    const startX = x;
    const startY = y;
    const step = direction * segment;
    const maxSteps = Math.min(1680, Math.ceil(maxLength / segment));
    const closure = Math.min(segment * .5, .55 / view.scale) ** 2;
    let tangentX, tangentY;
    let seedPlane = 0;
    for (let i = 0; i < maxSteps; i++) {
      field.velocity(x, y, sample);
      const speed = Math.sqrt(sample[0] * sample[0] + sample[1] * sample[1]);
      if (!(speed >= .022) || !Number.isFinite(speed)) break;
      const firstX = sample[0] / speed;
      const firstY = sample[1] / speed;
      if (i === 0) {
        tangentX = firstX * direction;
        tangentY = firstY * direction;
      }
      field.velocity(x + firstX * step / 2, y + firstY * step / 2, mid);
      const midSpeed = Math.sqrt(mid[0] * mid[0] + mid[1] * mid[1]);
      if (!(midSpeed >= .016) || !Number.isFinite(midSpeed)) break;
      const middleX = mid[0] / midSpeed;
      const middleY = mid[1] / midSpeed;
      const bend = firstX * middleX + firstY * middleY;
      // Stop at an unresolved stagnation point instead of stepping back over it.
      if (bend <= 0) break;
      let advanceX = middleX;
      let advanceY = middleY;
      // A third-order step limits the radial drift of midpoint tracing on bends.
      if (bend < .99999) {
        field.velocity(x + step * (2 * middleX - firstX), y + step * (2 * middleY - firstY), sample);
        const endSpeed = Math.sqrt(sample[0] * sample[0] + sample[1] * sample[1]);
        if (!(endSpeed >= .016) || !Number.isFinite(endSpeed)) break;
        const endX = sample[0] / endSpeed;
        const endY = sample[1] / endSpeed;
        if (middleX * endX + middleY * endY <= 0) break;
        advanceX = (firstX + 4 * middleX + endX) / 6;
        advanceY = (firstY + 4 * middleY + endY) / 6;
      }
      const nextX = x + advanceX * step;
      const nextY = y + advanceY * step;
      if (field.inside(nextX, nextY, .012) || field.crosses?.(x, y, nextX, nextY)) break;
      const nextPlane = (nextX - startX) * tangentX + (nextY - startY) * tangentY;
      // A loop returns across the seed's normal in its original direction.
      if (i >= 6 && seedPlane < 0 && nextPlane >= 0 && direction * (middleX * tangentX + middleY * tangentY) > .9) {
        const portion = -seedPlane / (nextPlane - seedPlane);
        const gapX = x + (nextX - x) * portion - startX;
        const gapY = y + (nextY - y) * portion - startY;
        if (gapX * gapX + gapY * gapY < closure && !field.crosses?.(x, y, startX, startY)) return { points, closed: true };
      }
      x = nextX;
      y = nextY;
      seedPlane = nextPlane;
      points.push(x, y);
      if (Math.abs(x) > view.xMax + .04 || Math.abs(y) > view.yMax + .04) break;
    }
    return { points, closed: false };
  }

  function drawTrace(ctx, view, field, x, y, direction, segment, maxLength, mark, bothWays = false) {
    const forward = trace(view, field, x, y, direction, segment, maxLength);
    const reverse = bothWays && !forward.closed ? trace(view, field, x, y, -direction, segment, maxLength) : null;
    const path = reverse?.closed ? reverse : forward;
    const back = path.closed ? null : reverse?.points;
    if (path.points.length < 4 && (back?.length ?? 0) < 4) return;
    let moved = false;
    function plot(points, index) {
      const x = points[index];
      const y = points[index + 1];
      if (moved) ctx.lineTo(view.x(x), view.y(y));
      else ctx.moveTo(view.x(x), view.y(y));
      moved = true;
      if (mark && index % 6 === 0) mark(x, y);
    }
    if (back) {
      for (let i = back.length - 2; i >= 2; i -= 2) plot(back, i);
    }
    for (let i = 0; i < path.points.length; i += 2) plot(path.points, i);
    if (path.closed) ctx.closePath();
  }

  function vortexRings(ctx, view, vortex, thumbnail, widthScale) {
    const paint = VortexTheme.palette.paint;
    const x = view.x(vortex.x);
    const y = view.y(vortex.y);
    const spacing = thumbnail ? 5 : 15;
    const nearest = Math.hypot(Math.max(view.left - x, x - view.right, 0), Math.max(view.top - y, y - view.bottom, 0));
    const farthest = Math.hypot(Math.max(Math.abs(x - view.left), Math.abs(x - view.right)), Math.max(Math.abs(y - view.top), Math.abs(y - view.bottom)));
    ctx.strokeStyle = vortex.strength > 0 ? paint.positiveLines : paint.negativeLines;
    ctx.lineWidth = thumbnail ? .65 : (paint.streamlineWidth + .03) * widthScale;
    ctx.globalAlpha = thumbnail ? .59 : paint.streamlineOpacity + .02;
    ctx.beginPath();
    for (let r = Math.max(spacing, Math.ceil(nearest / spacing) * spacing); r <= farthest; r += spacing) {
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.closePath();
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function streamlines(ctx, view, field, thumbnail = false, widthScale = 1) {
    const { xMax, yMax, left, right, top, bottom } = view;
    const paint = VortexTheme.palette.paint;
    const seedInterior = field.isCustom || Boolean(field.obstacles?.length);
    if (!seedInterior && !field.body && field.freestream === 0) {
      const active = field.elements.filter(item => item.strength !== 0);
      if (active.length === 0) return;
      if (active.length === 1 && active[0].kind === 'vortex') {
        vortexRings(ctx, view, active[0], thumbnail, widthScale);
        return;
      }
    }

    const tint = ctx.createLinearGradient(left, bottom, right, top);
    tint.addColorStop(0, paint.streamlines[0]);
    tint.addColorStop(.39, paint.streamlines[1]);
    tint.addColorStop(1, paint.streamlines[2]);
    ctx.strokeStyle = tint;
    ctx.lineWidth = thumbnail ? .7 : paint.streamlineWidth * widthScale;
    ctx.globalAlpha = thumbnail ? .58 : paint.streamlineOpacity;
    ctx.beginPath();
    const step = thumbnail ? .74 : .19;
    const segment = thumbnail ? .13 : field.isCustom ? .095 : .072;
    const maxLength = Math.hypot(xMax, yMax) * 6;
    const seedSpacing = .55;
    const cols = Math.ceil(xMax * 2 / seedSpacing);
    const rows = Math.ceil(yMax * 2 / seedSpacing);
    const occupied = seedInterior ? new Uint8Array(cols * rows) : null;
    const mark = occupied ? (x, y) => {
      const col = Math.floor((x + xMax) / seedSpacing);
      const row = Math.floor((y + yMax) / seedSpacing);
      if (col >= 0 && col < cols && row >= 0 && row < rows) occupied[row * cols + col] = 1;
    } : undefined;
    for (let y = -yMax + step * .52; y < yMax; y += step) {
      field.velocity(-xMax + .005, y, sample);
      if (sample[0] > .035) drawTrace(ctx, view, field, -xMax + .005, y, 1, segment, maxLength, mark);
      field.velocity(xMax - .005, y, sample);
      if (sample[0] < -.035) drawTrace(ctx, view, field, xMax - .005, y, 1, segment, maxLength, mark);
    }
    for (let x = -xMax + step * .5; x < xMax; x += step * 1.6) {
      field.velocity(x, yMax - .005, sample);
      if (sample[1] < -.065) drawTrace(ctx, view, field, x, yMax - .005, 1, segment, maxLength, mark);
      field.velocity(x, -yMax + .005, sample);
      if (sample[1] > .065) drawTrace(ctx, view, field, x, -yMax + .005, 1, segment, maxLength, mark);
    }
    if (occupied) {
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          if (occupied[row * cols + col]) continue;
          const x = -xMax + (col + .5) * seedSpacing;
          const y = -yMax + (row + .5) * seedSpacing;
          if (x >= xMax || y >= yMax) continue;
          drawTrace(ctx, view, field, x, y, 1, segment, maxLength, mark, true);
        }
      }
    }
    ctx.stroke();

    for (const item of field.elements) {
      if (Math.abs(item.strength) < .4 || Math.abs(item.x) > xMax + 1) continue;
      const color = item.strength > 0 ? paint.positiveLines : paint.negativeLines;
      ctx.strokeStyle = color;
      ctx.lineWidth = thumbnail ? .7 : (paint.streamlineWidth + .03) * widthScale;
      ctx.globalAlpha = thumbnail ? .59 : paint.streamlineOpacity + .02;
      ctx.beginPath();
      if (item.kind === 'source') {
        for (let i = 0; i < (thumbnail ? 10 : 25); i++) {
          const angle = i * 2.399963;
          const r = item.core * .85;
          drawTrace(ctx, view, field, item.x + r * Math.cos(angle), item.y + r * Math.sin(angle), Math.sign(item.strength), segment, maxLength, undefined, true);
        }
      } else {
        const n = thumbnail ? 6 : 19;
        for (let i = 0; i < n; i++) {
          const r = item.core * .5 + .15 * i;
          const angle = .32;
          const x = item.x + r * Math.cos(angle);
          const y = item.y + r * Math.sin(angle);
          drawTrace(ctx, view, field, x, y, 1, Math.min(segment, r * .35), maxLength, undefined, true);
        }
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function arrows(ctx, view, field, limit, colorMode) {
    const spacing = view.width < 500 ? 27 : 35;
    const { vectorRamp, vectorSpeedRamp, vectorDirection } = VortexTheme.palette.paint;
    const colors = colorMode === 'theme' ? vectorRamp : vectorSpeedRamp;
    for (let py = view.top + spacing / 2; py < view.bottom; py += spacing) {
      for (let px = view.left + spacing / 2; px < view.right; px += spacing) {
        const { x, y } = view.toWorld(px, py);
        if (field.inside(x, y, .1)) continue;
        field.velocity(x, y, sample);
        const speed = Math.hypot(sample[0], sample[1]);
        if (!(speed >= .035) || !Number.isFinite(speed)) continue;
        const t = clamp(speed / limit, 0, 1);
        const length = 4 + spacing * .62 * Math.sqrt(t);
        const u = sample[0] / speed;
        const v = -sample[1] / speed;
        const halfLength = length / (2 * view.scale);
        if (field.crosses?.(x - halfLength * u, y + halfLength * v, x + halfLength * u, y - halfLength * v)) continue;
        const hx = px + u * length * .5;
        const hy = py + v * length * .5;
        const head = Math.min(5, length * .36);
        if (colorMode === 'direction') {
          // Screen y is inverted. Use world components to label upward flow +y.
          const direction = Math.abs(u) >= Math.abs(v) ? (u >= 0 ? 'right' : 'left') : (v < 0 ? 'up' : 'down');
          ctx.strokeStyle = vectorDirection[direction];
        } else {
          ctx.strokeStyle = colors[Math.round(t * (colors.length - 1))];
        }
        ctx.globalAlpha = .84;
        ctx.beginPath();
        ctx.moveTo(px - u * length * .5, py - v * length * .5);
        ctx.lineTo(hx, hy);
        ctx.moveTo(hx - u * head + v * head * .6, hy - v * head - u * head * .6);
        ctx.lineTo(hx, hy);
        ctx.lineTo(hx - u * head - v * head * .6, hy - v * head + u * head * .6);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  function outline(ctx, view, points, closed) {
    ctx.beginPath();
    ctx.moveTo(view.x(points[0].x), view.y(points[0].y));
    for (let i = 1; i < points.length; i++) {
      const point = points[i];
      ctx.lineTo(view.x(point.x), view.y(point.y));
    }
    if (closed) ctx.closePath();
  }

  function drawDraft(ctx, view, draft) {
    const paint = VortexTheme.palette.paint;
    ctx.save();
    if (draft.points.length > 1) {
      outline(ctx, view, draft.points, draft.closed);
      if (draft.closed) {
        ctx.fillStyle = paint.body[1];
        ctx.globalAlpha = .55;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = paint.pointer;
      ctx.lineWidth = 1.25;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      if (!draft.freehand) ctx.setLineDash([5, 4]);
      ctx.stroke();
    }
    ctx.fillStyle = paint.pointer;
    for (const point of draft.vertices ?? []) {
      ctx.beginPath();
      ctx.arc(view.x(point.x), view.y(point.y), 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function bodyAndMarkers(ctx, view, field, thumbnail = false) {
    const paint = VortexTheme.palette.paint;
    if (field.body) {
      const x = view.x(field.body.x);
      const y = view.y(field.body.y);
      const r = view.scale * field.body.radius;
      const material = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
      material.addColorStop(0, paint.body[0]);
      material.addColorStop(.45, paint.body[1]);
      material.addColorStop(1, paint.body[2]);
      ctx.fillStyle = material;
      ctx.strokeStyle = paint.bodyEdge;
      ctx.lineWidth = thumbnail ? .65 : 1.2;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (!thumbnail) {
        ctx.strokeStyle = paint.bodyInner;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x, y, Math.max(0, r - 4), 0, Math.PI * 2);
        ctx.stroke();
        line(ctx, x - 4, y, x + 4, y, paint.bodyCenter);
        line(ctx, x, y - 4, x, y + 4, paint.bodyCenter);
      }
    }
    if (field.obstacles?.length) {
      ctx.fillStyle = paint.body[1];
      ctx.strokeStyle = paint.bodyEdge;
      ctx.lineWidth = 1.2;
      for (const { points } of field.obstacles) {
        outline(ctx, view, points, true);
        ctx.fill();
        ctx.stroke();
      }
    }
    for (const item of field.elements) {
      const x = view.x(item.x);
      const y = view.y(item.y);
      const sign = item.sign ?? Math.sign(item.strength);
      const color = sign > 0 ? paint.positiveMarker : sign < 0 ? paint.negativeMarker : paint.neutralMarker;
      ctx.fillStyle = paint.markerFill;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, thumbnail ? 2 : 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (thumbnail) continue;
      line(ctx, x - 3, y, x + 3, y, color);
      if (sign > 0) line(ctx, x, y - 3, x, y + 3, color);
    }
  }

  function paintLayers(ctx, view, field, layers, limit, vectorColorMode, streamlineScale) {
    ctx.clearRect(0, 0, view.width, view.height);
    ctx.save();
    clip(ctx, view);
    if (!field.isWake) fadeAroundVortices(ctx, view, field);
    if (layers.pressure && !field.isWake) scalarMap(ctx, view, field, limit);
    if (layers.streamlines && !field.isWake) {
      const traced = field.isCustom && !field.obstacles?.length ? { ...field, velocity: sampleGrid(view, field) } : field;
      streamlines(ctx, view, traced, false, streamlineScale);
    }
    if (layers.vectors) arrows(ctx, view, field, limit, vectorColorMode);
    ctx.restore();
  }

  function createRenderer(canvas, random01 = Math.random) {
    const ctx = canvas.getContext('2d', { alpha: false });
    const base = plane();
    const fieldImage = plane();
    const ink = plane();
    const background = base.getContext('2d');
    const contours = fieldImage.getContext('2d');
    const trails = ink.getContext('2d');
    const particles = [];
    let currentPaint = VortexTheme.palette.paint;
    let streamlineScale = 1;
    let view;
    let wake;
    let sampledFields = new WeakMap();

    function resize(width, height, pixelRatio = Math.min(window.devicePixelRatio || 1, 2)) {
      for (const surface of [canvas, base, fieldImage, ink]) {
        surface.width = Math.round(width * pixelRatio);
        surface.height = Math.round(height * pixelRatio);
        surface.getContext('2d').setTransform(surface.width / width, 0, 0, surface.height / height, 0, 0);
      }
      view = measure(width, height);
      sampledFields = new WeakMap();
      wake = WakeStreamlines.create(ctx, view);
      currentPaint = VortexTheme.palette.paint;
      grid(background, view);
      return view;
    }

    function refreshTheme() {
      const next = VortexTheme.palette.paint;
      const particlesChanged = currentPaint.particleHighlight !== next.particleHighlight ||
        next.particleRamp.some((color, index) => color !== currentPaint.particleRamp[index]);
      currentPaint = next;
      if (view) {
        grid(background, view);
        if (particlesChanged) trails.clearRect(0, 0, view.width, view.height);
      }
      return particlesChanged;
    }

    function sampledField(field) {
      let sampled = sampledFields.get(field);
      if (!sampled) {
        sampled = { ...field, velocity: sampleGrid(view, field) };
        sampledFields.set(field, sampled);
      }
      return sampled;
    }

    function plotField(field, layers, limit, vectorColorMode) {
      const needsSamples = field.obstacles?.length && (layers.streamlines || layers.pressure || layers.vectors);
      paintLayers(contours, view, needsSamples ? sampledField(field) : field, layers, limit, vectorColorMode, streamlineScale);
    }

    function setStreamlineScale(scale) {
      streamlineScale = scale;
    }

    function replant(p, field, everywhere) {
      const random = () => random01() * 2 - 1;
      p.x = random() * view.xMax;
      p.y = random() * view.yMax;
      if (!everywhere && random01() < .66 && field.freestream > .35) {
        const test = field.velocity(p.x, p.y, sample);
        if (Math.abs(test[0]) > Math.abs(test[1])) p.x = -Math.sign(test[0]) * (view.xMax - random01() * .38);
        else p.y = -Math.sign(test[1]) * (view.yMax - random01() * .38);
      }
      if (field.body && field.inside(p.x, p.y, .03)) p.x = field.body.x - field.body.radius - .08;
      if (field.obstacles?.length) {
        for (let retry = 0; retry < 6 && field.inside(p.x, p.y, .03); retry++) {
          p.x = random() * view.xMax;
          p.y = random() * view.yMax;
        }
      }
      p.life = 1.35 + random01() * 6.8;
      p.light = .28 + random01() * .72;
    }

    function advance(field, count, dt, limit, fieldAtTime) {
      const { particleRamp, particleHighlight } = VortexTheme.palette.paint;
      if (!fieldAtTime && field.obstacles?.length) field = sampledField(field);
      particles.length = Math.min(particles.length, count);
      while (particles.length < count) {
        const p = {};
        replant(p, field, true);
        p.life *= random01();
        particles.push(p);
      }

      trails.save();
      trails.globalCompositeOperation = 'destination-out';
      trails.fillStyle = `rgba(0, 0, 0, ${1 - Math.exp(-dt * (field.isWake ? 8 : 3.15))})`;
      trails.fillRect(0, 0, view.width, view.height);
      trails.globalCompositeOperation = 'source-over';
      clip(trails, view);
      const strokes = particleRamp.map(() => new Path2D());
      const highlights = new Path2D();
      const substeps = Math.max(1, Math.ceil(dt / .022));
      const h = dt / substeps;
      const models = fieldAtTime ? Array.from({ length: substeps }, (_, i) => fieldAtTime((i + .5) * h)) : null;
      for (const p of particles) {
        p.life -= dt;
        if (p.life <= 0 || Math.abs(p.x) > view.xMax + .04 || Math.abs(p.y) > view.yMax + .04 || field.inside(p.x, p.y)) {
          replant(p, field, false);
          continue;
        }
        const prevX = p.x;
        const prevY = p.y;
        let blocked = false;
        for (let i = 0; i < substeps; i++) {
          const model = models?.[i] ?? field;
          model.velocity(p.x, p.y, sample);
          model.velocity(p.x + .5 * h * sample[0], p.y + .5 * h * sample[1], mid);
          const nextX = p.x + h * mid[0];
          const nextY = p.y + h * mid[1];
          if (field.crosses?.(p.x, p.y, nextX, nextY)) {
            blocked = true;
            break;
          }
          p.x = nextX;
          p.y = nextY;
        }
        const s = Math.hypot(mid[0], mid[1]);
        if (blocked || !Number.isFinite(s) || !Number.isFinite(p.x) || !Number.isFinite(p.y) || field.inside(p.x, p.y) || (field.isCustom && Math.hypot(p.x - prevX, p.y - prevY) > 1.5)) {
          replant(p, field, false);
          continue;
        }
        if (s < .012) continue;
        const color = Math.round(clamp(s / limit, 0, 1) * (particleRamp.length - 1));
        const x = view.x(p.x);
        const y = view.y(p.y);
        const path = strokes[color];
        if (substeps === 1 || !field.crosses?.(prevX, prevY, p.x, p.y)) {
          path.moveTo(view.x(prevX), view.y(prevY));
          path.lineTo(x, y);
        }
        if (p.light > .76 && s > .12) {
          highlights.moveTo(x, y);
          highlights.lineTo(x + .32, y);
        }
      }
      trails.lineCap = 'round';
      trails.lineWidth = 1.1;
      trails.globalAlpha = .51;
      for (let i = 0; i < strokes.length; i++) {
        trails.strokeStyle = particleRamp[i];
        trails.stroke(strokes[i]);
      }
      trails.strokeStyle = particleHighlight;
      trails.lineWidth = 1.1;
      trails.globalAlpha = .25;
      trails.stroke(highlights);
      trails.restore();
    }

    function clearParticles() {
      particles.length = 0;
      if (view) trails.clearRect(0, 0, view.width, view.height);
    }

    function compose(field, layers, pointer, draft) {
      const { width, height, right, left, top, bottom } = view;
      const paint = VortexTheme.palette.paint;
      ctx.drawImage(base, 0, 0, width, height);
      ctx.save();
      clip(ctx, view);
      if (field.isWake && layers.pressure) wake.drawVorticity(field);
      if (!field.isWake || layers.vectors) ctx.drawImage(fieldImage, 0, 0, width, height);
      if (field.isWake && layers.streamlines) wake.drawLines(field, streamlineScale);
      if (layers.particles) ctx.drawImage(ink, 0, 0, width, height);
      bodyAndMarkers(ctx, view, field);
      if (draft) drawDraft(ctx, view, draft);
      if (pointer) {
        const { x, y } = pointer;
        ctx.globalAlpha = .7;
        line(ctx, x - 11, y, x + 11, y, paint.pointer);
        line(ctx, x, y - 11, x, y + 11, paint.pointer);
        ctx.globalAlpha = 1;
      }
      ctx.restore();
      ctx.strokeStyle = paint.gridEdge;
      ctx.lineWidth = 1;
      ctx.strokeRect(left + .5, top + .5, right - left - 1, bottom - top - 1);
    }

    return { resize, plotField, setStreamlineScale, advance, compose, clearParticles, refreshTheme };
  }

  function thumbnail(canvas, preset) {
    const ctx = canvas.getContext('2d');
    ctx.setTransform(canvas.width / 43, 0, 0, canvas.height / 43, 0, 0);
    const view = measure(43, 43, true);
    const field = FlowLab.fieldFor(FlowLab.createScene(preset, view), view);
    ctx.fillStyle = VortexTheme.palette.paint.thumbnail;
    ctx.fillRect(0, 0, 43, 43);
    fadeAroundVortices(ctx, view, field);
    if (field.isWake) {
      const wake = WakeStreamlines.create(ctx, view);
      wake.drawVorticity(field);
      wake.drawLines(field);
    } else streamlines(ctx, view, field, true);
    bodyAndMarkers(ctx, view, field, true);
  }

  globalThis.VortexPlot = { createRenderer, thumbnail };
})();
