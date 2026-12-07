# Social-Profil V1 – Scope & Entscheidungen

Stand: 11.12.2026 (S5–S16 Code fertig) · Branch: `claude/social-profile-v1` (von `main`) · Ziel: komplett vor dem öffentlichen Release.

**Branch-Modell (07.12.2026):** Alle Social-Tickets laufen auf dem dauerhaften Branch `claude/social-profile-dev`. Die Railway-Testumgebung `community-test` deployt von diesem Branch, OTA-Updates für `community-testflight` werden von dort veröffentlicht. Nach `main` kommt das erst nach erfolgreichem Test (per PR). Neue Commits auf `main` werden regelmäßig in den Branch gemergt, damit die Testumgebung nicht veraltet.

**Testumgebung:** API `community-test` auf Railway (`https://grow-api-community-test.up.railway.app`), Test-Build über das EAS-Profil `community-testflight`. Neue Flags werden dort ergänzt; `scripts/betaBuildConfig.test.cjs` hält die Profile synchron. **Die Testumgebung hängt an der Prod-Datenbank.** Daraus folgt: Jede Migration ist rein additiv (keine Änderung an bestehenden Spalten oder Daten), läuft in `begin;`/`commit;` und bekommt ein lokal getestetes Rückbau-Skript (`docs/profile-social/rollback_*.sql`). Auf der Prod-API (`grow-api`) bleiben alle neuen Flags aus, bis die QA durch ist; Testdaten aus der Beta landen in Prod und werden vor dem Release gezielt gelöscht.

Grow bekommt ein persönliches Profil mit dem Funktionsumfang von Instagram: Folgen, Beiträge, Likes, Kommentare, Stories, Highlights, Beiträge senden und ein Feed der Leute, denen man folgt. Funktional orientieren wir uns an Instagram. Aussehen, Texte und Bezeichnungen bleiben im Grow-Design und bauen Instagram nicht nach.

**Voraussetzung:** Community V1 ist abgeschlossen (T7–T9 in [`../community/v1-scope.md`](../community/v1-scope.md)). Freunde, Blockieren, Melden, Moderations-Queue, Push, Rate-Limits und Feature-Flags werden hier wiederverwendet.

## Getroffene Entscheidungen (06.12.2026)

| Thema | Entscheidung |
|---|---|
| Zeitpunkt | Alles vor dem Release, auch Kommentare, Video-Beiträge und -Stories, Story-Editor und Gefolgt-Feed |
| Folgen und Freunde | Folgen kommt **zusätzlich**. Freundschaften bleiben unverändert, Chats weiter nur unter Freunden. Folgen gilt für Profil, Beiträge und Stories |
| Sichtbarkeit | Profil wählbar öffentlich oder privat, **Standard privat** (auch für bestehende Nutzer). Bei privaten Profilen gibt es Follow-Anfragen |
| Moderation | Jedes Bild, jeder Videoausschnitt und jeder Kommentar wird beim Hochladen automatisch geprüft (kostenloser OpenAI-Moderations-Endpunkt). Unauffälliges ist sofort sichtbar, Auffälliges wird blockiert oder geht in die Admin-Queue. Dazu Melden und Löschen. **Creator-Videos im Video-Feed werden weiter manuell freigegeben** |
| Profil-Tab | Aufbau wie bei Instagram: Kopfbereich mit Profilbild, Zählern, Name, Bio und Button; darunter Highlights und das Beitrags-Raster. Die Statistiken werden zu einem kleinen Button im Kopfbereich |
| Gefolgt-Feed | Im **Community-Tab** oben: Stories-Leiste, darunter die Beiträge der Leute, denen man folgt. Der Video-Feed bleibt unverändert |

## Umfang

### Folgen und Privatsphäre
- Folgen und Entfolgen. Bei privaten Profilen wird daraus eine Anfrage: annehmen, ablehnen oder zurückziehen
- Follower und Gefolgt als Listen mit Suche. Eigene Follower lassen sich entfernen
- Zähler für Beiträge, Follower und Gefolgt
- Profil öffentlich oder privat. Beim Wechsel auf öffentlich werden offene Anfragen automatisch angenommen (wie bei Instagram)
- Privates Profil, dem man nicht folgt: Man sieht Kopfbereich und Zähler, aber keine Beiträge, Stories, Highlights oder Listen
- Blockieren (aus Community V1) entfernt Follows in beide Richtungen und blendet Profil, Beiträge, Stories und Kommentare gegenseitig aus

