import { TOOL_IMAGES } from '../../constants/toolAssets';

export const RUNNING_TILE_IMAGE = require('../../assets/tool-icons/laufen.webp');

/**
 * Tile artwork per statistics tool, reusing the tool overview tiles. A tool without artwork (steps, until the
 * designer delivers schritte.webp) falls back to a drawn tile with the given Ionicons glyph.
 * `inset` shrinks artwork whose frame reaches the image edge, so it lines up with the overview tiles
 * (their frames sit about 4 % inside the image).
 */
export const STATISTICS_TILES = {
  training: { image: TOOL_IMAGES.trainingsplan },
  running: { image: RUNNING_TILE_IMAGE, inset: 0.04 },
  todo: { image: TOOL_IMAGES.todo },
  habits: { image: TOOL_IMAGES.habits },
  steps: { image: null, icon: 'footsteps', inset: 0.04 },
  journal: { image: TOOL_IMAGES.journal },
  goals: { image: TOOL_IMAGES.goals },
  planner: { image: TOOL_IMAGES.planner },
  notes: { image: TOOL_IMAGES.notes },
  leitfragen: { image: TOOL_IMAGES.leitfragen },
};

/** Number of tiles shown before "Alle Tools" is expanded. */
export const PRIMARY_TILE_COUNT = 6;
