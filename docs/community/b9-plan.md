# B9 – Gemeinsame Freunde und Menschen entdecken

Stand: 12.12.2026 (umgesetzt, wartet auf Abnahme) · Branch: `claude/peaceful-ritchie-yfm0zc`

## Ziel
Unter **Menschen → Entdecken** stehen Vorschläge, auch wenn noch nichts gesucht wurde: „Vorschläge für dich“ mit dem Grund, warum jemand vorgeschlagen wird („3 gemeinsame Freunde“, „Folgt dir“). In Profilen und Suchergebnissen steht, welche Freunde man gemeinsam hat. Es gibt keine neue native Abhängigkeit, alles geht per OTA-Update.

## Ausgangslage
- „Entdecken“ ist heute nur eine Suche nach Benutzernamen (ab 3 Zeichen). Ohne Suche ist der Tab leer.
- Es gibt Freundschaften (gegenseitig, `friendships`) und Folgen (`follows`, private Profile mit Anfrage). Blockierungen gelten in beide Richtungen.
- Freundeslisten anderer Personen sind heute nicht sichtbar.
- Entscheidung vom 09.12.: Von privaten Profilen zeigen Vorschläge nur Name und Bild.

## Entscheidungen

| Thema | Entscheidung |
|---|---|
| Woher Vorschläge kommen | Nachvollziehbar und ohne KI, in dieser Reihenfolge: 1) **Freunde von Freunden** (mehr gemeinsame Freunde zuerst), 2) **Leute, die dir folgen**, denen du nicht folgst, 3) **Leute aus deinen Gruppen**, 4) bis zu 10 **zufällige öffentliche Profile aus deiner Region** (gleiche Zeitzone des Geräts, z. B. „Europe/Berlin“), damit man neue Leute kennenlernt. Ist keine Zeitzone bekannt, kommen zufällige öffentliche, in den letzten 30 Tagen aktive Profile. Höchstens 30 Vorschläge |
| Region | Die App schickt mit dem Aktivitäts-Signal (B1) die Zeitzone des Geräts mit. Kein Standort, keine Stadt. Die Zeitzone wird nur für Vorschläge benutzt und nirgends angezeigt |
| Wer nie vorgeschlagen wird | Man selbst, Freunde, Leute mit offener Freundschaftsanfrage (die stehen unter „Anfragen“), Leute, denen man schon folgt oder eine Follow-Anfrage geschickt hat, Blockierte in beide Richtungen, gesperrte Konten, Konten ohne angenommene Community-Regeln und Konten mit „Mich anderen vorschlagen“ aus. Zufällige Vorschläge nur von öffentlichen Profilen |
| Was ein Vorschlag zeigt | Avatar, Name, @Nutzername und den Grund. Bei privaten Profilen nichts weiter (keine Beiträge, keine Zahlen). Knöpfe: **„Folgen“** (bei privaten Profilen wird daraus eine Follow-Anfrage, der Knopf zeigt dann „Angefragt“) und **„✕“** zum Ausblenden |
| Gemeinsame Freunde | Im Profil steht „Gemeinsame Freunde: @kevin, @josh und 3 weitere“. Antippen öffnet die Liste. In Vorschlägen und Suchergebnissen steht nur die Zahl („3 gemeinsame Freunde“). Blockierte Personen werden nie mitgezählt oder genannt |
| Ausblenden („✕“) | Der Vorschlag verschwindet für **60 Tage**. Die Person kann man weiterhin suchen und hinzufügen |
| Selbst nicht vorgeschlagen werden | Neue Einstellung **„Mich anderen vorschlagen“** in „Privatsphäre“, Standard an. Wer sie ausschaltet, taucht in keinen Vorschlägen auf, ist aber weiter über die Suche zu finden |
| Ort | Tab „Entdecken“ auf der Menschen-Seite: oben die Suche, darunter „Vorschläge für dich“. Hat jemand noch keine Freunde, zeigt der leere Freunde-Tab einen Link dorthin (wie heute) |

## Technik
- **Migration** (additiv) mit Rückbau-Skript:
  - Tabelle `community_suggestion_dismissals` (Person, ausgeblendete Person, Zeitpunkt). RLS an, nur das Backend hat Zugriff.
  - Spalte `community_user_settings.allow_suggestions` (Standard `true`).
  - Funktion `community_people_suggestions(viewer, limit)`, die die drei Quellen mit Grund und Zahl gemeinsamer Freunde liefert.
  - Funktion `community_mutual_friends(viewer, other, limit)`.
- **API:**
  - `GET /v1/community/people/suggestions` → `{ suggestions: [{ user, reason: 'mutual_friends' | 'follows_you' | 'group', mutual_count }] }`.
  - `POST /v1/community/people/suggestions/:userId/dismiss`.
  - `GET /v1/users/:id/mutual-friends` → `{ count, users }`.
  - Zusätzlich (additiv): `mutual_friend_count` in der Suche und im Profil, `mutual_friends_preview` (bis zu 2 Namen) im Profil, `allow_suggestions` in `GET`/`PATCH /v1/community/settings`.
  - Ratenlimits wie bei der Suche.
- **App:**
  - Tab „Entdecken“: Abschnitt „Vorschläge für dich“ mit Hinzufügen und ✕ (optimistisch).
  - Profil: Zeile „Gemeinsame Freunde …“ mit Liste.
  - Zahl der gemeinsamen Freunde in den Suchergebnissen.
  - Schalter „Mich anderen vorschlagen“.
- **Tests:**
  - Integration gegen Postgres 16: Quellen und Reihenfolge, alle Ausschlüsse (Block in beide Richtungen, gesperrt, ohne Regeln, abgeschaltet, ausgeblendet), private Profile ohne Zusatzdaten, gemeinsame Freunde ohne Blockierte, Rückbau, kein Zugriff für App-Clients.
  - Unit: Routen und Schemas.
  - App: Normalizer.
  - Screenshots in der Web-Vorschau.

