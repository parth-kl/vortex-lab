/* Render and encode a short, looping GIF with one frame in flight. */
(() => {
  const frameCount = 36;
  const framesPerSecond = 12;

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
    if (location.protocol === 'file:' || typeof Worker === 'undefined') {
      if (!globalThis.VortexGifEncoder) {
        await loadScript('vendor/gifenc-1.0.3.js');
        await loadScript('gif-encoder.js?v=1');
      }
      const encoder = VortexGifEncoder.create();
      return {
        addFrame: frame => encoder.addFrame(frame),
        finish: () => encoder.finish(),
        close() {},
      };
    }

    const worker = new Worker('gif-worker.js?v=1', { type: 'module' });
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

  async function encode(canvas, draw, onProgress) {
    const encoder = await openEncoder();
    try {
      const { width, height } = canvas;
      const ctx = canvas.getContext('2d');
      for (let frame = 0; frame < frameCount; frame++) {
        // Yield for the progress indicator, including when encoding on the main thread.
        await new Promise(resolve => requestAnimationFrame(resolve));
        draw(frame, framesPerSecond);
        const rgba = ctx.getImageData(0, 0, width, height).data.buffer;
        // GIF delays are whole centiseconds. Rounding the endpoints keeps the total at 3 s.
        const delay = 10 * (Math.round((frame + 1) * 100 / framesPerSecond) - Math.round(frame * 100 / framesPerSecond));
        await encoder.addFrame({ width, height, delay, rgba });
        onProgress(frame + 1, frameCount);
      }
      return new Blob([await encoder.finish()], { type: 'image/gif' });
    } finally {
      encoder.close();
    }
  }

  globalThis.VortexGif = { encode };
})();