### Profil-Tab und fremde Profile
- Eigenes Profil (`(tabs)/profile`): Profilbild mit Story-Ring, Zähler, Name, Bio, „Profil bearbeiten“, Statistik-Button, Highlights-Leiste, Beitrags-Raster mit 3 Spalten, Button zum Erstellen (Beitrag, Story, Highlight)
- Fremdes Profil (`user/[userId]`): gleicher Aufbau, dazu „Folgen“, „Angefragt“ oder „Gefolgt“, „Nachricht“ (nur bei Freunden), Menü mit Melden und Blockieren
- Der bestehende Statistik-Screen bleibt und ist über den Button erreichbar

### Beiträge
- Bis zu 10 Fotos oder Videos pro Beitrag, Seitenverhältnis wählbar (1:1, 4:5), Bildunterschrift bis 2200 Zeichen
- Raster im Profil, Detailansicht zum Wischen durch die Medien
- Bildunterschrift bearbeiten, Beitrag löschen
- Likes mit Zähler und Liste, wer geliked hat (nur für eigene Beiträge)
- Kommentare bis 1000 Zeichen. Löschen können die Verfasser des Kommentars und die Verfasser des Beitrags. Kommentare lassen sich pro Beitrag abschalten
- Beitrag in Chats senden, nach dem Muster „Video teilen“. Empfänger, die den Beitrag nicht sehen dürfen (privates Profil), sehen einen Platzhalter
- Melden von Beiträgen und Kommentaren

### Gefolgt-Feed (Community-Tab)
- Stories-Leiste oben: zuerst die eigene Story, dann ungesehene Stories, dann gesehene
- Darunter die Beiträge der Leute, denen man folgt, neueste zuerst, mit Cursor-Paging. Kein Algorithmus in V1

### Stories
- Foto- und Video-Stories, 24 Stunden sichtbar
- Aufnahme mit der Kamera oder Auswahl aus der Galerie
- Viewer mit Fortschrittsbalken: Tippen für vor und zurück, Halten zum Pausieren, Wischen nach unten zum Schließen, Wischen zur nächsten Person
- „Gesehen“-Status, eine Liste der Personen, die zugesehen haben (nur für eigene Stories), Story löschen
- Auf eine Story antworten öffnet den Chat (nur bei Freunden)
- Story-Editor: Text in mehreren Stilen und Farben, Emoji-Sticker, Verschieben, Skalieren und Drehen. Das Ergebnis wird in ein Bild umgewandelt und hochgeladen
- Archiv: Abgelaufene Stories bleiben für die eigene Person sichtbar, bis sie gelöscht werden

### Highlights
- Highlights aus archivierten Stories anlegen: Titel bis 30 Zeichen, Titelbild auswählbar
- Bearbeiten (Stories hinzufügen oder entfernen, umbenennen), Reihenfolge ändern, löschen
- Sichtbar wie die Beiträge, abhängig vom Profil (öffentlich oder privat)

### Aktivität und Push
- Aktivitäts-Liste (Herz-Symbol im Community-Tab): neue Follower, Follow-Anfragen, Likes, Kommentare, angenommene Anfragen
- Push für Follow-Anfrage, neuen Follower, Kommentar und angenommene Anfrage. Likes werden gebündelt und nicht einzeln gepusht

## Aufbau

