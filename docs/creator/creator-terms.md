# Creator-Regeln – Version `2026-12-v1`

Diese Fassung zeigt die App beim Antrag (`apps/mobile/features/creator/creatorTerms.js`). Die API nimmt nur
Anträge mit genau dieser Version an (`CREATOR_TERMS_VERSION` in `apps/api/src/modules/creator/creatorSchemas.ts`)
und speichert Version, Zeitpunkt und die 18+-Bestätigung am Antrag.
Wer den Text ändert, erhöht die Version an **beiden** Stellen gleichzeitig (alte Builds bekommen dann bei einem
neuen Antrag einen Validierungsfehler; bereits freigeschaltete Creator sind nicht betroffen).

> Hinweis: Das ist eine verständliche Fassung für V1, keine Rechtsberatung. Vor dem öffentlichen Start bitte
> rechtlich prüfen lassen (Lizenz, Widerruf, Datenschutz).

1. **Wer Creator werden kann:** mindestens 18 Jahre alt. Nur eigene Videos oder Videos, für die alle Rechte
   vorliegen (auch Musik und gezeigte Personen).
2. **Nutzungsrecht:** Der Creator erlaubt Grow, freigegebene Videos in der App zu zeigen (Feed, Profil, Teilen in
   Chats). Nicht exklusiv, kostenlos, keine Bezahlung in V1.
3. **Widerruf:** Jedes Video kann jederzeit zurückgezogen werden. Es verschwindet aus Feed und Profil, die Dateien
   werden gelöscht. Bei Account-Löschung gilt das für alle Videos.
4. **Prüfung:** Jedes Video wird vor der Veröffentlichung von einem Menschen geprüft. Es muss motivierend sein und
   zu Grow passen. Keine Werbung, keine gefährlichen Trainings- oder Gesundheitstipps, Community-Regeln gelten.
   Grow kann Videos ablehnen oder später entfernen (mit Begründung).
5. **Sperre:** Bei Verstößen kann der Creator-Zugang gesperrt werden; die Videos sind dann nicht im Feed.
