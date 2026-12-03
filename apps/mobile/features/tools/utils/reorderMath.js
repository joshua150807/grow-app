// Puts the reordered open items back into the stored order, keeping completed items in their
// slots (used for habit collections, whose member order also covers completed members).
export function weaveOpenSubsequence(basisIds, orderedOpenIds, completedIds) {
  let openIndex = 0;
  return basisIds.map(id => completedIds.has(id) ? id : orderedOpenIds[openIndex++]);
}
