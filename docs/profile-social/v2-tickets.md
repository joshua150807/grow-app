# Social-Profil V2 – Tickets (Stand 06.12.2026)

Wünsche des Gründers nach dem ersten Gerätetest von S5–S16. Jedes Ticket wird einzeln geplant und umgesetzt (AGENTS.md). Vor dem Bau eines Tickets klärt der Gründer die offenen Fragen.

## Was es schon gibt (nicht neu bauen)
| Wunsch | Stand heute |
|---|---|
| Beiträge teilen | Beitrag in einen Chat senden (S7, `SharePostSheet`). Es fehlen: in die eigene Story teilen, Link nach außen |
| Beiträge liken + sehen, wer geliked hat | Fertig (S6: Herz, Doppeltipp, Liste `social/post/likes`) |
| Auf Stories antworten → Chat | Antwort landet im Chat (S9), aber nur als Text „Story-Antwort: …“, ohne Story-Vorschau und nur unter Freunden |
| Stories liken, Reaktionen | Fehlt |
| Markieren | Fehlt |
| Profilbild groß ansehen | Fehlt |

## Entscheidungen des Gründers (06.12.2026)
1. **Story-Antworten:** Wer die Story sehen darf, darf antworten. Öffentliches Profil: alle. Privates Profil: nur Follower. (Sichtbarkeit ist schon so gebaut: `canViewContent`.)
2. **Markieren:** wie Instagram: erscheint sofort, die markierte Person kann sich selbst entfernen.
3. **Teilen:** nur innerhalb der App (Beitrag an einen Account senden → antippen → Beitrag → Profil). Kein Link nach außen.
4. **Story-Editor:** Umfrage- und Frage-Sticker kommen direkt mit rein. Kein Grow-Wasserzeichen beim Speichern.

## Reihenfolge (Vorschlag)
0. **Upload-Fehler** (`MEDIA_STORAGE_UNAVAILABLE`): R2-Variablen auf Railway `community-test`. Kein Code, blockiert alles mit Medien.
1. **S19** Profilbild groß ansehen: klein, per OTA.
2. **S18** Story-Interaktionen: Likes, Reaktionen, Antwort mit Vorschau. Per OTA, Migration nötig.
3. **S20** Markieren in Beiträgen und Stories. Per OTA, Migration nötig.
4. **S21** Teilen: Beitrag in die eigene Story. Baut auf S17 auf.
5. **S17** Story-Kamera und Editor wie Instagram: **neuer nativer Build**. S17c (Musik) nutzt eine eigene lizenzfreie Bibliothek (CC0/CC BY), siehe unten.

S17 ist das größte Ticket. Es kann parallel geplant werden, der Build wird gesammelt (mit den neuen Berechtigungstexten).

---

## S17 – Story-Erstellung wie Instagram
Funktionsumfang und Ablauf wie Instagram, Optik im Grow-Design (App-Store-Guideline 4.1: keine Kopie des Aussehens).

**S17a Kamera**  ✅ Code fertig – testbar erst im gesammelten nativen Build (keine Migration, kein Backend)
- [x] „Neue Story“ startet in der Vollbild-Kamera (`expo-camera`). Galerie-Knopf unten links öffnet die System-Auswahl. **Abweichung:** kein Vorschaubild der letzten Fotos, weil das die Foto-Leseberechtigung bräuchte (Google-Play-Richtlinie, S17b-2 blockiert sie bewusst).
- [x] Tippen = Foto, Halten (ab 0,25 s) = Video bis 30 s mit goldenem Fortschrittsring und Zeit oben. Blitz aus/auto/an (nur Rückkamera; beim Video als Licht), Kamera wechseln per Knopf oder Doppeltipp.
- [x] Zoom: beim Halten nach oben schieben, sonst mit zwei Fingern.
- [x] Unten „STORY · BEITRAG“: „Beitrag“ wechselt in den Beitrags-Flow.
- [x] Nach der Aufnahme geht es in den bekannten Editor. X im Editor führt zurück zur Kamera (mit Rückfrage, wenn schon Ebenen da sind).
- [x] Ohne Kamera-Erlaubnis: Hinweis mit „Kamera erlauben“ bzw. „Einstellungen öffnen“ und „Aus der Galerie wählen“. Ohne Mikrofon-Erlaubnis werden Videos ohne Ton aufgenommen.
- [x] Alter Build ohne `expo-camera` (nur OTA): der bisherige Start mit „Kamera“ / „Aus der Galerie“ erscheint, kein Absturz.
- Technik: iOS bleibt im Video-Modus (Foto und Video ohne Umschalten). Android schaltet beim Halten in den Video-Modus um (kurze Verzögerung bis zum Start der Aufnahme möglich), danach zurück. Videos unter 0,6 s werden verworfen.
- Gerätetest (nativer Build): Foto mit Rück- und Frontkamera, Blitz auto/an, Video 5 s und volle 30 s (stoppt selbst), Zoom beim Halten und mit zwei Fingern, Doppeltipp wechselt die Kamera, „Beitrag“ öffnet den Beitrags-Flow, Galerie-Knopf, Kamera-Erlaubnis ablehnen → Hinweis, Mikrofon ablehnen → Video ohne Ton. Auf Android besonders: Halten startet die Aufnahme zuverlässig, ganz kurzes Halten erzeugt keinen Fehler.

**S17b Editor**: Plan und Entscheidungen in `docs/profile-social/s17b-plan.md`

S17b-1 ✅ Code fertig, Gerätetest offen (OTA, Migration `20261216120000_social_story_stickers.sql`)
- [x] Text: Ausrichtung (links/mitte/rechts), 12 Farben, Schriften und Hintergrund wie in S12, Größe per Pinch
- [x] Sticker-Fach (Smiley-Knopf): Uhrzeit (antippen wechselt den Stil), @Erwähnung, Umfrage (2–5 Antworten), Frage, darunter Emojis
- [x] @Erwähnung: Suche wie S20 (nur Personen, die Erwähnungen erlauben), in Enge-Freunde-Stories nur Personen von der Liste (sonst Fehlermeldung beim Teilen). Push „Neue Erwähnung“ + Aktivität; die erwähnte Person darf die Story öffnen, auch bei privatem Profil. Antippen im Viewer öffnet das Profil.
- [x] Umfrage: eine Stimme pro Person, nicht änderbar, nur solange die Story läuft. Wer abstimmt, sieht nur „Abgestimmt ✓“; die Autorin/der Autor sieht Prozente am Sticker und in der Zuschauerliste (Tab „Umfrage“: wer hat was gewählt).
- [x] Frage: Antworten (≤ 200 Zeichen, höchstens 3 pro Person) gehen durch Wortfilter + KI wie Kommentare; auffällige landen in der Admin-Moderation („Antwort auf Story-Frage“). Push „Neue Antwort“ + Aktivität für jede veröffentlichte Antwort. Tab „Antworten“ in der Zuschauerliste, Antworten löschbar.
- [x] Sticker und Texte in Umfrage/Frage laufen durch die bestehende Ebenenprüfung (auffällig → Story wird geprüft).
- [x] Papierkorb (vorhanden), Teilen an „Deine Story“ oder „Enge Freunde“ (S17d)
- API: `PUT /v1/social/stories/:id/poll/vote`, `GET …/poll/voters`, `POST`/`GET …/question/answers`, `DELETE …/question/answers/:answerId`; Story-Antwort hat `poll` und `question`. Admin: `target_type: 'story_answer'`.
- Kontrolle nach der Migration: `select to_regclass('public.story_poll_votes'), to_regclass('public.story_question_answers'), to_regclass('public.story_mentions');` → alle drei Namen.
- Rollback: `docs/profile-social/rollback_social_story_stickers.sql` (entfernt Sticker-Ebenen, Stimmen, Antworten, Erwähnungen). Muss **vor** dem S17d-Rollback laufen.
- Gerätetest: A erstellt Story mit Uhrzeit, @B, Umfrage (3 Antworten) und Frage → B bekommt Push, öffnet die Story (auch wenn A privat ist und B nicht folgt), stimmt ab (sieht nur „Abgestimmt ✓“), antwortet → A bekommt Push, sieht Prozente am Sticker und Tabs „Umfrage“/„Antworten“. Antwort mit Schimpfwort → landet in der Admin-Moderation, A sieht sie erst nach Freigabe.

