/** Kurzer, datenbasierter Hinweis für den Protein-Coach (kein KI-Text). */
export function proteinTip(eaten, goal, hour) {
  const g = Number(goal) || 0;
  const e = Number(eaten) || 0;
  if (g <= 0) return 'Lege ein Proteinziel fest, damit der Coach dich unterstützen kann.';
  const remaining = g - e;
  if (remaining <= 0) return 'Du hast dein Tagesziel geschafft. Mehr ist nicht nötig.';
  const share = e / g;
  if (hour >= 24) {
    return share >= 0.9 ? 'Fast geschafft – an diesem Tag hat nur wenig gefehlt.' : 'An diesem Tag blieb noch Luft nach oben.';
  }
  const mealsLeft = hour < 11 ? 3 : hour < 15 ? 2 : hour < 20 ? 1 : 0;
  if (mealsLeft === 0) {
    return remaining <= 40
      ? 'Ein Skyr oder Magerquark am Abend schließt die Lücke.'
      : 'Heute wird es knapp. Morgen früh mit einer proteinreichen Mahlzeit starten.';
  }
  const perMeal = Math.ceil(remaining / mealsLeft);
  return `Plane etwa ${perMeal} g Protein für ${mealsLeft === 1 ? 'deine nächste Mahlzeit' : `jede der nächsten ${mealsLeft} Mahlzeiten`} ein.`;
}
