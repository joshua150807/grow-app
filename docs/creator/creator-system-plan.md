# Creator-System – Plan (Stand 2026-12-05)

Ziel: Creator (z. B. Leute, die schon Reels/Shorts machen) können bei Grow einen Antrag stellen.
Nach unserer Freigabe bekommen sie ein Creator-Profil und dürfen Videos hochladen. Jedes Video wird
von uns geprüft (KI-Empfehlung, Mensch entscheidet) und erst danach im Feed gezeigt.

Abhängigkeit: Das Profilsystem wird gerade Instagram-ähnlich überarbeitet. Alles, was das Profil
sichtbar verändert (Creator-Badge, Video-Grid auf dem Profil), kommt **nach** dem Profil-Umbau.
Backend, Datenmodell, Upload und Moderation hängen nicht davon ab und können vorher starten.

---

## 1. Was es schon gibt

| Bereich | Stand |
|---|---|
| Tabellen `creator_applications`, `creators` | vorhanden (Migration `20260630164000_creator_system_v1.sql`), RLS aktiv |
| RPC `review_creator_application` | vorhanden, nur `service_role`, legt bei Freigabe den `creators`-Eintrag an |
| API `/v1/creator/applications` (POST), `/v1/creator/applications/me` (GET) | vorhanden, mit Tests (`apps/api/tests/creator.test.ts`) |
| API `/v1/admin/creator/applications` (GET, PATCH) | vorhanden, prüft Admin/CEO |
| Tabelle `videos` | existiert nur mit `title`, `video_url`, `thumbnail_url`, `is_active`; kein Uploader, kein Status |
| Videos-RLS | nur `is_active = true` öffentlich lesbar, Admin/CEO alles (`20261130120000`) |
| Mobile: Feed | liest `videos` direkt über Supabase (`features/feed/services/videos.js`) |
| Mobile: Admin-Dashboard | Video-Analytics, Ratings, Reports, Users – **keine** Creator-Anträge, **keine** Video-Moderation |
| Mobile: Creator-Antrag / Upload | **fehlt komplett** |
| Creator sperren (suspend) | Status im Schema vorgesehen, **kein Endpoint** |

Fazit: Das Antrags-Backend steht. Es fehlen Upload, Moderation, Sperren und die komplette App-Seite.

---

## 2. Ablauf (Zielbild)

```
User                    Backend (/v1)                     Admin/CEO
 │ Antrag stellen ───────▶ creator_applications: pending
 │                                                  ◀──── Antrag prüfen
 │                         approved → creators: approved   (oder rejected + Grund)
 │◀── Status in App: "Du bist Creator"
 │ Upload anfragen ──────▶ prüft: Creator approved? Limits?
 │◀── signierte Upload-URL (privater Bucket)
 │ Datei hochladen ──────▶ Storage (privat)
 │ Upload abschließen ───▶ creator_videos: pending → technische Prüfung
 │                         KI-Empfehlung (asynchron) → video_ai_reviews
 │                                                  ◀──── Video ansehen + KI-Empfehlung
 │                         approved → Eintrag in videos (is_active = true), Feed
 │                         rejected → Grund an Creator    (oder needs_review)
 │◀── Status je Video sichtbar (in Prüfung / live / abgelehnt)
```

Grundregeln (aus Release-Plan und AGENTS.md):
- Keine automatische Freigabe. KI empfiehlt nur.
- Upload nur für `creators.status = 'approved'`, geprüft im Backend, nicht im Client.
- Ungeprüfte Videos liegen in einem **privaten** Bucket und sind nie öffentlich abrufbar.
- Jede Moderationsentscheidung wird protokolliert (wer, wann, was, Grund).
- Neue Tabellen sind Backend-only (Postgres über `getPgPool()`), App nur über `/v1`.

---

## 3. Datenmodell (neu)