S17b-2 ✅ Code fertig – testbar erst im gesammelten nativen Build (keine Migration)
- [x] Zeichnen (Pinsel-Knopf im Editor): Stift, Marker, Neon, 3 Stärken, 12 Farben, Rückgängig, Alles löschen, Fertig. Die Zeichnung ist eine Ebene über dem Bild und unter Text/Stickern (höchstens 60 Striche / 3000 Punkte, zählt als 1 von 20 Ebenen). Gespeichert als Daten in `stories.overlays` (`type: 'drawing'`), keine neue Tabelle.
- [x] Speichern aufs Gerät ohne Wasserzeichen: im Editor (Download-Knopf) und im Viewer bei eigenen Stories („Auf dem Gerät speichern“ im ⋯-Menü). Fotos mit allen Ebenen als JPG; Videos nur als Originalvideo ohne Ebenen (Entscheidung 06.12.2026, Option A).
- [x] Laufzeitprüfung: Die nativen Module (`react-native-svg`, `react-native-view-shot`, `expo-media-library`, `expo-file-system`) werden erst beim Bedarf geladen. Fehlen sie (alter Build mit neuem OTA), sind Pinsel- und Speichern-Knopf unsichtbar und Zeichnungen anderer werden einfach nicht angezeigt – kein Absturz.
- [x] Berechtigungen: iOS fragt nur „Fotos hinzufügen“ (`NSPhotoLibraryAddUsageDescription`). Android 13+ speichert ohne Abfrage; `READ_MEDIA_IMAGES/VIDEO/VISUAL_USER_SELECTED` und `ACCESS_MEDIA_LOCATION` sind blockiert (Google-Play-Richtlinie zu Foto-Berechtigungen). Android ≤ 12 fragt nach Speicherzugriff.
- Alte App-Versionen ignorieren die Zeichen-Ebene (unbekannter Typ), die Story selbst bleibt sichtbar.
- Nativer Build bleibt auf Version 1.0.11 (Entscheidung 09.12.2026). Alte 1.0.11-Builds bekommen das OTA mit, Zeichnen, Speichern und die Kamera sind dort ausgeblendet. Die Absicherung über das Laden bei Bedarf ist dafür gebaut.
- Rollback: Der S17b-1-Rollback entfernt auch Zeichen-Ebenen. Kein eigener Rollback nötig.
- Gerätetest (nativer Build): Foto-Story → zeichnen mit allen 3 Werkzeugen, Rückgängig, Alles löschen, Text darüber ziehen → teilen → im Viewer bei B gleich aussehend (auch auf anderem Bildschirmformat). Speichern im Editor und im Viewer (Foto mit Ebenen, Video ohne Ebenen) auf iPhone und Android 13+ (keine Abfrage) sowie, wenn möglich, Android ≤ 12 (Abfrage). Berechtigung ablehnen → Hinweis „in den Einstellungen erlauben“. Alter Build (1.0.11) mit neuem OTA: kein Pinsel-/Speichern-Knopf, kein Absturz.

**S17c Musik** ✅ Code fertig – Gerätetest offen (OTA reicht, `expo-audio` ist seit 1.0.11 im Build). Entscheidung 19.12.2026: eigene lizenzfreie Bibliothek statt Lizenzvertrag.
- [x] Bibliothek mit Suche, Genres, „Beliebt“ und „Neu“. Die Tracks liegen bei uns in R2 (`music/<uuid>.m4a`), nur das Backend kennt sie; die App bekommt kurzlebige signierte Links.
- [x] Ausschnitt wählen: 5, 10 oder 15 s auf einer Wellenform. Der Startvorschlag ist die lauteste Stelle. Der Ausschnitt läuft beim Wählen in Schleife.
- [x] Story: Musik-Sticker in vier Stilen (Karte, Pille, Icon, „Nur Ton“ = unsichtbar). Antippen im Editor wechselt den Stil. Höchstens eine Musik pro Story. Bild-Storys laufen so lange wie der Ausschnitt.
- [x] Beitrag: „Musik hinzufügen“ in den Beitragsdetails. Im Feed spielt der Ausschnitt, solange der Beitrag sichtbar ist (startet stumm wie Videos; Chip oben links schaltet den Ton). Musik nachträglich ändern geht in V1 nicht.
- [x] Mit Musik bleibt der Originalton von Videos aus (Story und Beitrag).
- [x] Gespeichert als `track_id` + `start_ms` + `duration_ms` (Story: Ebene `type: 'music'` in `stories.overlays`, Beitrag: Spalten `posts.music_*`). Das Backend prüft jeden Ausschnitt gegen die Track-Länge und ob der Track aktiv ist.
- [x] Admin: `GET /v1/admin/music`, `PATCH /v1/admin/music/:id` (`is_active`). Ein deaktivierter Track verschwindet aus der Bibliothek, aus Storys und aus Beiträgen (die Inhalte selbst bleiben).
- [x] Kill-Switch `MUSIC_ENABLED=false`: Bibliothek antwortet 404, neue Inhalte werden ohne Musik gespeichert, vorhandene spielen keine Musik.
- [x] Import: `npm --workspace @grow/api run music:import -- <ordner> [--dry-run]`, Anleitung in `docs/profile-social/music-import.md`.
- API: `GET /v1/social/music?q=&genre=&sort=popular|new&offset=`, `GET /v1/social/music/genres`; `POST /v1/social/stories` nimmt die Musik-Ebene, `POST /v1/social/posts` nimmt optional `music`.
- Migration: `supabase/migrations/20270110120000_social_music.sql`. **Muss vor dem API-Deploy laufen**, weil die API beim Lesen von Beiträgen `posts.music_track_id` abfragt. Kontrolle: `select to_regclass('public.music_tracks'), (select count(*) from information_schema.columns where table_name='posts' and column_name like 'music_%');` → `music_tracks`, `3`.
- Rollback: `docs/profile-social/rollback_social_music.sql` (entfernt Musik-Ebenen aus Storys, die Spalten an `posts` und die Tabelle; R2-Dateien unter `music/` danach von Hand löschen).
- Alte App-Versionen ignorieren die Musik-Ebene und das Feld `music` (Story und Beitrag bleiben sichtbar, nur ohne Ton).
- Gerätetest: Story mit Foto + Musik (alle 4 Stile durchtippen) → B hört den Ausschnitt, Ton-Knopf oben schaltet aus/an, Story läuft so lange wie der Ausschnitt. Video-Story mit Musik → Videoton aus. Beitrag mit Musik → im Feed stumm, Chip antippen → Ton an, beim Weiterscrollen stoppt er. Stummschalter am iPhone: Musik spielt trotzdem (wie Videos). Track im Admin deaktivieren → nach spätestens einer Minute keine Musik mehr in dieser Story.

**S17d Enge Freunde**  ✅ Code fertig – Gerätetest offen (nur OTA, kein nativer Build)
- [x] Liste „Enge Freunde“ verwalten (Profil-Story erstellen → „Liste bearbeiten“ oder langer Druck auf „Enge Freunde“; Route `/social/close-friends`): eigene Liste oben, darunter Follower, Suche nach Nutzernamen. Höchstens 500. Niemand wird benachrichtigt, nur du siehst die Liste.
- [x] Teilen mit zwei Knöpfen: „Deine Story“ (alle wie bisher) oder „Enge Freunde“ (`audience = close_friends`).
- [x] Grüner Ring (`COLORS.closeFriends`) in Story-Leiste und Profil, wenn eine ungesehene Enge-Freunde-Story dabei ist; im Viewer ein grünes „Enge Freunde“-Abzeichen.
- [x] Backend: Tabelle `close_friends` (backend-only), Spalte `stories.audience`. Stories, Leiste und Highlights zeigen Enge-Freunde-Stories nur Personen auf der Liste (und der Autorin/dem Autor). Wer blockiert ist, kann nicht auf die Liste.
- API: `GET /v1/social/close-friends`, `PUT`/`DELETE /v1/social/close-friends/:userId`; `POST /v1/social/stories` nimmt optional `audience`.
- Migration: `supabase/migrations/20261215120000_social_close_friends.sql`. Kontrolle: `select to_regclass('public.close_friends'), (select count(*) from information_schema.columns where table_name='stories' and column_name='audience');` → `close_friends`, `1`.
- Rollback: `docs/profile-social/rollback_social_close_friends.sql` (löscht Enge-Freunde-Stories). Muss **vor** dem Rollback von S20 laufen.
- Gerätetest: A setzt B auf die Liste, teilt an Enge Freunde → B sieht grünen Ring, C (Follower, nicht auf der Liste) sieht die Story nicht. B entfernen → Story verschwindet für B.

