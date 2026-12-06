/** S17b-2: freehand drawing as data (points relative to the story box), like the API stores it. */

export const MAX_DRAWING_STROKES = 60;
export const MAX_DRAWING_POINTS = 3000;
export const DRAWING_TOOLS = ['pen', 'marker', 'neon'];
/** Stroke widths relative to the box width. */
export const DRAWING_WIDTHS = [0.008, 0.016, 0.03];
/** A new point only after moving this far (box units): keeps the data small and lines smooth. */
export const MIN_POINT_DISTANCE = 0.004;

const clamp = (value) => Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
const round = (value) => Math.round(value * 1000) / 1000;

export function countPoints(strokes) {
  return (Array.isArray(strokes) ? strokes : []).reduce((sum, stroke) => sum + Math.floor((stroke.points?.length ?? 0) / 2), 0);
}

/** Room for another stroke? */
export function canStartStroke(strokes) {
  return strokes.length < MAX_DRAWING_STROKES && countPoints(strokes) < MAX_DRAWING_POINTS - 1;
}

export function startStroke(strokes, { tool, color, width }, x, y) {
  if (!canStartStroke(strokes)) return strokes;
  return [...strokes, { tool, color, width, points: [clamp(x), clamp(y)] }];
}

/** Adds a point to the last stroke unless it is too close or the drawing is full. */
export function extendStroke(strokes, x, y) {
  const last = strokes[strokes.length - 1];
  if (!last || countPoints(strokes) >= MAX_DRAWING_POINTS) return strokes;
  const px = clamp(x);
  const py = clamp(y);
  const lx = last.points[last.points.length - 2];
  const ly = last.points[last.points.length - 1];
  if (Math.hypot(px - lx, py - ly) < MIN_POINT_DISTANCE) return strokes;
  return [...strokes.slice(0, -1), { ...last, points: [...last.points, px, py] }];
}

/** A tap leaves a single point: double it so it draws as a dot (and passes the API's min of 2). */
export function finishStroke(strokes) {
  const last = strokes[strokes.length - 1];
  if (!last || last.points.length >= 4) return strokes;
  return [...strokes.slice(0, -1), { ...last, points: [...last.points, last.points[0], last.points[1]] }];
}

export function undoStroke(strokes) {
  return strokes.slice(0, -1);
}

/** SVG path in pixels, smoothed with quadratic curves through the midpoints. */
export function strokePath(points, width, height) {
  if (!Array.isArray(points) || points.length < 2) return '';
  const xy = [];
  for (let i = 0; i + 1 < points.length; i += 2) xy.push([points[i] * width, points[i + 1] * height]);
  const f = (value) => Math.round(value * 10) / 10;
  if (xy.length === 1) return `M${f(xy[0][0])} ${f(xy[0][1])}L${f(xy[0][0])} ${f(xy[0][1])}`;
  let path = `M${f(xy[0][0])} ${f(xy[0][1])}`;
  for (let i = 1; i < xy.length - 1; i += 1) {
    const midX = (xy[i][0] + xy[i + 1][0]) / 2;
    const midY = (xy[i][1] + xy[i + 1][1]) / 2;
    path += `Q${f(xy[i][0])} ${f(xy[i][1])} ${f(midX)} ${f(midY)}`;
  }
  const end = xy[xy.length - 1];
  return `${path}L${f(end[0])} ${f(end[1])}`;
}

/** What the API stores: rounded, within the limits, only complete strokes. */
export function toApiDrawing(strokes) {
  let budget = MAX_DRAWING_POINTS;
  const out = [];
  for (const stroke of (Array.isArray(strokes) ? strokes : []).slice(0, MAX_DRAWING_STROKES)) {
    const pairs = Math.min(Math.floor((stroke.points?.length ?? 0) / 2), budget);
    if (pairs < 1) continue;
    let points = stroke.points.slice(0, pairs * 2).map((value) => round(clamp(value)));
    if (points.length === 2) points = [...points, ...points];
    budget -= points.length / 2;
    out.push({
      tool: DRAWING_TOOLS.includes(stroke.tool) ? stroke.tool : 'pen',
      color: /^#[0-9a-fA-F]{6}$/.test(stroke.color ?? '') ? stroke.color : '#FFFFFF',
      width: Math.min(0.08, Math.max(0.003, Number(stroke.width) || DRAWING_WIDTHS[1])),
      points,
    });
    if (budget <= 0) break;
  }
  return out;
}

/** Strokes from the API (bad ones dropped). */
export function normalizeDrawingStrokes(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter((stroke) => stroke && Array.isArray(stroke.points) && stroke.points.length >= 2)
    .slice(0, MAX_DRAWING_STROKES)
    .map((stroke) => ({
      tool: DRAWING_TOOLS.includes(stroke.tool) ? stroke.tool : 'pen',
      color: /^#[0-9a-fA-F]{6}$/.test(stroke.color ?? '') ? stroke.color : '#FFFFFF',
      width: Math.min(0.08, Math.max(0.003, Number(stroke.width) || DRAWING_WIDTHS[1])),
      points: stroke.points.slice(0, Math.floor(stroke.points.length / 2) * 2).map((value) => clamp(Number(value))),
    }));
}