- **Backend:** neues Modul `apps/api/src/modules/social/` (Folgen, Privatsphäre, Beiträge, Kommentare, Stories, Highlights, Feed, Aktivität) mit Routen in `routes/v1/social*.ts`. Dazu zwei gemeinsame Bausteine: `modules/media/` (Upload-Freigabe, signierte Lese-URLs, Löschung) und `modules/moderation/` (Anbieter-Schnittstelle, OpenAI-Adapter, Wortfilter)
- **Datenbank:** neue Tabellen nur über additive Migrationen in `supabase/migrations`. Das Backend greift direkt über Postgres darauf zu (`getPgPool()`, Funktionen nach dem Muster `community_*` mit Präfix `social_*`), nicht über PostgREST (siehe AGENTS.md)
- **App:** `apps/mobile/features/social/` (screens, hooks, components, services, utils). Routen: Profil-Tab, `user/[userId]`, `post/[postId]`, `story/[userId]`, `highlight/[highlightId]`, `create/*`, Community-Tab
- **Alte Builds:** Alle Endpunkte sind neu und additiv. Bestehende Endpunkte für Profil und Community ändern ihr Antwortformat nicht

### Datenmodell (Entwurf, wird in S1/S2 festgelegt)
| Tabelle | Inhalt |
|---|---|
| `social_profile_settings` | `user_id`, `is_private` (Standard `true`). Eigene Tabelle, damit `profiles` unverändert bleibt |
| `follows` | `follower_id`, `followee_id`, `status` (`pending`/`accepted`), Zeitstempel; eindeutiges Paar, keine Selbst-Follows |
| `posts` | `author_id`, `caption`, `comments_enabled`, `status` (`processing`/`published`/`pending_review`/`blocked`/`removed`), Zeitstempel |
| `post_media` | `post_id`, `position`, `kind` (`image`/`video`), Speicherpfade (Datei, Vorschaubild), Breite, Höhe, Dauer |
| `post_likes`, `post_comments` | Likes und Kommentare (mit `status` für die Moderation) |
| `stories` | `author_id`, Medium, `expires_at`, `status`, `archived` |
| `story_views` | `story_id`, `viewer_id`, `viewed_at` |
| `highlights`, `highlight_items` | Titel, Titelbild, Reihenfolge, Verknüpfung zu den Stories |
| `moderation_checks` | Ziel, Anbieter, Kategorien und Werte, Entscheidung, Zeitpunkt |
| `social_activity` | Empfänger, Art, auslösende Person, Ziel, gelesen |
| `content_reports` | bestehende Tabelle, `target_type` wird um `post`, `comment`, `story` erweitert |

### Medien und Speicher
- Alle Medien liegen **privat**. Abgerufen werden sie nur über kurzlebige signierte URLs, die das Backend nach der Prüfung der Berechtigung ausstellt (privates Profil, Blockierung, Status). Öffentliche Links gibt es nicht
- Hochladen: Die App fragt beim Backend eine Upload-Freigabe an, lädt direkt in den Speicher hoch und bestätigt danach. Das Backend prüft Typ, Größe, Abmessungen und Dauer
- Bilder werden auf dem Gerät auf eine lange Kante von höchstens 1440 px verkleinert und als JPEG gespeichert. Das Backend erzeugt kleine Vorschaubilder für Raster und Feed
- Beim Löschen von Beiträgen, Stories oder des Accounts werden die Dateien mitgelöscht

### Moderation
1. Ein Upload landet im Status `processing`
2. Das Backend schickt das Bild (bei Videos mehrere Einzelbilder) an den Moderations-Endpunkt
3. Ergebnis:
   - Kategorie Minderjährige mit sexuellem Inhalt → `blocked`, sofort in die Admin-Queue, Konto wird zur Prüfung markiert
   - andere Kategorien über dem Schwellwert → `pending_review`, nicht sichtbar, Admin-Queue
   - sonst → `published`
4. Fällt der Anbieter aus: bis zu drei neue Versuche, danach `pending_review`. Ohne Prüfung geht nichts live
5. Kommentare: Wortfilter, dann der Moderations-Endpunkt für Text, Ablauf wie oben
6. Admin-Queue im CEO-Dashboard: neue Ansicht „Automatisch blockiert“, dazu Meldungen zu Beiträgen, Kommentaren und Stories. Aktionen: freigeben, entfernen, Nutzer sperren
7. Alle Entscheidungen werden protokolliert (`moderation_checks`, bestehendes Moderationsprotokoll)

### Schalter (Kill-Switch)
**Kein Build-Flag** (Abweichung vom ersten Entwurf): Das Projekt liefert jede Funktion in jedem Build aus, `scripts/betaBuildConfig.test.cjs` verbietet `EXPO_PUBLIC_*_ENABLED` in den Build-Profilen. Geschaltet wird nur über die API:

