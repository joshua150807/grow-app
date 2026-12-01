// Leitfragen V2: geführte Reise durch 6 Lebensbereiche.
//
// Texte: Platzhalter aus den Design-Mockups, bis die finalen Texte eingesetzt sind.
// Bilder: `null` = Platzhalter-Slot. Finale Bilder einfach per require(...) eintragen.
//
// WICHTIG: Ein bestehender question.key darf nach Release nicht mehr umbenannt werden,
// sonst finden Nutzer ihre gespeicherten Antworten (leitfragen_answers.question_key) nicht mehr.

export const LEITFRAGEN_INTRO_PARAGRAPHS = [
  'Die sechs Lebensbereiche und ihre Leitfragen sind bewusst aufgebaut und aufeinander abgestimmt. Vertraue auf den Aufbau und konzentriere dich immer nur auf die jeweilige Leitfrage.',
  'Lies vor jedem Bereich das Szenario aufmerksam. Wenn du es wirklich auf dich wirken lässt, wirst du empfänglicher für große Gedanken und erkennst klarer, was du wirklich willst.',
  'Beantworte die Leitfragen zuerst aus deinen eigenen Gedanken heraus. Die Gedankenanstöße sind nur dafür da, dir zusätzliche Möglichkeiten und Perspektiven zu eröffnen.',
  'Und das Wichtigste: Begrenze deine Träume nicht durch das, was du oder andere heute für realistisch halten. Träume so groß wie nur möglich und beschreibe bis ins kleinste Detail das Leben, das für dich das schönste wäre – ohne einen einzigen Abstrich.',
  'Es geht zunächst nicht darum, wie du dieses Leben erschaffst. Es geht darum, herauszufinden, welches Leben du wirklich führen möchtest.',
];

