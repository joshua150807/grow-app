import { MUSCLE_GROUPS, POPULAR_FALLBACK, muscleGroupOf } from './exerciseLibrarySchemas.js';

/**
 * Checklist for the designer: which exercise needs which file, in which order. Priority 1 are the
 * exercises users see first ("Beliebte Übungen" and the basics), 3 the mobility and stretching ones.
 */
const PRIORITY_EXTRA = [
  'dumbbell_bench_press', 'push_up', 'goblet_squat', 'dumbbell_lateral_raise', 'seated_cable_row',
  'one_arm_dumbbell_row', 'dumbbell_romanian_deadlift', 'cable_triceps_pushdown', 'dumbbell_hammer_curl',
  'lying_leg_curl', 'leg_extension', 'side_plank', 'crunch', 'dumbbell_walking_lunge', 'bodyweight_glute_bridge',
];
const FIRST = new Set<string>([...POPULAR_FALLBACK, ...PRIORITY_EXTRA]);

const MUSCLE_LABELS: Record<string, string> = {
  abs: 'Gerade Bauchmuskeln', abductors: 'Abduktoren', adductors: 'Adduktoren', biceps: 'Bizeps', calves: 'Waden',
  chest: 'Brust', forearms: 'Unterarme', front_delts: 'Vordere Schulter', glutes: 'Gesäß', hamstrings: 'Beinbeuger',
  hip_flexors: 'Hüftbeuger', lats: 'Latissimus', lower_back: 'Unterer Rücken', obliques: 'Seitliche Bauchmuskeln',
  quadriceps: 'Quadrizeps', rear_delts: 'Hintere Schulter', side_delts: 'Seitliche Schulter', traps: 'Trapez',
  triceps: 'Trizeps', upper_back: 'Oberer Rücken',
};

const EQUIPMENT_LABELS: Record<string, string> = {
  barbell: 'Langhantel', bench: 'Bank', cable: 'Kabelzug', dip_bars: 'Dipstation', dumbbell: 'Kurzhanteln',
  elliptical: 'Crosstrainer', ez_bar: 'SZ-Stange', kettlebell: 'Kettlebell', landmine: 'Landmine', machine: 'Maschine',
  mat: 'Matte', pull_up_bar: 'Klimmzugstange', plyo_box: 'Plyo-Box', rowing_machine: 'Rudergerät',
  smith_machine: 'Multipresse', squat_rack: 'Squat Rack', stair_climber: 'Stepper', stationary_bike: 'Ergometer',
  treadmill: 'Laufband', trap_bar: 'Trap Bar',
};

const CATEGORY_LABELS: Record<string, string> = { strength: 'Kraft', cardio: 'Cardio', mobility: 'Mobilität', stretching: 'Dehnung' };

export type MediaListRow = {
  system_key: string;
  name: string;
  category: string;
  main_muscle: string | null;
  equipment: string[];
  image_key: string | null;
  video_key: string | null;
};

export function mediaPriority(row: Pick<MediaListRow, 'system_key' | 'category'>): 1 | 2 | 3 {
  if (FIRST.has(row.system_key)) return 1;
  return row.category === 'strength' ? 2 : 3;
}

function csvCell(value: string): string {
  return /[";\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

/** Semicolon CSV (opens directly in German Excel/Numbers), sorted by priority and name. */
export function mediaListCsv(rows: MediaListRow[]): string {
  const header = ['prioritaet', 'system_key', 'name', 'kategorie', 'muskelgruppe', 'hauptmuskel', 'equipment', 'bild_datei', 'video_datei', 'bild_da', 'video_da'];
  const sorted = [...rows].sort((a, b) => mediaPriority(a) - mediaPriority(b) || a.name.localeCompare(b.name, 'de'));
  const lines = sorted.map((row) => {
    const group = muscleGroupOf(row.main_muscle);
    return [
      String(mediaPriority(row)),
      row.system_key,
      row.name,
      CATEGORY_LABELS[row.category] ?? row.category,
      group ? MUSCLE_GROUPS[group].label : '',
      row.main_muscle ? MUSCLE_LABELS[row.main_muscle] ?? row.main_muscle : '',
      row.equipment.length ? row.equipment.map((item) => EQUIPMENT_LABELS[item] ?? item).join(', ') : 'ohne',
      `${row.system_key}.jpg`,
      `${row.system_key}.mp4`,
      row.image_key ? 'ja' : 'nein',
      row.video_key ? 'ja' : 'nein',
    ].map(csvCell).join(';');
  });
  return `${[header.join(';'), ...lines].join('\n')}\n`;
}
