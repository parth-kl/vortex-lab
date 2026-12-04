/* Sample one established shedding cycle from the 2D cylinder calculation. */
(() => {
  let decoded;

  function load() {
    if (decoded) return decoded;
    const { nx, ny, frames, minX, maxX, minY, maxY, period, scale, samples } = CylinderWakeData;
    const count = nx * ny * frames;
    const bytes = atob(samples);
    if (bytes.length !== count * 4) throw new Error('Cylinder wake data has an unexpected size.');
    const u = new Float32Array(count);
    const v = new Float32Array(count);
    const psi = new Float32Array(count);
    const curl = new Float32Array(count);
    const dx = (maxX - minX) / (nx - 1);
    const dy = (maxY - minY) / (ny - 1);
    const planeSize = nx * ny;

    function read(offset) {
      const word = bytes.charCodeAt(offset) | (bytes.charCodeAt(offset + 1) << 8);
      return ((word << 16) >> 16) / scale;
    }

    for (let i = 0; i < count; i++) {
      u[i] = read(4 * i);
      v[i] = read(4 * i + 2);
    }

    // Fix the arbitrary streamfunction constant at the bottom-left corner,
    // then integrate dψ/dy = u and dψ/dx = -v along the lower boundary.
    for (let frame = 0; frame < frames; frame++) {
      const start = frame * planeSize;
      psi[start] = minY;
      for (let col = 1; col < nx; col++) {
        const i = start + col;
        psi[i] = psi[i - 1] - (v[i - 1] + v[i]) * dx / 2;
      }
      for (let row = 0; row < ny; row++) {
        for (let col = 0; col < nx; col++) {
          const i = start + row * nx + col;
          if (row) psi[i] = psi[i - nx] + (u[i - nx] + u[i]) * dy / 2;
          const left = col ? i - 1 : i;
          const right = col < nx - 1 ? i + 1 : i;
          const lower = row ? i - nx : i;
          const upper = row < ny - 1 ? i + nx : i;
          curl[i] = (v[right] - v[left]) / ((right - left) * dx) - (u[upper] - u[lower]) / ((upper - lower) / nx * dy);
        }
      }
    }
    decoded = { nx, ny, frames, minX, maxX, minY, maxY, period, dx, dy, planeSize, u, v, psi, curl };
    return decoded;
  }

  function field(body, speed, time) {
    const { nx, ny, frames, minX, maxX, minY, maxY, period, dx, dy, planeSize, u, v, psi, curl } = load();
    const diameter = body.radius * 2;
    const phase = (time % period) / period * frames;
    const frame = Math.floor(phase);
    const offset = frame * planeSize;
    const next = ((frame + 1) % frames) * planeSize;
    const mixTime = phase - frame;
    let index, fx, fy, feather, sampleY;

    function locate(x, y) {
      const localX = (x - body.x) / diameter;
      const localY = (y - body.y) / diameter;
      const gx = Math.max(0, Math.min(nx - 1, (localX - minX) / dx));
      const gy = Math.max(0, Math.min(ny - 1, (localY - minY) / dy));
      const col = Math.min(nx - 2, Math.floor(gx));
      const row = Math.min(ny - 2, Math.floor(gy));
      index = row * nx + col;
      fx = gx - col;
      fy = gy - row;
      sampleY = minY + gy * dy;
      // Continue only the far field beyond the recorded window.
      const outside = Math.min(1, Math.max(0, minX - localX, localX - maxX, minY - localY, localY - maxY));
      feather = 1 - outside * outside * (3 - 2 * outside);
      return localY;
    }

    function plane(values, i) {
      const lower = values[i] + (values[i + 1] - values[i]) * fx;
      const upper = values[i + nx] + (values[i + nx + 1] - values[i + nx]) * fx;
      return lower + (upper - lower) * fy;
    }

    function interpolate(values) {
      const a = plane(values, index + offset);
      return a + (plane(values, index + next) - a) * mixTime;
    }

    function velocity(x, y, output) {
      locate(x, y);
      output[0] = speed * (1 + (interpolate(u) - 1) * feather);
      output[1] = speed * interpolate(v) * feather;
      return output;
    }

    function streamfunction(x, y) {
      const yOverDiameter = locate(x, y);
      return yOverDiameter + (interpolate(psi) - sampleY) * feather;
    }

    function vorticity(x, y) {
      locate(x, y);
      return interpolate(curl) * feather;
    }

    return { velocity, streamfunction, vorticity };
  }

  globalThis.CylinderWake = { field };
})();
