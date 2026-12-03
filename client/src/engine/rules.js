/**
 * Sustained-deviation rule with cooldown.
 * - onStart(event) fires once the condition has held for minMs (and cooldown has passed);
 *   its return value is an opaque handle for the episode.
 * - onEnd(handle, durationMs) fires when that same episode ends, with the final duration.
 * A condition of `null` means "no information this frame" (e.g. dark frame): state is held.
 */
export class Rule {
  constructor(type, { minMs, cooldownMs }) {
    Object.assign(this, { type, minMs, cooldownMs, since: null, lastEmit: -Infinity, isOpen: false, handle: null });
  }

  get open() { return this.isOpen; }

  check(active, ts, { onStart, onEnd }) {
    if (active === null) return;
    if (!active) { this.close(ts, onEnd); return; }
    this.since ??= ts;
    const held = ts - this.since;
    if (this.isOpen) return;
    if (held >= this.minMs && ts - this.lastEmit >= this.cooldownMs) {
      this.lastEmit = ts;
      this.isOpen = true;
      this.handle = onStart({ type: this.type, startTs: this.since, durationMs: held });
    }
  }

  close(ts, onEnd) {
    if (this.isOpen) onEnd(this.handle, ts - this.since, ts);
    this.isOpen = false;
    this.handle = null;
    this.since = null;
  }

  /** Close any open episode (e.g. at exam submit). */
  flush(ts, onEnd) { this.close(ts, onEnd); }
}
