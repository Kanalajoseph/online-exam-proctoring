// Integrity indicator: weighted by severity. Thresholds are intentionally
// conservative — the indicator only suggests where a human should look.
export const SEVERITY_WEIGHT = { Low: 1, Medium: 2, High: 3 };

export function levelFor(weightedScore, highCount) {
  if (highCount >= 2 || weightedScore >= 12) return 'Review strongly suggested';
  if (highCount >= 1 || weightedScore >= 4) return 'Review suggested';
  return 'No concerns';
}

export function integrityIndicator(events) {
  const score = events.reduce((s, e) => s + (SEVERITY_WEIGHT[e.severity] || 0), 0);
  const high = events.filter((e) => e.severity === 'High').length;
  return { level: levelFor(score, high), weightedScore: score, highCount: high };
}