**S17e Viewer**  ✅ Wischen fertig – Gerätetest offen (nur OTA, kein nativer Build, keine Migration)
- [x] Aus der Story-Leiste geöffnet: nach links wischen → nächste Person, nach rechts → vorige Person (eigene Story zuerst, dann Reihenfolge der Leiste). Auch nach der letzten Story einer Person geht es automatisch zur nächsten; nach der letzten Person schließt der Viewer. Abgelaufene Personen werden übersprungen.
- [x] Nach unten wischen schließt (überall, auch bei Highlights). Während des Wischens pausieren Fortschritt und Video; am Ende der Reihe federt die Story zurück.
- [x] Aus Profil, Chat oder Highlight geöffnet: nur diese Person, wie bisher (die Reihenfolge hängt an einem Token aus der Leiste).
- [x] Musik abspielen, Ton an/aus (S17c).
- Gerätetest: Leiste mit 3 Personen → durchwischen in beide Richtungen, Auto-Weiter am Ende, Wischen nach unten, Antwortfeld offen (dann kein Wischen), langes Drücken pausiert weiterhin.

Entschieden: Umfrage- und Frage-Sticker sind Teil von S17b (Ergebnisse sieht nur die Person, die die Story erstellt hat; Antworten auf Fragen gehen durch Wortfilter und KI). Speichern aufs Gerät ohne Wasserzeichen; Videos nur als Original ohne Ebenen.

---

## S18 – Story-Interaktionen  (S18a + S18b ✅ Code fertig – Gerätetest offen)

### S18a umgesetzt (06.12.2026)
- Herz unten rechts im Story-Viewer (statt Senden-Pfeil, solange nichts getippt ist). Liken nur bei fremden, laufenden Stories, die man sehen darf. Nur die Person mit der Story sieht Likes: Zahl neben „Gesehen von“ und Herz in der Zuschauer-Liste. Aktivität: „gefällt deine Story.“ (öffnet die Zuschauer-Liste)
- Schnell-Reaktionen 😂 😮 😍 😢 👏 🔥 🎉 💯 erscheinen, sobald man ins Antwortfeld tippt. Eine Reaktion ist eine Story-Antwort mit genau diesem Emoji; im Chat groß dargestellt, Push „hat auf deine Story reagiert: 🔥“
- Antworten und Reaktionen landen als neue Nachrichtenart `story_reply` im Direkt-Chat, mit Story-Vorschau („Hat auf deine Story geantwortet“). Tippen öffnet die Stories, solange die Story läuft. Danach „Story nicht mehr verfügbar“ (die Person mit der Story sieht ihr Bild weiter, abgedunkelt). Bestätigung „Gesendet“ direkt auf der Story statt Dialog
- Alte App-Versionen zeigen `story_reply` als normalen Text (ohne den früheren Vorsatz „Story-Antwort:“)
- (S18a: nur unter Freunden; seit S18b auch als Nachrichtenanfrage, siehe unten)

**Freischalten S18a in der Testumgebung:**
1. Migration im Supabase SQL Editor ausführen: `supabase/migrations/20261212120000_social_story_interactions.sql`. Kontrolle: `select to_regclass('public.story_likes'), (select count(*) from information_schema.columns where table_name = 'messages' and column_name = 'story_id');` liefert `story_likes` und `1`. **Vorher schlagen auf `community-test` alle Chats fehl** (die API liest `messages.story_id`). Die Prod-API ist nicht betroffen.
   Notfall: `docs/profile-social/rollback_social_story_interactions.sql` (vor `rollback_social_stories_videos.sql`). Story-Antworten bleiben dabei als Text erhalten.
2. Railway `community-test` deployt den Branch automatisch.
3. OTA aus `apps/mobile`: `npm run update:community -- "S18a: Story-Likes und Reaktionen"`
4. Testen mit A und B (befreundet, A folgt B):
   - B öffnet A's Story → Herz → A sieht in der Zuschauer-Liste „1 Like“ und das Herz bei B; Aktivität von A zeigt „gefällt deine Story.“
   - B tippt ins Antwortfeld → Reaktionen erscheinen → 🔥 → „🔥 gesendet“; A bekommt Push und sieht im Chat die Story-Vorschau mit großem 🔥
   - B schreibt eine Antwort → Chat zeigt Vorschau + Text; Tippen auf die Vorschau öffnet A's Stories
   - Story löschen → im Chat steht „Story nicht mehr verfügbar“, der Text bleibt

### S18b umgesetzt (06.12.2026) – Nachrichtenanfragen
- Wer eine Story sehen darf, kann antworten oder reagieren (öffentliches Profil: alle, privates: Follower), sofern die Einstellung der Person das erlaubt. Unter Freunden bleibt alles wie bisher.
- Ohne Freundschaft entsteht ein Direkt-Chat mit Status **Anfrage**. Er steht nicht in der Chat-Liste, sondern unter Community → „Nachrichtenanfragen“ (Zahl auch im Chats-Badge). Öffnen zeigt die Story-Antwort mit Vorschau und statt des Eingabefelds **Blockieren** (mit „Melden“), **Löschen**, **Annehmen**.
- Bis zur Annahme kann der Absender nur weitere Story-Antworten schicken; im Chat steht „Deine Anfrage ist gesendet …“. **Annehmen** = normaler Chat ohne Freundschaft. **Löschen** = Anfrage verschwindet still; eine spätere Story-Antwort erzeugt eine neue Anfrage. Antworten beide Seiten gegenseitig auf Stories, wird die Anfrage automatisch angenommen.
- Einstellungen → „Story-Antworten von: Alle · Denen ich folge · Niemand“ (Standard: Alle). Bei „Niemand“ oder fehlender Erlaubnis zeigt der Story-Viewer kein Antwortfeld.
- Push „Neue Nachrichtenanfrage – @x möchte dir eine Nachricht senden.“ ohne Text; Tippen öffnet die Anfrage.
- Alte App-Versionen: Anfrage-Chats erscheinen dort nicht in der Liste (die API filtert sie), angenommene Chats als normale Chats.

**Freischalten S18b in der Testumgebung:**
1. Migration im Supabase SQL Editor ausführen: `supabase/migrations/20261213120000_social_message_requests.sql`. Kontrolle: `select count(*) from information_schema.columns where (table_name = 'conversations' and column_name in ('request_status','request_from','request_updated_at')) or (table_name = 'social_profile_settings' and column_name = 'story_replies');` liefert `4`. **Vorher schlagen auf `community-test` alle Chats fehl** (die API liest `conversations.request_status`). Die Prod-API ist nicht betroffen.
   Notfall: `docs/profile-social/rollback_social_message_requests.sql` (vor `rollback_social_story_interactions.sql`).
2. Railway `community-test` deployt den Branch automatisch.
3. OTA (am Ende gesammelt): `npm run update:community -- "S18b: Nachrichtenanfragen"`
4. Testen mit A (öffentlich) und C (nicht befreundet, folgt A):
   - C antwortet auf A's Story → A bekommt Push „Neue Nachrichtenanfrage“, Community zeigt „Nachrichtenanfragen 1“, Chat-Liste zeigt sie nicht
   - C öffnet den Chat → kein freies Schreiben, Hinweis „Deine Anfrage ist gesendet …“
   - A öffnet die Anfrage → Annehmen → beide können frei schreiben; Löschen → Anfrage weg, neue Story-Antwort von C → neue Anfrage
   - A stellt „Story-Antworten von: Niemand“ → C sieht kein Antwortfeld mehr; „Denen ich folge“ → nur wenn A C folgt
   - A privat: nur Follower sehen die Story und können antworten

- [ ] **Story liken** (Herz unten rechts). Nur die Person, die die Story erstellt hat, sieht die Likes (in der Zuschauer-Liste mit Herz); keine öffentliche Zahl, wie bei Instagram
- [ ] **Schnell-Reaktionen** (😂 😮 😍 😢 👏 🔥, Grow-Auswahl offen): gehen als Nachricht in den privaten Chat
- [ ] **Antwort im Chat mit Story-Vorschau:** die Nachricht zeigt ein kleines Bild der Story („Hat auf deine Story geantwortet“). Nach 24 h steht dort „Story nicht mehr verfügbar“, außer sie ist in einem Highlight
- [ ] Neue Spalte `messages.story_id` (wie `messages.post_id` aus S7), additiv mit Rückbau-Skript
- [ ] Push und Aktivität: „hat deine Story geliked“, „hat auf deine Story reagiert“
- [ ] Melden und Blockieren gelten weiter; Kill-Switch `STORIES_ENABLED`

