globalThis.VortexGifEncoder = {
  create() {
    const { GIFEncoder, applyPalette, quantize } = globalThis.VortexGifLibrary;
    const gif = GIFEncoder();
    let frameWidth;
    let frameHeight;
    let finished = false;

    return {
      addFrame({ width, height, delay, rgba }) {
        if (finished) throw new Error('GIF is already finished');
        if (!Number.isInteger(width) || !Number.isInteger(height) ||
            width < 1 || height < 1 || width > 1024 || height > 1024) {
          throw new Error('Invalid GIF frame dimensions');
        }
        if (frameWidth !== undefined && (width !== frameWidth || height !== frameHeight)) {
          throw new Error('GIF frames must have the same dimensions');
        }
        if (!(rgba instanceof ArrayBuffer) || rgba.byteLength !== width * height * 4) {
          throw new Error('Incomplete GIF frame pixels');
        }
        if (!Number.isFinite(delay) || delay < 10 || delay > 655350) {
          throw new Error('Invalid GIF frame delay');
        }

        // A palette per frame retains colors when the flow changes over time.
        const pixels = new Uint8Array(rgba);
        const palette = quantize(pixels, 256, { format: 'rgb565' });
        const indexed = applyPalette(pixels, palette, 'rgb565');
        gif.writeFrame(indexed, width, height, { palette, delay, repeat: 0 });
        frameWidth = width;
        frameHeight = height;
      },

      finish() {
        if (finished) throw new Error('GIF is already finished');
        if (frameWidth === undefined) throw new Error('GIF has no frames');
        gif.finish();
        finished = true;
        return gif.bytes().buffer;
      },
    };
  },
};