| Bereich | API-Variable (aus → alle Routen antworten 404) |
|---|---|
| Folgen, Profil, später Beiträge, Likes, Kommentare, Feed | `SOCIAL_ENABLED` |
| Stories und Highlights (ab S9) | `STORIES_ENABLED` |
| Videos in Beiträgen und Stories (ab S11) | `SOCIAL_VIDEO_ENABLED` |

Die App fragt beim Anmelden `GET /v1/social/me/settings` (`features/social/socialAvailability.js`). Antwortet die API mit 404 `NOT_FOUND`, bleibt der bisherige Profil-Tab; Netzwerkfehler ändern den letzten bekannten Stand nicht. Der Stand wird gespeichert, damit der Tab beim Start nicht zwischen den Layouts springt. Damit ist auch ein OTA-Update auf den Produktions-Channel ungefährlich, solange `SOCIAL_ENABLED` auf der Prod-API aus ist.

## Grenzen & Limits (Vorschlag)
| Was | Limit |
|---|---|
| Medien pro Beitrag | 10 |
| Bild | 15 MB vor der Verkleinerung, lange Kante 1440 px |
| Video im Beitrag | 60 s, 100 MB |
| Video in der Story | 15 s pro Abschnitt |
| Bildunterschrift / Kommentar | 2200 / 1000 Zeichen |
| Highlight-Titel | 30 Zeichen |
| Beiträge pro Nutzer | 20 pro Tag |
| Stories pro Nutzer | 50 pro Tag |
| Kommentare pro Nutzer | 30/min |
| Follow-Aktionen | 60/h, 7500 Gefolgt insgesamt |
| Offene ausgehende Follow-Anfragen | 200 |

## Offene Entscheidungen für S0
1. **Speicherort der Medien:** ✅ **Cloudflare R2** für Bilder und Videos (entschieden 06.12.2026). Eigener Bucket bzw. Präfix für Social-Medien, privat, Zugriff nur über signierte URLs
2. **Video-Verarbeitung** (Umwandlung, Vorschaubild, Einzelbilder für die Moderation), gemeinsam mit Creator Video-Upload V1: eigener Worker mit ffmpeg auf Railway oder Cloudflare Stream (kostenpflichtig). Entscheidung in S10
3. **Neuer nativer Build:** Alle neuen nativen Module kommen gemeinsam in **einen** Build: `expo-image-manipulator` (Verkleinern, Zuschneiden), `expo-camera` (Story-Kamera), `react-native-view-shot` (Story-Editor) und eventuell `expo-video-thumbnails`. Die genaue Liste wird in S1 festgelegt. Wegen `runtimeVersion: appVersion` gibt es eine neue App-Version; OTA-Updates der alten Version erreichen den Build nicht
4. **OpenAI-API-Key** für den Moderations-Endpunkt anlegen (Gründer besorgt den Key, Stand 06.12.2026). Er liegt nur auf Railway, nie im Client. Vor dem Start prüfen, dass der Endpunkt weiterhin kostenlos ist und Bilder unterstützt
5. **Bestehende Nutzer:** Sie starten privat. Einmaliger Hinweis beim ersten Öffnen des neuen Profils mit der Möglichkeit, auf öffentlich umzustellen

## Recht & App Store
- Datenschutzerklärung: Follows, Beiträge, Stories, Kommentare, Likes, Zuschauer-Listen. Neuer Empfänger: OpenAI (USA) für die Moderation, mit übermittelten Daten (Bilder, Einzelbilder, Kommentartext) und Rechtsgrundlage
- Community-Richtlinien in Version 2 (Beiträge, Stories, Kommentare). Alle müssen erneut zustimmen
- Altersfreigabe im App Store neu beantworten (nutzergenerierte Inhalte, Profile)
- Account-Löschung entfernt alle Medien. Das muss in den Tests nachgewiesen sein
- Guideline 1.2: Melden, Blockieren, Filter und Moderation innerhalb von 24 Stunden gelten auch für Beiträge, Stories und Kommentare