Entschieden: Wer die Story sehen darf, darf antworten und reagieren (siehe Entscheidung 1).

### Plan: Nachrichtenanfragen (Teil von S18)
Heute sind Chats **in der Datenbank** nur unter Freunden erlaubt (`community_get_or_create_direct`, `community_send_message`, `community_share_post` prüfen bei jeder Nachricht die Freundschaft). Antworten von Nicht-Freunden brauchen deshalb Nachrichtenanfragen wie bei Instagram:
- Antwortet jemand ohne Freundschaft auf eine Story, entsteht ein Direkt-Chat mit Status **Anfrage**. Unter Freunden bleibt alles wie heute.
- Die Person mit der Story sieht in der Chat-Liste oben „Anfragen (n)“, nicht in der normalen Liste. Öffnen zeigt die Nachricht mit Story-Vorschau und drei Knöpfe: **Annehmen**, **Löschen**, **Blockieren/Melden**.
- Bis zur Annahme kann der Absender nur weitere Story-Antworten und Reaktionen schicken (keine freien Nachrichten, keine Videos oder Beiträge). Kein eigenes Limit (Gründer, 06.12.2026), es gilt das allgemeine Nachrichten-Limit (60 pro Minute).
- **Annehmen** macht daraus einen normalen Chat zwischen den beiden, **ohne** Freundschaft. **Löschen** blendet die Anfrage aus; eine spätere Story-Antwort erzeugt eine neue Anfrage (wie Instagram).
- Neue Einstellung „Story-Antworten von: Alle · Personen, denen ich folge · Niemand“. Standard für neue und bestehende Nutzer: Alle (Gründer, 06.12.2026).
- Push „Neue Nachrichtenanfrage“, ohne den Text im Sperrbildschirm.
- Blockieren, Melden, Sperren (`community_assert_can_act`) und das Nachrichten-Limit gelten weiter.

**Datenbank (additiv, mit Rückbau-Skript):** `conversations.request_status` (`null` = normal, `pending`, `accepted`) und `request_from`. `messages.story_id` + Kind `story_reply`. Neue Funktion `community_send_story_reply` und `community_accept_message_request` / `community_delete_message_request`. `community_send_message` und `community_share_post` werden ersetzt (`create or replace`, gleiche Signatur): Freunde **oder** angenommene Anfrage. Für Chats ohne Anfrage ändert sich nichts. Weil die Testumgebung die Prod-Datenbank nutzt, gilt die neue Prüfung sofort auch für die Prod-API; dort entstehen aber keine Anfragen, weil nur die neue API sie anlegt.

**Zuerst gebaut (S18a, ohne Chat-Änderung):** Story-Likes, Liste der Likes in der Zuschauer-Liste, Story-Antwort und Reaktion mit Vorschau **unter Freunden**. **Danach (S18b):** Nachrichtenanfragen für alle anderen.

---

## S19 – Profilbild groß ansehen  ✅ Code fertig – Gerätetest offen
- [x] Langes Drücken (0,3 s) auf ein Profilbild öffnet es groß, mit abgedunkeltem Hintergrund; Loslassen schließt es
- [x] Eingebaut in: eigenes und fremdes Profil (auch mit Story-Ring), Story-Leiste, Feed-Beiträge, Kommentare, Aktivität, Follower-/Gefolgt-Listen, Freundes- und Suchlisten
- [x] Bei privaten Profilen ist das Bild ebenfalls sichtbar (wie heute klein); ohne Profilbild (Buchstabe) passiert nichts
- [x] Kein Backend, per OTA. Nicht eingebaut: Chat-Liste und Chat-Kopf (bei Bedarf nachziehen)

Umsetzung: `features/social/utils/avatarPreview.js` (kleiner Store), `components/AvatarPreviewHost.jsx` im Root-Layout. Kein Modal, weil ein Modal den laufenden Finger übernehmen würde und das Loslassen dann nicht mehr ankommt.

---

## S20 – Personen markieren  ✅ Code fertig – Gerätetest offen
- [x] **Beiträge:** beim Erstellen und Bearbeiten „Personen markieren“ → Foto antippen → Person suchen. Namen tippen entfernt sie wieder. Höchstens 20 Personen pro Beitrag, auf Videos nicht möglich. In der Ansicht blendet ein einfaches Tippen aufs Foto die Namen ein (Doppeltippen bleibt Like); Tippen auf einen Namen öffnet das Profil. Kleines Personen-Symbol unten links zeigt, dass jemand markiert ist
- [x] **@-Erwähnungen** in Bildunterschriften und Kommentaren sind antippbar (öffnen das Profil). Beim Tippen von „@“ erscheinen Vorschläge
- [x] Profil: Reiter **„Markiert“** neben den Beiträgen (eigene und fremde Profile; private Profile nur für Follower)
- [x] **Markierung selbst entfernen:** „…“ am Beitrag → „Markierung entfernen“
- [x] Einstellungen → **„Wer darf mich markieren: Alle · Denen ich folge · Niemand“** (Standard: Alle). Gilt für Fotos und @-Erwähnungen; wer es nicht erlaubt, wird in der Suche ausgegraut. Den @-Namen kann man trotzdem schreiben, es gibt dann aber keine Benachrichtigung
- [x] Blockierte (in beide Richtungen) werden nicht vorgeschlagen, nicht markiert und nicht angezeigt. Markierte und erwähnte Personen dürfen den Beitrag öffnen, auch wenn das Profil privat ist (wie Instagram)
- [x] Push „Neue Markierung“ / „Neue Erwähnung“ (ohne Inhalt) und Aktivität „hat dich in einem Beitrag markiert.“ / „… erwähnt“. Bei Beiträgen in Prüfung erst nach der Freigabe
- [x] **Stories:** Erwähnungs-Sticker „@name“ (S17b-1)

Umsetzung: neue Tabellen `post_tags` und `social_mentions` (Backend-only), Spalte `social_profile_settings.tag_permission`. API: `tags` bei `POST/PATCH /v1/social/posts`, `GET /v1/social/tags/search`, `DELETE /v1/social/posts/:id/tags/me`, `GET /v1/social/profiles/:id/tagged`, `GET /v1/social/users/by-username/:username`. Alte App-Versionen senden keine Tags und ignorieren die neuen Felder.

**Freischalten S20 in der Testumgebung:**
1. Migration im Supabase SQL Editor ausführen: `supabase/migrations/20261214120000_social_tags_mentions.sql`. Kontrolle: `select to_regclass('public.post_tags'), to_regclass('public.social_mentions'), (select count(*) from information_schema.columns where table_name = 'social_profile_settings' and column_name = 'tag_permission');` liefert `post_tags`, `social_mentions`, `1`. **Vorher schlagen auf `community-test` Beiträge und Feed fehl** (die API liest `post_tags`). Die Prod-API ist nicht betroffen.
   Notfall: `docs/profile-social/rollback_social_tags_mentions.sql` (vor `rollback_social_message_requests.sql`).
2. Railway `community-test` deployt den Branch automatisch.
3. OTA (am Ende gesammelt): `npm run update:community -- "S20: Personen markieren"`
4. Testen mit A und B:
   - A erstellt einen Beitrag, markiert B auf dem Foto und schreibt „mit @B“ → B bekommt Push „Neue Markierung“ (nur eine), Aktivität zeigt die Markierung
   - Im Beitrag: Foto einmal antippen → Name erscheint; antippen öffnet B's Profil. B's Profil → Reiter „Markiert“ zeigt den Beitrag
   - B: „…“ → „Markierung entfernen“ → Name und Eintrag unter „Markiert“ verschwinden
   - B stellt „Wer darf mich markieren: Niemand“ → A sieht B in der Suche ausgegraut
   - Kommentar mit @B → Push „Neue Erwähnung“, Tippen auf @B öffnet das Profil

---

## S21 – Teilen erweitern
- [ ] **Beitrag in die eigene Story teilen** (Beitrag als Karte in der Story, Tippen öffnet den Beitrag). Nur öffentliche Beiträge oder für Follower, die ihn ohnehin sehen dürfen
- [ ] **Story, in der man erwähnt wurde, teilen** (aus S20)
- [ ] Senden an mehrere Chats auf einmal (heute ein Chat)
- [x] ~~Link nach außen~~: entschieden, nicht bauen. Teilen nur innerhalb der App.

