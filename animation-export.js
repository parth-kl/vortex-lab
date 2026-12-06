/* Offline animated WebP and WebM export. No real-time recording or frame interpolation. */
(() => {
  'use strict';
  const ascii = s => new TextEncoder().encode(s);
  const bytes = (...values) => Uint8Array.of(...values);
  const concat = parts => {
    const result = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let offset = 0;
    for (const p of parts) { result.set(p, offset); offset += p.length; }
    return result;
  };
  const le = (n, count) => Uint8Array.from({ length: count }, (_, i) => Math.floor(n / 256 ** i) & 255);
  const be = (n, count) => le(n, count).reverse();
  const text = (b, pos, len) => String.fromCharCode(...b.subarray(pos, pos + len));
  const budget = 384 * 1024 * 1024;
  const qualityValue = { low: .65, medium: .84, high: .96, lossless: 1 };
  const yieldUI = () => new Promise(resolve => setTimeout(resolve, 0));
  function check(signal) { if (signal?.aborted) throw new DOMException('Export cancelled.', 'AbortError'); }
  function canvasWebP(canvas, quality) {
    return new Promise((resolve, reject) => canvas.toBlob(blob => {
      if (!blob || blob.type !== 'image/webp') reject(new Error('This browser does not support canvas WebP encoding. Try a current Chromium browser.'));
      else resolve(blob);
    }, 'image/webp', quality));
  }
  async function webpFrame(canvas, quality) {
    const data = new Uint8Array(await (await canvasWebP(canvas, quality)).arrayBuffer());
    if (text(data, 0, 4) !== 'RIFF' || text(data, 8, 4) !== 'WEBP') throw new Error('Invalid WebP frame.');
    const view = new DataView(data.buffer);
    for (let p = 12; p + 8 <= data.length;) {
      const tag = text(data, p, 4), size = view.getUint32(p + 4, true);
      if (p + 8 + size > data.length) throw new Error('Incomplete WebP frame.');
      if (tag === 'VP8 ' || tag === 'VP8L') return { tag, payload: data.slice(p + 8, p + 8 + size) };
      p += 8 + size + (size & 1);
    }
    throw new Error('No WebP image bitstream found.');
  }
  async function supportsLosslessWebP() {
    try {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 4;
      const ctx = canvas.getContext('2d', { alpha: false }); ctx.fillStyle = '#123456'; ctx.fillRect(0,0,4,4);
      return (await webpFrame(canvas, 1)).tag === 'VP8L';
    } catch { return false; }
  }
  function riffChunk(tag, payload) {
    return [ascii(tag), le(payload.length, 4), payload, ...(payload.length & 1 ? [bytes(0)] : [])];
  }
  async function encodeWebP(canvas, draw, progress, options) {
    const { framesPerSecond: fps, durationSeconds: duration, quality, signal } = options;
    const n = Math.round(fps * duration);
    const width = canvas.width, height = canvas.height;
    const parts = [
      ...riffChunk('VP8X', concat([bytes(2, 0, 0, 0), le(width - 1, 3), le(height - 1, 3)])),
      ...riffChunk('ANIM', bytes(0, 0, 0, 255, 0, 0)), // infinite loop
    ];
    let size = parts.reduce((s, p) => s + p.length, 4);
    for (let i = 0; i < n; i++) {
      check(signal); await yieldUI(); draw(i, fps);
      const { tag, payload } = await webpFrame(canvas, qualityValue[quality]);
      check(signal);
      if (quality === 'lossless' && tag !== 'VP8L') throw new Error('Browser did not return a lossless WebP bitstream. Choose High instead.');
      const delay = Math.round((i + 1) * 1000 / fps) - Math.round(i * 1000 / fps);
      const header = concat([le(0, 3), le(0, 3), le(width - 1, 3), le(height - 1, 3), le(delay, 3), bytes(2)]);
      const frame = riffChunk('ANMF', concat([header, ...riffChunk(tag, payload)]));
      size += frame.reduce((s, p) => s + p.length, 0);
      if (size > budget) throw new Error('Animation exceeds the 384 MiB export limit. Reduce resolution, quality or duration.');
      parts.push(...frame);
      progress(i + 1, n);
    }
    return new Blob([ascii('RIFF'), le(size, 4), ascii('WEBP'), ...parts], { type: 'image/webp' });
  }

  // Minimal WebM/EBML muxer for a single VP8 or VP9 video track. A fine 0.1 ms
  // timecode scale preserves 60 Hz pacing. Keyframes start new clusters.
  // Known segment size and explicit duration aid browser playback.
  const id = hex => Uint8Array.from(hex.match(/../g), h => parseInt(h, 16));
  function vint(n) {
    for (let len = 1; len <= 7; len++) {
      if (n < 2 ** (7 * len) - 1) {
        const v = be(n, len); v[0] |= 1 << (8 - len); return v;
      }
    }
    throw new Error('EBML element too large.');
  }
  function element(hex, parts) {
    const payload = Array.isArray(parts) ? parts.flat(Infinity) : [parts];
    return [id(hex), vint(payload.reduce((n, p) => n + p.length, 0)), ...payload];
  }
  function uint(hex, n) {
    let len = 1; while (n >= 256 ** len) len++;
    return element(hex, be(n, len));
  }
  function str(hex, value) { return element(hex, ascii(value)); }
  function float(hex, n) { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, n); return element(hex, b); }
  function createWebMMuxer(width, height, fps, frameCount, codec) {
    const clusters = [];
    let blocks = [], clusterTick = 0, count = 0, size = 0, lastTick = -1;
    function flushCluster() {
      if (!blocks.length) return;
      clusters.push(...element('1F43B675', [uint('E7', clusterTick), blocks])); blocks = [];
    }
    function add(payload, timestampUs, key) {
      const tick = Math.round(timestampUs / 100);
      if (tick <= lastTick) throw new Error('Encoder returned non-monotonic frame timestamps.');
      if (!blocks.length || key || tick - clusterTick > 30000) { flushCluster(); clusterTick = tick; }
      if (!count && !key) throw new Error('WebM must start with a keyframe.');
      const offset = tick - clusterTick;
      const block = element('A3', [bytes(0x81), be(offset, 2), bytes(key ? 0x80 : 0), payload]);
      blocks.push(...block);
      size += payload.length + 16; count++; lastTick = tick;
      if (size > budget) throw new Error('Animation exceeds the 384 MiB export limit. Reduce resolution, quality or duration.');
    }
    function finish() {
      if (count !== frameCount) throw new Error(`Encoder produced ${count} of ${frameCount} requested frames. Export aborted rather than silently dropping frames.`);
      flushCluster();
      const header = element('1A45DFA3', [uint('4286',1), uint('42F7',1), uint('42F2',4), uint('42F3',8), str('4282','webm'), uint('4287',4), uint('4285',2)]);
      const info = element('1549A966', [uint('2AD7B1',100000), float('4489',frameCount * 10000 / fps), str('4D80','Vortex Lab'), str('5741','Vortex Lab')]);
      const track = element('AE', [uint('D7',1), uint('73C5',1), uint('83',1), uint('9C',0), str('86',codec), uint('23E383',Math.round(1e9/fps)), element('E0',[uint('B0',width),uint('BA',height)])]);
      const segment = element('18538067', [info, element('1654AE6B',track), clusters]);
      return new Blob([...header,...segment], { type:'video/webm' });
    }
    return { add, finish };
  }
  async function selectVideoConfig(width,height,fps,quality) {
    if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null;
    const factor = { low: .045, medium: .085, high: .17 }[quality] ?? .17;
    const bitrate = Math.min(120e6, Math.max(800000, Math.round(width * height * fps * factor)));
    for (const [codec, webmCodec] of [['vp09.00.51.08','V_VP9'],['vp8','V_VP8']]) {
      const config = { codec, width, height, bitrate, framerate: fps, latencyMode:'quality', hardwareAcceleration:'no-preference', bitrateMode:'variable' };
      try { if ((await VideoEncoder.isConfigSupported(config)).supported) return { config, webmCodec }; } catch { /* try next */ }
    }
    return null;
  }
  async function encodeWebM(canvas, draw, progress, options) {
    const { framesPerSecond:fps, durationSeconds:duration, quality, signal, onMode = () => {} } = options;
    const n = Math.round(fps * duration), width = canvas.width, height = canvas.height;
    const selected = await selectVideoConfig(width,height,fps,quality);
    check(signal);
    if (!selected) {
      // Each browser-encoded lossy WebP contains a complete VP8 keyframe. Use
      // those original pixels directly as WebM intra frames, without recording
      // or resampling the timeline. Larger than interframe VP9, but exact FPS.
      onMode('VP8 · frame-by-frame fallback');
      const mux = createWebMMuxer(width,height,fps,n,'V_VP8');
      for(let i=0;i<n;i++) {
        check(signal); await yieldUI(); draw(i,fps);
        const { tag, payload } = await webpFrame(canvas, qualityValue[quality]);
        check(signal);
        if(tag !== 'VP8 ') throw new Error('WebM fallback requires lossy VP8 WebP encoding. Use a WebCodecs-capable browser.');
        mux.add(payload, Math.round(i*1e6/fps), true); progress(i+1,n);
      }
      return mux.finish();
    }
    onMode(selected.webmCodec === 'V_VP9' ? 'VP9 · WebCodecs' : 'VP8 · WebCodecs');
    const mux = createWebMMuxer(width,height,fps,n,selected.webmCodec);
    let failure;
    const encoder = new VideoEncoder({
      output(chunk) {
        if(failure) return;
        try { const payload = new Uint8Array(chunk.byteLength); chunk.copyTo(payload); mux.add(payload,chunk.timestamp,chunk.type === 'key'); }
        catch(error) { failure = error; }
      },
      error(error) { failure = error; }
    });
    try {
      encoder.configure(selected.config);
      for(let i=0;i<n;i++) {
        check(signal); if(failure) throw failure;
        while(encoder.encodeQueueSize > 4) { await yieldUI(); check(signal); if(failure) throw failure; }
        await yieldUI(); check(signal); draw(i,fps);
        const timestamp = Math.round(i*1e6/fps);
        const frame = new VideoFrame(canvas,{timestamp,duration:Math.round((i+1)*1e6/fps)-timestamp});
        try { encoder.encode(frame,{keyFrame:i%fps===0}); } finally { frame.close(); }
        progress(i+1,n);
      }
      await encoder.flush(); check(signal); if(failure) throw failure;
      return mux.finish();
    } finally { if(encoder.state !== 'closed') encoder.close(); }
  }
  globalThis.VortexAnimation = { encodeWebP, encodeWebM, supportsLosslessWebP };
})();
