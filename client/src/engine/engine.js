import { ENGINE_CONFIG as C, severityFor } from './config.js';
import { estimateHeadPose, estimateGaze, frameBrightness } from './geometry.js';
import { Rule } from './rules.js';

const mean = (arr) => arr.reduce((s, x) => s + x, 0) / arr.length;

/** Moving average over a time window. */
class Smoother {
  constructor(windowMs) { this.windowMs = windowMs; this.buf = []; }
  push(ts, value) {
    this.buf.push({ ts, value });
    while (this.buf.length && ts - this.buf[0].ts > this.windowMs) this.buf.shift();
    return mean(this.buf.map((b) => b.value));
  }
  reset() { this.buf = []; }
}

/**
 * BehaviorEngine: per-frame measurement → smoothing → rules → events.
 * Callbacks: onEvent(evt) must return a handle (e.g. promise of saved event),
 * onEventEnd(handle, finalDurationMs, severity), onFrame(debugState).
 */
export class BehaviorEngine {
  constructor({ detector, video, onEvent, onEventEnd, onFrame }) {
    Object.assign(this, { detector, video, onEvent, onEventEnd, onFrame });
    this.canvas = document.createElement('canvas');
    this.baseline = null;
    this.timer = null;
    this.busy = false;
    this.history = [];   // emitted events {type, ts} for frequency-based severity
    this.smooth = {
      yaw: new Smoother(C.smoothingWindowMs), pitch: new Smoother(C.smoothingWindowMs),
      h: new Smoother(C.smoothingWindowMs), v: new Smoother(C.smoothingWindowMs),
    };
    this.rules = Object.fromEntries(Object.entries(C.rules).map(([t, cfg]) => [t, new Rule(t, cfg)]));
    this.stats = { frames: 0, fps: 0, lastFpsTs: performance.now(), fpsFrames: 0 };
  }

  /** Run a single detection and return raw measurements. */
  async measure() {
    const ts = Date.now();
    const video = this.video;
    if (!video || video.readyState < 2 || !video.videoWidth) return null;
    // face-landmarks-detection sizes the input from the element's width/height attributes,
    // which are 0 for a <video> unless set explicitly.
    if (video.width !== video.videoWidth || video.height !== video.videoHeight) {
      video.width = video.videoWidth;
      video.height = video.videoHeight;
    }
    const brightness = frameBrightness(video, this.canvas);
    if (brightness < C.minBrightness) return { ts, lowQuality: true, brightness, faceCount: null };
    const faces = await this.detector.estimateFaces(video, { flipHorizontal: false });
    const f = faces[0];
    return {
      ts, brightness, lowQuality: false,
      faceCount: faces.length,
      pose: f ? estimateHeadPose(f.keypoints) : null,
      gaze: f ? estimateGaze(f.keypoints) : null,
    };
  }

  /** Warm-up: the first inferences compile WebGL shaders and can take seconds. */
  async warmUp(runs = 3) {
    for (let i = 0; i < runs; i++) { await this.measure().catch(() => null); }
  }

