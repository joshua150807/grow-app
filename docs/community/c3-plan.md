# C3 – Challenge-Gruppenchat, Systemnachrichten, Pushes (Plan)

Stand: 13.12.2026 · Grundlage: [c-plan.md](./c-plan.md), Antwort 5: Jede Challenge bekommt einen Gruppenchat. Gibt es schon eine Gruppe mit genau diesen Personen, wird diese verknüpft.

## Ziel
Wer bei einer eigenen Challenge mitmacht, landet automatisch in einem gemeinsamen Chat. Dort sieht man, wer dazukommt und wer das Ziel erreicht hat. Einladungen und Erfolge kommen als Push.

## Vorschlag

### 1. Chat zur Challenge (Backend)
- **Nur bei eigenen (privaten) Challenges.** Grow-Challenges haben oft Hunderte Teilnehmer, eine Gruppe hat höchstens 20.
- **Wann:** sobald die erste eingeladene Person annimmt. Dann sind zwei Personen dabei, und niemand landet ungefragt in einem Chat.
- **Vorhandene Gruppe:** Gibt es beim Annehmen eine Gruppe, in der genau der Ersteller und alle Eingeladenen (ohne Ablehner) Mitglied sind, wird diese verknüpft, statt eine neue anzulegen. Wer später annimmt, ist dann schon drin.
- **Neue Gruppe:**
  - Name ist der Titel der Challenge, zum Beispiel „🏆 10k Woche“.
  - Der Ersteller ist Admin.
  - Jede weitere Person, die annimmt, wird hinzugefügt.
  - Die bestehenden Regeln gelten: höchstens 20 Personen, keine Blocks, Community-Regeln akzeptiert.
- **Verlassen der Challenge:** Man bleibt im Chat. Rauswerfen wäre bei einer verknüpften, schon vorher bestehenden Gruppe falsch. Den Chat kann man wie jede Gruppe selbst verlassen.
- Spalte `conversation_id` gibt es seit C1. Neu ist nur eine Spalte für „Ziel-erreicht schon gemeldet“, als additive Migration mit Rückbau-Skript.

### 2. Systemnachrichten im Chat
Sie erscheinen als graue Zeile wie „@anna wurde hinzugefügt“:
- „🏆 Challenge „10k Woche“ gestartet: 10.000 Schritte pro Tag, 7 Tage“, beim Verknüpfen oder Anlegen des Chats
- „@kevin macht mit“
- „🏁 Die Challenge startet heute“, bei späterem Start
- „🎉 @raphael hat das Ziel erreicht“
- „Die Challenge ist vorbei“, mit Link zum Ergebnis. Platzierungen und Punkte kommen in C4.

„Ziel erreicht“ und „startet heute“ prüft der Server alle paar Minuten. Das läuft im selben Takt, in dem schon die geplanten Nachrichten verschickt werden. Fortschritt bleibt serverseitig berechnet.

### 3. Pushes
- **Einladung:** „@kevin fordert dich heraus: 10k Woche“. Ein Tipp darauf öffnet die Challenge.
- **Ziel erreicht:** kommt über die Systemnachricht im Chat. Es gelten dieselben Regeln wie bei normalen Chat-Nachrichten, also kein Push bei stummgeschaltetem Chat.
- Kein Push für jeden Tageswert, sonst wird es zu viel.

### 4. App
- **Challenge-Seite:** Knopf „Zum Gruppenchat“, sobald ein Chat verknüpft ist.
- **Chat-Kopf und Gruppeninfo:** Karte „Challenge“ mit Ring, Ziel und Restzeit; ein Tipp darauf öffnet die Challenge.
- Neue Systemnachrichten-Texte (`systemEvents.js`) mit Tests.
- Ein Tipp auf den Einladungs-Push öffnet die Challenge-Seite.

### 5. Tests
- Integration:
  - Chat entsteht beim ersten Annehmen.
  - Eine vorhandene Gruppe wird verknüpft.
  - Späteres Annehmen fügt hinzu.
  - Blockierte Personen und eine volle Gruppe werden abgefangen.
  - „Ziel erreicht“ wird nur einmal gemeldet.
- Unit: Notifier-Texte und Routen.
- App: Systemtexte und Navigation aus dem Push.

## Fragen
1. **Wann entsteht der Chat?** Vorschlag: beim ersten Annehmen, nur mit Leuten, die wirklich mitmachen. Alternative: gleich beim Erstellen mit allen Eingeladenen.
2. **Challenge verlassen:** Bleibt man im Chat, wie vorgeschlagen, oder fliegt man raus? Rausfliegen ginge dann nur bei neu angelegten Challenge-Chats, nie bei verknüpften alten Gruppen.
3. **Grow-Challenges ohne Chat:** Passt das? Später ginge eventuell ein großer, nur lesbarer Kanal.
4. **Systemnachrichten:** Reichen die fünf oben? Oder zusätzlich abends ein kurzer Tagesstand, zum Beispiel „Heute geschafft: @anna, @ben“?
5. **Erinnerungs-Push** („Dir fehlen heute noch 2.000 Schritte“, am Abend): jetzt mitmachen oder später?