## Tickets
| Ticket | Inhalt | Status |
|---|---|---|
| S0 | Dieses Dokument, Entscheidungen 1–5 klären, Preflight-SQL | fertig bis auf OpenAI-Key (Gründer) |
| S1 | Fundament: Kill-Switch `SOCIAL_ENABLED` + Verfügbarkeits-Prüfung in der App, Modul `social`, Migration `social_profile_settings` + `follows` mit Rückbau-Skript. Nativer Build erst, wenn ein Ticket ihn braucht (Kamera/Editor ab S9/S12; Bilder werden serverseitig verkleinert) | Code fertig, Migration ausgeführt – Gerätetest offen |
| S2 | Medien und Moderation: Upload-Freigabe, signierte URLs, Löschung, Moderations-Baustein mit OpenAI-Adapter und Wortfilter, Admin-Ansicht „Automatisch blockiert“ | Code fertig, Migration ausgeführt (08.12.2026). In der App sichtbar ist nur die Admin-Karte „KI-Prüfung“; hochgeladen wird ab S5. Vorschaubilder (serverseitig) kommen mit S5 |
| S3 | Folgen und Privatsphäre: API, Folgen-Button, Anfragen, Follower- und Gefolgt-Listen, Follower entfernen, Wechsel öffentlich/privat, Zusammenspiel mit Blockieren | Code fertig (07.12.2026) – Gerätetest offen. Suche in Follower-Listen folgt später |
| S4 | Profil-Tab neu: eigenes und fremdes Profil im neuen Aufbau, Statistik-Button, Hinweis für bestehende Nutzer | Code fertig (07.12.2026) – Gerätetest und Design-Feedback offen. Hinweis für bestehende Nutzer folgt mit S15 |
| S5 | Foto-Beiträge: erstellen (Auswahl, Zuschneiden, Bildunterschrift), Raster, Detailansicht, bearbeiten, löschen | Code fertig – Gerätetest offen |
| S6 | Likes und Kommentare inklusive Moderation, Melden und Abschalten | Code fertig – Gerätetest offen |
| S7 | Beiträge in Chats senden, Melden von Beiträgen, Erweiterung von `content_reports` | Code fertig – Gerätetest offen |
| S8 | Gefolgt-Feed im Community-Tab | Code fertig – Gerätetest offen |
| S9 | Foto-Stories: Kamera und Galerie, Stories-Leiste, Viewer, Gesehen-Status, Zuschauer-Liste, Story-Ring, Antwort per Chat | Code fertig – Gerätetest offen |
| S10 | Video-Pipeline, gemeinsam mit Creator Video-Upload V1: Upload zu R2, Umwandlung, Vorschaubild, Einzelbilder für die Moderation | Code fertig (ohne ffmpeg, siehe Abweichungen) – Gerätetest offen |
| S11 | Video-Beiträge und Video-Stories | Code fertig – Gerätetest offen |
| S12 | Story-Editor: Text, Sticker, Gesten, Umwandlung in ein Bild | Code fertig (Ebenen als Daten, siehe Abweichungen) – Gerätetest offen |
| S13 | Archiv und Highlights | Code fertig – Gerätetest offen |
| S14 | Aktivität und Push | Code fertig – Gerätetest offen |
| S15 | Recht und Store: Datenschutz, Richtlinien v2, Altersfreigabe, Nachweis der Medien-Löschung | Datenschutz und Regel-Hinweise fertig, Lösch-Nachweis (DB) per Test; offen: Altersfreigabe (Gründer), Account-Löschung in der App fehlt generell |
| S16 | Gesamt-QA und Merge | automatische Tests grün – gemeinsamer Gerätetest und Merge offen |

Reihenfolge: S1 → S2 → S3 → S4 → S5 → S6/S7 → S8 → S9 → S10 → S11 → S12 → S13 → S14 → S15 → S16. Eine Story nutzt die Medien- und Moderations-Bausteine aus S2, deshalb kommen die Stories nach den Foto-Beiträgen.

