export function moveItem(list, fromIndex, toIndex) {
  if (!Array.isArray(list)) return [];
  if (
    fromIndex === toIndex
    || fromIndex < 0
    || toIndex < 0
    || fromIndex >= list.length
    || toIndex >= list.length
  ) return list;

  const next = [...list];
  const [item] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, item);
  return next;
}

export function projectReorderIndex(contentY, layouts, fallbackIndex = -1) {
  const measured = layouts
    .map((layout, index) => layout ? { ...layout, index } : null)
    .filter(Boolean)
    .sort((a, b) => a.y - b.y);

  if (measured.length === 0) return fallbackIndex;
  if (contentY <= measured[0].y + measured[0].height / 2) return measured[0].index;

  for (const layout of measured) {
    if (contentY < layout.y + layout.height / 2) return layout.index;
  }

  return measured[measured.length - 1].index;
}

export function weaveOpenSubsequence(basisIds, orderedOpenIds, completedIds) {
  let openIndex = 0;
  return basisIds.map(id => completedIds.has(id) ? id : orderedOpenIds[openIndex++]);
}
