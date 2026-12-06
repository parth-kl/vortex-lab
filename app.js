(() => {
  const { presets, emptyPreset, customPreset, flowAngle, createScene, fieldFor } = FlowLab;
  const uniformPreset = presets.find(preset => preset.id === 'uniform');
  const $ = selector => document.querySelector(selector);
  const canvas = $('#field');
  const plot = $('#plot');
  const vectorColor = $('#vector-color');
  const animationButton = $('#animation-export');
  const animationCancel = $('#animation-cancel');
  const animationFormat = $('#animation-format');
  const animationResolution = $('#animation-resolution');
  const animationFps = $('#gif-fps');
  const animationDuration = $('#animation-duration');
  const animationQuality = $('#animation-quality');
  const animationProgress = $('#animation-progress');
  const animationHint = $('#animation-hint');
  const gifStatus = $('#gif-status');
  const animationInputs = [animationFormat, animationResolution, animationFps, animationDuration, animationQuality];
  let exportController;
  let losslessWebP = false;
  const streamlineWidth = $('#streamline-width');
  const streamlineWidthValue = $('#streamline-width-value');
  const streamlineWidthStorageKey = 'vortex-lab.streamline-width.v1';
  const renderer = VortexPlot.createRenderer(canvas);
  const layers = { particles: true, streamlines: true, vectors: false, pressure: false };
  const defaultLayers = { ...layers };
  const undoStack = [];
  const redoStack = [];
  const historyLimit = 64;
  const sample = [0, 0];
  const stepSeconds = .25;
  const placementTools = {
    positive: { name: 'Counterclockwise vortex', kind: 'vortex', strength: 9 },
    negative: { name: 'Clockwise vortex', kind: 'vortex', strength: -9 },
    source: { name: 'Source', kind: 'source', strength: 9 },
    sink: { name: 'Sink', kind: 'source', strength: -9 },
  };
  let scene;
  let view;
  let field;
  let tool = 'probe';
  let playing = false;
  let exportingAnimation = false;
  let playbackRequested = true;
  let rate = 1;
  let pointer;
  let drag;
  let obstacleDraft;
  let selectedAirfoil;
  let pitchEditing = false;
  let scheduled = 0;
  let lastTime = 0;
  let lastContours = -Infinity;
  let dirty = true;
  let toastTimeout;
  let equationLimit = 4;

  function limit() {
    if (scene.equation) return equationLimit;
    return Math.max(2, scene.params.speed * (scene.preset.id === 'wake' ? 1.6 : 2.35));
  }

  function dynamicField() {
    return field?.isWake || scene?.equation?.dynamic;
  }

  function hasFlow() {
    return scene.preset !== emptyPreset || scene.movable.length > 0;
  }

  function snapshot() {
    return {
      scene: { ...scene, params: { ...scene.params }, movable: scene.movable.map(item => ({ ...item })) },
      layers: { ...layers },
    };
  }

  function updateHistoryControls() {
    $('#undo').disabled = undoStack.length === 0;
    $('#redo').disabled = redoStack.length === 0;
  }

  function rememberEdit() {
    undoStack.push(snapshot());
    if (undoStack.length > historyLimit) undoStack.shift();
    redoStack.length = 0;
    updateHistoryControls();
  }

  function restoreEdit(from, to, message) {
    if (!from.length) return;
    to.push(snapshot());
    const saved = from.pop();
    applyScene(saved.scene, saved.layers, tool);
    updateHistoryControls();
    announce(message);
  }

  function measureEquation() {
    const values = [];
    const model = fieldFor(scene, view);
    for (let j = -4; j <= 4; j++) {
      for (let i = -5; i <= 5; i++) {
        model.velocity(view.xMax * i / 5, view.yMax * j / 4, sample);
        const value = Math.hypot(sample[0], sample[1]);
        if (Number.isFinite(value)) values.push(value);
      }
    }
    values.sort((a, b) => a - b);
    equationLimit = Math.max(2, (values[Math.floor((values.length - 1) * .9)] || 0) * 1.15);
  }

  function announce(message) {
    $('#announcement').textContent = message;
  }

  function notice(message) {
    const element = $('#plot-notice');
    element.textContent = message;
    element.hidden = false;
    announce(message);
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => { element.hidden = true; }, 2000);
  }

  function queue() {
    if (!scheduled) scheduled = requestAnimationFrame(frame);
  }

  function warmTrails() {
    renderer.clearParticles();
    if (layers.particles && hasFlow()) {
      const model = fieldFor(scene, view);
      for (let i = 0; i < 11; i++) renderer.advance(model, scene.params.count, .022, limit());
    }
  }

  function updateLegend() {
    const pressure = field.pressure && layers.pressure;
    const vorticity = field.isWake && layers.pressure;
    const flow = hasFlow();
    const speedRange = `0–${limit().toFixed(1)} m/s`;
    $('#scalar-label').textContent = field.isWake ? 'Vorticity' : field.pressure ? 'Pressure' : 'Speed map';
    const legend = $('#legend');
    legend.hidden = !flow || (!layers.particles && !layers.pressure);
    legend.classList.toggle('is-pressure', pressure);
    legend.classList.toggle('is-vorticity', vorticity);
    legend.firstElementChild.textContent = vorticity ? 'Vorticity' : pressure ? 'Cp' : 'Speed';
    legend.lastElementChild.textContent = vorticity ? '− / +' : pressure ? '−4 to +1' : speedRange;

    $('#streamline-controls').hidden = !layers.streamlines;
    $('#vector-controls').hidden = !layers.vectors;
    const direction = vectorColor.value === 'direction';
    const vectorKey = $('#vector-speed-key');
    vectorKey.hidden = !flow || direction;
    vectorKey.classList.toggle('is-theme-vectors', vectorColor.value === 'theme');
    $('#vector-speed-range').textContent = speedRange;
    $('#vector-direction-key').hidden = !flow || !direction;
  }

  function updateStreamlineWidth() {
    const width = streamlineWidth.valueAsNumber;
    const min = Number(streamlineWidth.min);
    const max = Number(streamlineWidth.max);
    const value = `${width}%`;
    streamlineWidthValue.value = value;
    streamlineWidth.setAttribute('aria-valuetext', value);
    streamlineWidth.style.setProperty('--fill', `${(width - min) / (max - min) * 100}%`);
    renderer.setStreamlineScale(width / 100);
    dirty = true;
    queue();
  }

  function advanceFlow({ scene, view, field, renderer, layers }, dt, speedLimit) {
    const phaseRate = field.isWake ? scene.params.speed / (2 * scene.params.radius) : 0;
    const dynamic = field.isWake || scene.equation?.dynamic;
    if (layers.particles) {
      const start = scene.time;
      const startWake = scene.wakeTime;
      const atTime = dynamic ? offset => fieldFor({ ...scene, time: start + offset, wakeTime: startWake + offset * phaseRate }, view) : undefined;
      renderer.advance(field, scene.params.count, dt, speedLimit, atTime);
    }
    scene.time += dt;
    scene.wakeTime += dt * phaseRate;
    return dynamic ? fieldFor(scene, view) : field;
  }

  function advanceTime(dt) {
    field = advanceFlow({ scene, view, field, renderer, layers }, dt, limit());
  }

  function animatedLayers(field, layers) {
    return layers.vectors || (!field.isWake && (layers.pressure || layers.streamlines));
  }

  function contourInterval(layers) {
    return layers.streamlines || layers.pressure ? 150 : 80;
  }

  function frame(now) {
    scheduled = 0;
    if (!view || !scene) return;
    const dt = playing && lastTime ? Math.min((now - lastTime) / 1000, .05) * rate : 0;
    lastTime = now;
    if (dirty || !field) field = fieldFor(scene, view);
    if (dt > 0) advanceTime(dt);
    if (dirty || (dt > 0 && dynamicField() && animatedLayers(field, layers) && now - lastContours >= contourInterval(layers))) {
      if (dirty && $('#equation-view').open) updateEquationView();
      renderer.plotField(field, layers, limit(), vectorColor.value);
      lastContours = now;
      updateLegend();
      dirty = false;
    }
    renderer.compose(field, layers, pointer, obstaclePreview());
    const timeLabel = `${scene.time.toFixed(2)} s`;
    if ($('#clock').textContent !== timeLabel) $('#clock').textContent = timeLabel;
    showProbe();
    if (playing) queue();
  }

  function setPlaying(value) {
    if (!hasFlow()) return;
    playbackRequested = value;
    updatePlaybackControls();
  }

  function setTool(value) {
    if (obstacleDraft) cancelObstacle();
    tool = value;
    for (const button of document.querySelectorAll('[data-tool]')) {
      button.setAttribute('aria-pressed', button.dataset.tool === tool);
    }
    let hint = hasFlow() ? 'Point at the field to sample velocity.' : 'Choose an object, then select a spot on the field.';
    if (value === 'remove') hint = 'Select an added element or solid boundary to remove it.';
    else if (placementTools[value]) hint = `Select a spot on the field for the ${placementTools[value].name.toLowerCase()}.`;
    $('#plot-hint').lastChild.textContent = ` ${hint}`;
    canvas.classList.toggle('is-placing', tool !== 'probe');
    queue();
  }

  function setExportControlsDisabled(disabled) {
    animationButton.disabled = disabled;
    for (const input of animationInputs) input.disabled = exportingAnimation;
    animationCancel.hidden = !exportingAnimation;
  }

  function updateAnimationOptions() {
    const format = animationFormat.value;
    const height = Number(animationResolution.value), fps = Number(animationFps.value);
    const duration = Number(animationDuration.value), width = Math.round(height * 16 / 9);
    const lossless = animationQuality.querySelector('[value="lossless"]');
    lossless.disabled = format !== 'webp' || !losslessWebP;
    if (lossless.disabled && animationQuality.value === 'lossless') animationQuality.value = 'high';
    animationButton.textContent = `Export ${format === 'webp' ? 'WebP' : format === 'webm' ? 'WebM' : 'GIF'}`;
    $('#animation-spec').textContent = `${width} × ${height} · ${fps * duration} frames`;
    const notes = [];
    if (format === 'gif') {
      notes.push('256 colors maximum. GIF loops automatically.');
      if (fps === 60) notes.push('10/20 ms delays can stutter in browsers; 50 FPS is smoother.');
    } else if (format === 'webp') {
      notes.push('Full-color, infinitely looping image; ideal for README demos.');
      if (!losslessWebP) notes.push('Lossless encoding unavailable in this browser.');
    } else notes.push('Frame-by-frame VP9/VP8 video. Loop using the video player or HTML loop attribute.');
    if (height >= 1440 || fps * duration >= 300 || (format !== 'webm' && height >= 1080)) notes.push('Large export: reduce quality, duration or resolution if needed.');
    animationHint.textContent = notes.join(' ');
  }

  function updatePlaybackControls() {
    const available = hasFlow();
    if (!available) playbackRequested = true;
    const next = available && playbackRequested;
    if (playing && !next && dynamicField()) dirty = true;
    if (next !== playing) lastTime = 0;
    playing = next;
    const action = playing ? 'Pause' : 'Play';
    $('#play').disabled = !available;
    $('#step').disabled = !available;
    setExportControlsDisabled(!available || exportingAnimation);
    $('#play use').setAttribute('href', playing ? '#icon-pause' : '#icon-play');
    $('#play-label').textContent = action;
    $('#play').title = available ? `${action} (Space)` : 'Place an element or load a preset to start automatically';
    $('#field-status').classList.toggle('is-paused', !playing);
    $('#field-status').title = available ? (playing ? 'Playing' : 'Paused') : 'Ready';
    queue();
  }

  function updateEquationView() {
    if (!scene || !field) return;
    const { title, summary, expressions, details } = FieldEquations.describe(scene, field);
    const output = $('#equation-view-content');
    output.setAttribute('aria-label', `${title} equations`);
    output.textContent = [field.isWake && summary, expressions.join('\n'), details.join('\n')].filter(Boolean).join('\n\n');
  }

  function setPreset(preset, equation) {
    const nextLayers = preset.id === 'wake' && !equation ? { ...defaultLayers, particles: false, pressure: true } : defaultLayers;
    const next = createScene(preset, view, equation);
    if (scene) {
      const changed = scene.preset !== preset || scene.equation !== equation || scene.time !== 0
        || scene.obstacles.length > 0
        || JSON.stringify(scene.params) !== JSON.stringify(next.params)
        || JSON.stringify(scene.movable) !== JSON.stringify(next.movable)
        || Object.keys(layers).some(key => layers[key] !== nextLayers[key]);
      if (!changed) return;
      rememberEdit();
    }
    applyScene(next, nextLayers);
  }

  function applyScene(nextScene, nextLayers, nextTool = 'probe') {
    const captured = drag;
    drag = undefined;
    if (captured && canvas.hasPointerCapture(captured.id)) canvas.releasePointerCapture(captured.id);
    canvas.classList.remove('is-dragging', 'is-grabbable');
    scene = nextScene;
    pitchEditing = false;
    const { preset, equation } = scene;
    if (equation) measureEquation();
    field = fieldFor(scene, view);
    pointer = undefined;
    lastTime = 0;
    Object.assign(layers, nextLayers);
    for (const button of document.querySelectorAll('[data-layer]')) {
      button.setAttribute('aria-pressed', String(layers[button.dataset.layer]));
    }
    for (const button of document.querySelectorAll('[data-tool]:not([data-tool=probe])')) {
      const name = button.dataset.tool;
      button.disabled = Boolean(field.isWake || (field.body && placementTools[name]?.kind === 'source'));
    }
    setTool($(`[data-tool="${nextTool}"]`)?.disabled ? 'probe' : nextTool);
    updateObstacleControls();
    updateObstacleList();
    updateAirfoilControls();
    for (const button of document.querySelectorAll('[data-preset]')) {
      button.setAttribute('aria-pressed', button.dataset.preset === preset.id);
    }
    $('#field-name').textContent = preset.name;
    $('#field-type').textContent = equation?.name ?? preset.category;
    $('#flow-dimension').textContent = equation && equation.mode !== 'stream' ? 'Vector field' : 'Incompressible flow';
    $('#field-description').textContent = preset.description;
    $('#note-preset').textContent = preset.name;
    $('#note-detail').textContent = equation && preset.id === 'wake'
      ? 'This field uses your equation around the cylinder from the wake preset. Reload the preset to restore the recorded CFD cycle.' : preset.note;
    updatePlaybackControls();

    const settings = equation ? preset.sliders.filter(({ key }) => key !== 'speed' && key !== 'angle') : [...preset.sliders];
    const showFlowAngle = !equation && (selectedAirfoil || scene.params.angle);
    if (showFlowAngle && settings.some(setting => setting.key === 'speed') && !settings.some(setting => setting.key === 'angle')) {
      settings.splice(settings.findIndex(setting => setting.key === 'speed') + 1, 0, flowAngle);
    }
    const sliders = settings.map(setting => {
      const item = document.createElement('div');
      item.className = 'param';
      const label = document.createElement('label');
      const name = document.createElement('span');
      const amount = document.createElement('output');
      const slider = document.createElement('input');
      const id = `param-${setting.key}`;
      Object.assign(slider, { id, type: 'range', min: setting.min, max: setting.max, step: setting.step, value: scene.params[setting.key] ?? 0 });
      name.id = `${id}-label`;
      name.textContent = setting.label;
      label.htmlFor = id;
      amount.setAttribute('for', id);
      slider.setAttribute('aria-labelledby', name.id);
      label.append(name, amount);
      item.append(label, slider);

      function update() {
        const val = Number(slider.value);
        scene.params[setting.key] = val;
        const fill = (val - setting.min) / (setting.max - setting.min) * 100;
        slider.style.setProperty('--fill', `${fill}%`);
        const valueText = val.toFixed(setting.digits) + (setting.unit ? ` ${setting.unit}` : '');
        amount.textContent = valueText;
        slider.setAttribute('aria-valuetext', valueText);
      }

      update();
      let editing = false;
      slider.addEventListener('input', () => {
        if (Number(slider.value) === (scene.params[setting.key] ?? 0)) return;
        if (!editing) rememberEdit();
        editing = true;
        update();
        if (setting.key === 'angle' || setting.key === 'speed') updateAngleOfAttack();
        dirty = true;
        if (!playing) warmTrails();
        queue();
      });
      for (const event of ['change', 'blur', 'pointercancel']) slider.addEventListener(event, () => { editing = false; });
      return item;
    });
    $('#parameters').replaceChildren(...sliders);
    warmTrails();
    dirty = true;
    queue();
  }

  function resize() {
    const { width, height } = canvas.getBoundingClientRect();
    // Keep the last valid plot while the browser pane is being resized.
    if (width < 64 || height < 64 || (view?.width === width && view.height === height)) return;
    if (obstacleDraft?.pointerId !== undefined) interruptFreehand();
    view = renderer.resize(width, height);
    if (!scene) setPreset(emptyPreset);
    else {
      if (scene.equation) measureEquation();
      warmTrails();
    }
    pointer = undefined;
    dirty = true;
    queue();
  }

  function showProbe() {
    const probe = $('#probe');
    if (!pointer || tool !== 'probe' || drag || obstacleDraft) {
      probe.hidden = true;
      return;
    }
    const p = view.toWorld(pointer.x, pointer.y);
    probe.hidden = false;
    if (field.inside(p.x, p.y)) {
      probe.textContent = field.body ? 'Cylinder interior' : 'Solid interior';
    } else {
      field.velocity(p.x, p.y, sample);
      const s = Math.hypot(sample[0], sample[1]);
      const fixed = n => (Math.abs(n) < .005 ? 0 : n).toFixed(2);
      const spin = field.isWake ? `\nωD/U∞ ${fixed(field.vorticity(p.x, p.y))}` : '';
      const velocity = Number.isFinite(s) ? `u ${fixed(sample[0])}  v ${fixed(sample[1])} m/s\n|V| ${fixed(s)} m/s${spin}` : 'Velocity undefined';
      probe.textContent = `x ${fixed(p.x)}  y ${fixed(p.y)} m\n${velocity}`;
    }
    const left = pointer.x + 13 + probe.offsetWidth < view.width - 4 ? pointer.x + 13 : pointer.x - probe.offsetWidth - 13;
    const top = pointer.y - probe.offsetHeight - 10;
    probe.style.left = `${Math.max(4, left)}px`;
    probe.style.top = `${top > 4 ? top : pointer.y + 14}px`;
  }

  function point(event) {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }

  function inPlot(p) {
    return p.x >= view.left && p.x <= view.right && p.y >= view.top && p.y <= view.bottom;
  }

  function nearby(p) {
    return scene.movable.find(item => Math.hypot(p.x - view.x(item.x), p.y - view.y(item.y)) < 15);
  }

  function constrain(p) {
    return {
      x: Math.min(view.right - 4, Math.max(view.left + 4, p.x)),
      y: Math.min(view.bottom - 4, Math.max(view.top + 4, p.y)),
    };
  }

  const obstacleActions = {
    airfoil: 'Place airfoil',
    wall: 'Place wall',
    draw: 'Draw outline',
    freehand: 'Draw freehand',
    coordinates: 'Place outline',
  };

  function updateObstacleControls(message) {
    const mode = $('#obstacle-mode').value;
    const start = $('#obstacle-start');
    for (const row of document.querySelectorAll('[data-obstacle-mode]')) {
      row.hidden = !row.dataset.obstacleMode.split(' ').includes(mode);
    }
    start.textContent = obstacleActions[mode];
    start.disabled = !!field?.body;
    start.hidden = !!obstacleDraft;
    const finish = $('#obstacle-finish');
    finish.hidden = obstacleDraft?.mode !== 'draw';
    finish.disabled = finish.hidden || obstacleDraft.points.length < 3;
    $('#obstacle-cancel').hidden = !obstacleDraft;
    $('#obstacle-status').textContent = message ?? (field?.body
      ? 'Switch to a field without a preset cylinder to place a solid boundary.'
      : 'Choose a shape to place in the field.');
  }

  function updateObstacleList() {
    const rows = scene.obstacles.map((obstacle, index) => {
      const row = document.createElement('li');
      const label = document.createElement('span');
      const remove = document.createElement('button');
      label.textContent = obstacle.label;
      remove.type = 'button';
      remove.className = 'button';
      remove.textContent = 'Remove';
      remove.setAttribute('aria-label', `Remove ${obstacle.label}`);
      remove.addEventListener('click', () => removeObstacle(scene.obstacles[index]));
      row.append(label, remove);
      return row;
    });
    $('#obstacle-list').replaceChildren(...rows);
  }

  function currentAirfoil() {
    return selectedAirfoil && scene.obstacles.find(item => item.placement?.profile === selectedAirfoil);
  }

  function degrees(value) {
    return `${Number(value.toFixed(1))}°`;
  }

  function updateAngleOfAttack() {
    const airfoil = currentAirfoil();
    if (!airfoil) return;
    const angle = !scene.equation && scene.params.speed > 0
      ? degrees(ObstacleGeometry.angleOfAttack(airfoil, scene.params.angle ?? 0))
      : '—';
    $('#angle-of-attack').textContent = angle;
    $('#pitch-hint').textContent = angle === '—'
      ? 'Positive pitch raises the nose. Angle of attack needs a defined freestream.'
      : 'Positive pitch raises the nose. Angle of attack is measured relative to the freestream.';
  }

  function updatePitchControls(message = '') {
    const airfoil = currentAirfoil();
    const slider = $('#param-pitch');
    slider.valueAsNumber = -airfoil.placement.angleDeg;
    const value = degrees(slider.valueAsNumber);
    const fill = (slider.valueAsNumber - Number(slider.min)) / (Number(slider.max) - Number(slider.min));
    slider.style.setProperty('--fill', `${fill * 100}%`);
    slider.setAttribute('aria-valuetext', value);
    $('#pitch-value').textContent = value;
    const status = $('#pitch-status');
    status.textContent = message;
    status.hidden = !message;
    updateAngleOfAttack();
  }

  function updateAirfoilControls() {
    const foils = scene.obstacles.filter(item => item.placement);
    if (!foils.some(item => item.placement.profile === selectedAirfoil)) {
      selectedAirfoil = foils[0]?.placement.profile;
    }
    $('#airfoil-controls').hidden = foils.length === 0;
    if (!foils.length) return;
    const select = $('#pitch-target');
    select.replaceChildren(...foils.map((item, index) => {
      const label = foils.length > 1 ? `${item.label} · ${index + 1}` : item.label;
      return new Option(label, scene.obstacles.indexOf(item));
    }));
    select.value = String(scene.obstacles.indexOf(currentAirfoil()));
    $('#pitch-target-row').hidden = foils.length < 2;
    updatePitchControls();
  }

  function updateAirfoilPitch() {
    const current = currentAirfoil();
    const pitch = $('#param-pitch').valueAsNumber;
    if (!current || pitch === -current.placement.angleDeg) return;
    let obstacles;
    try {
      const pitched = ObstacleGeometry.rotateAirfoil(current, pitch);
      obstacles = scene.obstacles.map(item => item === current ? pitched : item);
      validateObstacle(pitched, obstacles);
    } catch (error) {
      updatePitchControls(error.message);
      return;
    }
    if (!pitchEditing) {
      rememberEdit();
      renderer.clearParticles();
    }
    pitchEditing = true;
    scene.obstacles = obstacles;
    updatePitchControls();
    dirty = true;
    queue();
  }

  function finishAirfoilPitch() {
    if (!pitchEditing) return;
    pitchEditing = false;
    if (scene.equation) measureEquation();
    if (!playing) warmTrails();
    dirty = true;
    queue();
  }

  function cancelObstacle(message) {
    if (obstacleDraft?.pointerId !== undefined) clearFreehandStroke();
    obstacleDraft = undefined;
    canvas.classList.toggle('is-placing', tool !== 'probe');
    updateObstacleControls(message);
    queue();
  }

  function obstacleNumber(id, label) {
    const input = $(`#obstacle-${id}`);
    const { valueAsNumber: number, min, max } = input;
    if (!Number.isFinite(number) || number < Number(min) || number > Number(max)) {
      throw new Error(`Enter a ${label} from ${min} to ${max}.`);
    }
    return number;
  }

  function startObstacle() {
    if (!field || field.body) return;
    const mode = $('#obstacle-mode').value;
    const draft = { mode, points: [] };
    let message;
    try {
      if (mode === 'wall') {
        draft.thickness = obstacleNumber('thickness', 'wall thickness');
        message = 'Select the first endpoint of the wall.';
      } else if (mode === 'draw') {
        message = 'Select corners in order, then choose Finish outline.';
      } else if (mode === 'freehand') {
        message = 'Drag to sketch a boundary. Release to close the outline.';
      } else {
        draft.profile = mode === 'airfoil'
          ? ObstacleGeometry.naca($('#obstacle-naca').value)
          : ObstacleGeometry.parseCoordinates($('#obstacle-coordinates').value);
        draft.chord = obstacleNumber('chord', 'chord');
        draft.angle = obstacleNumber('angle', 'rotation');
        message = 'Select the center of the shape on the field.';
      }
    } catch (error) {
      updateObstacleControls(error.message);
      return;
    }
    setTool('probe');
    obstacleDraft = draft;
    canvas.classList.add('is-placing');
    canvas.focus({ preventScroll: true });
    updateObstacleControls(message);
  }

  function obstaclePreview() {
    if (!obstacleDraft) return undefined;
    const { mode, points, profile, chord, angle, thickness } = obstacleDraft;
    const target = pointer && view.toWorld(pointer.x, pointer.y);
    if (mode === 'draw') {
      return { points: target ? [...points, target] : points, closed: false, vertices: points };
    }
    if (mode === 'freehand') return { points, closed: false, freehand: true };
    try {
      if (target && mode === 'wall' && points.length) {
        return { points: ObstacleGeometry.wall(points[0], target, thickness).points, closed: true, vertices: points };
      }
      if (target && profile) {
        return { points: ObstacleGeometry.positionProfile(profile, target.x, target.y, chord, angle).points, closed: true };
      }
    } catch {
      // The pointer can temporarily sit directly on the first wall endpoint.
    }
    return { points, closed: false, vertices: points };
  }

  function validateObstacle(obstacle, obstacles) {
    ObstacleGeometry.assertClear(obstacle, obstacles.filter(item => item !== obstacle));
    const boundary = ObstacleFlow.prepare(obstacles);
    if (scene.movable.some(({ x, y }) => boundary.inside(x, y, .09))) {
      throw new Error('Leave a gap around the existing flow elements.');
    }
  }

  function addObstacle(obstacle) {
    const obstacles = [...scene.obstacles, obstacle];
    validateObstacle(obstacle, obstacles);
    const startsFlow = !hasFlow();
    const next = startsFlow
      ? { ...scene, preset: uniformPreset, params: { ...uniformPreset.defaults, count: scene.params.count }, obstacles }
      : { ...scene, obstacles };
    rememberEdit();
    if (obstacle.placement) selectedAirfoil = obstacle.placement.profile;
    applyScene(next, layers);
    updateObstacleControls(startsFlow ? `${obstacle.label} placed. Uniform flow started.` : `${obstacle.label} placed.`);
  }

  function removeObstacle(obstacle) {
    rememberEdit();
    applyScene({ ...scene, obstacles: scene.obstacles.filter(item => item !== obstacle) }, layers, tool);
    updateObstacleControls(`${obstacle.label} removed.`);
  }

  function finishObstacle() {
    if (obstacleDraft?.mode !== 'draw' || obstacleDraft.points.length < 3) return;
    try {
      addObstacle(ObstacleGeometry.polygon(obstacleDraft.points));
    } catch (error) {
      updateObstacleControls(error.message);
    }
  }

  function placeObstaclePoint(p) {
    const target = view.toWorld(p.x, p.y);
    const { mode, points, profile, chord, angle, thickness } = obstacleDraft;
    try {
      if (mode === 'draw') {
        if (points.length >= 3 && Math.hypot(p.x - view.x(points[0].x), p.y - view.y(points[0].y)) < 9) {
          finishObstacle();
        } else if (points.length < ObstacleGeometry.maxVertices) {
          points.push(target);
          updateObstacleControls(`${points.length} corners placed. ${points.length < 3 ? 'Add at least three corners.' : 'Add another or finish the outline.'}`);
        } else {
          updateObstacleControls('Finish this outline or cancel and start again.');
        }
      } else if (mode === 'wall' && !points.length) {
        points.push(target);
        updateObstacleControls('Select the other endpoint of the wall.');
      } else {
        addObstacle(mode === 'wall'
          ? ObstacleGeometry.wall(points[0], target, thickness)
          : ObstacleGeometry.positionProfile(profile, target.x, target.y, chord, angle));
      }
    } catch (error) {
      updateObstacleControls(error.message);
    }
    queue();
  }

  function extendFreehand(p) {
    const world = view.toWorld(p.x, p.y);
    const points = obstacleDraft.points;
    const last = points.at(-1);
    if (last && Math.hypot(world.x - last.x, world.y - last.y) < obstacleDraft.spacing) return;
    points.push(world);
    if (points.length > 512) {
      // Bound both the preview cost and the geometry validation cost on long strokes.
      obstacleDraft.points = points.filter((_, i) => i % 2 === 0);
      obstacleDraft.spacing *= 2;
    }
  }

  function clearFreehandStroke() {
    const id = obstacleDraft.pointerId;
    delete obstacleDraft.pointerId;
    obstacleDraft.points = [];
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }

  function interruptFreehand() {
    clearFreehandStroke();
    updateObstacleControls('Drawing interrupted. Drag to start a new outline.');
    queue();
  }

  function commitFreehand(p) {
    extendFreehand(p);
    const { points } = obstacleDraft;
    clearFreehandStroke();
    const first = points[0];
    // Remove the end of a stroke that returns to or slightly overlaps its start.
    while (points.length > 3 && Math.hypot(points.at(-1).x - first.x, points.at(-1).y - first.y) * view.scale < 8) {
      points.pop();
    }
    try {
      addObstacle(ObstacleGeometry.freehand(points));
    } catch (error) {
      updateObstacleControls(`${error.message} Drag to try again.`);
    }
    queue();
  }

  function placeElement(p) {
    const definition = placementTools[tool];
    if (!definition || field.isWake || (field.body && definition.kind === 'source')) return;
    const target = view.toWorld(p.x, p.y);
    if (field.inside(target.x, target.y, .09)) {
      notice('Place the element outside the solid boundary.');
      return;
    }
    if (scene.movable.filter(item => !item.preset).length >= 12) {
      notice('The field holds 12 added elements. Remove one before placing another.');
      return;
    }
    const { name, kind, strength } = definition;
    rememberEdit();
    scene.movable.push({ ...target, kind, strength, core: .23 });
    notice(`${name} added.`);
    updatePlaybackControls();
    if (!playing) warmTrails();
    dirty = true;
    queue();
  }

  function removeElement(p) {
    const item = nearby(p);
    if (!item) {
      const { x, y } = view.toWorld(p.x, p.y);
      const obstacle = scene.obstacles.find(item => ObstacleGeometry.contains(item, x, y));
      if (obstacle) removeObstacle(obstacle);
      return;
    }
    if (item.preset) return;
    rememberEdit();
    scene.movable.splice(scene.movable.indexOf(item), 1);
    notice('Element removed.');
    updatePlaybackControls();
    if (!playing) warmTrails();
    dirty = true;
    queue();
  }

  canvas.addEventListener('pointerdown', event => {
    const p = point(event);
    if (!inPlot(p) || event.button !== 0) return;
    pointer = p;
    if (obstacleDraft) {
      if (obstacleDraft.mode === 'freehand') {
        if (!event.isPrimary || obstacleDraft.pointerId !== undefined) return;
        obstacleDraft.pointerId = event.pointerId;
        obstacleDraft.spacing = 2.5 / view.scale;
        canvas.setPointerCapture(event.pointerId);
        extendFreehand(p);
        queue();
      } else if (event.detail < 2) {
        placeObstaclePoint(p);
      }
      return;
    }
    if (tool === 'remove') {
      removeElement(p);
      return;
    }
    const item = nearby(p);
    if (item) {
      drag = { item, id: event.pointerId, offsetX: p.x - view.x(item.x), offsetY: p.y - view.y(item.y) };
      canvas.setPointerCapture(event.pointerId);
      canvas.classList.add('is-dragging');
    } else if (tool !== 'probe') {
      placeElement(p);
    }
    queue();
  });
  canvas.addEventListener('pointermove', event => {
    const p = point(event);
    pointer = inPlot(p) ? p : undefined;
    canvas.classList.toggle('is-grabbable', !obstacleDraft && !!pointer && !!nearby(p));
    if (event.pointerId === obstacleDraft?.pointerId) {
      for (const sample of event.getCoalescedEvents?.() ?? []) extendFreehand(constrain(point(sample)));
      extendFreehand(constrain(p));
    }
    if (drag && event.pointerId === drag.id) {
      const pixel = constrain({ x: p.x - drag.offsetX, y: p.y - drag.offsetY });
      const target = view.toWorld(pixel.x, pixel.y);
      if (!field.inside(target.x, target.y, .09) && (target.x !== drag.item.x || target.y !== drag.item.y)) {
        if (!drag.recorded) rememberEdit();
        drag.recorded = true;
        Object.assign(drag.item, target);
        dirty = true;
      }
    }
    queue();
  });
  canvas.addEventListener('pointerup', event => {
    if (event.pointerId === obstacleDraft?.pointerId) commitFreehand(constrain(point(event)));
  });
  canvas.addEventListener('pointercancel', event => {
    if (event.pointerId === obstacleDraft?.pointerId) interruptFreehand();
  });
  canvas.addEventListener('lostpointercapture', event => {
    if (event.pointerId === obstacleDraft?.pointerId) interruptFreehand();
    if (drag && !playing) warmTrails();
    drag = undefined;
    canvas.classList.remove('is-dragging');
    queue();
  });
  canvas.addEventListener('pointerleave', () => {
    pointer = undefined;
    queue();
  });
  canvas.addEventListener('dblclick', event => {
    const p = point(event);
    if (!obstacleDraft && nearby(p)) removeElement(p);
  });
  canvas.addEventListener('keydown', event => {
    const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const direction = directions[event.key];
    if (direction) {
      event.preventDefault();
      const p = pointer ?? { x: view.cx, y: view.cy };
      const step = event.shiftKey ? 18 : 5;
      pointer = constrain({ x: p.x + direction[0] * step, y: p.y + direction[1] * step });
      queue();
    } else if (event.key === 'Enter') {
      pointer ??= { x: view.cx, y: view.cy };
      if (obstacleDraft) {
        if (obstacleDraft.mode === 'freehand') return;
        if (event.shiftKey && obstacleDraft.mode === 'draw') finishObstacle();
        else placeObstaclePoint(pointer);
      } else if (tool === 'remove') removeElement(pointer);
      else if (tool !== 'probe') placeElement(pointer);
      else {
        showProbe();
        announce($('#probe').textContent.replaceAll('\n', ', '));
      }
      queue();
    } else if (event.key === 'Delete' && pointer && !obstacleDraft) removeElement(pointer);
  });
  canvas.addEventListener('blur', () => {
    pointer = undefined;
    queue();
  });

  function saveFile(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function download() {
    const output = document.createElement('canvas');
    output.width = canvas.width;
    output.height = canvas.height;
    const ctx = output.getContext('2d');
    renderer.compose(field, layers);
    ctx.drawImage(canvas, 0, 0);
    renderer.compose(field, layers, pointer, obstaclePreview());
    output.toBlob(blob => {
      if (!blob) {
        notice('The PNG could not be created.');
        return;
      }
      saveFile(blob, `vortex-lab-${scene.preset.id}.png`);
    }, 'image/png');
  }

  async function downloadAnimation() {
    if (exportingAnimation || !view || !hasFlow()) return;
    exportingAnimation = true;
    exportController = new AbortController();
    setExportControlsDisabled(true);
    const format = animationFormat.value;
    const framesPerSecond = Number(animationFps.value);
    const durationSeconds = Number(animationDuration.value);
    const height = Number(animationResolution.value);
    const quality = animationQuality.value;
    const label = format === 'webp' ? 'WebP' : format === 'webm' ? 'WebM' : 'GIF';
    gifStatus.hidden = false;
    gifStatus.textContent = `Preparing ${label}…`;
    animationProgress.hidden = false;
    animationProgress.max = framesPerSecond * durationSeconds;
    animationProgress.value = 0;
    try {
      const simulation = snapshot();
      const output = document.createElement('canvas');
      // Fixed 16:9 logical framing, with every vector layer drawn directly at the selected pixel resolution.
      // A local PRNG makes particle initialization and respawning repeatable without affecting the live view.
      let seed = 0x9e3779b9;
      const random = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
      const exportRenderer = VortexPlot.createRenderer(output, random);
      simulation.view = exportRenderer.resize(1152, 648, height / 648);
      simulation.renderer = exportRenderer;
      simulation.field = fieldFor(simulation.scene, simulation.view);
      exportRenderer.setStreamlineScale(streamlineWidth.valueAsNumber / 100);
      const exportRate = rate, speedLimit = limit(), vectorColorMode = vectorColor.value;
      const palette = VortexTheme.palette;
      const animateContours = (simulation.field.isWake || simulation.scene.equation?.dynamic) && animatedLayers(simulation.field, simulation.layers);
      if (simulation.layers.particles) {
        for (let i = 0; i < 11; i++) exportRenderer.advance(simulation.field, simulation.scene.params.count, .022, speedLimit);
      }
      let mode = '';
      const draw = (frame, fps) => {
        if (VortexTheme.palette !== palette) throw new Error('The theme changed. Export again with the new colors.');
        if (frame) simulation.field = advanceFlow(simulation, exportRate / fps, speedLimit);
        if (!frame || animateContours) exportRenderer.plotField(simulation.field, simulation.layers, speedLimit, vectorColorMode);
        exportRenderer.compose(simulation.field, simulation.layers);
      };
      const progress = (done, total) => {
        animationProgress.value = done;
        if (done === total) gifStatus.textContent = `Finishing ${label}…`;
        else if (done === 1 || done % 6 === 0) gifStatus.textContent = `Rendering ${label} ${done}/${total}${mode ? ' · ' + mode : ''}…`;
      };
      const encode = format === 'gif' ? VortexGif.encode : format === 'webp' ? VortexAnimation.encodeWebP : VortexAnimation.encodeWebM;
      const blob = await encode(output, draw, progress, { framesPerSecond, durationSeconds, quality, signal: exportController.signal, onMode: value => { mode = value; } });
      if (exportController.signal.aborted) throw new DOMException('Export cancelled.', 'AbortError');
      const name = (animationButton.dataset.exportName || simulation.scene.preset.id).replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 60);
      saveFile(blob, `vortex-lab-${name}-${height}p-${framesPerSecond}fps-${durationSeconds}s.${format}`);
      gifStatus.textContent = `${label} ready · ${(blob.size / 1048576).toFixed(1)} MiB${mode ? ' · ' + mode : ''}`;
      announce(`${label} ready.`);
    } catch (error) {
      gifStatus.textContent = error.name === 'AbortError' ? 'Export cancelled.' : error.message || 'The animation could not be created.';
    } finally {
      exportingAnimation = false;
      exportController = undefined;
      delete animationButton.dataset.exportName;
      animationProgress.hidden = true;
      setExportControlsDisabled(!hasFlow());
    }
  }

  for (const preset of presets) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'preset-card';
    button.dataset.preset = preset.id;
    const preview = document.createElement('canvas');
    preview.width = preview.height = 86;
    preview.setAttribute('aria-hidden', 'true');
    const title = document.createElement('span');
    title.textContent = preset.name;
    const caption = document.createElement('small');
    caption.textContent = preset.caption;
    title.append(caption);
    button.append(preview, title);
    $('#presets').append(button);
    VortexPlot.thumbnail(preview, preset);
    button.addEventListener('click', () => {
      setPreset(preset);
      announce(`${preset.name} loaded.`);
    });
  }

  try {
    const savedWidth = Number(localStorage.getItem(streamlineWidthStorageKey));
    if (savedWidth >= Number(streamlineWidth.min) && savedWidth <= Number(streamlineWidth.max)) {
      streamlineWidth.valueAsNumber = savedWidth;
    }
  } catch { /* The slider also works without storage. */ }
  streamlineWidth.addEventListener('input', updateStreamlineWidth);
  streamlineWidth.addEventListener('change', () => {
    try { localStorage.setItem(streamlineWidthStorageKey, streamlineWidth.value); }
    catch { /* The slider also works without storage. */ }
  });
  updateStreamlineWidth();

  vectorColor.addEventListener('change', () => {
    dirty = true;
    queue();
  });
  for (const button of document.querySelectorAll('[data-layer]')) {
    button.addEventListener('click', () => {
      const layer = button.dataset.layer;
      rememberEdit();
      layers[layer] = !layers[layer];
      button.setAttribute('aria-pressed', layers[layer]);
      if (layer === 'particles' && layers.particles) warmTrails();
      dirty = true;
      queue();
    });
  }
  for (const button of document.querySelectorAll('[data-tool]')) {
    button.addEventListener('click', () => setTool(button.dataset.tool));
  }
  $('#obstacle-mode').addEventListener('change', () => cancelObstacle());
  $('#obstacle-start').addEventListener('click', startObstacle);
  $('#obstacle-finish').addEventListener('click', finishObstacle);
  $('#obstacle-cancel').addEventListener('click', () => cancelObstacle('Placement canceled.'));
  $('#obstacle-tools').addEventListener('toggle', event => {
    if (!event.currentTarget.open && obstacleDraft) cancelObstacle();
  });
  $('#pitch-target').addEventListener('change', event => {
    finishAirfoilPitch();
    selectedAirfoil = scene.obstacles[Number(event.target.value)].placement.profile;
    updatePitchControls();
  });
  $('#param-pitch').addEventListener('input', updateAirfoilPitch);
  for (const event of ['change', 'blur', 'pointerup', 'pointercancel']) {
    $('#param-pitch').addEventListener(event, finishAirfoilPitch);
  }

  const equationModes = {
    velocity: {
      name: 'Velocity components', label: 'u(x, y, t)',
      examples: [['Solid-body rotation', '-y', 'x'], ['Oscillating shear', '1.4 + 0.8*sin(y + t)', '0'], ['Saddle point', 'x', '-y']],
    },
    stream: {
      name: 'Streamfunction', label: 'ψ(x, y, t)',
      examples: [['Cellular flow', 'sin(x)*sin(y)'], ['Uniform stream and vortex', 'y - 0.9*ln(x^2 + y^2 + 0.2)']],
    },
    potential: {
      name: 'Velocity potential', label: 'φ(x, y, t)',
      examples: [['Extensional flow', '0.5*(x^2 - y^2)'], ['Uniform stream', '1.5*x + 0.6*y']],
    },
  };
  const equationDialog = $('#equations');
  const modeSelect = $('#equation-mode');
  const exampleSelect = $('#equation-example');
  const firstInput = $('#equation-first');
  const secondInput = $('#equation-second');
  const equationError = $('#equation-error');
  const drafts = {};

  function setEquationMode(mode) {
    const config = equationModes[mode];
    const draft = drafts[mode] ?? { example: '0', first: config.examples[0][1], second: config.examples[0][2] ?? '' };
    drafts[mode] = draft;
    $('#equation-first-label').textContent = config.label;
    $('#equation-second-row').hidden = mode !== 'velocity';
    exampleSelect.replaceChildren(new Option('Custom equation', ''), ...config.examples.map(([name], i) => new Option(name, i)));
    exampleSelect.value = draft.example;
    firstInput.value = draft.first;
    secondInput.value = draft.second;
    equationError.hidden = true;
  }

  setEquationMode(modeSelect.value);
  modeSelect.addEventListener('change', () => setEquationMode(modeSelect.value));
  exampleSelect.addEventListener('change', () => {
    const selected = exampleSelect.value;
    const draft = drafts[modeSelect.value];
    draft.example = selected;
    if (selected !== '') {
      const [, first, second = ''] = equationModes[modeSelect.value].examples[Number(selected)];
      draft.first = first;
      draft.second = second;
      setEquationMode(modeSelect.value);
    }
  });
  for (const input of [firstInput, secondInput]) {
    input.addEventListener('input', () => {
      Object.assign(drafts[modeSelect.value], { example: '', first: firstInput.value, second: secondInput.value });
      exampleSelect.value = '';
      equationError.hidden = true;
    });
  }
  $('#equations-open').addEventListener('click', () => {
    if (scene.equation) {
      const { mode, first, second } = scene.equation;
      const draft = drafts[mode];
      if (draft?.first !== first || draft?.second !== second) drafts[mode] = { example: '', first, second };
      modeSelect.value = mode;
      setEquationMode(mode);
    }
    equationDialog.showModal();
  });
  $('#equations-close').addEventListener('click', () => equationDialog.close());
  $('#equation-form').addEventListener('submit', event => {
    event.preventDefault();
    const mode = modeSelect.value;
    let equation;
    try {
      equation = FlowEquations.parseField(mode, firstInput.value, secondInput.value);
    } catch (error) {
      equationError.textContent = error.message;
      equationError.hidden = false;
      return;
    }
    const first = firstInput.value;
    const second = secondInput.value;
    if (scene.equation?.mode !== mode || scene.equation.first !== first || scene.equation.second !== second) {
      rememberEdit();
      const preset = scene.preset === emptyPreset ? customPreset : scene.preset;
      const next = { ...scene, preset, equation: { ...equation, mode, name: equationModes[mode].name, first, second }, time: 0, wakeTime: 0 };
      applyScene(next, field.isWake ? { ...layers, pressure: false } : layers, tool);
    }
    equationDialog.close();
    announce('Equation field plotted.');
  });

  $('#equation-view').addEventListener('toggle', event => {
    if (event.currentTarget.open) updateEquationView();
  });

  const undo = () => restoreEdit(undoStack, redoStack, 'Edit undone.');
  const redo = () => restoreEdit(redoStack, undoStack, 'Edit redone.');
  $('#undo').addEventListener('click', undo);
  $('#redo').addEventListener('click', redo);

  $('#play').addEventListener('click', () => setPlaying(!playing));
  $('#step').addEventListener('click', () => {
    setPlaying(false);
    field = fieldFor(scene, view);
    advanceTime(stepSeconds);
    dirty = true;
  });
  function resetPreset() {
    setPreset(scene.preset, scene.equation);
    announce(`${scene.preset.name} reset.`);
  }
  $('#reset').addEventListener('click', () => {
    resetPreset();
  });
  $('#playback-rate').addEventListener('change', event => { rate = Number(event.target.value); });
  $('#export').addEventListener('click', download);
  animationButton.addEventListener('click', downloadAnimation);
  animationCancel.addEventListener('click', () => exportController?.abort());
  for (const input of animationInputs) input.addEventListener('change', updateAnimationOptions);
  animationFormat.addEventListener('change', () => {
    if (animationFormat.value === 'gif' && animationFps.value === '60') animationFps.value = '50';
    updateAnimationOptions();
  });
  updateAnimationOptions();
  VortexAnimation.supportsLosslessWebP().then(supported => { losslessWebP = supported; updateAnimationOptions(); });
  $('#notes-open').addEventListener('click', () => $('#notes').showModal());
  $('#notes').addEventListener('click', event => {
    if (event.target === $('#notes')) $('#notes').close();
  });
  document.addEventListener('keydown', event => {
    if ($('dialog[open]') || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === 'escape' && obstacleDraft) {
      event.preventDefault();
      cancelObstacle('Placement canceled.');
      $('#obstacle-start').focus();
      return;
    }
    if (event.ctrlKey || event.metaKey) {
      if (event.target.closest?.('input:not([type=range]), textarea, [contenteditable]')) return;
      if (key === 'z' || (key === 'y' && !event.shiftKey)) {
        event.preventDefault();
        if (!event.repeat) {
          if (key === 'y' || event.shiftKey) redo();
          else undo();
        }
      }
      return;
    }
    if (event.target.closest?.('button, input, select, summary, textarea, a') || event.repeat) return;
    if (event.code === 'Space') {
      event.preventDefault();
      setPlaying(!playing);
    }
    if (key === 'r') resetPreset();
  });
  new ResizeObserver(resize).observe(plot);
  resize();
  updateHistoryControls();
  VortexTheme.init(() => {
    const particlesChanged = renderer.refreshTheme();
    if (particlesChanged && !playing && view) warmTrails();
    for (const preset of presets) VortexPlot.thumbnail($(`[data-preset="${preset.id}"] canvas`), preset);
    dirty = true;
    queue();
  });
})();
