// All proctoring thresholds live here (see report Table 5.1).
export const ENGINE_CONFIG = {
  sampleIntervalMs: 200,          // ~5 fps analysis
  smoothingWindowMs: 3000,        // moving-average window for pose & gaze
  calibrationMs: 3000,            // neutral pose capture
  calibrationMaxMs: 10000,       // slow devices: keep sampling up to this long
  calibrationMinSamples: 8,

  // Frame quality: skip decisions on very dark frames (avoids false NO_FACE).
  minBrightness: 35,              // mean luma 0..255

  // Blink filter: frame ignored for gaze if EAR < max(absolute, relative * baseline)
  blinkEarAbsolute: 0.15,
  blinkEarRelative: 0.6,

  headTurnYawDeg: 30,
  lookDownPitchDeg: -20,
  gazeHorizontalDelta: 0.13,      // |gazeH - neutral| beyond this = looking sideways
  gazeUpDelta: 0.18,              // gazeV moving up beyond this = looking up
  gazeDownDelta: 0.08,            // gazeV moving down beyond this = looking down

  rules: {
    NO_FACE:    { minMs: 3000, cooldownMs: 10000 },
    MULTI_FACE: { minMs: 1000, cooldownMs: 10000 },
    HEAD_TURN:  { minMs: 3000, cooldownMs: 8000 },
    GAZE_AWAY:  { minMs: 3000, cooldownMs: 8000 },
    LOOK_DOWN:  { minMs: 4000, cooldownMs: 10000 },
  },
};

// Severity: computed from duration and the number of EARLIER episodes of the same type.
export function severityFor(type, durationMs, recentCount) {
  switch (type) {
    case 'NO_FACE':    return durationMs > 15000 ? 'High' : 'Medium';
    case 'MULTI_FACE': return 'High';
    case 'HEAD_TURN':  return durationMs > 10000 ? 'Medium' : 'Low';
    case 'GAZE_AWAY':  return recentCount.last5min >= 2 ? 'Medium' : 'Low';   // repeated: 3rd+ within 5 min
    case 'LOOK_DOWN':  return recentCount.last10min >= 5 ? 'Medium' : 'Low';  // more than 5 per 10 min
    default: return 'Low';
  }
}
