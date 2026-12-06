/* Render and encode a short, looping GIF with one frame in flight. */
(() => {
  const supportedFrameRates = [12, 25, 30, 50, 60];
  const defaultFrameRate = 50;

  function loadScript(path) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = path;
      script.onload = resolve;
      script.onerror = () => reject(new Error('The GIF encoder could not load.'));
      document.head.append(script);
    });
  }

  async function openEncoder() {
    if (globalThis.VortexGifEncoder || location.protocol === 'file:' || typeof Worker === 'undefined') {
      if (!globalThis.VortexGifEncoder) {
        await loadScript('vendor/gifenc-1.0.3.js');
        await loadScript('gif-encoder.js?v=2');
      }
      const encoder = VortexGifEncoder.create();
      return {
        addFrame: frame => encoder.addFrame(frame),
        finish: () => encoder.finish(),
        close() {},
      };
    }

    const worker = new Worker('gif-worker.js?v=2', { type: 'module' });
    function send(message, expected, transfer = []) {
      return new Promise((resolve, reject) => {
        worker.onmessage = ({ data }) => {
          if (data.type === expected) resolve(data.bytes);
          else reject(new Error(data.message ?? 'The GIF encoder could not finish.'));
        };
        worker.onerror = () => reject(new Error('The GIF encoder could not load.'));
        worker.postMessage(message, transfer);
      });
    }
    return {
      addFrame: frame => send({ type: 'frame', ...frame }, 'frame', [frame.rgba]),
      finish: () => send({ type: 'finish' }, 'done'),
      close: () => worker.terminate(),
    };
  }

  async function encode(canvas, draw, onProgress, { framesPerSecond = defaultFrameRate, durationSeconds = 3, quality = 'high', signal } = {}) {
    if (!supportedFrameRates.includes(framesPerSecond)) {
      throw new Error('Unsupported GIF frame rate.');
    }
    const frameCount = Math.round(durationSeconds * framesPerSecond);
    const colors = { low: 64, medium: 128, high: 256 }[quality] ?? 256;
    const check = () => { if (signal?.aborted) throw new DOMException('Export cancelled.', 'AbortError'); };
    const encoder = await openEncoder();
    try {
      const { width, height } = canvas;
      const ctx = canvas.getContext('2d');
      for (let frame = 0; frame < frameCount; frame++) {
        // Yield for the progress indicator, including when encoding on the main thread.
        check();
        await new Promise(resolve => setTimeout(resolve, 0));
        check();
        draw(frame, framesPerSecond);
        const rgba = ctx.getImageData(0, 0, width, height).data.buffer;
        // GIF delays are whole centiseconds. Rounding endpoints preserves the 3 s duration.
        // 60 FPS uses 10/20 ms delays; browsers may clamp 10 ms to 100 ms.
        // 50 FPS uses constant 20 ms delays and avoids that compatibility issue.
        const delay = 10 * (Math.round((frame + 1) * 100 / framesPerSecond) - Math.round(frame * 100 / framesPerSecond));
        await encoder.addFrame({ width, height, delay, rgba, colors });
        check();
        onProgress(frame + 1, frameCount);
      }
      return new Blob([await encoder.finish()], { type: 'image/gif' });
    } finally {
      encoder.close();
    }
  }

  globalThis.VortexGif = { encode };
})();
