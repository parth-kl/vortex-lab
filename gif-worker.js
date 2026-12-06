import './vendor/gifenc-1.0.3.js';
import './gif-encoder.js?v=2';

const encoder = globalThis.VortexGifEncoder.create();

self.onmessage = ({ data }) => {
  try {
    if (data.type === 'frame') {
      encoder.addFrame(data);
      self.postMessage({ type: 'frame' });
    } else if (data.type === 'finish') {
      const bytes = encoder.finish();
      self.postMessage({ type: 'done', bytes }, [bytes]);
    } else {
      throw new Error('Unknown GIF encoder message');
    }
  } catch (error) {
    self.postMessage({ type: 'error', message: error.message });
  }
};
