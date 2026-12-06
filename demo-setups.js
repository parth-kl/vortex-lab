/* Vortex Lab demo batch. Runs on the updated Vortex Lab page only.
   Paste this file into the page's developer console, then run:
       await vortexDemos.exportAll()
   Or preview a scene: await vortexDemos.preview('wake')
   Or export one: await vortexDemos.exportOne('wake')
   Uses the app's actual controls and native animation export panel, not a separate renderer.
   For the updated animation export panel. Changes the current scene and view settings. */
(() => {
  'use strict';
  if (!document.querySelector('#animation-export') || !document.querySelector('#field')) {
    throw new Error('Open the Vortex Lab page before running this script.');
  }
  const $ = s => {
    const el = document.querySelector(s);
    if (!el) throw new Error(`Missing Vortex Lab control: ${s}`);
    return el;
  };
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const paint = async () => {
    await new Promise(resolve => requestAnimationFrame(resolve));
    await new Promise(resolve => requestAnimationFrame(resolve));
    await sleep(100);
  };
  function click(s) {
    const el = $(s);
    if (el.disabled) throw new Error(`Disabled control: ${s}`);
    el.click();
  }
  function set(s, value) {
    const el = $(s);
    el.value = String(value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function param(key, value) { set(`#param-${key}`, value); }
  function layers(on) {
    for (const key of ['particles', 'streamlines', 'vectors', 'pressure']) {
      const selector = `[data-layer="${key}"]`;
      if (($(selector).getAttribute('aria-pressed') === 'true') !== on.includes(key)) click(selector);
    }
  }
  function pause() {
    if (!$('#play').disabled && $('#play-label').textContent.trim() === 'Pause') click('#play');
  }
  async function base(preset, palette, rate, width) {
    if (!$('#animation-cancel').hidden) throw new Error('Another animation export is in progress.');
    click('#tab-field');
    click('[data-preset="empty"]');
    if (preset !== 'empty') click(`[data-preset="${preset}"]`);
    pause();
    set('#theme-preset', palette);
    set('#streamline-width', width);
    set('#playback-rate', rate);
    await paint();
  }
  // Convert world coordinates to the canvas using the app's own render dimensions.
  function place(x, y) {
    const canvas = $('#field');
    const b = canvas.getBoundingClientRect();
    const compact = b.width < 650;
    const left = compact ? 22 : 34, right = b.width - (compact ? 8 : 14);
    const top = 10, bottom = b.height - 23;
    const span = b.width < 300 ? 8.5 : compact ? 11.8 : 16.7;
    const scale = Math.min((right-left)/span, (bottom-top)/6.5);
    const px = (left+right)/2 + x*scale, py = (top+bottom)/2 - y*scale;
    if (px <= left || px >= right || py <= top || py >= bottom) throw new Error('Canvas too small for placement. Maximize the browser.');
    canvas.dispatchEvent(new PointerEvent('pointermove', {clientX:b.left+px,clientY:b.top+py,pointerId:1,pointerType:'mouse'}));
    canvas.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter',bubbles:true,cancelable:true}));
    canvas.dispatchEvent(new PointerEvent('pointerleave'));
  }
  async function foil(naca, chord, angle, x, y) {
    click('#tab-build');
    $('#obstacle-tools').open = true;
    set('#obstacle-mode','airfoil');
    set('#obstacle-naca',naca);
    set('#obstacle-chord',chord);
    set('#obstacle-angle',angle);
    await paint();
    const count = $('#obstacle-list').children.length;
    click('#obstacle-start');
    place(x,y);
    if ($('#obstacle-list').children.length !== count+1) throw new Error($('#obstacle-status').textContent);
    await paint();
  }
  async function vortex(kind, x, y) {
    click('#tab-build');
    click(`[data-tool="${kind}"]`);
    place(x,y);
    click('[data-tool="probe"]');
    await paint();
  }
  async function equation(psi) {
    click('#equations-open');
    set('#equation-mode','stream');
    set('#equation-first',psi);
    $('#equation-form').requestSubmit();
    if ($('#equations').open) throw new Error($('#equation-error').textContent || 'Equation rejected.');
    pause();
    await paint();
  }
  const demos = {
    wake: { title:'01 — von Karman vortex street', filename:'vortex-lab-wake.gif', setup: async () => {
      await base('wake','midnight',1,85);
      param('radius',.65); param('speed',2.5); param('count',700);
      layers(['pressure','streamlines']);
    }},
    airfoil: { title:'02 — NACA 2412 pressure field', filename:'vortex-lab-uniform.gif', setup: async () => {
      await base('uniform','midnight',1,125);
      param('speed',2.3); param('angle',0); param('count',650);
      await foil('2412',6.5,-8,0,0);
      layers(['particles','streamlines','pressure']);
    }},
    tandem: { title:'03 — Tandem airfoil interaction', filename:'vortex-lab-uniform.gif', setup: async () => {
      await base('uniform','glacier',1,110);
      param('speed',2.15); param('angle',0); param('count',650);
      await foil('2412',5,-7,-2.9,.95);
      await foil('0012',3.4,-5,2.65,-.75);
      layers(['particles','streamlines']);
    }},
    dipole: { title:'04 — Counter-rotating vortex pair', filename:'vortex-lab-empty.gif', setup: async () => {
      await base('empty','orchid',1,115);
      param('count',1000);
      await vortex('negative',0,1.05);
      pause();
      await vortex('positive',0,-1.05);
      layers(['particles','streamlines','pressure']);
    }},
    cellular: { title:'05 — Taylor–Green cellular flow', filename:'vortex-lab-equation.gif', setup: async () => {
      await base('empty','midnight',1,105);
      await equation('2.5*sin(0.72*x)*sin(0.72*y)');
      param('count',800);
      layers(['particles','streamlines','pressure']);
    }},
    oscillating: { title:'07 — Oscillating cellular flow', filename:'vortex-lab-equation.gif', setup: async () => {
      await base('empty','glacier',1,125);
      await equation('2.5*sin(0.72*x + 0.75*sin(2*pi*t/3))*sin(0.72*y)');
      param('count',700);
      layers(['particles','streamlines','pressure']);
    }},
    lifting: { title:'06 — Circulation and the Magnus effect', filename:'vortex-lab-lifting.gif', setup: async () => {
      await base('lifting','paper',1,100);
      param('speed',1.8); param('radius',1.4); param('strength',-21); param('count',550);
      layers(['particles','streamlines','pressure']);
    }}
  };
  let busy = false;
  async function preview(id) {
    if (!demos[id]) throw new Error(`Choose one of: ${Object.keys(demos).join(', ')}`);
    await demos[id].setup();
    pause();
    click('#tab-view');
    await paint();
    console.info(`${demos[id].title} ready. Press Play for a live preview, or open Animation export.`);
  }
  // Defaults: README-friendly 720p60 WebP. Change the options for a native video or larger image.
  const defaults = { format: 'webp', resolution: 720, fps: 60, duration: 3, quality: 'high' };
  async function exportOne(id, options = {}) {
    if (busy) throw new Error('A batch export is already in progress.');
    busy = true;
    try { await runOne(id, options); } finally { busy = false; }
  }
  async function runOne(id, options) {
    await preview(id);
    const o = { ...defaults, ...options };
    $('#animation-panel').open = true;
    set('#animation-format', o.format);
    set('#animation-resolution', o.resolution);
    set('#gif-fps', o.fps);
    set('#animation-duration', o.duration);
    set('#animation-quality', o.quality);
    if ([$('#animation-format').value, $('#animation-resolution').value, $('#gif-fps').value, $('#animation-duration').value, $('#animation-quality').value].join('/') !== [o.format, o.resolution, o.fps, o.duration, o.quality].join('/')) throw new Error('Unsupported animation export options.');
    if ($('#animation-quality').selectedOptions[0].disabled) throw new Error('Selected quality is not available in this browser.');
    $('#animation-export').dataset.exportName = id;
    click('#animation-export');
    while (!$('#animation-cancel').hidden) await sleep(200);
    const status = $('#gif-status').textContent;
    if (!/^(WebP|WebM|GIF) ready/.test(status)) throw new Error(status);
    console.info(`${demos[id].title}: ${status}`);
  }
  async function exportAll(ids = Object.keys(demos), options = {}) {
    if (busy) throw new Error('A batch export is already in progress.');
    busy = true;
    try { for (const id of ids) await runOne(id, options); }
    finally { busy = false; }
    console.info('Batch complete. Check your browser Downloads folder.');
  }
  window.vortexDemos = { preview, exportOne, exportAll, list: () => console.table(Object.entries(demos).map(([id,d])=>({id,title:d.title,filename:`vortex-lab-${id}-720p-60fps-3s.webp`}))) };
  window.vortexDemos.list();
  console.info('Run await vortexDemos.exportAll() for 720p60 WebP, or await vortexDemos.exportOne("wake", {format:"webm", resolution:1080}) for native 1080p60 WebM.');
})();
