import { compareNewestFirst, sortOpenThenCompleted } from '../../utils/manualOrder';

export function isUrgent(dueAt, completed) {
  if (!dueAt || completed) return false;

  const diff = new Date(dueAt) - new Date();
  return diff > 0 && diff < 60 * 60 * 1000;
}

export function isOverdue(dueAt, completed) {
  if (!dueAt || completed) return false;

  return new Date(dueAt) < new Date();
}

export function formatDueLabel(dueAt, completed) {
  if (!dueAt) return null;

  const dueDate = new Date(dueAt);
  const diff = dueDate - new Date();

  if (!completed && diff < 0) {
    return 'Überfällig';
  }

  if (!completed && diff < 60 * 60 * 1000) {
    const minutes = Math.floor(diff / 60000);
    return `Noch ${minutes} Min.`;
  }

  const timeText = dueDate.toLocaleTimeString('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const isToday = dueDate.toDateString() === new Date().toDateString();

  if (isToday) {
    return `Heute um ${timeText}`;
  }

  const dateText = dueDate.toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
  });

  return `${dateText} um ${timeText}`;
}

function dueTime(todo) {
  const value = Date.parse(todo?.due_at ?? '');
  return Number.isFinite(value) ? value : null;
}

// Todos the user has not placed by hand: soonest due date first, todos without
// a due date after them (newest first).
export function compareTodosByDueDate(a, b) {
  const aDue = dueTime(a);
  const bDue = dueTime(b);
  if (aDue !== null && bDue !== null && aDue !== bDue) return aDue - bDue;
  if ((aDue === null) !== (bDue === null)) return aDue === null ? 1 : -1;
  return compareNewestFirst(a, b);
}

export function sortTodos(todos) {
  return sortOpenThenCompleted(todos, compareTodosByDueDate);
}
