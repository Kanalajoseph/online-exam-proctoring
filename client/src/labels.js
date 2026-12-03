export const EVENT_META = {
  NO_FACE:    { label: 'No face visible',      icon: 'user',  color: '#f59e0b' },
  MULTI_FACE: { label: 'Multiple faces',       icon: 'users', color: '#ef4444' },
  HEAD_TURN:  { label: 'Head turned away',     icon: 'activity', color: '#8b5cf6' },
  GAZE_AWAY:  { label: 'Gaze away from screen', icon: 'eye',  color: '#3b82f6' },
  LOOK_DOWN:  { label: 'Looking down',         icon: 'chevronRight', color: '#14b8a6' },
};
export const EVENT_LABELS = Object.fromEntries(Object.entries(EVENT_META).map(([k, v]) => [k, v.label]));
export const EVENT_TYPES = Object.keys(EVENT_META);

export const LEVEL_TONE = { 'No concerns': 'green', 'Review suggested': 'amber', 'Review strongly suggested': 'red' };

export const fmtDur = (ms) => {
  if (!ms) return '0s';
  const s = Math.round(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`;
};
export const fmtTime = (d) => new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
export const fmtDateTime = (d) => new Date(d).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
export const timeAgo = (d) => {
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(d).toLocaleDateString();
};
