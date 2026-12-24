# Creator-System V1 – Plan

Stand: 23.12.2026 · Basis: `main` @ `8bcb8b7` (Social-Profil gemergt, PR #58) · Branch: `claude/keen-ptolemy-c0pa89`

Ziel: Creator (z. B. Leute, die schon Reels/Shorts machen) beantragen bei Grow Creator-Zugang. Nach unserer
Freigabe bekommen sie ein Creator-Profil und dürfen Videos für den Video-Feed („Seeds“) hochladen. Jedes Video
sieht sich ein Admin/CEO an und gibt es frei. Erst danach ist es im Feed. (Eine KI-Empfehlung „passt zu Grow?“
gibt es in V1 nicht, siehe Abschnitt 5. Die kostenlose Sicherheitsprüfung des Vorschaubilds bleibt.)

**Status 23.12.2026:** C1–C4 und C6–C9 sind gebaut (Branch `claude/keen-ptolemy-c0pa89`). Wie man es
einschaltet, steht in [creator-go-live.md](creator-go-live.md); die Regeln für Creator in
[creator-terms.md](creator-terms.md). Offen ist C10 (siehe Abschnitt 7).

Die erste Fassung dieses Plans (05.12.2026) ist überholt: Das Social-Profil hat inzwischen eine komplette
Upload- und Prüf-Pipeline gebaut, ausdrücklich „gemeinsam mit Creator Video-Upload V1“ (S10). Die nutzen wir.

---

## 1. Ist-Stand (geprüft am 23.12.2026)

### Code auf `main`
| Bereich | Stand |
|---|---|
| `creator_applications`, `creators` + RPC `review_creator_application` | vorhanden seit 30.06., RLS an, unverändert |
| `/v1/creator/applications` (POST), `/v1/creator/applications/me` (GET) | vorhanden, getestet |
| `/v1/admin/creator/applications` (GET, PATCH) | vorhanden, Admin/CEO-Prüfung |
| Creator sperren | Status im Schema, **kein Endpunkt** |
| Medien-Pipeline (`modules/media`, `modules/social/mediaUploadService.ts`) | fertig: signierte Upload-URL zu R2 (privat, EU), Prüfung von Größe und echtem Dateityp, MP4/MOV-Dauer ohne ffmpeg, Entfernen von Standort-Metadaten, Vorschaubild kommt von der App |
| Moderation (`modules/moderation`) | fertig: OpenAI-Moderation (Bilder, Text), Wortfilter, fail-closed, Protokoll in `moderation_checks` |
| Admin-Queue „KI-Prüfung“ (`/v1/admin/social/moderation`) | fertig, Videos werden dort immer manuell freigegeben |
| Neues Profil (Instagram-ähnlich) | fertig: Tabs Beiträge · **Seeds** (Reposts von Feed-Videos) · Markiert · Gespeichert, Showcase-Karten |
| Video-Feed | liest weiterhin **direkt** `public.videos` über Supabase (`features/feed/services/videos.js`), `is_active = true` |
| App: Creator-Antrag, Upload, Admin-Ansicht für Creator | **fehlt komplett** |

### Produktion (nur lesend geprüft)
- `public.videos`: 432 Videos, alle aktiv, alle auf dem **öffentlichen** R2-Bucket `pub-…r2.dev`.
  Spalten: `id, title, video_url, is_active, thumbnail_url, original_file_name`.
- `creator_applications`: 0 · `creators`: 0. Es gibt also keine Altdaten, auf die wir Rücksicht nehmen müssen.

### Andere Branches (noch nicht auf `main`)
| Branch | Was | Bezug zum Creator-System |
|---|---|---|
| `claude/ki-mentor-grow-planning-1v4cp9` (71 Commits) | KI Mentor P1–P4, Monetarisierung (Premium, Werbe-Seeds, Amazon), **Account-Löschung in der App**, Store-Datenschutzangaben, **Mindestalter 16**, Umnummerierung doppelter Migrationen, Reparatur-Skript für das Migrations-Journal | Account-Löschung muss später auch Creator-Videos löschen. Werbe-Seeds ändern `VideoFeed.jsx` und das Admin-Dashboard → Merge-Konflikte möglich. Unsere Migrationen bekommen Nummern **nach** `20270120170000` |
| `claude/great-fermat-a1iaqg` | Monetarisierung (in Mentor-Branch enthalten) | s. o. |
| `claude/social-profile-dev`, `claude/tender-hopper-66d8t7` | Expo SDK 58, iOS-Widgets, Live Activities | Neuer nativer Build; für uns nur relevant, falls wir ein natives Modul brauchen |
| `claude/lucid-darwin-dxskhl` | Übungs-Bibliothek, Admin-Analytics V2, Musik für Stories (S17c) | ändert `modules/media/r2Storage.ts` → beim Merge abgleichen |
| `claude/admiring-goldberg-z9bnng` | Ernährungs-Tool | keiner |
| `claude/peaceful-ritchie-yfm0zc` | Design-Doku Community | keiner |

Wichtig aus der Mentor-Branch: Das Prod-Journal (`schema_migrations`) endet bei `20261126130000`, alles danach
wurde per SQL Editor eingespielt. Unsere Migrationen folgen deshalb dem Social-Muster: rein additiv,
`begin;`/`commit;`, Rückbau-Skript unter `docs/creator/`.

---

## 2. Ablauf (Zielbild)

```
User                         Backend (/v1)                                Admin/CEO
 │ Antrag stellen ──────────▶ creator_applications: pending  ──Push──▶ Admins
 │                                                              ◀──── freigeben / ablehnen (+Grund)
 │◀── Push + Status in App    creators: approved
 │ Video wählen, Titel ─────▶ Upload-Freigabe (Zweck „creator“, Creator-Prüfung)
 │ Datei → R2 (privat)
 │ abschließen ─────────────▶ Größe, Typ, Dauer, Metadaten weg; Vorschaubild → KI-Sicherheitsprüfung
 │                            KI-Empfehlung „passt zu Grow?“ (asynchron) → creator_videos: pending
 │                                                              ◀──── Video ansehen + Empfehlung
 │                            approved: Datei in den Feed-Bucket kopieren, Zeile in public.videos
 │◀── Push „Dein Video ist live“ / „abgelehnt: Grund“
```

Grundregeln:
- Keine automatische Freigabe. Die KI empfiehlt nur.
- Upload nur mit `creators.status = 'approved'`, geprüft im Backend.
- Ungeprüfte Videos liegen nur im privaten Bucket.
- Jede Entscheidung wird protokolliert.
- Kill-Switch über die API: `CREATOR_ENABLED` (aus → Creator-Routen antworten 404, die App blendet alles aus).
  Kein Build-Flag (`scripts/betaBuildConfig.test.cjs` verbietet `EXPO_PUBLIC_*_ENABLED`).

### Warum freigegebene Videos in `public.videos` landen
Der Feed liest `public.videos` direkt, auch in allen alten Builds. Ein freigegebenes Creator-Video bekommt dort
eine ganz normale Zeile mit öffentlicher URL (wie die 432 bestehenden). Damit funktioniert es sofort überall:
Feed, Ratings, Speichern, Teilen in Chats, Seeds-Repost, Video-Analytics. Vor der Freigabe existiert keine Zeile
in `public.videos`, also kann nichts Ungeprüftes in den Feed rutschen.

---

## 3. Datenmodell (neu, nur Backend, RLS an, keine Client-Rechte)

**`creator_videos`**
- `id`, `creator_id` → `creators.user_id`, `upload_id` → `social_media_uploads.id` (Datei + Vorschaubild)
- `title` (≤ 80), `description` (≤ 500, optional)
- `status`: `processing` | `pending` | `needs_review` | `approved` | `rejected` | `withdrawn`
- `ai_recommendation`: `suitable` | `critical` | `reject` | `manual_review` (null bis die KI fertig ist),
  `ai_reasons` (jsonb), `ai_model`
- `rejection_reason`, `reviewed_by`, `reviewed_at`
- `published_video_id` → `videos.id` (bei Freigabe)
- Zeitstempel

**Erweiterungen (additiv)**
- `social_media_uploads.purpose` erlaubt zusätzlich `creator`
- `public.videos.creator_id uuid null` (bestehende Grow-Videos bleiben `null`; alte Builds lesen `*`, eine
  zusätzliche Spalte stört nicht)
- `creators`: `display_name`/Kategorie nur falls nötig (siehe offene Fragen)
- Admin-Protokoll: bestehendes Moderationsprotokoll wiederverwenden, sonst `creator_admin_actions`

---

## 4. API (gebaut, unter `/v1`)

Creator-Routen antworten mit 404, solange `CREATOR_ENABLED=false` ist. Admin-Routen sind immer erreichbar.

Creator:
- `GET  /creator/me` → `{ status: none | pending | rejected | approved | suspended, application, can_reapply_at, terms_version, limits }`
- `POST /creator/applications` `{ motivation, experience?, content_focus?, social_links? (https), confirmed_adult: true, terms_version }`
  → 409 `CREATOR_APPLICATION_COOLDOWN` (30 Tage nach Ablehnung), 409 `CREATOR_ALREADY_APPROVED`.
  Direktes Einfügen über Supabase ist gesperrt (Policy entfernt).
- `POST /social/media/uploads` mit `purpose: 'creator'` (bestehende Route; prüft Creator-Status und 3 Videos/Tag;
  150 MB / 90 s). Braucht zusätzlich `SOCIAL_ENABLED`.
- `POST /creator/videos` `{ upload_id, title, description? }` → `pending`, Push an Admins
- `GET  /creator/videos?before=` → eigene Videos mit Status und Ablehnungsgrund
- `DELETE /creator/videos/:id` → zurückziehen bzw. aus dem Feed nehmen; Dateien werden gelöscht
- `GET  /creators/:userId/videos` → freigegebene Videos (Profil-Tab), `is_creator`; beachtet Blockierungen
- `POST /creators/feed-lookup` `{ video_ids }` → Creator-Name und Profilbild für Feed-Videos

Admin/CEO:
- `GET/PATCH /admin/creator/applications(/:id)` + Push an Admins bei neuem Antrag, Push an die Person bei Entscheidung
- `GET  /admin/creator/videos?status=pending|needs_review|open` → Queue mit kurzlebigen Links zu Video und Vorschaubild
- `PATCH /admin/creator/videos/:id` `{ decision: approved | rejected | needs_review | removed, reason?, note?, title? }`
  Freigabe kopiert Video und Vorschaubild in den öffentlichen Feed-Bucket und legt die Zeile in `public.videos` an.
- `GET  /admin/creators`, `PATCH /admin/creators/:userId` `{ status: approved | suspended, reason? }`
  (Sperren nimmt alle Videos aus dem Feed, Entsperren bringt die freigegebenen zurück)
- Alle Entscheidungen landen in `creator_admin_actions`.

---

## 5. KI-Empfehlung

Entscheidung 23.12.2026: **in V1 keine** „passt zu Grow?“-KI, weil sie Geld kostet (C5 gestrichen).
Es bleibt die kostenlose OpenAI-Moderation auf das Vorschaubild. Ist es blockiert, steht das Video rot markiert
oben in der Queue. Jedes Video sieht sich ein Mensch an.

---

## 6. App

- **Profil:** eigenes Profil → „Creator werden“ (Menü/Einstellungen) bzw. bei Creatorn „Video hochladen“ im Plus-Menü.
  Creator-Abzeichen am Namen. Neuer Tab „Videos“ mit den freigegebenen Creator-Videos (Tippen öffnet sie im Feed).
- **Antrag:** Formular (Motivation, Erfahrung, Themen, bis zu 5 Social-Links), Zustimmung zu den Creator-Regeln,
  Statusanzeige.
- **Upload:** Galerie-Auswahl, Vorab-Prüfung von Länge und Größe, Titel/Beschreibung, Fortschrittsbalken,
  klare Fehlertexte.
- **Meine Videos:** Liste mit Status (In Prüfung / Live / Abgelehnt + Grund), zurückziehen.
- **Feed:** Creator-Name + Profilbild am Video, Tippen öffnet das Profil (braucht eine kleine API, weil der Feed
  heute direkt Supabase liest).
- **CEO-Dashboard:** Karten „Creator-Anträge“ und „Creator-Videos“ mit Zähler; Videos abspielen, KI-Empfehlung
  sehen, freigeben/ablehnen; Creator sperren.

---

## 7. Tickets

| Ticket | Inhalt |
|---|---|
| C1 | Kill-Switch `CREATOR_ENABLED`, `GET /creator/me`, Sperren/Entsperren, Push an Admins bei neuem Antrag, Tests |
| C2 | Migration `creator_videos`, `purpose = 'creator'`, `videos.creator_id` + Rückbau-Skript, Migrationstests |
| C3 | Upload-Flow Backend: Creator-Prüfung, Limits, `POST/GET/DELETE /creator/videos`, Tests |
| C4 | Freigabe Backend: Admin-Queue, Abspiel-Link, Entscheidung, Kopie in den Feed-Bucket + Zeile in `public.videos`, Sperren nimmt Videos raus, Protokoll, Push an Creator |
| ~~C5~~ | ~~KI-Empfehlung~~, gestrichen (Kosten) |
| C6 | App: CEO-Dashboard (Anträge, Videos, Creator) |
| C7 | App: Antrag + Status + Creator-Regeln |
| C8 | App: Upload + Meine Videos |
| C9 | App: Profil (Abzeichen, Tab „Videos“) + Creator-Name im Feed |
| C10 | Recht: Creator-Regeln/Nutzungsrechte, Datenschutz-Ergänzung (KI-Anbieter), Account-Löschung löscht Creator-Videos (nach Merge der Mentor-Branch), Gesamt-Gerätetest |

Stand: C1–C4 und C6–C9 erledigt. Offen in C10: Account-Löschung muss `purgeFeedFiles(userId)` aufrufen,
sobald die Mentor-Branch (In-App-Löschung) gemergt ist (die DB-Seite erledigt der Trigger
`creator_deactivate_videos_on_delete`), Datenschutz-Ergänzung und der Gesamt-Gerätetest.

---

## 8. Entscheidungen (23.12.2026)

1. Creator müssen 18+ sein, Bestätigung per Haken (`confirmed_adult`, wird gespeichert).
2. Keine Bezahlung in V1. Einfache, widerrufliche Lizenz; löscht der Creator ein Video, ist es aus dem Feed weg.
3. Limits: max. 90 s, 150 MB, Hochformat (Hinweis in der App), 3 Uploads pro Tag. **Keine** Obergrenze für
   gleichzeitig wartende Videos.
4. Keine KI-Empfehlung „passt zu Grow?“ (Kosten). Sicherheitsprüfung des Vorschaubilds bleibt.
5. Creator-Abzeichen am Namen und eigener Profil-Tab „Videos“ neben Seeds.
6. Creator-Name und Profilbild am Feed-Video, Tippen öffnet das Profil.
7. Neuer Antrag nach Ablehnung erst nach 30 Tagen.
8. Entwicklung auf dieser Branch, dann Merge nach `claude/social-profile-dev` zum Testen.
