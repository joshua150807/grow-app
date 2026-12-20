/** Hilfen für die KI-Foto-Schätzung: Bestandteile skalieren und summieren. */

const round1 = (value) => Math.round(value * 10) / 10;

/** Bestandteil auf eine neue Menge (g) umrechnen; Nährwerte proportional. */
export function scalePhotoItem(item, amountG) {
  const amount = Number(amountG);
  if (!item || !Number.isFinite(amount) || amount <= 0) return item;
  if (!item.amount_g || item.amount_g <= 0) return { ...item, amount_g: Math.round(amount) };
  const factor = amount / item.amount_g;
  return {
    ...item,
    amount_g: Math.round(amount),
    kcal: Math.round(item.kcal * factor),
    protein_g: round1(item.protein_g * factor),
    carbs_g: round1(item.carbs_g * factor),
    fat_g: round1(item.fat_g * factor),
  };
}

export function sumPhotoItems(items) {
  return (items ?? []).reduce((sum, item) => ({
    kcal: sum.kcal + (Number(item.kcal) || 0),
    protein_g: round1(sum.protein_g + (Number(item.protein_g) || 0)),
    carbs_g: round1(sum.carbs_g + (Number(item.carbs_g) || 0)),
    fat_g: round1(sum.fat_g + (Number(item.fat_g) || 0)),
  }), { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 });
}