Hinweis: „Beitrag an einen Account senden, antippen, Beitrag ansehen, weiter aufs Profil“ gibt es schon (S7), allerdings nur in Chats mit Freunden. Nach S18b auch in angenommenen Anfrage-Chats.

---

## S22 – Story- und Beitrags-Erstellung überarbeiten (Wunsch 10.12.2026)
Gründer nach dem Gerätetest: Oben im Story-Editor sind die Bearbeiten-Knöpfe halb verdeckt, die Bedienung ist nicht gut. Ziel: Funktionsumfang und Ablauf wie Instagram (Optik im Grow-Design, App-Store-Guideline 4.1).

**S22a Story-Editor: Layout und Bedienung**  ✅ Code fertig – Gerätetest offen (nur OTA, kein nativer Build, keine Migration, kein Backend)
- [x] **Fehler behoben:** Text-Editor, Umfrage, Frage und @Erwähnung hatten oben einen festen Abstand (`paddingTop: sv(56)`) und lagen auf iPhones mit Dynamic Island/Notch halb unter der Statusleiste. Jetzt richten sie sich nach dem sicheren Bereich (`useSafeAreaInsets`).
- [x] Die Story füllt den Bildschirm (9:16, abgerundet, direkt unter der Statusleiste). X oben links, Werkzeuge als Spalte rechts: **Aa** (Text), **Sticker**, **Zeichnen**; der Pfeil darunter klappt **Speichern** und **Anderes Foto/Video** mit Beschriftung aus.
- [x] Auf die Story tippen öffnet den Text-Editor.
- [x] Text-Editor: oben Ausrichtung, Farbmodus, Hintergrund, „Fertig“; links ein Regler für die Textgröße; über der Tastatur die Schriften (in ihrer eigenen Schrift) bzw. im Farbmodus die 12 Farben. Beim Bearbeiten verschwindet der alte Text aus der Story.
- [x] Ziehen: goldene Hilfslinien in der Mitte (waagrecht/senkrecht) mit Einrasten und kurzem Vibrieren. Während des Ziehens verschwinden die Knöpfe, unten erscheint ein runder Papierkorb, der beim Darüberziehen größer wird (nur unten in der Mitte, Ebenen in den unteren Ecken bleiben).
- [x] Sticker-Fach als Blatt von unten: Kacheln, die wie der Sticker aussehen (Uhrzeit, @ERWÄHNUNG, UMFRAGE, FRAGEN), darunter 48 Emojis (bisher 16).
- [x] Leiste unten: „Deine Story“ (mit eigenem Profilbild), „Enge Freunde“ (grüner Stern, lange drücken = Liste) teilen sofort; der goldene Pfeil öffnet „Teilen“ mit Auswahl, „Liste“-Link und Prüfhinweis. Fortschritt beim Hochladen direkt auf der Story.
- Kompatibilität: Daten wie bisher (`stories.overlays`). Neu ist nur, dass Texte mit einer Größe (`scale`) ab Start entstehen; die API erlaubt 0,3–4 schon heute. Alte App-Versionen zeigen die Stories unverändert.
- Gerätetest (iPhone mit Dynamic Island, iPhone SE, Android):
  1. Story aufnehmen → Editor: X, Werkzeug-Spalte und die Leiste unten sind vollständig sichtbar, nichts unter Statusleiste oder Home-Balken.
  2. „Aa“ und Tippen auf die Story → Text-Editor: „Fertig“ und die drei Knöpfe oben sind ganz sichtbar. Größe mit dem Regler links, Schrift, Farbe, Hintergrund, Ausrichtung ändern → „Fertig“ → Text antippen → alle Einstellungen sind wieder da.
  3. Umfrage, Frage, @Erwähnung öffnen: „Abbrechen“/„Fertig“ oben ganz sichtbar.
  4. Text in die Mitte ziehen → Hilfslinie + Vibration; auf den Papierkorb ziehen → wird größer, loslassen löscht. Emoji in die untere linke Ecke ziehen → bleibt.
  5. Pfeil → „Teilen“ → „Enge Freunde“ wählen → Teilen. Danach „Deine Story“ direkt antippen. Beide Storys erscheinen richtig im Viewer, Texte an derselben Stelle und in derselben Größe wie im Editor.
  6. Pfeil unter den Werkzeugen → Speichern und Anderes Foto/Video erscheinen mit Beschriftung.

**Entscheidungen des Gründers (10.12.2026):** Filter kommen rein (nativer Build ist ok). Standort- und Link-Sticker ja, „aber ordentlich“. Reihenfolge egal, am Ende muss alles drin sein.

**S22b Backend: Bildunterschrift und neue Sticker**  ✅ Code fertig – Migration und Deploy offen
- Neue Ebenen in `stories.overlays` (geprüft mit Zod, `.strict()`):
  - `caption` – Bildunterschrift unten auf der Story, ≤ 300 Zeichen, höchstens 1, ohne Position (die App setzt sie immer unten hin)
  - `hashtag` – `#tag` (Buchstaben, Ziffern, `_`, ≤ 30), höchstens 10
  - `countdown` – Titel ≤ 40 + `ends_at`; muss beim Erstellen in der Zukunft liegen, höchstens 365 Tage
  - `link` – siehe unten, höchstens 1
  - `location` – Ortsname + Stadt (je ≤ 60), höchstens 1. **Keine Koordinaten** (Datenschutz)
  - `quiz` – Frage, 2–4 Antworten, eine richtige; höchstens 1
  - `slider` – Emoji-Regler mit Frage, 0–100; höchstens 1
- Alle Texte (auch Link, Ort, Hashtag) laufen durch die bestehende Ebenenprüfung (Wortfilter + KI); auffällige Storys landen in der Admin-Moderation, dort ist auch der volle Link zu sehen.
- **Link „ordentlich“** (`storyLinks.ts`): nur `https`, nur öffentliche Domains (keine IP-Adressen, kein `localhost`/`.local`/`.internal` …), keine Logins in der URL, keine fremden Ports, **keine Kurzlinks** (bit.ly, tinyurl, linktr.ee … verstecken das Ziel), Sperrliste für Seiten gegen die Community-Regeln (Erwachsene, Glücksspiel, IP-Logger). Die URL wird vereinheitlicht gespeichert (ohne `#…`). Die App zeigt die Domain und fragt vor dem Öffnen.
- **Quiz:** Wer die Story ansieht, bekommt die richtige Antwort erst nach der eigenen Antwort (die API entfernt `correct` aus der Ebene). Nur die Autorin/der Autor sieht die Verteilung. **Regler:** Durchschnitt erst nach der eigenen Antwort; Anzahl und Einzelantworten nur für die Autorin/den Autor. Jede Antwort ist endgültig.
- API (neu): `PUT /v1/social/stories/:id/quiz/answer` `{ option }`, `PUT /v1/social/stories/:id/slider/vote` `{ value }`, `GET /v1/social/stories/:id/responses?sticker=quiz|slider` (nur eigene Story). Story-Antwort hat zusätzlich `quiz` und `slider`.
- Migration: `supabase/migrations/20270105120000_social_story_sticker_responses.sql` (Tabelle `story_sticker_responses`, backend-only). **Vor dem Deploy der API ausführen**, sonst schlagen alle Story-Abfragen fehl (die API liest die Tabelle). Kontrolle: `select to_regclass('public.story_sticker_responses');` → `story_sticker_responses`.
- Rollback: `docs/profile-social/rollback_social_story_sticker_responses.sql` (entfernt Antworten und die neuen Ebenen). Muss **vor** dem S17b-1-Rollback laufen; vorher die alte API deployen.
- Alte App-Versionen ignorieren die neuen Ebenen (unbekannter Typ), die Story selbst bleibt sichtbar.
- Tests: `tests/socialStories.test.ts` (Abschnitt S22b), `tests/socialStickers.integration.test.ts` (echte Datenbank).

