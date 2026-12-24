# Admin-Analytics V2 (CEO-Dashboard)

Stand 19.12.2026.

## Was ist neu

- **Tracking für alle Tools und Bereiche.** Neu gezählt werden der KI Mentor, die Gewohnheits-Sammlungen (zählen zu „Gewohnheiten“) sowie die Bereiche Feed, Community (inkl. Chats) und Social (Profile, Beiträge, Storys). Gezählt werden Öffnungen und Zeit, mit einer Zwischenspeicherung jede Minute. Das Tracking läuft jetzt im Root-Layout statt nur im Tools-Tab.
- **Events gehen über die API:** `POST /v1/analytics/tool-events` mit `{ event_type: 'open' | 'duration', tool_id, duration_seconds }`. Das Backend nimmt die Nutzer-ID aus dem Token und lässt nur bekannte Tool-IDs zu (`apps/api/src/modules/adminAnalytics/toolCatalog.ts`). Antwortet eine alte API mit 404, schreibt die App wie bisher direkt in `tool_usage_events`. Alte App-Versionen schreiben weiter direkt, ihre RLS-Policies bleiben bestehen.
- **Dashboard:**
  - aktive Nutzer heute, 7 Tage und 30 Tage, neue Nutzer, Verlauf pro Tag
  - offene Meldungen und KI-Prüfung
  - Beiträge, Storys und Kommentare im Zeitraum
  - Zeiträume: 7, 30 und 90 Tage oder gesamt
- **Tool-Ranking:** meistgenutzt, am wenigsten genutzt oder meiste Zeit, jeweils mit den Kennzahlen des Tools.
- **Tool-Detail:** Summen, Verlauf und eine Liste aller User mit Öffnungen, Zeit und den Kennzahlen (z. B. beantwortete Leitfragen, abgehakte Gewohnheiten, Kilometer).
- **Musik-Verwaltung:** Tracks anhören und aktivieren oder deaktivieren.

## Kennzahlen pro Tool

| Tool | Kennzahlen |
|---|---|
| To-Do | erstellt, erledigt |
| Ziele | erstellt, erreicht |
| Gewohnheiten | abgehakt; aktive Gewohnheiten und Sammlungen (aktueller Stand) |
| Laufen | Läufe, Kilometer, Laufzeit (`run_activities`) |
| Trainingsplan | abgeschlossene Trainings (V2), Sätze, aktive Pläne (aktueller Stand) |
| Deep Work | Sessions, Fokuszeit. Abgebrochene Sessions werden nicht gespeichert und lassen sich deshalb nicht zählen. |
| Tagesplaner | angelegte Termine |
| Leitfragen | beantwortete Leitfragen, Briefe an mich |
| Journal / Notizen / Affirmationen | Einträge |
| Empfehlungen | Bewertungen |
| KI Mentor | nur Öffnungen und Zeit (der Mentor speichert noch nichts) |
| Feed | angesehene Videos, Bewertungen, gespeicherte Videos |
| Community | Nachrichten, Sprachnachrichten |
| Social | Beiträge, Storys, Kommentare |

Fehlt in einer Umgebung eine Tabelle oder Spalte, zeigt die Kennzahl „–“ statt eines Fehlers.

## Deploy

1. Migration `supabase/migrations/20270111120000_admin_tool_analytics.sql` ausführen. Sie legt nur Indizes an, entfernt eine eventuelle Check-Constraint auf `tool_id` und legt die Tabelle nur an, falls sie fehlt. Bestehende Daten und Policies bleiben. Rollback: `docs/admin/rollback_admin_tool_analytics.sql`.
2. API deployen, danach das OTA-Update ausliefern. Die Reihenfolge ist nicht kritisch, weil die App bei 404 auf den alten Weg zurückfällt.

## Testanweisung

- Als normaler User `GET /v1/admin/analytics/tools` aufrufen → 403.
- Ohne Token → 401.
- Event mit fremder `user_id` im Body → 400 (das Feld ist nicht erlaubt).
- In der App Mentor, Feed, Community und eine Gewohnheits-Sammlung öffnen und je etwa eine Minute bleiben. Danach im Tool-Ranking (Zeitraum 7 Tage) prüfen: Öffnungen und Zeit sind gestiegen.
- Tool-Detail „Gewohnheiten“: der eigene User erscheint mit „Abgehakt“.
