# Creator-Regeln – Version `2026-12-v2`

Diese Fassung zeigt die App bei „Creator werden“ (`apps/mobile/features/creator/creatorTerms.js`). Die API nimmt
`POST /v1/creator/join` nur mit genau dieser Version an (`CREATOR_TERMS_VERSION` in
`apps/api/src/modules/creator/creatorVideoService.ts`) und speichert Version und Zeitpunkt am Creator.
Wer den Text ändert, erhöht die Version an **beiden** Stellen gleichzeitig (ein Test prüft das). Alte Builds
bekommen dann beim Creator-Werden einen Validierungsfehler; bestehende Creator sind nicht betroffen.

> Hinweis: Das ist eine verständliche Fassung für V1, keine Rechtsberatung. Vor dem öffentlichen Start bitte
> rechtlich prüfen lassen (Lizenz, Widerruf, Datenschutz).

1. **Nur eigene Videos:** oder Videos, für die alle Rechte vorliegen (auch Musik und gezeigte Personen).
   Eine Altersprüfung gibt es hier nicht; das Alter wird bei der Registrierung abgefragt.
2. **Nutzungsrecht:** Der Creator erlaubt Grow, freigegebene Videos in der App zu zeigen (Feed, Profil, Teilen in
   Chats). Nicht exklusiv, kostenlos, keine Bezahlung in V1.
3. **Widerruf:** Jedes Video kann jederzeit zurückgezogen werden. Es verschwindet aus Feed und Profil, die Dateien
   werden gelöscht. Bei Account-Löschung gilt das für alle Videos.
4. **Prüfung:** Jedes Video wird vor der Veröffentlichung von einem Menschen geprüft. Es muss motivierend sein und
   zu Grow passen. Keine Werbung, keine gefährlichen Trainings- oder Gesundheitstipps, Community-Regeln gelten.
   Grow kann Videos ablehnen oder später entfernen (mit Begründung).
5. **Sperre:** Bei Verstößen kann der Creator-Zugang gesperrt werden; die Videos sind dann nicht im Feed.
