# Social-Profil V1 – Scope & Entscheidungen

Stand: 06.12.2026 · Branch: `claude/social-profile-v1` (von `main`) · Ziel: komplett vor dem öffentlichen Release.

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

### Feature-Flags
| Bereich | App | API (Kill-Switch → 404) |
|---|---|---|
| Folgen, Profil, Beiträge, Likes, Kommentare, Feed | `EXPO_PUBLIC_SOCIAL_ENABLED` | `SOCIAL_ENABLED` |
| Stories und Highlights | `EXPO_PUBLIC_STORIES_ENABLED` | `STORIES_ENABLED` |
| Videos in Beiträgen und Stories | `EXPO_PUBLIC_SOCIAL_VIDEO_ENABLED` | `SOCIAL_VIDEO_ENABLED` |

Ohne Flag bleibt der Profil-Tab wie bisher. So lässt sich kurz vor dem Release jeder Bereich einzeln abschalten.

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
| S1 | Fundament: Flags (auch im EAS-Profil `community-testflight` und auf `community-test`), Modul `social`, nativer Build mit allen neuen Modulen, Migration `social_profile_settings` + `follows` | offen |
| S2 | Medien und Moderation: Upload-Freigabe, signierte URLs, Löschung, Moderations-Baustein mit OpenAI-Adapter und Wortfilter, Admin-Ansicht „Automatisch blockiert“ | offen |
| S3 | Folgen und Privatsphäre: API, Folgen-Button, Anfragen, Follower- und Gefolgt-Listen, Follower entfernen, Wechsel öffentlich/privat, Zusammenspiel mit Blockieren | offen |
| S4 | Profil-Tab neu: eigenes und fremdes Profil im neuen Aufbau, Statistik-Button, Hinweis für bestehende Nutzer | offen |
| S5 | Foto-Beiträge: erstellen (Auswahl, Zuschneiden, Bildunterschrift), Raster, Detailansicht, bearbeiten, löschen | offen |
| S6 | Likes und Kommentare inklusive Moderation, Melden und Abschalten | offen |
| S7 | Beiträge in Chats senden, Melden von Beiträgen, Erweiterung von `content_reports` | offen |
| S8 | Gefolgt-Feed im Community-Tab | offen |
| S9 | Foto-Stories: Kamera und Galerie, Stories-Leiste, Viewer, Gesehen-Status, Zuschauer-Liste, Story-Ring, Antwort per Chat | offen |
| S10 | Video-Pipeline, gemeinsam mit Creator Video-Upload V1: Upload zu R2, Umwandlung, Vorschaubild, Einzelbilder für die Moderation | offen |
| S11 | Video-Beiträge und Video-Stories | offen |
| S12 | Story-Editor: Text, Sticker, Gesten, Umwandlung in ein Bild | offen |
| S13 | Archiv und Highlights | offen |
| S14 | Aktivität und Push | offen |
| S15 | Recht und Store: Datenschutz, Richtlinien v2, Altersfreigabe, Nachweis der Medien-Löschung | offen |
| S16 | Gesamt-QA und Merge | offen |

Reihenfolge: S1 → S2 → S3 → S4 → S5 → S6/S7 → S8 → S9 → S10 → S11 → S12 → S13 → S14 → S15 → S16. Eine Story nutzt die Medien- und Moderations-Bausteine aus S2, deshalb kommen die Stories nach den Foto-Beiträgen.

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
