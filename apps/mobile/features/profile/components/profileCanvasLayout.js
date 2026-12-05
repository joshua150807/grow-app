// Art-pixel layout of the painted profile background (assets/images/profile_background.webp).
//
// The background is one painted image (exported at 1710 x 3940). Everything interactive is placed on top in
// the 855 x 1970 art grid, measured from the image itself. Keep this file the single source of truth: when the
// background changes, re-measure and update the numbers here.

export const ART_WIDTH = 855;
export const ART_HEIGHT = 1970;
export const ART_ASPECT_RATIO = ART_WIDTH / ART_HEIGHT;

/** Converts an art-pixel box into absolute layout values for a canvas of the given width. */
export function frame(canvasWidth, x, y, width, height) {
  const scale = canvasWidth / ART_WIDTH;
  return {
    left: x * scale,
    top: y * scale,
    width: width * scale,
    height: height * scale,
  };
}

export function frameOf(canvasWidth, box) {
  return frame(canvasWidth, box.x, box.y, box.width, box.height);
}

export const STATISTICS_PERIODS = [
  { key: 'day', label: 'Heute' },
  { key: 'week', label: 'Woche' },
  { key: 'month', label: 'Monat' },
  { key: 'year', label: 'Jahr' },
  { key: 'all', label: 'Gesamt' },
];

// `iconScale` evens out the optical weight: the dumbbell is wide and flat, so it is drawn slightly larger.
export const PROFILE_STATISTICS_TOOLS = [
  { key: 'training', label: 'Trainingsplan', iconScale: 1.2 },
  { key: 'todo', label: 'To-do', iconScale: 1 },
  { key: 'habits', label: 'Gewohnheiten', iconScale: 1 },
];

const PERIOD_TRACK = { x: 76, y: 993, width: 703, height: 60 };
const ICON_CELL_WIDTH = 210;
const ICON_CENTERS_X = [191, 429, 666];

export const PROFILE_LAYOUT = {
  avatar: { x: 306, y: 106, width: 245, height: 245 },
  camera: { x: 379, y: 339, width: 91, height: 91 },
  identity: { x: 82, y: 452, width: 689, height: 110 },
  balanceLeft: { x: 52, y: 630, width: 348, height: 158 },
  balanceRight: { x: 450, y: 630, width: 352, height: 158 },
  statisticsHeading: { x: 48, y: 846, width: 759, height: 52 },
  /** Inner area of the painted statistics frame. */
  statisticsBox: { x: 47, y: 948, width: 760, height: 534 },
  periodTrack: PERIOD_TRACK,
  periodSegments: STATISTICS_PERIODS.map((period, index) => {
    const width = PERIOD_TRACK.width / STATISTICS_PERIODS.length;
    return { ...period, x: PERIOD_TRACK.x + index * width, y: PERIOD_TRACK.y, width, height: PERIOD_TRACK.height };
  }),
  statisticsTitle: { x: 76, y: 1078, width: 703, height: 50 },
  toolIcons: PROFILE_STATISTICS_TOOLS.map((tool, index) => ({
    ...tool,
    x: ICON_CENTERS_X[index] - ICON_CELL_WIDTH / 2,
    y: 1145,
    width: ICON_CELL_WIDTH,
    height: 235,
  })),
  /** Visible icon size inside a cell (the 512 px assets carry about 10 % transparent padding). */
  toolIconSize: 158,
  overviewRow: { x: 76, y: 1404, width: 703, height: 76 },
  actions: [
    { key: 'editProfile', x: 48, y: 1532, width: 757, height: 96 },
    { key: 'settings', x: 48, y: 1663, width: 757, height: 96 },
    { key: 'feedback', x: 48, y: 1794, width: 757, height: 96 },
  ],
};
