# B9 – Gemeinsame Freunde und Menschen entdecken

Stand: 12.12.2026 (Plan, Fragen offen) · Branch: `claude/peaceful-ritchie-yfm0zc`

## Ziel
Unter **Menschen → Entdecken** stehen Vorschläge, auch wenn noch nichts gesucht wurde: „Vorschläge für dich“ mit dem Grund, warum jemand vorgeschlagen wird („3 gemeinsame Freunde“, „Folgt dir“). In Profilen und Suchergebnissen steht, welche Freunde man gemeinsam hat. Es gibt keine neue native Abhängigkeit, alles geht per OTA-Update.

## Ausgangslage
- „Entdecken“ ist heute nur eine Suche nach Benutzernamen (ab 3 Zeichen). Ohne Suche ist der Tab leer.
- Es gibt Freundschaften (gegenseitig, `friendships`) und Folgen (`follows`, private Profile mit Anfrage). Blockierungen gelten in beide Richtungen.
- Freundeslisten anderer Personen sind heute nicht sichtbar.
- Entscheidung vom 09.12.: Von privaten Profilen zeigen Vorschläge nur Name und Bild.

## Entscheidungen (Vorschlag)

| Thema | Vorschlag |
|---|---|
| Woher Vorschläge kommen | Nachvollziehbar und ohne KI, in dieser Reihenfolge: 1) **Freunde von Freunden** (mehr gemeinsame Freunde zuerst), 2) **Leute, die dir folgen**, mit denen du aber nicht befreundet bist, 3) **Leute aus deinen Gruppen**. Höchstens 30 Vorschläge |
| Wer nie vorgeschlagen wird | Man selbst, Freunde, Leute mit offener Freundschaftsanfrage (die stehen unter „Anfragen“), Blockierte in beide Richtungen, gesperrte Konten und Konten ohne angenommene Community-Regeln |
| Was ein Vorschlag zeigt | Avatar, Name, @Nutzername und den Grund. Bei privaten Profilen nichts weiter (keine Beiträge, keine Zahlen). Knöpfe: **„Hinzufügen“** (Freundschaftsanfrage) und **„✕“** zum Ausblenden |
| Gemeinsame Freunde | Im Profil steht „Gemeinsame Freunde: @kevin, @josh und 3 weitere“. Antippen öffnet die Liste. In Vorschlägen und Suchergebnissen steht nur die Zahl („3 gemeinsame Freunde“). Blockierte Personen werden nie mitgezählt oder genannt |
| Ausblenden („✕“) | Der Vorschlag verschwindet dauerhaft. Die Person kann man weiterhin suchen und hinzufügen |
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

## Fragen
1. **Quellen:** Passen Freunde von Freunden, Leute, die dir folgen, und Leute aus deinen Gruppen? Oder sollen Gruppen raus, weil man sich dort oft nur flüchtig kennt?
2. **Gemeinsame Freunde:** Sollen im Profil die **Namen** stehen („@kevin, @josh und 3 weitere“, wie bei Instagram) oder nur die **Zahl** („5 gemeinsame Freunde“)? Namen verraten, mit wem die andere Person befreundet ist.
3. **Knopf im Vorschlag:** „Hinzufügen“ (Freundschaftsanfrage) oder „Folgen“?
4. **„Mich anderen vorschlagen“:** Soll es diesen Schalter geben, und ist „an“ als Standard richtig?
5. **Ausblenden:** Soll „✕“ dauerhaft gelten, oder soll die Person nach z. B. 90 Tagen wieder auftauchen dürfen?
