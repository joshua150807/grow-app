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

## Antworten (13.12.)
1. Chat entsteht beim ersten Annehmen. Passt.
2. Wer die Challenge verlässt, bleibt im Chat.
3. Grow-Challenges ohne Chat. Passt.
4. Tagesstand am Abend kommt mit dazu.
5. Erinnerungs-Push gleich in C3.

## Stand C3 (umgesetzt 13.12.)
- **Migration** `20261230120000_community_challenge_chat.sql`, additiv:
  - Merker `start_announced_at`, `end_announced_at`, `summary_on` an der Challenge.
  - Merker `goal_announced_at`, `reminder_on` pro Person.
  - Funktion `community_challenge_sync_chat`.
  - Rückbau: `rollback_community_challenge_chat.sql`, läuft vor dem C1-Rückbau.
- **Chat:**
  - Beim ersten Annehmen einer eigenen Challenge wird eine vorhandene Gruppe mit genau dem Ersteller und allen Eingeladenen verknüpft, sonst entsteht „🏆 Titel“ mit dem Ersteller als Admin.
  - Wer später annimmt, wird hinzugefügt. Das geht nur, wenn der Ersteller Admin der Gruppe ist; in einer verknüpften fremden Gruppe sind die Leute ohnehin schon drin.
  - Klappt der Chat nicht (Sperre, Block, Gruppenlimit), funktioniert die Challenge trotzdem.
  - Verlassen der Challenge ändert nichts am Chat.
- **Systemnachrichten:**
  - „Chat zur Challenge …“
  - „@x macht bei der Challenge mit“
  - „🏁 … startet heute“, nur bei späterem Start
  - „🎉 @x hat das Ziel erreicht!“
  - „📊 Tagesstand“ um 21 Uhr: bei Tageszielen, wer es heute geschafft hat; bei Gesamtzielen die Top 5 in Prozent
  - „🏁 … ist vorbei. Geschafft: …“

  Ein Tipp auf eine dieser Nachrichten öffnet die Challenge.
- **Pushes:**
  - Einladung: „@x fordert dich heraus: „Titel““.
  - Ziel erreicht an den Chat, wie Chat-Pushes, also nicht bei stumm, archiviert oder „Nur Erwähnungen“.
  - Erinnerung um 19 Uhr bei offenen Tageszielen, auch bei Grow-Challenges: „Dir fehlen heute noch 2.000 Schritte für „Titel““.
  - Ein Tipp öffnet jeweils die Challenge.
- **Takt:**
  - Der Server prüft alle 5 Minuten, in der Zeitzone der Challenge.
  - Jede Nachricht und jeder Push wird vorher in der Datenbank „beansprucht“, kommt also auch bei mehreren Servern nur einmal.
- **App:**
  - Challenge-Leiste unter dem Chat-Kopf mit Ring, Heute-Wert und Restzeit.
  - Challenge-Karte in der Gruppeninfo.
  - Knopf „Zum Gruppenchat“ auf der Challenge-Seite.
  - Neue Texte für die Systemnachrichten.
  - Alte App-Versionen zeigen bei den neuen Systemnachrichten „Gruppe aktualisiert“.
- **API:** `GET /community/challenges?conversation_id=…` liefert die Challenge eines Chats, nur wenn man sie sehen darf.
- **Tests:**
  - API-Unit 1368 grün.
  - Integration Community/Social 269 grün, davon neu 4 Tests: Chat beim ersten Annehmen, vorhandene Gruppe verknüpfen, Ziel und Tagesstand nur einmal, Erinnerungen, Start und Ende.
  - Mobile 1227 grün.

### Manuell testen (C3)
1. Challenge mit zwei Freunden erstellen: Beide bekommen einen Einladungs-Push, ein Tipp öffnet die Challenge.
2. Der erste nimmt an: Gruppe „🏆 Titel“ mit dir und ihm erscheint, mit „Chat zur Challenge …“ und „@x macht mit“. Der zweite nimmt an und wird hinzugefügt.
3. Gibt es schon eine Gruppe mit genau euch dreien, wird diese verknüpft und keine neue angelegt.
4. Gesamtziel erreichen: Innerhalb von 5 Minuten erscheint „🎉 … hat das Ziel erreicht!“, die anderen bekommen einen Push.
5. Um 19 Uhr bei offenem Tagesziel: Erinnerungs-Push. Um 21 Uhr: „📊 Tagesstand“ im Chat. Beides einmal pro Tag.
6. Challenge verlassen: Du bleibst im Chat.
