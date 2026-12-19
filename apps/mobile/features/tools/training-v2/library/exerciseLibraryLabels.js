// Übungsbibliothek: German labels and icons for the library's groups and the exercise taxonomy.

export const MUSCLE_GROUPS = [
  { key: 'chest', label: 'Brust', icon: 'body-outline' },
  { key: 'back', label: 'Rücken', icon: 'git-merge-outline' },
  { key: 'legs', label: 'Beine', icon: 'walk-outline' },
  { key: 'shoulders', label: 'Schultern', icon: 'triangle-outline' },
  { key: 'arms', label: 'Arme', icon: 'barbell-outline' },
  { key: 'abs', label: 'Bauch', icon: 'grid-outline' },
  { key: 'glutes', label: 'Gesäß', icon: 'ellipse-outline' },
];

export const EQUIPMENT_GROUPS = [
  { key: 'bodyweight', label: 'Körpergewicht', icon: 'body-outline' },
  { key: 'dumbbells', label: 'Kurzhanteln', icon: 'barbell-outline' },
  { key: 'barbell', label: 'Langhantel', icon: 'remove-outline' },
  { key: 'cable', label: 'Kabelzug', icon: 'git-pull-request-outline' },
  { key: 'machines', label: 'Maschinen', icon: 'cog-outline' },
  { key: 'other', label: 'Sonstiges', icon: 'apps-outline' },
];

export const GOALS = [
  { key: 'muscle_building', label: 'Muskelaufbau', icon: 'trending-up-outline' },
  { key: 'strength', label: 'Kraft', icon: 'flash-outline' },
  { key: 'mobility', label: 'Dehnung & Mobilität', icon: 'leaf-outline' },
  { key: 'rehab', label: 'Rehabilitation', icon: 'medkit-outline' },
];

export const MUSCLE_LABELS = {
  abs: 'Gerade Bauchmuskeln',
  abductors: 'Abduktoren',
  adductors: 'Adduktoren',
  biceps: 'Bizeps',
  calves: 'Waden',
  chest: 'Brust',
  forearms: 'Unterarme',
  front_delts: 'Vordere Schulter',
  glutes: 'Gesäß',
  hamstrings: 'Beinbeuger',
  hip_flexors: 'Hüftbeuger',
  lats: 'Latissimus',
  lower_back: 'Unterer Rücken',
  obliques: 'Seitliche Bauchmuskeln',
  quadriceps: 'Quadrizeps',
  rear_delts: 'Hintere Schulter',
  side_delts: 'Seitliche Schulter',
  traps: 'Trapez',
  triceps: 'Trizeps',
  upper_back: 'Oberer Rücken',
};

export const EQUIPMENT_LABELS = {
  barbell: 'Langhantel',
  bench: 'Bank',
  cable: 'Kabelzug',
  dip_bars: 'Dipstation',
  dumbbell: 'Kurzhanteln',
  elliptical: 'Crosstrainer',
  ez_bar: 'SZ-Stange',
  kettlebell: 'Kettlebell',
  landmine: 'Landmine',
  machine: 'Maschine',
  mat: 'Matte',
  pull_up_bar: 'Klimmzugstange',
  plyo_box: 'Plyo-Box',
  rowing_machine: 'Rudergerät',
  smith_machine: 'Multipresse',
  squat_rack: 'Squat Rack',
  stair_climber: 'Stepper',
  stationary_bike: 'Ergometer',
  treadmill: 'Laufband',
  trap_bar: 'Trap Bar',
};

export const DIFFICULTY_LABELS = { beginner: 'Einsteiger', intermediate: 'Fortgeschritten', advanced: 'Erfahren' };
export const CATEGORY_LABELS = { strength: 'Kraft', cardio: 'Cardio', mobility: 'Mobilität', stretching: 'Dehnung' };

const byKey = (list) => Object.fromEntries(list.map((item) => [item.key, item]));
const MUSCLE_GROUP_BY_KEY = byKey(MUSCLE_GROUPS);
const EQUIPMENT_GROUP_BY_KEY = byKey(EQUIPMENT_GROUPS);
const GOAL_BY_KEY = byKey(GOALS);

export function muscleGroupLabel(key) {
  return MUSCLE_GROUP_BY_KEY[key]?.label ?? null;
}

export function equipmentGroupLabel(key) {
  return EQUIPMENT_GROUP_BY_KEY[key]?.label ?? null;
}

export function goalLabel(key) {
  return GOAL_BY_KEY[key]?.label ?? null;
}

export function muscleLabel(key) {
  return MUSCLE_LABELS[key] ?? null;
}

/** Short equipment line for cards: "Langhantel · Bank" or "Ohne Equipment". */
export function equipmentText(equipment, max = 2) {
  const labels = (Array.isArray(equipment) ? equipment : []).map((item) => EQUIPMENT_LABELS[item]).filter(Boolean);
  if (labels.length === 0) return 'Ohne Equipment';
  const shown = labels.slice(0, max).join(' · ');
  return labels.length > max ? `${shown} +${labels.length - max}` : shown;
}

/** Card subtitle: the fine main muscle, else the category. */
export function cardMuscleText(card) {
  return muscleLabel(card?.mainMuscle) ?? CATEGORY_LABELS[card?.category] ?? '';
}

/** Title of a filtered list screen. */
export function filterTitle(filter) {
  if (filter?.favorites) return 'Favoriten';
  if (filter?.muscleGroup) return muscleGroupLabel(filter.muscleGroup) ?? 'Übungen';
  if (filter?.equipmentGroup) return equipmentGroupLabel(filter.equipmentGroup) ?? 'Übungen';
  if (filter?.goal) return goalLabel(filter.goal) ?? 'Übungen';
  return 'Alle Übungen';
}
