import * as tf from '@tensorflow/tfjs';
import * as faceLandmarks from '@tensorflow-models/face-landmarks-detection';

let detectorPromise = null;

/** Load (once) the MediaPipe Face Mesh model on the tfjs runtime with iris refinement. */
export function loadDetector() {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      try { await tf.setBackend('webgl'); } catch { await tf.setBackend('cpu'); }
      await tf.ready();
      return faceLandmarks.createDetector(faceLandmarks.SupportedModels.MediaPipeFaceMesh, {
        runtime: 'tfjs',
        refineLandmarks: true,
        maxFaces: 3,
      });
    })().catch((e) => { detectorPromise = null; throw e; });
  }
  return detectorPromise;
}

export const tfBackend = () => tf.getBackend();
