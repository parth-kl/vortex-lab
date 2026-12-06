/* Draw native-resolution vector contours over the signed vorticity field. */
(() => {
  function create(ctx, view) {
    const { left, right, top, bottom, xMax, yMax } = view;
    const width = right - left;
    const height = bottom - top;
    const cols = Math.min(132, Math.ceil(width / 8));
    const rows = Math.min(76, Math.ceil(height / 8));
    const stride = cols + 1;
    const screenX = width / cols;
    const screenY = height / rows;
    const values = new Float32Array(stride * (rows + 1));
    const horizontal = cols * (rows + 1);
    const edgeCount = horizontal + stride * rows;
    const neighbor = new Int32Array(edgeCount * 2);
    const touched = new Int32Array(edgeCount);
    const visited = new Uint8Array(edgeCount);
    const crossed = new Int32Array(4);
    let total;
    let currentLevel;
    let px, py;
    let contourField;
    let contourPath;

    function connect(a, b) {
      if (neighbor[a * 2] === -1) {
        neighbor[a * 2] = b;
        touched[total++] = a;
      } else neighbor[a * 2 + 1] = b;
      if (neighbor[b * 2] === -1) {
        neighbor[b * 2] = a;
        touched[total++] = b;
      } else neighbor[b * 2 + 1] = a;
    }

    function locate(edge) {
      const across = edge < horizontal;
      const i = across ? edge : edge - horizontal;
      const n = across ? cols : stride;
      const col = i % n;
      const row = (i - col) / n;
      const node = row * stride + col;
      const a = values[node];
      const b = values[node + (across ? 1 : stride)];
      const t = (currentLevel - a) / (b - a);
      px = left + (col + (across ? t : 0)) * screenX;
      py = top + (row + (across ? 0 : t)) * screenY;
    }

    function trace(path, start) {
      locate(start);
      path.moveTo(px, py);
      let x0 = px;
      let y0 = py;
      let x1 = px;
      let y1 = py;
      let previous = -1;
      let edge = start;
      while (edge !== -1 && !visited[edge]) {
        visited[edge] = 1;
        locate(edge);
        const dx = px - x0;
        const dy = py - y0;
        const area = (x1 - x0) * dy - (y1 - y0) * dx;
        const span = dx * dx + dy * dy;
        // Simplify only subpixel bends. Long straight inflow lines need few vertices.
        if (area * area > .05 * span || span > 4096) {
          path.lineTo(x1, y1);
          x0 = x1;
          y0 = y1;
        }
        x1 = px;
        y1 = py;
        const first = neighbor[edge * 2];
        const next = first === previous ? neighbor[edge * 2 + 1] : first;
        previous = edge;
        edge = next;
      }
      path.lineTo(x1, y1);
      if (edge === start) path.closePath();
    }

    function build(field) {
      const spacing = Math.max(.31, 2 * yMax / (2 * field.body.radius * 27));
      let low = Infinity;
      let high = -Infinity;
      for (let row = 0; row <= rows; row++) {
        const y = yMax - row * 2 * yMax / rows;
        for (let col = 0; col <= cols; col++) {
          const x = -xMax + col * 2 * xMax / cols;
          const value = field.streamfunction(x, y) / spacing;
          values[row * stride + col] = value;
          low = Math.min(low, value);
          high = Math.max(high, value);
        }
      }

      const path = new Path2D();
      for (let band = Math.floor(low); band < high; band++) {
        // A small offset avoids a contour coinciding with the wall streamline.
        currentLevel = band + .28;
        total = 0;
        neighbor.fill(-1);
        visited.fill(0);
        for (let row = 0; row < rows; row++) {
          for (let col = 0; col < cols; col++) {
            const i = row * stride + col;
            const a = values[i] < currentLevel;
            const b = values[i + 1] < currentLevel;
            const c = values[i + stride + 1] < currentLevel;
            const d = values[i + stride] < currentLevel;
            if (a === b && b === c && c === d) continue;
            let count = 0;
            if (a !== b) crossed[count++] = row * cols + col;
            if (b !== c) crossed[count++] = horizontal + i + 1;
            if (c !== d) crossed[count++] = (row + 1) * cols + col;
            if (d !== a) crossed[count++] = horizontal + i;
            if (count === 2) connect(crossed[0], crossed[1]);
            else if ((values[i] - currentLevel) * (values[i + stride + 1] - currentLevel) > (values[i + 1] - currentLevel) * (values[i + stride] - currentLevel)) {
              connect(crossed[0], crossed[1]);
              connect(crossed[2], crossed[3]);
            } else {
              connect(crossed[0], crossed[3]);
              connect(crossed[1], crossed[2]);
            }
          }
        }
        for (let i = 0; i < total; i++) {
          const edge = touched[i];
          if (!visited[edge] && neighbor[edge * 2 + 1] === -1) trace(path, edge);
        }
        for (let i = 0; i < total; i++) {
          const edge = touched[i];
          if (!visited[edge]) trace(path, edge);
        }
      }
      return path;
    }

    const colorCanvas = document.createElement('canvas');
    colorCanvas.width = Math.min(176, Math.ceil(width / 5));
    colorCanvas.height = Math.min(104, Math.ceil(height / 5));
    const colors = colorCanvas.getContext('2d');
    const image = colors.createImageData(colorCanvas.width, colorCanvas.height);
    let colorField;
    let vorticityPaint;

    function drawVorticity(field) {
      const paint = VortexTheme.palette.paint;
      if (colorField !== field || vorticityPaint !== paint) {
        const { data, width, height } = image;
        const positive = paint.positiveVorticity;
        const negative = paint.negativeVorticity;
        for (let row = 0, i = 0; row < height; row++) {
          const y = yMax - (row + .5) * 2 * yMax / height;
          for (let col = 0; col < width; col++, i += 4) {
            const x = -xMax + (col + .5) * 2 * xMax / width;
            const value = field.vorticity(x, y);
            const color = value > 0 ? positive : negative;
            const density = Math.min(1, Math.max(0, (Math.abs(value) - .095) / 2));
            data[i] = color[0];
            data[i + 1] = color[1];
            data[i + 2] = color[2];
            data[i + 3] = 207 * Math.sqrt(density) * (.86 + .14 * density);
          }
        }
        colors.putImageData(image, 0, 0);
        colorField = field;
        vorticityPaint = paint;
      }
      ctx.drawImage(colorCanvas, left, top, width, height);
    }

    function drawLines(field, widthScale = 1) {
      if (contourField !== field) {
        contourPath = build(field);
        contourField = field;
      }
      const { wakeLines, streamlineOpacity, streamlineWidth } = VortexTheme.palette.paint;
      ctx.strokeStyle = wakeLines;
      ctx.lineWidth = (streamlineWidth + .03) * widthScale;
      ctx.lineJoin = 'round';
      ctx.globalAlpha = streamlineOpacity + .03;
      ctx.stroke(contourPath);
      ctx.globalAlpha = 1;
    }

    return { drawLines, drawVorticity };
  }

  globalThis.WakeStreamlines = { create };
})();