## Abweichungen vom Entwurf (S5–S16, Stand 11.12.2026)
- **Videos ohne ffmpeg:** Railway hat keinen Video-Decoder. Das Backend liest Dauer, Größe und Drehung direkt aus dem MP4/MOV-Container (`modules/media/videoInfo.ts`) und überschreibt Metadaten-Boxen (Standort, Gerät), ohne Offsets zu verschieben. Das Vorschaubild erzeugt die App (`expo-video` + `expo-image-manipulator`) und lädt es als normales Bild hoch, das die KI prüft. Ein von der KI blockiertes Vorschaubild blockiert auch das Video.
- **Videos werden immer manuell freigegeben** (AGENTS.md: keine automatische Video-Freigabe zum Start). Beiträge und Stories mit Video gehen in die Admin-Queue „KI-Prüfung“; der Admin spielt sie über einen kurzlebigen Link ab. Freigegebene Stories laufen ab der Freigabe 24 Stunden.
- **Story-Editor speichert Ebenen als Daten** statt eines eingebrannten Bilds: Text und Emoji (Position, Größe, Drehung, Farbe, Schrift) liegen als JSON an der Story, die App zeichnet sie. So prüft der Server den Text (Wortfilter + KI), und `react-native-view-shot` ist nicht nötig.
- **Kein neuer nativer Build nötig** für die Funktionen: alle genutzten Module sind schon im Build. Nur die geänderten Berechtigungstexte (Fotos/Videos, Kamera, Mikrofon) brauchen den nächsten Build.
- **Story-Videos bis 30 s und 50 MB** (Beiträge: 60 s, 100 MB).
- **Aktivität wird berechnet** statt in einer Tabelle `social_activity` gespeichert (Likes, Kommentare, Follows der letzten 30 Tage). Der Gelesen-Zeitpunkt liegt auf dem Gerät.
- **Community-Regeln:** Die Terms-Version bleibt `2026-12-v1`. Ein Hinweis erklärt, dass die Regeln für Beiträge, Stories, Kommentare und Videos gelten (keine neue Regel). Ein Versionssprung würde alle zum erneuten Zustimmen zwingen und alte Builds blockieren; das ist eine eigene Entscheidung.
- **Story-Viewer V1:** eine Person pro Öffnen (kein Wischen zur nächsten Person, kein Wischen nach unten zum Schließen). Reihenfolge der Highlights ist fest (Anlegedatum).

## Freischalten S5–S16 in der Testumgebung
1. **Migrationen** im Supabase SQL Editor in dieser Reihenfolge ausführen (rein additiv, jede in `begin;`/`commit;`):
   1. `supabase/migrations/20261209120000_social_posts.sql`
   2. `supabase/migrations/20261210120000_social_post_shares_reports.sql`
   3. `supabase/migrations/20261211120000_social_stories_videos.sql`

   Kontrolle: `select to_regclass('public.posts'), to_regclass('public.stories'), to_regclass('public.highlights'), (select count(*) from information_schema.columns where table_name = 'messages' and column_name = 'post_id');` liefert drei Namen und `1`.
   Notfall (umgekehrte Reihenfolge): `rollback_social_stories_videos.sql` → `rollback_social_post_shares_reports.sql` → `rollback_social_posts.sql`.
   **Wichtig:** Die API auf `claude/social-profile-dev` braucht alle drei Migrationen. Vorher schlagen Chats (Spalte `messages.post_id`) und Uploads in der Testumgebung fehl. Die Prod-API ist nicht betroffen.