**S22c App: Bildunterschrift und neue Sticker in Editor und Viewer**  ✅ Code fertig – Gerätetest offen (OTA für alles außer „Orte in der Nähe“; das braucht den nativen Build mit `expo-location`)
- Editor: unten auf der Story „Bildunterschrift hinzufügen …“ (≤ 300 Zeichen, antippen zum Ändern, leer + Fertig entfernt sie). Im Sticker-Fach neu: **Standort, Link, Hashtag, Quiz, Emoji-Regler, Countdown**. Alle Sticker lassen sich antippen und bearbeiten (Position, Größe und Drehung bleiben).
  - Link: Prüfung schon beim Tippen (https, keine Kurzlinks, keine IP-Adressen …) mit Hinweis, welche Domain andere sehen.
  - Standort: Ort eintippen geht immer. Mit dem neuen nativen Build zusätzlich „Orte in meiner Nähe vorschlagen“ (nur ungefährer Standort, nur während der Nutzung; gespeichert wird nur der Name). Android: genauer und Hintergrund-Standort sind blockiert.
  - Countdown: Datum und Uhrzeit wählen (bis 1 Jahr). Quiz: 2–4 Antworten, Buchstabe antippen = richtige Antwort. Regler: Frage + eines von 8 Emojis.
- Viewer: Quiz antippen → sofort grün/rot (Vibration), Regler ziehen (Story pausiert dabei) → Durchschnitt. Link antippen → „Link öffnen? Du verlässt Grow und öffnest example.com“ mit Öffnen / Abbrechen / Story melden. Standort öffnet Apple/Google Maps mit dem Ortsnamen. Countdown zählt live, danach „Beendet“.
- Eigene Story: Quiz zeigt Prozente und die richtige Antwort, Regler Anzahl und Durchschnitt; antippen öffnet die Zuschauerliste mit den neuen Tabs **Quiz** (wer was, ✓/✗, „x von y richtig“) und **Regler** (wer wie viel %).
- Gerätetest (nach Migration S22b + API-Deploy, A und B):
  1. A: Story mit Bildunterschrift, Hashtag, Standort (eingetippt), Link `example.com`, Countdown morgen, Quiz (richtig = B), Regler → teilen. Link `bit.ly/x` → Hinweis, „Fertig“ gesperrt.
  2. B öffnet: Bildunterschrift unten, Countdown zählt. Quiz falsch antippen → rot + richtige grün. Regler ziehen → Durchschnitt. Link → Rückfrage mit Domain → öffnet Browser. Standort → Karten-App.
  3. A: Prozente am Quiz, Regler „1 Antwort“; Tabs Quiz/Regler zeigen B.
  4. Nativer Build: „Orte in meiner Nähe vorschlagen“ → Abfrage „Beim Verwenden der App“ → Vorschläge (Straße/Viertel/Stadt). Ablehnen → Hinweis, Eintippen geht weiter.
  5. Alte App-Version: Story von A öffnet ohne Absturz, neue Sticker fehlen einfach.

**S22d App: Beitrags-Flow wie Instagram (Bearbeiten → Details)**  ✅ Code fertig – Gerätetest offen (Zuschneiden per OTA; **Filter und Anpassungen brauchen den nativen Build** mit `@shopify/react-native-skia`). Kein Backend, keine Migration.
- Schritt 1 **Bearbeiten**: große Vorschau des ausgewählten Fotos, darunter Formate für den ganzen Beitrag (**Original**, **1:1**, **4:5**, **1,91:1** – „Original“ richtet sich nach dem ersten Foto, begrenzt auf 4:5 … 1,91:1 wie im Feed). Ziehen verschiebt den Ausschnitt, zwei Finger zoomen (bis 5×), dabei Drittel-Raster. Leiste mit allen Fotos/Videos: antippen = auswählen, ✕ = entfernen, + = mehr, Pfeile = Reihenfolge.
- **Filter** (eigene Grow-Looks: Normal, Gold, Morgen, Fokus, Frisch, Nacht, Vintage, Sepia, Klassik, Kontrast) als Vorschaukacheln mit dem echten Foto; aktiven Filter nochmal antippen = Stärke 0–100. **Bearbeiten**: Helligkeit, Kontrast, Sättigung, Wärme, Verblassen mit Regler, Abbrechen stellt den alten Wert wieder her. „Look auf alle“ übernimmt Filter + Anpassungen (nicht den Zuschnitt) für alle Fotos. Alles live in der Vorschau (Skia).
- Videos: werden ohne Zuschnitt und Filter geteilt (Hinweis im Editor), wie bisher.
- „Weiter“ rechnet nur geänderte Fotos neu: Zuschnitt + Verkleinern auf 1440 px mit `expo-image-manipulator` (dreht dabei auch nach EXIF richtig), danach der Filter mit Skia → JPEG im Cache. Danach geht der normale Upload-Weg (inkl. KI-Prüfung im Backend) unverändert weiter. Ergebnisse und Uploads sind pro Foto und Bearbeitung gespeichert: zurück, ein Foto ändern, wieder „Weiter“ → nur dieses Foto wird neu hochgeladen, das alte Upload wird gelöscht.
- Schritt 2 **Details** wie bisher (Bildunterschrift mit @-Vorschlägen, Personen markieren auf den fertigen Fotos, Kommentare), „Zurück“ führt zum Bearbeiten. Wird ein Zuschnitt nachträglich geändert, werden die Markierungen auf diesem Foto entfernt (mit Hinweis), weil sie sonst an der falschen Stelle säßen.
- Alte Builds (OTA): ohne Skia nur Zuschneiden, Hinweis „Filter … nach dem nächsten App-Update“. Ohne Bildbearbeitungs-Modul wird das Foto unverändert hochgeladen (wie bisher).
- Keine eigene Galerie im App-Stil: Android blockiert bei uns `READ_MEDIA_IMAGES`/`READ_MEDIA_VIDEO` (Play-Richtlinie), deshalb bleibt die Auswahl über die System-Fotoauswahl.
- **Nativer Build nötig** (Filter, und „Orte in der Nähe“ aus S22c): neue App-Version setzen (`runtimeVersion` = App-Version), dann EAS Build. Neue native Module: `@shopify/react-native-skia` 2.2.12, `expo-location`.
- Tests: `apps/mobile/features/social/photoEdit.test.cjs` (Zuschnitt-Mathematik, Farbmatrizen, Signaturen, Verarbeitung mit Test-Doubles).
- Gerätetest (iPhone + Android, nativer Build):
  1. Neuer Beitrag → 3 Fotos (hochkant, quer, quadratisch) + 1 Video auswählen → Bearbeiten öffnet sich, erstes Foto groß.
  2. Format 1:1 / 4:5 / 1,91:1 / Original durchschalten → Vorschau passt sich an. Foto ziehen und zoomen → Raster erscheint, Rand des Fotos wird nie sichtbar.
  3. Filter „Gold“ → Vorschau ändert sich sofort; nochmal antippen → Stärke 50 → Fertig. Bearbeiten → Kontrast +40 → Abbrechen (zurück auf 0) → Wärme +30 → Fertig (Punkt unter „Wärme“). „Look auf alle“.
  4. Video auswählen → Hinweis „ohne Zuschnitt und Filter“. Reihenfolge mit den Pfeilen ändern, ein Foto entfernen.
  5. „Weiter“ → kurzer Fortschritt → Details zeigen die fertigen Fotos im gewählten Format mit Filter. Person markieren → teilen → Beitrag im Feed: Format, Ausschnitt, Filter und Markierung stimmen. Hochkant-Foto mit „Original“: nicht gedreht.
  6. Zurück aus Details → Zuschnitt eines markierten Fotos ändern → „Weiter“ → Hinweis „Markierungen entfernt“.
  7. Alte App-Version mit OTA: Bearbeiten zeigt den Hinweis statt der Filter, Zuschneiden geht, Teilen funktioniert.

