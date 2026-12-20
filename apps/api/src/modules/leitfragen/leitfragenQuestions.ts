/**
 * Leitfragen areas and questions known to the backend (keys must match
 * apps/mobile/features/tools/leitfragen/data/leitfragenAreas.js; a test checks this).
 * Question keys must never be renamed after release (stored in leitfragen_answers.question_key).
 */
export type LeitfragenArea = { key: string; title: string; questions: Array<{ key: string; title: string }> };

export const LEITFRAGEN_AREAS: readonly LeitfragenArea[] = [
  {
    "key": "body",
    "title": "Körper & Leistungsfähigkeit",
    "questions": [
      {
        "key": "body_q1",
        "title": "Wie soll die optisch attraktivste Version von dir aussehen – und was soll deine Erscheinung ausstrahlen?"
      },
      {
        "key": "body_q2",
        "title": "Was soll dein Körper außergewöhnlich gut können?"
      },
      {
        "key": "body_q3",
        "title": "Welche körperliche Herausforderung möchtest du mindestens einmal bewältigen?"
      },
      {
        "key": "body_q4",
        "title": "Was möchtest du selbst im hohen Alter noch körperlich tun können?"
      }
    ]
  },
  {
    "key": "lifestyle",
    "title": "Lebensstil & Möglichkeiten",
    "questions": [
      {
        "key": "lifestyle_q1",
        "title": "Wie soll deine finanzielle Situation aussehen?"
      },
      {
        "key": "lifestyle_q2",
        "title": "Wie öffentlich oder privat möchtest du leben – und wie bekannt möchtest du sein?"
      },
      {
        "key": "lifestyle_q3",
        "title": "Wo möchtest du leben – und wie soll dein Traumzuhause aussehen?"
      },
      {
        "key": "lifestyle_q4",
        "title": "Welche materiellen Wünsche möchtest du dir in deinem Leben erfüllen können?"
      },
      {
        "key": "lifestyle_q5",
        "title": "Welche Reisen, Abenteuer und besonderen Erlebnisse möchtest du in deinem Leben unbedingt gemacht haben?"
      },
      {
        "key": "lifestyle_q6",
        "title": "Was möchtest du mit deinem Geld und deinen Möglichkeiten für andere Menschen tun können?"
      }
    ]
  },
  {
    "key": "character",
    "title": "Charakter & Werte",
    "questions": [
      {
        "key": "character_q1",
        "title": "Welche Eigenschaften sollen Menschen, die dich wirklich kennen, ohne zu zögern mit dir verbinden?"
      },
      {
        "key": "character_q2",
        "title": "Welche Werte und Prinzipien sollen dein Handeln bestimmen – gerade dann, wenn es schwierig wird oder niemand zusieht?"
      },
      {
        "key": "character_q3",
        "title": "Wie möchtest du auf Menschen wirken – und wie sollen sie sich in deiner Gegenwart fühlen?"
      },
      {
        "key": "character_q4",
        "title": "Wie möchtest du mit eigenen Fehlern, Rückschlägen und schwierigen Situationen umgehen?"
      },
      {
        "key": "character_q5",
        "title": "Welches Wissen und welche Weisheit möchtest du besitzen?"
      }
    ]
  },
  {
    "key": "love",
    "title": "Liebe & Beziehungen",
    "questions": [
      {
        "key": "love_q1",
        "title": "Was soll den Partner auszeichnen, mit dem du dein Leben teilen möchtest?"
      },
      {
        "key": "love_q2",
        "title": "Wie soll eure Beziehung sein – und worauf soll sie beruhen?"
      },
      {
        "key": "love_q3",
        "title": "Wie soll deine Familie später aussehen – und wer soll dazugehören?"
      },
      {
        "key": "love_q4",
        "title": "Wie sollen deine Kinder dich als Vater oder Mutter erleben?"
      },
      {
        "key": "love_q5",
        "title": "Wie sollen deine Beziehungen zu deinen Eltern, Geschwistern und deiner weiteren Familie aussehen?"
      },
      {
        "key": "love_q6",
        "title": "Welche Freundschaften möchtest du dein Leben lang haben – und was sollen sie auszeichnen?"
      },
      {
        "key": "love_q7",
        "title": "Welche gemeinsamen Momente, Traditionen und Erinnerungen möchtest du mit den Menschen schaffen, die du liebst?"
      },
      {
        "key": "love_q8",
        "title": "Wie sollen die Menschen, die du liebst, deine Liebe zu ihnen erleben?"
      }
    ]
  },
  {
    "key": "lifework",
    "title": "Lebenswerk & Sinn",
    "questions": [
      {
        "key": "lifework_q1",
        "title": "Was ist die Sache, für die du wirklich brennst?"
      },
      {
        "key": "lifework_q2",
        "title": "Was möchtest du aus dieser Sache erschaffen – und wie weit möchtest du sie bringen?"
      },
      {
        "key": "lifework_q3",
        "title": "Wie viel Geld möchtest du mit dieser Sache verdienen – und ab welchem Punkt wäre es für dich genug?"
      },
      {
        "key": "lifework_q4",
        "title": "Wie möchtest du mit diesem Lebenswerk anderen Menschen helfen?"
      },
      {
        "key": "lifework_q5",
        "title": "Wie soll dein idealer Weg aussehen, um all das zu erreichen?"
      },
      {
        "key": "lifework_q6",
        "title": "Worin soll für dich der Sinn deines Lebens liegen?"
      }
    ]
  },
  {
    "key": "legacy",
    "title": "Vermächtnis",
    "questions": [
      {
        "key": "legacy_q1",
        "title": "Was sollen die Menschen, die dich kannten, eines Tages über dich erzählen?"
      },
      {
        "key": "legacy_q2",
        "title": "Was möchtest du deiner Familie und den Generationen nach dir hinterlassen?"
      },
      {
        "key": "legacy_q3",
        "title": "Was möchtest du erschaffen, das dich überdauert?"
      },
      {
        "key": "legacy_q4",
        "title": "Wie lange soll dein Name weiterleben – und wofür soll er stehen?"
      },
      {
        "key": "legacy_q5",
        "title": "Wenn all das Wirklichkeit geworden wäre: Könntest du am Ende wunschlos glücklich von dieser Welt gehen und sagen, dass du genau das Leben gelebt hast, das du leben wolltest?"
      }
    ]
  }
];

const QUESTIONS = new Map(LEITFRAGEN_AREAS.flatMap((area) => area.questions.map((question) => [question.key, { ...question, areaKey: area.key }] as const)));

/** Yes/no style questions where a short honest answer is enough for Grow Points. */
export const RELAXED_LENGTH_QUESTIONS: ReadonlySet<string> = new Set(['legacy_q5']);

export function findLeitfragenQuestion(questionKey: string) {
  return QUESTIONS.get(questionKey) ?? null;
}

export function findLeitfragenArea(areaKey: string) {
  return LEITFRAGEN_AREAS.find((area) => area.key === areaKey) ?? null;
}