export const LEITFRAGEN_AREAS = [
  {
    key: 'body',
    title: 'Körper & Leistungsfähigkeit',
    stepperLabel: 'Körper &\nLeistungs-\nfähigkeit',
    icon: 'arm-flex-outline',
    cardImage: null,
    scenarioImage: null,
    completionImage: null,
    scenario: {
      title: 'Spiegel-Szenario',
      subtitle: 'Lies dieses Szenario aufmerksam, um empfänglicher für große Gedanken zu werden.',
      paragraphs: [
        'Du wachst morgens auf.',
        'Noch etwas verschlafen gehst du Richtung Bad. Im Vorbeigehen fällt dein Blick in den Spiegel.',
        'Eigentlich wolltest du einfach weitergehen.',
        'Doch plötzlich bleibst du stehen. Wie angewurzelt.',
        'Für einen Moment betrachtest du einfach nur den Menschen vor dir – und realisierst zum ersten Mal wirklich, was du da gerade siehst.',
      ],
      moreParagraphs: [],
    },
    questions: [
      {
        key: 'body_q1',
        title: 'Wie soll die optisch attraktivste Version von dir aussehen – und was soll deine Erscheinung ausstrahlen?',
        image: null,
        hints: [
          { label: 'Deine absolute Traumfigur', text: 'Form, Muskulatur, Definition und Proportionen, die deinem persönlichen Ideal entsprechen.' },
          { label: 'Dein schönstes Gesicht', text: 'markante oder harmonische Züge, gesunde Haut, schöne Haare, ausdrucksstarke Augen und ein strahlendes Lächeln.' },
          { label: 'Eine beeindruckende Ausstrahlung', text: 'Attraktivität, Selbstsicherheit, Stärke, Eleganz und Präsenz.' },
          { label: 'Dein unverwechselbarer Stil', text: 'Haltung, Kleidung, Frisur und Merkmale, die deine Erscheinung vervollständigen.' },
        ],
      },
    ],
    completionText: 'Deine Reflexionen sind gespeichert.\nDer erste Grundstein ist gelegt.',
  },
  {
    key: 'lifestyle',
    title: 'Lebensstil & Möglichkeiten',
    stepperLabel: 'Lebensstil &\nMöglichkeiten',
    icon: 'white-balance-sunny',
    cardImage: null,
    scenarioImage: null,
    completionImage: null,
    scenario: {
      title: 'Dienstag-Szenario',
      subtitle: null,
      paragraphs: [
        'Du wachst morgens auf. Es ist Dienstag. Kein Wecker reißt dich aus dem Schlaf. Kein Gefühl, dass der Tag schon jemand anderem gehört.',
        'Du entscheidest, wie dieser Tag aussieht. Nicht dein Kontostand. Nicht dein Arbeitgeber. Du.',
      ],
      moreParagraphs: [],
    },
    questions: [
      {
        key: 'lifestyle_q1',
        title: 'Wie sieht ein ganz normaler Tag in deinem Traumleben aus?',
        image: null,
        hints: [],
      },
    ],
    completionText: 'Deine Reflexionen sind gespeichert.',
  },
  {
    key: 'character',
    title: 'Charakter & Werte',
    stepperLabel: 'Charakter &\nWerte',
    icon: 'diamond-stone',
    cardImage: null,
    scenarioImage: null,
    completionImage: null,
    scenario: {
      title: 'Charakter-Szenario',
      subtitle: null,
      paragraphs: [
        'Szenario-Text folgt.',
      ],
      moreParagraphs: [],
    },
    questions: [
      {
        key: 'character_q1',
        title: 'Was für ein Mensch möchtest du sein?',
        image: null,
        hints: [],
      },
    ],
    completionText: 'Deine Reflexionen sind gespeichert.',
  },
  {
    key: 'love',
    title: 'Liebe & Beziehungen',
    stepperLabel: 'Liebe &\nBeziehungen',
    icon: 'heart-outline',
    cardImage: null,
    scenarioImage: null,
    completionImage: null,
    scenario: {
      title: 'Familienfest-Szenario',
      subtitle: null,
      paragraphs: [
        'Einmal im Jahr gibt es diesen einen Abend. Heute findet er bei dir statt. Es ist ein warmer Sommerabend. Der lange Tisch in deinem Garten ist voll. Die Kinder spielen, Musik läuft und überall entstehen Gespräche und Lachen.',
        'Doch ohne die Menschen vor dir wäre all das nur ein schönes Haus mit einem langen, leeren Tisch.',
      ],
      moreParagraphs: [],
    },
    questions: [
      {
        key: 'love_q1',
        title: 'Mit welchen Menschen möchtest du dein Leben verbringen?',
        image: null,
        hints: [],
      },
    ],
    completionText: 'Deine Reflexionen sind gespeichert.',
  },
  {
    key: 'lifework',
    title: 'Lebenswerk & Sinn',
    stepperLabel: 'Lebenswerk\n& Sinn',
    icon: 'anvil',
    cardImage: null,
    scenarioImage: null,
    completionImage: null,
    scenario: {
      title: 'Mitternachts-Szenario',
      subtitle: null,
      paragraphs: [
        'Es ist längst dunkel geworden. Du sitzt noch immer an deinem Schreibtisch. Der Raum ist still. Irgendwann fällt dein Blick auf die Uhr. Es ist mitten in der Nacht. Du musst lächeln.',
        'Nicht weil du noch arbeiten musst. Sondern weil du gerade an der Sache arbeitest, die du liebst.',
      ],
      moreParagraphs: [],
    },
    questions: [
      {
        key: 'lifework_q1',
        title: 'An welcher Sache möchtest du arbeiten, weil du sie liebst?',
        image: null,
        hints: [],
      },
    ],
    completionText: 'Deine Reflexionen sind gespeichert.',
  },
  {
    key: 'legacy',
    title: 'Vermächtnis',
    stepperLabel: 'Vermächtnis',
    icon: 'tree-outline',
    cardImage: null,
    scenarioImage: null,
    completionImage: null,
    scenario: {
      title: 'Lagerfeuer-Szenario',
      subtitle: null,
      paragraphs: [
        'Es ist spät geworden. Der Tag deiner Trauerfeier neigt sich langsam dem Ende zu. Manche deiner Geliebten wollen noch nicht gehen. Sie sitzen draußen an der Feuerstelle, an der ihr schon unzählige Abende miteinander verbracht habt.',
        'Und irgendwann geht es gar nicht mehr darum, dass du gestorben bist, sondern darum, dass du gelebt hast.',
      ],
      moreParagraphs: [],
    },
    questions: [
      {
        key: 'legacy_q1',
        title: 'Was sollen die Menschen am Feuer über dich erzählen?',
        image: null,
        hints: [],
      },
    ],
    completionText: 'Deine Reflexionen sind gespeichert.\nDeine Reise ist abgeschlossen.',
  },
];

export function getAreaByKey(areaKey) {
  return LEITFRAGEN_AREAS.find(area => area.key === areaKey) ?? null;
}

export function getAreaIndex(areaKey) {
  return LEITFRAGEN_AREAS.findIndex(area => area.key === areaKey);
}