2. **Railway `community-test`:** Deploy-Branch `claude/social-profile-dev`, `SOCIAL_ENABLED=true`. `STORIES_ENABLED` und `SOCIAL_VIDEO_ENABLED` sind standardmäßig an (zum Abschalten `false` setzen). Auf `grow-api` bleibt alles aus.
3. **OTA:** aus `apps/mobile` auf dem Branch `npm run update:community -- "Social-Profil: Beiträge, Stories, Videos, Aktivität"`.
4. **Testen** mit zwei Accounts A und B (A folgt B, beide befreundet) und einem Admin:
   - Beitrag mit mehreren Fotos erstellen, Reihenfolge ändern, Bildunterschrift bearbeiten, löschen
   - Like, Doppeltipp, Liste der Likes, Kommentar schreiben und löschen, Kommentare abschalten
   - Beitrag in einen Chat senden; Empfänger öffnet ihn aus dem Chat
   - Beitrag, Kommentar und Story melden; Admin entfernt den Inhalt aus der Meldung
   - Feed im Community-Tab: Story-Leiste oben, Beiträge von B, Video spielt nur im sichtbaren Beitrag
   - Video-Beitrag (≤ 60 s): erscheint bei A als „wird geprüft“, Admin spielt das Video im Dashboard ab und gibt frei
   - Story mit Kamera und Galerie, Text (Schrift, Farbe, Hintergrund) und Emoji verschieben, skalieren, drehen, auf den Papierkorb ziehen
   - Story bei B: Ring gold → nach dem Ansehen grau; Tippen vor/zurück, Halten pausiert; A sieht „Gesehen von 1“
   - Auf Story antworten (landet im Chat, nur unter Freunden)
   - Video-Story (≤ 30 s) → Admin-Freigabe → läuft 24 h ab Freigabe
   - Archiv → Stories auswählen → Highlight anlegen; Titelbild setzen, Story entfernen, Highlight löschen (lange drücken)
   - Privates Profil ohne Folgen: keine Beiträge, Stories oder Highlights sichtbar; Blockieren blendet alles aus
   - Herz-Symbol im Community-Tab: roter Punkt bei neuen Likes/Kommentaren/Follows; Push für Kommentar, Follower, Anfrage öffnet den richtigen Screen
   - Railway-Logs auf Fehler und `PGRST20x` prüfen

## Nächste Tickets
S17–S21 (Story-Erstellung wie Instagram, Story-Interaktionen, Profilbild groß, Markieren, Teilen): siehe `v2-tickets.md`. Gesamter Gerätetest vor dem Merge: `gesamtcheck.md`.

## Offen vor dem Release (außerhalb von S5–S16)
- **Account-Löschung in der App fehlt** (App-Store-Pflicht, Guideline 5.1.1(v)). Die Social-Daten gehen per Cascade mit dem Auth-User (per Integrationstest belegt), die Dateien löscht `purgeSocialMedia(userId)` (`modules/social/socialAccountCleanup.ts`). Der Lösch-Flow selbst ist ein eigenes Ticket.
- Altersfreigabe im App Store neu beantworten (nutzergenerierte Inhalte, Profile)
- Testdaten aus der Beta in Prod gezielt löschen
- Nächster Build für die neuen Berechtigungstexte

## Freischalten S1–S4 in der Testumgebung
Reihenfolge einhalten – vorher ist alles unsichtbar (Profil-Tab bleibt wie bisher):
1. **Migration** `supabase/migrations/20261207120000_social_follows.sql` im Supabase SQL Editor zwischen `begin;` und `commit;` ausführen (Prod-Datenbank, rein additiv). Kontrolle: `select to_regclass('public.follows'), to_regclass('public.social_profile_settings');` liefert beide Namen. Notfall: `docs/profile-social/rollback_social_follows.sql`.
2. **Railway `community-test`:** Deploy-Branch auf `claude/social-profile-dev` umstellen und `SOCIAL_ENABLED=true` setzen. Auf der Prod-API (`grow-api`) bleibt die Variable weg.
3. **OTA:** `npm run update:community -- "Social-Profil: Folgen und neues Profil"` aus `apps/mobile` auf dem Branch.
4. **Testen** mit zwei Accounts (beide haben die Community-Regeln akzeptiert):
   - Profil-Tab zeigt das neue Layout (Zähler, „Profil bearbeiten“, „Statistiken“, Grow Points); Statistiken, Feedback und Einstellungen sind oben rechts erreichbar
   - Profilbild ändern und Profil bearbeiten funktionieren wie vorher
   - Account B öffnet A (Suche → Profil): A ist privat → „Folgen“ wird „Angefragt“, Inhalt zeigt „Dieses Profil ist privat“
   - A sieht „Follow-Anfragen“ im Profil und bei B „möchte dir folgen“ → Bestätigen → B sieht „Gefolgt“, Zähler stimmt
   - A: Einstellungen → Privatsphäre → „Privates Profil“ aus → Hinweis → offene Anfragen werden bestätigt
   - Follower-/Gefolgt-Listen öffnen, Folgen aus der Liste, eigenen Follower entfernen
   - Blockieren entfernt Follows in beide Richtungen; Blockierte sehen das Profil nicht
   - Railway-Logs beim ersten Aufruf auf `PGRST20x` prüfen (sollte nicht vorkommen: Zugriff läuft direkt über Postgres)

