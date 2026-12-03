// Geometric analysis of MediaPipe Face Mesh keypoints (468 + 10 iris points).
// Keypoints: {x, y, z} with x/y in pixels; z is depth on roughly the same scale as x,
// smaller = closer to the camera.

const IDX = {
  noseTip: 1, forehead: 10, chin: 152,
  // eye A (subject's right eye): outer 33, inner 133
  a: { outer: 33, inner: 133, top: 159, bottom: 145, iris: 468, ear: [33, 160, 158, 133, 153, 144] },
  // eye B (subject's left eye): inner 362, outer 263
  b: { outer: 263, inner: 362, top: 386, bottom: 374, iris: 473, ear: [362, 385, 387, 263, 373, 380] },
};

const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
const DEG = 180 / Math.PI;

/**
 * Approximate head pose (no full PnP): yaw from the depth difference across the
 * eye corners, pitch from the depth difference between forehead and chin.
 * Positive yaw = turned one way, sign irrelevant since we use |yaw|.
 * Negative pitch = looking down.
 */
export function estimateHeadPose(kp) {
  const l = kp[IDX.a.outer], r = kp[IDX.b.outer];
  const top = kp[IDX.forehead], chin = kp[IDX.chin];
  const yaw = Math.atan2(r.z - l.z, r.x - l.x) * DEG;
  const pitch = -Math.atan2(chin.z - top.z, chin.y - top.y) * DEG;
  const roll = Math.atan2(r.y - l.y, r.x - l.x) * DEG;
  return { yaw, pitch, roll };
}

function eyeAspectRatio(kp, ids) {
  const [p1, p2, p3, p4, p5, p6] = ids.map((i) => kp[i]);
  return (dist(p2, p6) + dist(p3, p5)) / (2 * dist(p1, p4) || 1);
}

function eyeGaze(kp, e) {
  const iris = kp[e.iris], c1 = kp[e.outer], c2 = kp[e.inner];
  const minX = Math.min(c1.x, c2.x), maxX = Math.max(c1.x, c2.x);
  const h = (iris.x - minX) / ((maxX - minX) || 1);
  const t = kp[e.top], b = kp[e.bottom];
  const v = (iris.y - t.y) / ((b.y - t.y) || 1);
  return { h, v };
}

/**
 * Gaze ratios averaged across both eyes. h: 0..1 left→right in image space
 * (≈0.5 centred). v: 0 = upper lid, 1 = lower lid. Also returns mean EAR.
 * Returns null if iris landmarks are missing.
 */
export function estimateGaze(kp) {
  if (!kp[IDX.b.iris]) return null;
  const ga = eyeGaze(kp, IDX.a), gb = eyeGaze(kp, IDX.b);
  const ear = (eyeAspectRatio(kp, IDX.a.ear) + eyeAspectRatio(kp, IDX.b.ear)) / 2;
  return { h: (ga.h + gb.h) / 2, v: (ga.v + gb.v) / 2, ear };
}

/** Mean luma (0..255) of a video frame, sampled on a tiny canvas. */
export function frameBrightness(video, canvas) {
  const w = 32, h = 24;
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(video, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  return sum / (w * h);
}
