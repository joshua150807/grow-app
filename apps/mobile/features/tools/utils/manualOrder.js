function stableId(item) {
  return String(item?.id ?? '');
}

function createdTime(item) {
  const value = Date.parse(item?.created_at ?? '');
  return Number.isFinite(value) ? value : 0;
}

export function compareNewestFirst(a, b) {
  return createdTime(b) - createdTime(a);
}

// Positioned items follow their stored order. Items without a position (new or
// never reordered) come first, ordered by `compareUnpositioned`.
export function compareManualOrder(a, b, compareUnpositioned = compareNewestFirst) {
  const aPositioned = Number.isInteger(a?.sort_position);
  const bPositioned = Number.isInteger(b?.sort_position);
  if (aPositioned !== bPositioned) return aPositioned ? 1 : -1;
  if (!aPositioned) {
    const unpositionedDifference = compareUnpositioned(a, b);
    if (unpositionedDifference !== 0) return unpositionedDifference;
  } else if (a.sort_position !== b.sort_position) {
    return a.sort_position - b.sort_position;
  }
  return stableId(a).localeCompare(stableId(b));
}

export function sortOpenThenCompleted(items, compareUnpositioned = compareNewestFirst) {
  const safeItems = Array.isArray(items) ? items : [];
  const compare = (a, b) => compareManualOrder(a, b, compareUnpositioned);
  const open = safeItems.filter(item => item?.completed !== true).sort(compare);
  const completed = safeItems.filter(item => item?.completed === true).sort(compare);
  return [...open, ...completed];
}

export function mergeHabitTopLevel(items, storedOrder) {
  const slots = new Map((Array.isArray(storedOrder) ? storedOrder : []).map(slot => [
    `${slot?.item_type}:${slot?.item_id}`,
    Number(slot?.position),
  ]));
  return (Array.isArray(items) ? items : [])
    .map(item => ({ ...item, sort_position: slots.has(`${item.type}:${item.id}`)
      ? slots.get(`${item.type}:${item.id}`) : null }))
    .sort((a, b) => {
      const order = compareManualOrder(a, b);
      if (order !== 0) return order;
      return `${a.type}:${a.id}`.localeCompare(`${b.type}:${b.id}`);
    });
}

export function applyOpenDrag(allItems, reorderedOpen) {
  const completed = (Array.isArray(allItems) ? allItems : []).filter(item => item?.completed === true);
  return [...reorderedOpen, ...completed];
}