## Freischalten S2 in der Testumgebung
1. **Migration** `supabase/migrations/20261208120000_social_media_moderation.sql` im Supabase SQL Editor zwischen `begin;` und `commit;` ausführen (rein additiv, zwei neue Tabellen). Kontrolle: `select to_regclass('public.social_media_uploads'), to_regclass('public.moderation_checks');` liefert beide Namen. Notfall: `docs/profile-social/rollback_social_media_moderation.sql`.
2. **Railway `community-test`** (erledigt 08.12.2026): `OPENAI_API_KEY`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_SOCIAL_BUCKET=grow-social-media`, `R2_JURISDICTION=eu`. Optional `OPENAI_MODERATION_MODEL` (Standard `omni-moderation-latest`). Fehlt oder ist ein R2-Wert falsch, antworten nur die Upload-Routen mit 503; die API startet trotzdem. Ohne OpenAI-Key landet jeder Upload in der Admin-Warteschlange (fail-closed).
3. **Prüfen:** CEO-Dashboard zeigt die Karte „KI-Prüfung“ mit 0. Echte Uploads gibt es ab S5.

### Ablauf Upload und Prüfung (S2)
1. `POST /v1/social/media/uploads` `{purpose, content_type, byte_size}` → signierte PUT-URL (10 min). Erlaubt: JPEG, PNG, WebP bis 15 MB. Content-Type und Content-Length sind Teil der Signatur. Pro Nutzer höchstens 20 offene und 150 Uploads am Tag
2. Die App lädt direkt zu R2 hoch (`social/<user_id>/<upload_id>.<ext>`, privater Bucket in der EU)
3. `POST /v1/social/media/uploads/:id/complete` → das Backend prüft Größe und echten Dateityp (Datei-Signatur), dann die KI-Prüfung über eine 5-Minuten-URL. Ergebnis `approved`, `pending_review` oder `blocked`; jede Prüfung steht in `moderation_checks`. Ungültige Dateien werden sofort gelöscht. Nicht bestätigte Uploads verfallen nach einer Stunde
4. `pending_review`/`blocked` → Push an Admins/CEO (ohne Inhalt) und Eintrag in der Admin-Ansicht „KI-Prüfung“ (`/v1/admin/social/moderation`, Vorschau zunächst unscharf). Aktionen: freigeben oder entfernen (Datei wird gelöscht); beides wird protokolliert
5. Account-Löschung: Die Datensätze gehen per Cascade, die Dateien liegen unter dem Präfix `social/<user_id>/` und werden in S15 mit gelöscht

## Preflight – bitte in Supabase ausführen (nur lesend, Testumgebung und Prod)
```sql
-- 1) Anzahl Profile (für Mengen- und Kostenabschätzung)
select count(*) from public.profiles;

-- 2) Gibt es bereits Tabellen mit den geplanten Namen?
select table_name from information_schema.tables
where table_schema = 'public'
  and table_name in ('follows', 'posts', 'post_media', 'post_likes', 'post_comments',
                     'stories', 'story_views', 'highlights', 'highlight_items',
                     'social_profile_settings', 'moderation_checks', 'social_activity');

-- 3) Aktuelle Werte für target_type bei Meldungen
select pg_get_constraintdef(oid) from pg_constraint
where conname = 'content_reports_target_type_check';
```

| Check | Ergebnis |
|---|---|
| Anzahl Profile | 26 (06.12.2026) – Moderations- und Speicherkosten vorerst vernachlässigbar |
| Namenskonflikte | keine (06.12.2026) |
| `content_reports_target_type_check` | `CHECK (target_type = ANY (ARRAY['user','message','conversation']))` (06.12.2026) – S7 ersetzt den Constraint additiv um `post`, `comment`, `story` |
