/* Persistent interface and flow-rendering palettes. */
(() => {
  const keys = ['background', 'accent', 'streamlines', 'particles', 'vectors', 'vorticityPositive', 'vorticityNegative'];
  const defaultPreset = 'carbon';
  const presets = new Map([
    ['carbon', { name: 'Carbon', colors: ['#151617', '#bfc9c7', '#9398ee', '#e3fff4', '#c7a6ff', '#ff7899', '#42e2b9'] }],
    ['drafting', { name: 'Drafting Paper', colors: ['#efede6', '#744531', '#4a544f', '#283c34', '#42554d', '#98483c', '#376c67'] }],
    ['sage', { name: 'Sage', colors: ['#121411', '#b8c5a5', '#a2afa3', '#d2dbcf', '#aab9ae', '#83aa98', '#d3a7af'] }],
    ['midnight', { name: 'Midnight', colors: ['#07090f', '#efb775', '#a3dbe0', '#bce8e0', '#a2cfd2', '#f69a41', '#1bbccf'] }],
    ['glacier', { name: 'Glacier', colors: ['#081b25', '#76e7d8', '#7fdeeb', '#ddf9fb', '#9fb7ff', '#f5b97c', '#57bde9'] }],
    ['orchid', { name: 'Orchid', colors: ['#180e26', '#eab5ff', '#d3aaf5', '#fbb9e0', '#96e5cf', '#f59a77', '#7f83ff'] }],
    ['paper', { name: 'Paper', colors: ['#f4eee3', '#85492d', '#17666e', '#08736b', '#1b458c', '#a74619', '#146998'] }],
  ]);
  const storageKey = 'vortex-lab.theme.v1';
  const darkInk = '#111620';
  const lightInk = '#f4f8fc';
  const midnight = presets.get('midnight').colors;
  const carbonBackground = presets.get('carbon').colors[0];
  const originalSpeed = ['#425668', '#597987', '#7199a7', '#86b7c5', '#a2cfd2', '#bce8e0', '#e4f1dc'];
  const originalSpeedMap = ['#162030', '#38596d', '#5b91a0', '#a9e3de'];
  const originalPressureMap = ['#cf8356', '#704c38', '#284350', '#77d0e0'];

  function rgb(color) {
    const value = Number.parseInt(color.slice(1), 16);
    return [value >>> 16, value >>> 8 & 255, value & 255];
  }

  function mix(from, to, fraction) {
    const destination = rgb(to);
    const channels = rgb(from).map((value, i) => Math.round(value + (destination[i] - value) * fraction));
    return `#${channels.map(value => value.toString(16).padStart(2, '0')).join('')}`;
  }

  function luminance(color) {
    const channels = rgb(color).map(value => {
      const level = value / 255;
      return level <= .04045 ? level / 12.92 : ((level + .055) / 1.055) ** 2.4;
    });
    return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
  }

  function contrast(a, b) {
    const la = luminance(a) + .05;
    const lb = luminance(b) + .05;
    return Math.max(la, lb) / Math.min(la, lb);
  }

  function ink(color) {
    return contrast('#000000', color) > contrast('#ffffff', color) ? darkInk : lightInk;
  }

  function readable(color, backdrop, minimum) {
    if (contrast(color, backdrop) >= minimum) return color;
    const endpoint = ink(backdrop) === darkInk ? '#000000' : '#ffffff';
    let low = 0;
    let high = 1;
    for (let i = 0; i < 9; i++) {
      const middle = (low + high) / 2;
      if (contrast(mix(color, endpoint, middle), backdrop) >= minimum) high = middle;
      else low = middle;
    }
    return mix(color, endpoint, high);
  }

  function speedRamp(base, plot, foreground) {
    return [
      mix(base, plot, .55), mix(base, plot, .36), mix(base, plot, .18),
      base, mix(base, foreground, .18), mix(base, foreground, .34), mix(base, foreground, .52),
    ];
  }

  function compile(colors) {
    const { background } = colors;
    const defaultBackground = background === midnight[0];
    const quietGrid = background === carbonBackground;
    const isLight = ink(background) === darkInk;
    const foreground = isLight ? darkInk : lightInk;
    // Keep text readable when a custom background sits near middle gray.
    const edge = isLight ? '#ffffff' : '#000000';
    const edgeBase = contrast(foreground, background) < 5.8 ? mix(background, edge, .14) : background;
    const surface = defaultBackground ? '#0c121b' : mix(edgeBase, foreground, .055);
    const panel = defaultBackground ? '#111c29' : mix(edgeBase, foreground, .10);
    const text = defaultBackground ? '#e7ecf4' : readable(foreground, panel, 4.5);
    const muted = defaultBackground ? '#a1aec0' : readable(mix(text, panel, .23), panel, 4.5);
    const accent = readable(readable(colors.accent, background, 4.5), panel, 4.5);
    const accentContrast = readable(ink(accent), accent, 4.5);
    const border = defaultBackground ? '#263342' : mix(panel, foreground, .17);
    const plotBase = defaultBackground ? '#0a111b' : mix(edgeBase, foreground, .028);
    const plotGlint = defaultBackground ? '#0b1520' : mix(edgeBase, foreground, .053);
    const guides = defaultBackground ? '#8294a8' : readable(mix(text, plotBase, .31), plotBase, 3);
    const pureBlue = colors.streamlines === '#0000ff';
    const streams = pureBlue ? colors.streamlines : readable(colors.streamlines, plotGlint, 3.5);
    const particles = readable(colors.particles, plotGlint, 4.2);
    const vectors = readable(colors.vectors, plotGlint, 4.2);
    const positive = readable(colors.vorticityPositive, plotGlint, 3.5);
    const negative = readable(colors.vorticityNegative, plotGlint, 3.5);
    const defaultStreams = defaultBackground && colors.streamlines === midnight[2];
    const defaultPositive = defaultBackground && colors.vorticityPositive === midnight[5];
    const defaultNegative = defaultBackground && colors.vorticityNegative === midnight[6];
    const speedMap = defaultBackground && colors.particles === midnight[3] ? originalSpeedMap : [
      mix(particles, plotBase, .87), mix(particles, plotBase, .56), mix(particles, plotBase, .28), particles,
    ];
    const pressureMap = defaultPositive && defaultNegative ? originalPressureMap : [positive, mix(positive, plotBase, .56), mix(negative, plotBase, .55), negative];
    const vectorRamp = defaultBackground && colors.vectors === midnight[4] ? originalSpeed : speedRamp(vectors, plotBase, foreground);
    const [slow, medium, fast] = isLight ? ['#3d7382', '#6454a3', '#873c69'] : ['#559bb2', '#b29dff', '#ffb3cb'];
    const vectorSpeedRamp = [slow, mix(slow, medium, 1 / 3), mix(slow, medium, 2 / 3), medium,
      mix(medium, fast, 1 / 3), mix(medium, fast, 2 / 3), fast];
    const vectorDirection = {
      right: readable('#55dcc0', plotGlint, 4.2),
      up: readable('#a695fc', plotGlint, 4.2),
      left: readable('#f17ca5', plotGlint, 4.2),
      down: readable('#f0bf74', plotGlint, 4.2),
    };

    return {
      colors,
      css: {
        '--theme-scheme': isLight ? 'light' : 'dark',
        '--background': background,
        '--surface': surface,
        '--line': border,
        '--text': text,
        '--muted': muted,
        '--accent': accent,
        '--accent-line': defaultBackground && colors.accent === midnight[1] ? '#765b3b' : mix(accent, panel, .50),
        '--accent-contrast': accentContrast,
        '--control-bg': panel,
        '--theme-streamlines': streams,
        '--theme-particles': particles,
        '--theme-vectors': vectors,
        '--vector-speed-low': slow, '--vector-speed-mid': medium, '--vector-speed-high': fast,
        '--vector-tint-low': vectorRamp[0], '--vector-tint-mid': vectorRamp[3], '--vector-tint-high': vectorRamp[6],
        '--vector-right': vectorDirection.right, '--vector-up': vectorDirection.up,
        '--vector-left': vectorDirection.left, '--vector-down': vectorDirection.down,
        '--theme-vorticity-positive': positive,
        '--theme-vorticity-negative': negative,
        '--speed-low': speedMap[0], '--speed-mid': speedMap[2], '--speed-high': speedMap[3],
        '--pressure-low': pressureMap[0], '--pressure-mid': mix(pressureMap[1], pressureMap[2], .5), '--pressure-high': pressureMap[3],
      },
      paint: {
        background,
        surface: plotBase,
        wash: [plotBase, plotGlint, defaultBackground ? '#09121c' : mix(plotBase, plotGlint, .35)],
        grid: defaultBackground ? '#172731' : mix(plotBase, foreground, quietGrid ? .075 : .13),
        gridAxis: defaultBackground ? '#2a3c48' : mix(plotBase, foreground, quietGrid ? .16 : .23),
        gridEdge: defaultBackground ? '#273844' : mix(plotBase, foreground, quietGrid ? .17 : .21),
        axisLabels: guides,
        axisUnits: defaultBackground ? '#9bacbb' : text,
        pointer: defaultBackground && colors.accent === midnight[1] ? '#edbc87' : accent,
        streamlines: pureBlue ? [streams, streams, streams]
          : defaultStreams ? ['#78929e', '#9fb1b8', '#a3dbe0'] : [mix(streams, plotBase, .22), streams, mix(streams, foreground, .19)],
        streamlineOpacity: pureBlue ? .95 : quietGrid ? .66 : .45,
        streamlineWidth: pureBlue ? 1.08 : quietGrid ? .864 : .82,
        wakeLines: defaultStreams ? '#b0c4ce' : streams,
        positiveLines: pureBlue ? streams : defaultStreams && defaultPositive ? '#ebbc94' : mix(streams, positive, .48),
        negativeLines: pureBlue ? streams : defaultStreams && defaultNegative ? '#8bdeea' : mix(streams, negative, .48),
        positiveVorticity: rgb(positive),
        negativeVorticity: rgb(negative),
        positiveGlow: defaultPositive ? [124, 103, 70] : rgb(positive),
        negativeGlow: defaultNegative ? [50, 135, 156] : rgb(negative),
        positiveMarker: defaultPositive ? '#efbb8a' : positive,
        negativeMarker: defaultNegative ? '#91dade' : negative,
        neutralMarker: defaultBackground ? '#c2d1db' : muted,
        markerFill: defaultBackground ? '#0d1620' : surface,
        particleRamp: defaultBackground && colors.particles === midnight[3] ? originalSpeed : speedRamp(particles, plotBase, foreground),
        particleHighlight: defaultBackground && colors.particles === midnight[3] ? '#e3f1f4' : mix(particles, foreground, .60),
        vectorRamp,
        vectorSpeedRamp,
        vectorDirection,
        speedMap: speedMap.map(rgb),
        pressureMap: pressureMap.map(rgb),
        body: defaultBackground ? ['#394852', '#23313b', '#111c26'] : [mix(plotBase, foreground, .28), mix(plotBase, foreground, .18), mix(plotBase, foreground, .10)],
        bodyEdge: defaultBackground ? '#8194a2' : guides,
        bodyInner: defaultBackground ? '#3c505b' : mix(plotBase, foreground, .34),
        bodyCenter: defaultBackground ? '#9badb7' : text,
        thumbnail: defaultBackground ? '#0b141f' : plotGlint,
      },
    };
  }

  const isColor = value => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);

  function restore() {
    try {
      const stored = JSON.parse(globalThis.localStorage.getItem(storageKey));
      if (stored && presets.has(stored.preset)) {
        return {
          preset: stored.preset,
          overrides: Object.fromEntries(keys.flatMap(key => {
            const value = stored.overrides?.[key];
            return isColor(value) ? [[key, value.toLowerCase()]] : [];
          })),
        };
      }
    } catch { /* Storage is optional for embedded or private browsing. */ }
    return { preset: defaultPreset, overrides: {} };
  }

  let state = restore();
  let palette;

  function refresh() {
    const defaults = presets.get(state.preset).colors;
    palette = compile(Object.fromEntries(keys.map((key, index) => [key, state.overrides[key] ?? defaults[index]])));
    const doc = globalThis.document;
    if (!doc) return;
    for (const [name, value] of Object.entries(palette.css)) doc.documentElement.style.setProperty(name, value);
    doc.querySelector('meta[name=theme-color]')?.setAttribute('content', palette.colors.background);
  }

  function store() {
    try { globalThis.localStorage.setItem(storageKey, JSON.stringify(state)); }
    catch { /* Continue using the theme for this session. */ }
  }

  function init(onChange) {
    const picker = document.querySelector('#theme-preset');
    const inputs = [...document.querySelectorAll('[data-theme-color]')].filter(input => keys.includes(input.dataset.themeColor));
    const reset = document.querySelector('#theme-reset');
    if (!picker || !reset) return;

    picker.replaceChildren(...Array.from(presets, ([id, theme]) => new Option(theme.name, id)));
    let pending = false;
    function update() {
      refresh();
      if (!pending) {
        pending = true;
        requestAnimationFrame(() => {
          pending = false;
          onChange();
        });
      }
    }

    function syncControls() {
      picker.value = state.preset;
      for (const input of inputs) input.value = palette.colors[input.dataset.themeColor];
      reset.disabled = Object.keys(state.overrides).length === 0;
    }

    picker.addEventListener('change', () => {
      if (!presets.has(picker.value)) return;
      state = { preset: picker.value, overrides: {} };
      update();
      syncControls();
      store();
    });

    for (const input of inputs) {
      const key = input.dataset.themeColor;
      const index = keys.indexOf(key);
      function updateColor() {
        const value = input.value.toLowerCase();
        if (!isColor(value) || palette.colors[key] === value) return;
        if (presets.get(state.preset).colors[index] === value) delete state.overrides[key];
        else state.overrides[key] = value;
        update();
        reset.disabled = Object.keys(state.overrides).length === 0;
      }
      input.addEventListener('input', updateColor);
      input.addEventListener('change', () => {
        updateColor();
        store();
      });
    }

    reset.addEventListener('click', () => {
      state.overrides = {};
      update();
      syncControls();
      store();
    });

    syncControls();
  }

  refresh();
  globalThis.VortexTheme = { init, get palette() { return palette; } };
})();