## Ausrollen
Migration → Backend → OTA-Update. Alles additiv.

## Stand B9 (umgesetzt 12.12.)
Abweichend vom Plan oben ohne eigene SQL-Funktionen: die Abfragen liegen im Backend (`peopleRepository.ts`) und laufen direkt über Postgres.

- **Migration** `20261227120000_community_people_suggestions.sql`: Spalten `allow_suggestions` und `time_zone` in `community_user_settings`, Tabelle `community_suggestion_dismissals` (nur Backend). Rückbau: `rollback_community_people_suggestions.sql` (vor dem B8-Rückbau ausführen). Setzt B1–B8 voraus.
- **API:**
  - `GET /v1/community/people/suggestions` (30/min): bis zu 30 bekannte Vorschläge (gemeinsame Freunde, folgt dir, aus deiner Gruppe), dazu bis zu 10 zufällige öffentliche Profile (`nearby` = gleiche Zeitzone, sonst `new_people` = in den letzten 30 Tagen aktiv).
  - `POST …/:userId/dismiss` (60/min) → 204; die Person kommt nach 60 Tagen wieder in Frage.
  - `GET /v1/users/:id/mutual-friends` (60/min) → `{ count, users }` (bis zu 50).
  - `POST /v1/community/presence` nimmt optional `{ time_zone }` an; ungültige Werte werden ignoriert, die Antwort bleibt 204.
  - Profil: `mutual_friends: { count, preview }`; Suche: `mutual_friend_count`; Einstellungen: `allow_suggestions`.
  - `mutual_count` heißt immer „gemeinsame Freunde“, auch bei Gruppen-Vorschlägen.
- **Nie vorgeschlagen:** man selbst, Freunde und offene Anfragen, Leute, denen man schon folgt oder die man angefragt hat, Blocks in beide Richtungen, Leute ohne angenommene Regeln, gesperrte Konten, „Mich anderen vorschlagen“ aus, für 60 Tage Ausgeblendete. Zufällige Vorschläge nur aus öffentlichen Profilen.
- **App:**
  - „Entdecken“ zeigt ohne Suchbegriff „Vorschläge für dich“ mit „Folgen“ (bei privaten Profilen „Angefragt“; bei „Folgt dir“ „Zurückfolgen“) und ✕.
  - Gründe: „N gemeinsame Freunde“, „Folgt dir“, „Aus deiner Gruppe“, „Aus deiner Region“, „Neu bei Grow“.
  - Profil: „Gemeinsame Freunde: @a, @b und N weitere“, öffnet die Liste „Gemeinsam“ (`/user/mutual/[userId]`).
  - Suche: „N gemeinsame Freunde“ unter dem Namen.
  - Privatsphäre: Schalter „Mich anderen vorschlagen“.
  - Das Aktivitäts-Signal schickt die Zeitzone des Geräts mit.
  - Lässt sich die Vorschlagsliste nicht laden (z. B. älteres Backend), bleibt der Abschnitt einfach weg.
- **Tests:** API-Unit 1346 grün, Integration (Postgres 16) 251 grün, App 1217 grün.
- **Datenschutz:** Die Zeitzone des Geräts ist neu gespeichert. Sie sollte in der Datenschutzerklärung beim Community-Abschnitt erwähnt werden (nur für Vorschläge, nie angezeigt).

### Manuell testen
1. Zwei Konten mit einem gemeinsamen Freund: Bei A erscheint B unter „Vorschläge für dich“ mit „1 gemeinsamer Freund“.
2. ✕ bei B: B verschwindet und kommt auch nach dem Neuladen nicht wieder.
3. „Folgen“ bei einem privaten Profil zeigt „Angefragt“, bei einem öffentlichen „Gefolgt“.
4. Bei B „Mich anderen vorschlagen“ ausschalten: B taucht bei niemandem mehr auf, ist aber über die Suche zu finden.
5. Blockieren in beide Richtungen: Die Person taucht nicht auf, und blockierte Freunde zählen nicht als gemeinsame Freunde.
6. Profil einer Person mit gemeinsamen Freunden: Die Zeile ist zu sehen, ein Tipp öffnet die Liste.

## Antworten (12.12.)
1. Die Quellen passen. Dazu kommen ein paar zufällige Leute aus dem gleichen Land, wie bei Instagram.
2. Gemeinsame Freunde wie bei Instagram, also mit Namen.
3. Der Knopf heißt „Folgen“.
4. „Mich anderen vorschlagen“ kommt, Standard an.
5. Nach „✕“ darf die Person nach 60 Tagen wieder auftauchen.

## Fragen (beantwortet)
1. **Quellen:** Passen Freunde von Freunden, Leute, die dir folgen, und Leute aus deinen Gruppen? Oder sollen Gruppen raus, weil man sich dort oft nur flüchtig kennt?
2. **Gemeinsame Freunde:** Sollen im Profil die **Namen** stehen („@kevin, @josh und 3 weitere“, wie bei Instagram) oder nur die **Zahl** („5 gemeinsame Freunde“)? Namen verraten, mit wem die andere Person befreundet ist.
3. **Knopf im Vorschlag:** „Hinzufügen“ (Freundschaftsanfrage) oder „Folgen“?
4. **„Mich anderen vorschlagen“:** Soll es diesen Schalter geben, und ist „an“ als Standard richtig?
5. **Ausblenden:** Soll „✕“ dauerhaft gelten, oder soll die Person nach z. B. 90 Tagen wieder auftauchen dürfen?
