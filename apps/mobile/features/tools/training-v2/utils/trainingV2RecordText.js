const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
const loadSuffix = { per_hand: ' pro Hand', per_side: ' pro Seite' };

// Weight as the user logged it for this exercise's load type (added weight shows as "+x kg").
export function recordWeightText(weightKg, loadType) {
  if (weightKg === null || weightKg === undefined) return 'Körpergewicht';
  return `${loadType === 'added_weight_only' ? '+' : ''}${number.format(weightKg)} kg${loadSuffix[loadType] ?? ''}`;
}
