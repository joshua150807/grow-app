// Bar heights for the simple statistics chart. A `null` value is a gap ("Keine Daten"), which is drawn
// differently from a real 0. Buckets in the future come back as `null` from the API as well, so the caller
// passes today's key to tell the two apart.

/** Minimum visible height of a non-zero bar, as a share of the chart height. */
const MIN_VISIBLE_RATIO = 0.04;

export function buildChartBars(points, todayKey) {
  const list = Array.isArray(points) ? points : [];
  const values = list.map((point) => (typeof point?.value === 'number' && Number.isFinite(point.value) ? point.value : null));
  const max = values.reduce((highest, value) => (value !== null && value > highest ? value : highest), 0);

  return list.map((point, index) => {
    const value = values[index];
    const future = typeof point?.start === 'string' && typeof todayKey === 'string' && point.start > todayKey;
    if (value === null) return { key: point?.key ?? String(index), point, value: null, ratio: 0, kind: future ? 'future' : 'gap' };
    if (value === 0 || max === 0) return { key: point.key, point, value, ratio: 0, kind: 'zero' };
    return { key: point.key, point, value, ratio: Math.max(MIN_VISIBLE_RATIO, value / max), kind: 'value' };
  });
}

/** Shows every n-th axis label so that labels never crowd (e.g. 31 days of a month). */
export function labelStep(count, maxLabels = 8) {
  if (!Number.isInteger(count) || count <= maxLabels) return 1;
  return Math.ceil(count / maxLabels);
}

export function shouldShowLabel(index, count, maxLabels = 8) {
  const step = labelStep(count, maxLabels);
  return index % step === 0 || index === count - 1;
}

/** The bar with the highest value, for the accessible summary of the chart. */
export function highestBar(bars) {
  return bars.reduce((best, bar) => (bar.kind === 'value' && (!best || bar.value > best.value) ? bar : best), null);
}