**S22e Standort im Beitrag** (Wunsch 10.12.2026)  ✅ Code fertig – Migration, Deploy und Gerätetest offen
- Beim Erstellen (Details) und beim Bearbeiten eines Beitrags: „Standort hinzufügen“ → dieselbe Ortssuche wie beim Story-Sticker (Eintippen geht immer; mit dem nativen Build auch Orte in der Nähe). ✕ entfernt den Ort.
- Im Feed und in der Beitragsansicht steht der Ort unter dem Namen; antippen öffnet Apple/Google Maps mit dem Ortsnamen.
- Gespeichert werden nur **Name + Stadt** (je ≤ 60 Zeichen), **keine Koordinaten**. Der Ort wird zusammen mit der Bildunterschrift geprüft (Wortfilter + KI); ist er auffällig, geht der Beitrag in die Admin-Moderation. Admins sehen den Ort in der Moderationsliste und in Meldungen.
- API: `location: { name, locality }` bei `POST /v1/social/posts`, bei `PATCH /v1/social/posts/:id` zusätzlich `null` zum Entfernen. Beitrag in der Antwort hat `location` (oder `null`).
- Migration: `supabase/migrations/20270103120000_social_post_location.sql` (zwei Spalten an `posts`, mit Prüfregeln). **Vor dem Deploy der API ausführen** (die API liest die Spalten). Kontrolle: `select column_name from information_schema.columns where table_name = 'posts' and column_name like 'location%';` → 2 Zeilen.
- **Reihenfolge:** Migration → API → App-Update (OTA). Die App schickt `location` nur mit, wenn ein Ort gesetzt ist; ohne Ort klappt sie auch mit der alten API. Alte App-Versionen zeigen keinen Ort, sonst unverändert.
- Rollback: `docs/profile-social/rollback_social_post_location.sql` (vorher alte API deployen).
- Tests: `tests/socialPosts.test.ts` (Abschnitt S22e), `tests/socialPosts.integration.test.ts` (echte Datenbank), `apps/mobile/features/social/postLocation.test.cjs`.
- Gerätetest: Beitrag mit Ort „Gold Gym, Berlin“ teilen → Ort unter dem Namen, antippen öffnet Karten. Bearbeiten → anderen Ort → Fertig; dann ✕ → Fertig → Ort weg. Beitrag ohne Ort wie bisher.

**S22f Story-Erstellung: Abgleich mit Instagram (Design und Bedienung)** (Wunsch 10.12.2026)  ✅ Code fertig – Gerätetest offen. Kein Backend, keine Migration. Foto verschieben/zoomen und „Erstellen“ brauchen `react-native-view-shot` (nativer Build); ohne bleibt es wie bisher.
- Geprüft: Kamera, Editor, Text-Editor, Sticker-Fach, Ziehen/Löschen, Teilen. Gefunden und behoben:
  - **Fotos aus der Galerie wurden hart auf 9:16 abgeschnitten** (Querformat verlor die Hälfte). Jetzt: ganzes Foto über einer unscharfen Kopie, mit einem Finger verschieben, mit zwei Fingern zoomen; nahe „füllt die Story“ rastet es ein. Eigene Kamerafotos und Fotos nahe 9:16 füllen die Story sofort. Beim Teilen wird die Fotoebene als 1080×1920-Bild gerendert (ohne Ebenen, die bleiben Daten und werden weiter geprüft), der Viewer zeigt es exakt so. Videos füllen die Story wie bisher.
  - **„Erstellen“ (Aa) in der Kamera:** Story nur mit Text auf einem Grow-Farbverlauf (7 Verläufe, Werkzeug „Hintergrund“ wechselt). Text-Editor öffnet sofort, Textfarbe passt zum Hintergrund; leer kann sie nicht geteilt werden.
  - Angetippte/gezogene Ebene kommt nach vorne. Über dem Papierkorb wird sie kleiner und blasser.
  - Kleine Sticker lassen sich leichter greifen und zoomen (größerer Greifbereich).
  - Text-Editor: Tippen neben den Text = Fertig.
  - Sticker-Fach mit **Suche** (Sticker-Namen und deutsche Emoji-Begriffe, z. B. „kaffee“, „herz“), bleibt über der Tastatur.
  - Kamera: Bedienhinweis verschwindet nach 4 Sekunden statt die Vorschau dauerhaft zu verdecken.
- Bewusst nicht drin (Grund): **Musik** (Lizenz, S17c) · **GIFs** (externer Dienst mit API-Schlüssel und eigener Moderation) · ~~Foto-Sticker, Textanimationen, weitere Schriften~~ → S22g · **AR-Effekte, Boomerang, Layout, Freihändig** (eigene Kamera-Features, eigenes Ticket) · **letztes Galeriefoto als Vorschau in der Kamera** (Android: Fotozugriff ist bei uns gesperrt).
- Tests: `apps/mobile/features/social/storyEditor.test.cjs`.
- Gerätetest (nativer Build):
  1. Kamera: Hinweis verschwindet nach ~4 s. „Aa Erstellen“ → Verlauf + Tastatur; Text schreiben; „Hintergrund“ wechselt den Verlauf; leer sind Teilen-Knöpfe ausgegraut; teilen → Viewer zeigt Verlauf + Text.
  2. Querformat-Foto aus der Galerie → ganz sichtbar mit unscharfem Rand; verschieben, zoomen, fast bildschirmfüllend loslassen → rastet ein. Teilen → Viewer zeigt genau diesen Ausschnitt, Texte an derselben Stelle.
  3. Kamerafoto → füllt die Story wie bisher.
  4. Zwei Texte übereinander → hinteren antippen/ziehen → liegt vorn. Auf den Papierkorb ziehen → wird klein und blass, loslassen löscht.
  5. Text-Editor: neben den Text tippen → übernommen. Sticker-Fach: „kaffee“ → ☕, „umfr“ → Umfrage, „xyz“ → „Nichts gefunden.“
  6. Alte App-Version mit OTA: Fotos füllen die Story wie bisher, kein „Erstellen“, sonst alles wie vorher.

**S22g Foto-Sticker, weitere Schriften, Textanimationen** (Wunsch 11.12.2026; Foto-Sticker auf Videos nachgezogen)  ✅ Code fertig – Gerätetest offen. Migration `20261219120000` (Foto-Sticker auf Videos).
- **Schriften:** 6 neue (Schreibschrift, Marker, Schreibmaschine, Schmal, Elegant, Neon), insgesamt 10. Es sind Systemschriften des Geräts (iOS: Snell Roundhand, Marker Felt, American Typewriter, Avenir Next Condensed, Didot, Avenir Next; Android: die passenden System-Familien). Es werden keine Schriftdateien ausgeliefert, deshalb geht das auch per OTA. „Neon“ leuchtet in der gewählten Farbe (weiß → pink).
- **Textanimationen:** Tippen, Pop, Einblenden, Puls, Wackeln, Schweben, oder keine. Neuer Knopf oben im Text-Editor; die Leiste zeigt die gewählte Animation live. Der Text bewegt sich im Editor und im Viewer. Beim Speichern aufs Gerät und bei „Bewegung reduzieren“ (Bedienungshilfen) steht er still.
- **Foto-Sticker:** Kachel „Foto“ im Sticker-Fach → Foto aus der Galerie. Es lässt sich verschieben, zoomen und drehen; Antippen wechselt die Form (abgerundet → Kreis → Polaroid → Herz). Höchstens 5 pro Story. Foto-Sticker liegen immer unter allen anderen Ebenen und unter der Zeichnung (Editor und Viewer gleich).
  - **Foto-Storys** (mit `react-native-view-shot`): Beim Teilen wird der Sticker **ins Story-Bild eingerechnet**. Er läuft durch dieselbe Bildprüfung wie die Story und braucht keinen eigenen Speicher. Alte App-Versionen sehen ihn auch.
  - **Video-Storys** (und Builds ohne view-shot): Jeder Sticker wird als **eigenes Bild hochgeladen** (Zweck „story“, dieselbe KI-Bildprüfung wie jedes Bild) und als Ebene `{ type: "photo", upload_id, shape, ratio }` geteilt.
    - Das Backend prüft in derselben Transaktion wie die Story: eigener Upload, Bild, bereit, noch nicht benutzt, nicht das Story-Video selbst.
    - Ein blockiertes Bild lehnt die ganze Story ab; die App entfernt dann nur diesen Sticker und sagt Bescheid. Ein noch ungeprüftes Bild hält die Story zur Prüfung zurück; die Admin-Freigabe gibt auch die Sticker frei. Admins sehen die Sticker-Bilder in der Moderationsliste.
    - Löschen, Admin-Entfernen und Konto-Löschen nehmen die Sticker-Dateien mit.
    - Zuschauer bekommen statt der Upload-ID einen signierten Link (1 Stunde, wie das Story-Medium).
    - Alte App-Versionen zeigen Foto-Sticker auf Videos nicht (unbekannte Ebene), die Story selbst schon.
  - Das Herz braucht `react-native-svg` (ohne: nur die anderen Formen).
