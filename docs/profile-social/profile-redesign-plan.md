# Profil-Redesign (Dezember 2026)

Branch: `claude/peaceful-brahmagupta-mueoaf`, Basis `claude/social-profile-dev`.
Ablauf: fertig bauen → in `claude/social-profile-dev` mergen → dort testen → `main`.

## Ziel

Eigenes und fremdes Profil sehen aus wie die Design-Vorlage (dunkel, Gold, lila Akzente).
Die untere Tab-Leiste bleibt unverändert.

## Aufbau (von oben nach unten)

1. Kopfzeile: Schloss + „Privat“/„Öffentlich“ (eigenes Profil: Tippen schaltet um, mit Rückfrage),
   `@username`. Rechts (nur eigenes Profil): Herz (Follow-Anfragen, mit Zähler), Plus (Beitrag/Story),
   Feedback, Einstellungen.
2. Username groß, ohne `@`.
3. Follower links, Profilbild mittig (Goldring, lila Energie-Effekt), Gefolgt rechts.
   Plus am Profilbild (nur eigenes Profil) öffnet die Story-Erstellung.
4. `<Zahl> GROW Points` mit Icon.
5. Bio als Zitat in „…“.
6. Bis zu drei Karten: „Mein Ziel“, „Meine Erfolge“, „Meine Top 5“. Leere Karten werden nicht
   angezeigt, der Rest rückt nach oben. Ein Tippen öffnet eine kleine Übersicht (Bottom-Sheet).
7. Highlights (Kreise mit Goldrand).
8. Tabs: Beiträge · Seeds (Reposts) · Markiert · Gespeichert (Gespeichert nur eigenes Profil).
9. Eigenes Profil: „Profil bearbeiten“ und „Statistiken“ (kein Teilen-Button).
   Fremdes Profil: Folgen/Nachricht wie bisher, im neuen Stil.

Ein Tippen auf Follower oder Gefolgt öffnet eine Übersicht mit den Tabs Follower · Gefolgt · Anfragen ·
Vorschläge („Anfragen“ und „Vorschläge“ nur beim eigenen Profil).

## Showcase (Ziel, Erfolge, Top 5)

Der Nutzer trägt alles selbst unter „Profil bearbeiten“ ein. Alles ist freiwillig.

- Ziel: genau eins, Titel (≤ 60) und Kommentar (≤ 300). Kein Fortschritt.
- Erfolge: bis zu 10, je Titel (≤ 60) und Kommentar (≤ 300). Die Karte zeigt den ersten Erfolg und „+N“.
- Top 5: bis zu 5 Empfehlungen, je Typ (Buch, YouTube, Podcast, Film, Kurs, Sonstiges), Titel (≤ 80),
  Kommentar (≤ 300) und optional ein Link (nur `https://`, ≤ 500). Vor dem Öffnen eines Links fragt die App nach
  und zeigt die Domain.
- Sichtbarkeit: neue Einstellung `showcase_visibility` (`everyone` | `followers`) in den
  Profil-Einstellungen, Standard `everyone`. Blockierte Nutzer sehen nichts.
- Texte laufen wie Notizen durch den Wortfilter. Ein Treffer wird mit 422 abgelehnt.

Backend: Tabelle `social_profile_showcase_items` (nur Backend, RLS an, keine Client-Rechte),
neue Spalte `social_profile_settings.showcase_visibility`.

- `GET  /v1/social/profiles/:id/showcase` → `{ showcase: { visible, goal, achievements, recommendations } }`
- `PUT  /v1/social/me/showcase` → ersetzt alles in einer Transaktion
- `PATCH /v1/social/me/settings` akzeptiert zusätzlich `showcase_visibility` (alte Builds senden das Feld nicht).

## Seeds reposten

„Seeds“ sind die Videos im Feed (`public.videos`). Im Feed bekommt jedes Video einen Repost-Button.
Auf dem Profil zeigt der Tab „Seeds“ die geposteten Videos als Raster. Ein Tippen öffnet sie im Video-Feed.

Sichtbarkeit wie Beiträge: Besitzer, öffentliche Profile, angenommene Follower; nie über eine Blockierung hinweg.
Nur aktive Videos werden angezeigt.

Backend: Tabelle `social_video_reposts (user_id, video_id, created_at)`, nur Backend.

- `PUT    /v1/social/videos/:id/repost` → `{ reposted: true }`
- `DELETE /v1/social/videos/:id/repost` → `{ reposted: false }`
- `GET    /v1/social/videos/reposted?ids=…` → welche der Videos ich gepostet habe
- `GET    /v1/social/profiles/:id/reposts?cursor=` → `{ videos, next_cursor }`

## Kompatibilität (EAS Updates)

Nur neue Endpunkte und optionale Felder. Alte Builds laufen unverändert weiter.
Migrationen sind additiv, Rollback-Skript: `docs/profile-social/rollback_social_profile_showcase_reposts.sql`.

## Offen

- Grafiken (Karten-Icons, lila Hintergründe, Energie-Effekt, GROW-Points-Icon, Seeds-Tab-Icon) und die
  Schrift kommen vom Product Owner. Bis dahin gibt es Platzhalter (Ionicons, Verläufe).
