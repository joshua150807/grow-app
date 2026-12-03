import { useMemo } from 'react';

import { LEITFRAGEN_AREAS } from '../data/leitfragenAreas';

export function hasAnswer(answersByKey, questionKey) {
  const answer = answersByKey?.[questionKey]?.answer;
  return typeof answer === 'string' && answer.trim().length > 0;
}

// Fortschritt wird nur aus den gespeicherten Antworten abgeleitet (kein eigener State).
// Ein Bereich ist abgeschlossen, wenn jede seiner Leitfragen eine nicht-leere Antwort hat.
export function useLeitfragenProgress(answersByKey) {
  return useMemo(() => {
    const completedKeys = new Set(
      LEITFRAGEN_AREAS
        .filter(area => area.questions.every(question => hasAnswer(answersByKey, question.key)))
        .map(area => area.key)
    );

    const nextArea = LEITFRAGEN_AREAS.find(area => !completedKeys.has(area.key)) ?? null;
    const hasStarted = LEITFRAGEN_AREAS.some(area =>
      area.questions.some(question => hasAnswer(answersByKey, question.key))
    );

    // Step 0 = Szenario, Step n = n-te Leitfrage. Angefangene Bereiche starten bei der ersten offenen Frage.
    let nextStep = 0;
    if (nextArea) {
      const firstOpenIndex = nextArea.questions.findIndex(
        question => !hasAnswer(answersByKey, question.key)
      );
      const hasAnyAnswer = firstOpenIndex > 0;
      nextStep = hasAnyAnswer ? firstOpenIndex + 1 : 0;
    }

    return {
      completedKeys,
      nextArea,
      nextStep,
      hasStarted,
      allComplete: nextArea === null,
    };
  }, [answersByKey]);
}