- API: Text-Ebene `font` kennt die neuen Werte, dazu optional `animation` (`none|typewriter|pop|fade|pulse|wobble|float`). Die App schickt `animation` nur, wenn eine gewählt ist. Neue Ebene `photo` (siehe oben), höchstens 5, jede Upload-ID nur einmal.
- Migration: `supabase/migrations/20270104120000_social_story_photo_stickers.sql`. Die neue Tabelle `story_photo_stickers` (Story ↔ Sticker-Upload) ist backend-only: RLS an, keine Rechte für App-Clients. **Vor dem Deploy der API ausführen** (die API liest die Tabelle in jeder Story-Abfrage). Kontrolle: `select to_regclass('public.story_photo_stickers');` → nicht leer.
- **Reihenfolge:** Migration → API → App-Update (OTA). Die alte API lehnt die neuen Schriften, Animationen und Foto-Ebenen ab. Alte App-Versionen zeigen neue Schriften als „Klassisch“ und den Text ohne Animation; die Story geht nicht verloren.
- Rollback: `docs/profile-social/rollback_social_story_photo_stickers.sql` (vorher alte API deployen; läuft vor allen älteren Social-Rollbacks). Entfernt Foto-Ebenen aus Storys und entwertet die Sticker-Uploads.
- Tests: `apps/api/tests/socialStories.test.ts` (Abschnitte S22g), `apps/api/tests/socialStories.integration.test.ts` (S22g, echte Datenbank: Prüfung, Freigabe, Entfernen, Löschen, backend-only, Rollback), `apps/mobile/features/social/storyEditor.test.cjs`.
- Gerätetest (nativer Build, iOS und Android):
  1. Text-Editor: alle 10 Schriften durchtippen → jede sieht anders aus (Android: Schreibschrift/Marker je nach Gerät). Neon mit Weiß und mit Gold.
  2. Animation „Tippen“ wählen → Fertig → Text tippt sich in der Story ein, die Box springt nicht. Alle Animationen kurz ansehen. Teilen → Viewer spielt sie. „Speichern“ → Bild zeigt ganzen Text.
  3. iOS „Bewegung reduzieren“ an → Text steht still.
  4. Sticker → Foto → Galeriefoto erscheint; ziehen, zoomen, drehen; Antippen wechselt die Form inkl. Herz. Text darüber legen. Teilen → Viewer zeigt das Foto genau an der Stelle, unter dem Text.
  5. Story mit Foto-Sticker auf einem Verlauf („Erstellen“) teilen → klappt.
  6. **Video-Story** mit zwei Foto-Stickern (Kreis + Herz) und Text darüber teilen → Viewer zeigt beide an der Stelle, unter dem Text, das Video läuft. Story löschen → klappt.
  7. Video-Story mit einem auffälligen Foto als Sticker → Hinweis „Foto-Sticker entfernt“, Sticker ist weg, erneut teilen klappt.
  8. Admin: Video-Story mit Sticker in der Moderationsliste → Vorschau zeigt Poster und Sticker-Bild.
  9. Alte App-Version: eine Story mit neuer Schrift und Animation ansehen → klassische Schrift, steht still, sonst normal. Video-Story mit Foto-Sticker → Video ohne Sticker.

### S22h – Lesbare Sticker, schnelleres Laden, Formen (Wunsch 13.12.2026)  ✅ Code fertig – Gerätetest offen

- **„Weißer Kasten“ nach dem Posten (Umfrage, Erwähnung, Link, Ort, Countdown …):**
  - Ursache: Die Schrift war hellgold (#E7C98A) auf weißem Grund, also Kontrast ≈ 1,6 : 1 und praktisch unsichtbar.
  - Fix: Neue Farbe `GOLD_INK` (#8A6A2E, ≈ 5 : 1) für Text und Icons auf weißen Stickern, im Sticker-Fach und im Viewer.
  - Zusätzlich hatten die Ebenen einen Anker mit Höhe 0. Unter Android/Fabric kann das Zeichnen und Antippen ausfallen. Jetzt hat jede Ebene einen vollen Anker (`layerAnchor`) in Editor, Viewer und Medien-Ebene.
- **Schneller anschauen:**
  - Signierte Medien-Links bleiben 30 Minuten gleich (`stableSigning`, `MEDIA_URL_STABLE_SECONDS`). Vorher kam bei jedem Abruf ein neuer Link, und der Bild-Cache griff nie.
  - Der Story-Viewer lädt die nächsten 2 Storys vorab. Bis das Bild da ist, zeigt er ein unscharfes Vorschaubild und einen Spinner.
  - Der Fortschrittsbalken startet erst, wenn das Bild geladen ist (Sicherung nach 8 s).
- **Schneller hochladen:**
  - Story: Das Medium wird schon nach der Auswahl im Hintergrund hochgeladen, wenn nichts eingerechnet werden muss (Video oder Foto ohne Ebenen). Beim Teilen wird der Upload weiterverwendet, wenn sich nichts geändert hat.
  - Beitrag: Alle Fotos und Videos laden beim Wechsel zu „Details“ parallel im Hintergrund hoch. Teilen wartet nur noch auf den Rest.
  - Verworfene oder geänderte Uploads werden auf dem Server gelöscht (`services/uploadCache.js`). Blockierte Bilder entfernt die App einzeln und meldet sie.
- **Formen:**
  - Im Sticker-Fach gibt es den Abschnitt „Formen“: Viereck, Kreis, Herz, Stern, Pfeil, Linie, jeweils gefüllt und als Umriss (Linie nur gefüllt).
  - Formen lassen sich frei verschieben, zoomen und drehen. Antippen wechselt die Farbe.
  - Herz, Stern und Pfeil brauchen `react-native-svg`; ohne sie sind nur Viereck, Kreis und Linie da.
  - API: Neue Ebene `{ type: "shape", shape, color, style: fill|outline }`.
- **Reihenfolge:** API → App-Update. Die alte API lehnt Form-Ebenen ab. Alte App-Versionen lassen Formen weg; die Story bleibt. Keine neue Migration.
- Tests: `apps/api/tests/r2StableSigning.test.ts`, `apps/api/tests/socialStories.test.ts` (S22h), `apps/mobile/features/social/storyLoading.test.cjs`.
- Gerätetest (nativer Build, iOS und Android):
  1. Story mit Umfrage, Frage, Erwähnung, Link, Ort und Countdown teilen und im Viewer ansehen → alle Texte klar lesbar, Abstimmen und Antippen funktionieren (vor allem Android).
  2. Sticker → Formen: Viereck gefüllt, Kreis als Umriss, Herz, Stern, Pfeil, Linie. Verschieben, drehen, zoomen; Antippen wechselt die Farbe. Teilen → Viewer zeigt sie gleich.
  3. Video-Story wählen und ein paar Sekunden warten → Teilen geht deutlich schneller als vorher.
  4. Beitrag mit 4 Fotos → Weiter → kurz warten → Teilen ist fast sofort fertig. Ein Foto zurück entfernen → der Beitrag hat nur 3.
  5. Story-Viewer: durch mehrere Storys tippen → kaum Wartezeit, Balken läuft erst mit sichtbarem Bild. Feed erneut öffnen → Bilder kommen aus dem Cache.

### Merge nach `social-profile-dev` (14.12.2026)

- Die drei S22-Migrationen wurden umbenannt, weil ihre Zeitstempel mit Community-Migrationen auf dev kollidierten:
  - `20261217120000_social_story_sticker_responses` → `20270105120000_social_story_sticker_responses`
  - `20261218120000_social_post_location` → `20270103120000_social_post_location`
  - `20261219120000_social_story_photo_stickers` → `20270104120000_social_story_photo_stickers`
- Nachtrag: Das Profil-Redesign (PR #54) hat ebenfalls `20270102120000` belegt, deshalb liegt die Sticker-Antworten-Migration jetzt auf `20270105120000`.
- Der Inhalt ist unverändert. Alle drei sind seit 14.12.2026 in der Datenbank eingespielt. Kontrolle: `scripts/sql/check_migrations_2026-12.sql`.
- Von dev übernommen: Schutz gegen doppeltes Teilen und den Hinweis nach dem Schließen (Story), ungeschnittene Bilder im Viewer (`contain`), „Bild antippen zum Vergrößern“ unter „Details“ beim Beitrag. Die schwebende Werkzeugleiste von dev ist durch die S22a/S22f-Leiste ersetzt.

**Danach noch offen**
- **Musik** bleibt bei S17c (Lizenz).
- **Countdown-Erinnerung** („Erinnere mich“) bräuchte Push-Benachrichtigungen zum Endzeitpunkt – eigenes Ticket.
