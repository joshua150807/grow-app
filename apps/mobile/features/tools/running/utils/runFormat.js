const WEEKDAYS = ['So.', 'Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.'];
const MONTHS = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'];

function pad(value) {
  return String(value).padStart(2, '0');
}

export function formatDistanceKm(meters) {
  if (typeof meters !== 'number' || !Number.isFinite(meters) || meters <= 0) return '–';
  const km = meters / 1000;
  const decimals = km >= 100 ? 1 : 2;
  return `${km.toFixed(decimals).replace('.', ',')} km`;
}

export function formatDuration(totalSeconds) {
  const seconds = Math.max(0, Math.round(Number(totalSeconds) || 0));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(rest)}` : `${minutes}:${pad(rest)}`;
}

export function formatPace(secondsPerKm) {
  if (typeof secondsPerKm !== 'number' || !Number.isFinite(secondsPerKm) || secondsPerKm <= 0) return '–';
  const rounded = Math.round(secondsPerKm);
  return `${Math.floor(rounded / 60)}:${pad(rounded % 60)} /km`;
}

function startOfLocalDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function formatRunDate(iso, now = new Date()) {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '';
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const dayDiff = Math.round((startOfLocalDay(now) - startOfLocalDay(date)) / 86_400_000);
  if (dayDiff === 0) return `Heute, ${time}`;
  if (dayDiff === 1) return `Gestern, ${time}`;
  const sameYear = date.getFullYear() === now.getFullYear();
  const day = `${WEEKDAYS[date.getDay()]} ${date.getDate()}. ${MONTHS[date.getMonth()]}`;
  return `${sameYear ? day : `${day} ${date.getFullYear()}`}, ${time}`;
}

/** Montag 00:00 Ortszeit der Woche von `now`. */
export function startOfLocalWeek(now = new Date()) {
  const day = startOfLocalDay(now);
  const offset = (day.getDay() + 6) % 7;
  day.setDate(day.getDate() - offset);
  return day;
}

export function summarizeWeek(runs, now = new Date()) {
  const weekStart = startOfLocalWeek(now).getTime();
  return (runs || []).reduce((summary, run) => {
    if (new Date(run.startedAt).getTime() < weekStart) return summary;
    return {
      count: summary.count + 1,
      distanceMeters: summary.distanceMeters + (Number(run.distanceMeters) || 0),
      durationSeconds: summary.durationSeconds + (Number(run.durationSeconds) || 0),
    };
  }, { count: 0, distanceMeters: 0, durationSeconds: 0 });
}