**`creator_videos`** (Backend-only, kein Client-Zugriff)
- `id`, `creator_id` → `creators.user_id`
- `title`, `description` (Längenlimits)
- `storage_path` (privater Bucket), `thumbnail_path`
- `duration_seconds`, `size_bytes`, `mime_type`, `width`, `height`
- `status`: `uploading` | `pending` | `needs_review` | `approved` | `rejected` | `removed`
- `rejection_reason`, `reviewed_by`, `reviewed_at`
- `published_video_id` → `videos.id` (gesetzt bei Freigabe)
- `created_at`, `updated_at`

**`video_ai_reviews`**: `creator_video_id`, `recommendation` (`suitable` | `critical` | `reject` |
`manual_review`), `reasons` (jsonb), `model`, `created_at`.

**`admin_actions`** (Audit-Log, falls noch nicht vorhanden): `actor_id`, `action`, `target_type`,
`target_id`, `payload`, `created_at`. Für Antrag-Entscheidung, Video-Entscheidung, Sperren.

**`videos`** bekommt nur zusätzlich `creator_id uuid null` (alte Grow-Videos bleiben `null`).
Damit bleibt der bestehende Feed (und alte App-Builds) unverändert: Er liest weiter nur
`is_active = true`. Ein Creator-Video landet in `videos` erst bei Freigabe.

Warum eigene Tabelle statt Status in `videos`: Alte Builds lesen `videos` direkt. Ein ungeprüftes
Video in `videos` wäre ein Risiko bei jedem Policy-Fehler. Mit `creator_videos` ist "nicht freigegeben"
strukturell vom Feed getrennt.

**Storage**: neuer privater Bucket `creator-uploads` (keine Public-Policy). Bei Freigabe wird die
Datei in den bestehenden Feed-Speicherort kopiert/verschoben bzw. über eine signierte oder öffentliche
URL veröffentlicht. Bei Ablehnung wird die Datei nach Frist gelöscht.

---

## 4. API (neu, alles unter `/v1`)

Creator:
- `POST /creator/videos/upload-url` – prüft Creator-Status, Tageslimit, Dateigröße/-typ aus Metadaten;
  legt `creator_videos` mit `uploading` an, gibt signierte Upload-URL zurück
- `POST /creator/videos/:id/complete` – prüft, ob Datei existiert, Größe/Typ/Länge; setzt `pending`,
  stößt KI-Prüfung an
- `GET /creator/videos` – eigene Videos mit Status
- `DELETE /creator/videos/:id` – eigenes Video zurückziehen/entfernen
- `GET /creator/me` – Creator-Status (`none` | `requested` | `approved` | `rejected` | `suspended`)

Admin/CEO:
- `GET /admin/creator/videos?status=pending` – Moderations-Queue inkl. KI-Empfehlung und signierter
  Vorschau-URL (kurz gültig)
- `PATCH /admin/creator/videos/:id` – `approved` | `rejected` (+Grund) | `needs_review`
- `GET /admin/creators`, `PATCH /admin/creators/:userId` – sperren/entsperren
- vorhandene Antrags-Endpunkte bleiben

Limits V1 (Vorschlag, anpassbar): MP4/MOV, max. 200 MB, 5–180 s, Hochformat bevorzugt,
max. 5 Uploads pro Creator und Tag, max. 20 offene (`pending`) Videos.

---

## 5. KI-Empfehlung

V1 bewusst einfach und ohne Blocker für den Release:
- Asynchron nach `complete` (Job/Queue im Backend, kein Warten im Request).
- Grundlage: Titel/Beschreibung + einige Frames (Thumbnails) + ggf. Transkript.
- Ergebnis nur als Empfehlung im Admin-Dashboard. Fällt die KI aus, steht das Video trotzdem in der
  Queue (`recommendation = manual_review`).
- Prüfkriterien: motivierend/zu Grow passend, keine Gewalt/Nacktheit/Hass, keine Werbung,
  keine gefährlichen Trainings-/Gesundheitstipps.

---

## 6. App (Mobile)