  /**
   * Calibration: collect frames for calibrationMs; require exactly one face throughout most of it.
   * Resolves the baseline or rejects with a user-facing message.
   */
  async calibrate(onProgress) {
    const samples = [];
    let bad = 0, dark = 0;
    const start = Date.now();
    const enough = () => samples.length >= C.calibrationMinSamples;
    // Run at least calibrationMs; on slow devices keep going (up to calibrationMaxMs) until enough samples.
    while (Date.now() - start < C.calibrationMs || (!enough() && Date.now() - start < C.calibrationMaxMs)) {
      const m = await this.measure();
      if (m?.lowQuality) dark++;
      else if (m && m.faceCount === 1 && m.pose && m.gaze) samples.push(m);
      else if (m) bad++;
      onProgress?.(Math.min(1, Math.max((Date.now() - start) / C.calibrationMs * 0.9, samples.length / C.calibrationMinSamples)), m);
      await new Promise((r) => setTimeout(r, C.sampleIntervalMs));
    }
    if (dark > samples.length) throw new Error('The image is too dark. Please improve the lighting and try again.');
    if (samples.length < C.calibrationMinSamples || bad > samples.length / 2) {
      throw new Error(`Calibration needs exactly one face clearly visible. Sit centred in front of the camera and try again. (good frames: ${samples.length}, unusable: ${bad})`);
    }
    this.baseline = {
      yaw: mean(samples.map((s) => s.pose.yaw)),
      pitch: mean(samples.map((s) => s.pose.pitch)),
      h: mean(samples.map((s) => s.gaze.h)),
      v: mean(samples.map((s) => s.gaze.v)),
      ear: mean(samples.map((s) => s.gaze.ear)),
    };
    return this.baseline;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), C.sampleIntervalMs);
  }

  stop(ts = Date.now()) {
    clearInterval(this.timer);
    this.timer = null;
    for (const rule of Object.values(this.rules)) rule.flush(ts, (h, d) => this.finish(rule.type, h, d, ts));
  }

  /** Counts of earlier episodes of this type (the current one excluded). */
  recentCounts(type, ts, excludeLatest = false) {
    const of = this.history.filter((h) => h.type === type);
    if (excludeLatest) of.pop();
    return {
      last5min: of.filter((h) => ts - h.ts <= 5 * 60000).length,
      last10min: of.filter((h) => ts - h.ts <= 10 * 60000).length,
    };
  }

  finish(type, handle, durationMs, ts = Date.now()) {
    const sev = severityFor(type, durationMs, this.recentCounts(type, ts, true));
    this.onEventEnd?.(handle, durationMs, sev);
  }

  async tick() {
    if (this.busy) return;   // skip if previous inference still running
    this.busy = true;
    try {
      const m = await this.measure();
      if (!m) return;
      this.process(m);
    } catch (e) {
      console.warn('[engine] frame error', e);
    } finally {
      this.busy = false;
    }
  }

  process(m) {
    const b = this.baseline;
    const ts = m.ts;
    const state = { ...m, yaw: null, pitch: null, gazeH: null, gazeV: null, blink: false, flags: {} };

    // FPS
    this.stats.fpsFrames++;
    const now = performance.now();
    if (now - this.stats.lastFpsTs >= 1000) {
      this.stats.fps = (this.stats.fpsFrames * 1000) / (now - this.stats.lastFpsTs);
      this.stats.fpsFrames = 0; this.stats.lastFpsTs = now;
    }
    state.fps = this.stats.fps;

    let cond;
    if (m.lowQuality) {
      // No information: hold every rule's state, reset nothing.
      cond = { NO_FACE: null, MULTI_FACE: null, HEAD_TURN: null, GAZE_AWAY: null, LOOK_DOWN: null };
    } else {
      const one = m.faceCount >= 1 && m.pose;
      if (one) {
        state.yaw = this.smooth.yaw.push(ts, m.pose.yaw - b.yaw);
        state.pitch = this.smooth.pitch.push(ts, m.pose.pitch - b.pitch);
      } else {
        this.smooth.yaw.reset(); this.smooth.pitch.reset(); this.smooth.h.reset(); this.smooth.v.reset();
      }
      if (one && m.gaze) {
        const blinkThr = Math.max(C.blinkEarAbsolute, C.blinkEarRelative * b.ear);
        state.blink = m.gaze.ear < blinkThr;
        if (!state.blink) {
          state.gazeH = this.smooth.h.push(ts, m.gaze.h - b.h);
          state.gazeV = this.smooth.v.push(ts, m.gaze.v - b.v);
        } else if (this.smooth.h.buf.length) {
          state.gazeH = mean(this.smooth.h.buf.map((x) => x.value));
          state.gazeV = mean(this.smooth.v.buf.map((x) => x.value));
        }
      }
      const gazeKnown = state.gazeH !== null;
      const headTurn = one ? Math.abs(state.yaw) > C.headTurnYawDeg : false;
      const gazeAway = gazeKnown
        ? Math.abs(state.gazeH) > C.gazeHorizontalDelta || state.gazeV < -C.gazeUpDelta
        : false;
      // When the head is pitched down the eyelids often hide the iris (reads as "blink"),
      // so unknown gaze counts as "down" for this rule.
      const gazeDown = state.blink || (gazeKnown && state.gazeV > C.gazeDownDelta);
      const lookDown = one ? state.pitch < C.lookDownPitchDeg && gazeDown : false;

      cond = {
        NO_FACE: m.faceCount === 0,
        MULTI_FACE: m.faceCount >= 2,
        HEAD_TURN: headTurn,
        GAZE_AWAY: !headTurn && gazeAway,      // head turn already explains the deviation
        LOOK_DOWN: lookDown,
      };
    }
    state.flags = cond;

    for (const [type, rule] of Object.entries(this.rules)) {
      rule.check(cond[type], ts, {
        onStart: (evt) => {
          const severity = severityFor(type, evt.durationMs, this.recentCounts(type, ts));
          this.history.push({ type, ts });
          return this.onEvent?.({
            ...evt, severity,
            metrics: {
              faceCount: m.faceCount,
              yaw: round(state.yaw), pitch: round(state.pitch),
              gazeH: round(state.gazeH, 3), gazeV: round(state.gazeV, 3),
            },
          });
        },
        onEnd: (handle, durationMs, endTs) => this.finish(type, handle, durationMs, endTs),
      });
    }
    state.active = Object.fromEntries(Object.entries(this.rules).map(([t, r]) => [t, !!r.open]));
    this.onFrame?.(state);
  }
}

function round(x, d = 1) {
  if (x === null || x === undefined || Number.isNaN(x)) return null;
  const k = 10 ** d;
  return Math.round(x * k) / k;
}
