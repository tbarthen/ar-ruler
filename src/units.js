export const INCH = 0.0254;
export const MM = 0.001;

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

export function formatLength(meters, system) {
  if (system === 'metric') {
    return meters < 0.9995 ? `${(meters * 100).toFixed(1)} cm` : `${meters.toFixed(3)} m`;
  }
  const eighths = Math.round((meters / INCH) * 8);
  const feet = Math.floor(eighths / 96);
  const rest = eighths - feet * 96;
  const whole = Math.floor(rest / 8);
  const f = rest % 8;
  const g = gcd(f, 8);
  const frac = f ? `${f / g}/${8 / g}` : '';
  const inches = frac ? (whole ? `${whole} ${frac}` : frac) : `${whole}`;
  return feet ? `${feet}′ ${inches}″` : `${inches}″`;
}

export function formatTolerance(meters, system) {
  if (system === 'metric') {
    return meters < 0.01 ? `±${Math.max(1, Math.round(meters * 1000))} mm` : `±${(meters * 100).toFixed(1)} cm`;
  }
  const eighths = Math.max(1, Math.ceil(meters / INCH * 8 - 0.25));
  return `±${formatLength(eighths / 8 * INCH, 'imperial')}`;
}

/** Tick and label steps, in base units (inches or millimetres). */
export const SCALES = {
  imperial: {
    base: INCH,
    ticks: [1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 6, 12, 60, 120],
    labels: [1, 2, 3, 6, 12, 24, 60, 120, 240],
    major: 12,
    levels: [[12, 1], [1, 0.72], [1 / 2, 0.55], [1 / 4, 0.42], [1 / 8, 0.32], [1 / 16, 0.22]],
    label: (v) => (v === 0 ? '0' : v % 12 === 0 ? `${v / 12}′` : `${v % 12}`),
  },
  metric: {
    base: MM,
    ticks: [1, 5, 10, 50, 100, 500, 1000],
    labels: [10, 20, 50, 100, 200, 500, 1000, 2000, 5000],
    major: 100,
    levels: [[100, 1], [10, 0.72], [5, 0.5], [1, 0.32]],
    label: (v) => (v === 0 ? '0' : v % 1000 === 0 ? `${v / 1000} m` : `${v / 10}`),
  },
};

/** Rough distance, for a sanity check at a glance. */
export function formatDistance(meters, system) {
  if (system === 'metric') return `${meters.toFixed(1)} m`;
  const inches = meters / INCH;
  return inches < 36 ? `${Math.round(inches)}″` : `${(inches / 12).toFixed(1)} ft`;
}