Unabhängig vom Profil-Umbau (kann vorher kommen, hinter Feature-Flag):
- Screen "Creator werden": Formular (Motivation, Erfahrung, Themen, bis zu 5 Social-Links), Status-Anzeige
- Screen "Video hochladen": Auswahl aus Galerie, Titel/Beschreibung, Vorab-Check (Größe/Länge),
  Fortschrittsbalken, saubere Fehlermeldungen
- Screen "Meine Videos": Liste mit Status (In Prüfung / Live / Abgelehnt + Grund)
- Admin-Dashboard: "Creator-Anträge" und "Video-Moderation" (Player, KI-Empfehlung, Freigeben/Ablehnen)

Nach dem Profil-Umbau:
- Creator-Badge am Profil
- Video-Grid der freigegebenen Videos auf dem Creator-Profil
- Creator-Name/Avatar im Feed am Video, Tap führt zum Profil
- Einstieg "Creator werden" / "Video hochladen" im neuen Profil

---

## 7. Tickets (Reihenfolge)

Jeweils ein abgegrenztes Ticket, mit Tests.

1. **Creator-Status + Sperren (Backend)** – `GET /v1/creator/me`, `GET/PATCH /v1/admin/creators`,
   `admin_actions`-Log für Antrag-Entscheidungen und Sperren. *Kein Profil-Bezug.*
2. **Datenmodell Video-Upload** – Migration `creator_videos`, `video_ai_reviews`,
   `videos.creator_id`, privater Bucket `creator-uploads` + Storage-Policies; Migrationstests.
3. **Upload-API** – `upload-url`, `complete`, `GET/DELETE /creator/videos`, Limits, technische Prüfung.
4. **Moderations-API** – Queue, Vorschau-URL, Entscheidung, Veröffentlichung in `videos`, Audit-Log.
5. **Admin-Dashboard (Mobile)** – Creator-Anträge + Video-Moderation.
6. **Creator-Antrag (Mobile)** – Formular + Status, hinter Feature-Flag.
7. **Upload + Meine Videos (Mobile)** – hinter Feature-Flag.
8. **KI-Empfehlung** – asynchroner Job, Ergebnis in `video_ai_reviews`, Anzeige im Dashboard.
9. **Nach Profil-Umbau:** Creator-Profil (Badge, Video-Grid), Creator-Info im Feed.
10. **Release-Pflicht:** Nutzungsbedingungen für Creator (Rechte am Video, Inhaltsregeln),
    Melden von Creator-Videos (bestehende Reports nutzen), Löschung bei Account-Löschung,
    Moderationsprozess in Datenschutz/App-Store-Angaben erklären.

Tickets 1–4 und 8 können sofort starten. 5–7 brauchen 1–4. 9 wartet auf das Profilsystem.

---

## 8. Offene Entscheidungen

- **Rechte & Vergütung:** Bekommen Creator V1 etwas (nur Reichweite)? Welche Nutzungsrechte
  räumen sie uns ein? Muss vor Release in die Creator-Bedingungen.
- **Wer darf beantragen:** Jeder User oder nur mit Mindestalter (z. B. 16+/18+) bzw. Mindest-Follower? Grow selbst ist ab 13 (Teen-Konten). Für Creator ein eigenes Mindestalter festlegen; die Prüfung geht mit `createAgeRequirement` bzw. `getAgeStatus(userId)` (`isAdult`, `age`), siehe `docs/release/age-declaration.md`.
- **Upload-Limits:** Länge, Größe, Anzahl pro Tag (Vorschlag in Abschnitt 4).
- **Video-Hosting:** Supabase Storage reicht für V1? Bei vielen Uploads später Transcoding/CDN
  (z. B. Mux/Cloudflare Stream) prüfen.
- **Antrag erneut stellen:** Nach Ablehnung sofort oder erst nach Wartezeit (z. B. 30 Tage)?
- **Creator-Profil:** Sind Creator-Profile öffentlich für alle sichtbar, auch für Nicht-Freunde?
  (hängt vom neuen Profilsystem ab)
