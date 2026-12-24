# Übungsbibliothek (Training V2)

Stand: Dezember 2026. Diese Doku gehört zu Migration `supabase/migrations/20270112120000_training_v2_exercise_library.sql`.

## Was gebaut ist

- **Übersicht** (`/tools/training-v2-library`):
  - Suche und Filter
  - Muskelgruppen (7)
  - Beliebte Übungen
  - Nach Equipment (6)
  - Übung nach Ziel filtern (4)
  - Zuletzt angesehen
  - Link „Meine Favoriten“, sobald es Favoriten gibt
- Die normale Tab-Leiste der App bleibt unverändert.
- **Liste** (`/tools/training-v2-library-list`):
  - gefiltert nach Muskelgruppe, Equipment, Ziel oder Favoriten
  - Suche mit Verzögerung und Filter-Sheet
  - Nachladen beim Scrollen (30 pro Seite)
- **Detail** (`/tools/training-v2-library-exercise`):
  - Video (Schleife, stumm, mit Steuerung) oder Bild/Platzhalter
  - Name und Herz, Tags (Muskelgruppe, Level, Ziele)
  - Muskulatur und Equipment
  - „So geht's“ (Schritte), „Häufige Fehler“, Sicherheitshinweis
  - ähnliche Übungen
- **Favoriten** (Herz) werden pro Nutzer im Backend gespeichert, in `training_exercise_favorites_v2`. Das ist eine Backend-only-Tabelle mit RLS an und ohne Grants für anon/authenticated.
- **Zuletzt angesehen** bleibt nur auf dem Gerät, pro Konto, mit höchstens 12 Einträgen.
- **Beliebte Übungen** sind die meisttrainierten Übungen aller Nutzer der letzten 30 Tage (aus `training_session_exercises_v2`).
  - Fehlen Daten, wird mit einer festen Liste aufgefüllt (`POPULAR_FALLBACK`).
  - Das Ergebnis wird 10 Minuten gecacht.
- **Bilder** sind Platzhalter (Icon und Kategorie), bis Bilder hochgeladen sind (siehe „Bilder und Videos“).

## Katalog

- Die 110 bestehenden System-Übungen bleiben, inklusive ihrer IDs, also bleiben Pläne und Verlauf gültig: 90 aus dem Übungskatalog und 20 aus den Grow-Plänen (Migration `20260730120000_training_v2_grow_template_library.sql`).
- 65 neue Übungen kommen dazu. Darunter sind Regeneration, Reha und Mobility, z. B. Bird Dog, Dead Bug, McGill Curl-up, Clamshell, Außenrotation, Exzentrisches Fersenabsenken, Bauchatmung und Beine an der Wand.
- Alle 175 Übungen haben:
  - Ziele
  - Level (Einsteiger / Fortgeschritten / Erfahren)
  - Schritte und häufige Fehler
  - einen Sicherheitshinweis, wo sinnvoll
- Es gibt keine neuen Equipment-Werte, also kein Widerstandsband und keine Faszienrolle. Diese Werte müssten in der geteilten Taxonomie (`@grow/shared`) ergänzt werden. Ältere App-Builds validieren die Übungsliste strikt und würden bei unbekannten Werten brechen. Übungen, die sonst ein Band bräuchten, nutzen den Kabelzug oder das Körpergewicht.
- Die neuen Übungen erscheinen auch in der normalen Übungssuche und im Plan-Editor.

### Gruppen

| Muskelgruppe | Hauptmuskeln |
|---|---|
| Brust | chest |
| Rücken | lats, upper_back, lower_back, traps |
| Beine | quadriceps, hamstrings, calves, adductors, abductors, hip_flexors |
| Schultern | front_delts, side_delts, rear_delts |
| Arme | biceps, triceps, forearms |
| Bauch | abs, obliques |
| Gesäß | glutes |

Cardio-Übungen ohne Hauptmuskel erscheinen in keiner Muskelgruppe, sind aber über Suche und Equipment findbar.

| Equipment-Gruppe | Equipment |
|---|---|
| Körpergewicht | keine Hanteln, Kabel oder Maschinen (Matte, Bank, Klimmzugstange usw. sind erlaubt) |
| Kurzhanteln | dumbbell |
| Langhantel | barbell, ez_bar, trap_bar |
| Kabelzug | cable |
| Maschinen | machine, smith_machine, Laufband, Ergometer, Rudergerät, Crosstrainer, Stepper |
| Sonstiges | kettlebell, landmine, pull_up_bar, dip_bars, plyo_box |

Eine Übung kann in mehreren Equipment-Gruppen sein, z. B. Klimmzug in Körpergewicht und Sonstiges.

„Körpergewicht“ heißt außerdem: Beim Tracking wird kein Gewicht erfasst (Lasttyp nicht `total_weight`, `per_hand` oder `per_side`). Grund: Mehrere Grow-Plan-Übungen haben kein festes Gerät, z. B. „Schulterdrücken“ (Maschine, Kurz- oder Langhantel). Sie stehen deshalb in keiner Equipment-Gruppe, sind aber über Muskelgruppe, Ziel und Suche zu finden.

### Ziele: Regel für die automatische Zuordnung

- **Muskelaufbau**: Kraftübungen mit Last oder Körpergewicht im Hypertrophie-Bereich.
- **Kraft**: schwere Mehrgelenksübungen (Grundübungen, Klimmzug, Dips, Hip Thrust usw.).
- **Dehnung & Mobilität**: alle Stretching- und Mobility-Übungen.
- **Rehabilitation**: gelenkschonende Kontroll- und Stabilitätsübungen, die in der Physiotherapie üblich sind (Rotatorenmanschette, Rumpfstabilität, Hüfte/Knie/Achillessehne, Atmung). Das ist **kein medizinischer Rat**. Die Detailseite zeigt Sicherheitshinweise.
- Vier Cardio-Übungen haben bewusst kein Ziel: Laufband, Rudergerät, Stepper, Hampelmann.

Bitte die Liste unten gegenlesen. Änderungen gehen mit einer kleinen Folge-Migration (`update public.training_exercises_v2 set goals = ... where system_key = ...`).

## API (`/v1`, alle mit Login)

| Methode | Pfad | Zweck |
|---|---|---|
| GET | `/training/library/home` | Gruppen- und Zielzähler, beliebte Übungen, Anzahl der Favoriten |
| GET | `/training/library/exercises?q=&muscle_group=&equipment_group=&goal=&favorites=true&ids=&offset=` | Karten (30 pro Seite; `ids` = Reihenfolge behalten, ohne Paging) |
| GET | `/training/library/exercises/:exerciseId` | Detail mit Schritten, Fehlern, Sicherheit, signierten Bild-/Video-URLs und ähnlichen Übungen |
| PUT / DELETE | `/training/library/favorites/:exerciseId` | Herz setzen oder entfernen (idempotent) |

- Sichtbar sind nur aktive System-Übungen. Private Übungen anderer Nutzer sind nie sichtbar.
- Favoriten gehen nur auf sichtbare Übungen. Sonst gibt es 404.
- Zod-Validierung (strict). Rate-Limits: 240/min lesen, 120/min Favoriten.
- Bild- und Video-URLs sind signierte R2-URLs (24 h lang identisch, dann noch 24 h gültig). Karten bekommen das Vorschaubild, die Detailseite zusätzlich das große Bild (`image_url`) und das Vorschaubild (`thumb_url`). Ohne R2-Konfiguration kommt `null`, und die App zeigt den Platzhalter.
- Die bestehenden Endpunkte `/v1/training/exercises` und der Shared-Contract sind unverändert, also gibt es keinen Bruch für alte Builds.

## Bilder und Videos

### Was gebraucht wird

| Was | Anzahl | Wohin |
|---|---|---|
| Bild pro Übung | 175 | R2 über das Script (siehe unten) |
| Video pro Übung (optional) | bis 175 | R2 über das Script |
| Kachelbilder Muskelgruppen | 7 | fest in die App (Code-Änderung, per EAS Update) |
| Kachelbilder Equipment | 6 | fest in die App (Code-Änderung, per EAS Update) |

Die Checkliste für den Designer liegt in **`docs/training/exercise-media-list.csv`**. Die Datei öffnet sich direkt in Excel oder Numbers. Sie enthält:
- Priorität, `system_key`, Name, Kategorie, Muskelgruppe, Hauptmuskel, Equipment
- den Dateinamen, den Bild und Video haben müssen
- den Status „schon vorhanden?“

Den aktuellen Stand erzeugt jederzeit `npm --workspace @grow/api run exercise:media -- --list > liste.csv` (braucht die Produktions-DB).

Prioritäten:
- **1 (25 Übungen):** „Beliebte Übungen“ und die Grundübungen. Diese sieht jeder zuerst.
- **2 (108):** restliche Kraftübungen, darunter die 20 Übungen der Grow-Pläne.
- **3 (42):** Cardio, Mobility, Dehnung.

Fehlende Bilder zeigen automatisch den Platzhalter, die Bibliothek kann also schrittweise gefüllt werden.

### Vorgaben für den Designer

- **Einheitlicher Stil** für alle Übungen: gleiches Model bzw. gleicher Illustrationsstil, gleicher dunkler Hintergrund (passend zu `#050505`), gleiches Licht, gleicher Abstand zur Kamera.
- **Übungsbild:**
  - quadratisch, mindestens 1080 × 1080 px, jpg/png/webp
  - die Person mittig mit etwas Rand
  - die wichtigste Position der Übung (z. B. unten beim Bankdrücken)
  - kein Text im Bild
- **Video:**
  - 10–40 s, Hochformat 4:5 oder Quadrat, ohne Ton
  - 2–3 saubere Wiederholungen
  - Anfang und Ende so, dass es als Schleife funktioniert
- **Dateinamen = `system_key`** aus der Liste, z. B. `bird_dog.jpg` und `bird_dog.mp4`.
- **Kachelbilder (13):** PNG mit transparentem Hintergrund, 264 × 264 px, plus @2x/@3x oder einfach 792 × 792 px.
  - Muskelgruppen als Anatomie-Silhouette mit hervorgehobenem Muskel.
  - Equipment als Icon-Illustration im selben Stil.
  - Dateinamen:
    - `muscle-chest`, `muscle-back`, `muscle-legs`, `muscle-shoulders`, `muscle-arms`, `muscle-abs`, `muscle-glutes`
    - `equipment-bodyweight`, `equipment-dumbbells`, `equipment-barbell`, `equipment-cable`, `equipment-machines`, `equipment-other`
  - Wenn die Kacheln da sind, ersetze ich die Icons in der App.

### Hochladen

```bash
# Ganzer Ordner (Dateien heißen wie der system_key): erst prüfen, dann hochladen
npm --workspace @grow/api run exercise:media -- --dir ./uebungen --dry-run
npm --workspace @grow/api run exercise:media -- --dir ./uebungen
# Nur, was noch fehlt (bereits vorhandene Bilder/Videos werden übersprungen)
npm --workspace @grow/api run exercise:media -- --dir ./uebungen --only-missing
# Einzelne Übung
npm --workspace @grow/api run exercise:media -- bird_dog --image ./bird_dog.jpg --video ./bird_dog.mp4
# Entfernen
npm --workspace @grow/api run exercise:media -- bird_dog --remove-video
```

- Dafür braucht es die API-Umgebung (`DATABASE_URL`, `R2_*`, z. B. `apps/api/.env`) und ffmpeg für Videos.
- Unbekannte Dateinamen, doppelte Dateien und zu kleine Bilder (unter 600 px) werden mit Grund übersprungen.
- Ein neuer Upload ersetzt den alten. Die alten Dateien werden erst gelöscht, wenn die neuen verknüpft sind.
- Ohne Bild, aber mit Video: ein Standbild aus dem Video wird zum Bild der Übung.

### Ladezeit

Damit die Bibliothek mit Bildern genauso schnell bleibt:

- **Das Script verkleinert alles.** Die App lädt nie die Originale.
  - Jedes Bild wird zu einem WebP mit 1080 px (ca. 80–150 KB) plus einem Vorschaubild mit 480 px (ca. 20–40 KB).
  - Videos werden zu H.264 720p mit 30 fps, ohne Ton, höchstens 40 s (meist 1–4 MB). Sie sind so gespeichert, dass sie abspielen, bevor sie fertig geladen sind („faststart“).
  - Im Test wurde aus einem 30-MB-Video eine 0,7-MB-Datei.
- **Karten und Listen laden nur das Vorschaubild.** Das große Bild gibt es nur auf der Detailseite.
- **Detailseite:**
  - Das Vorschaubild ist schon im Cache und erscheint sofort. Das große Bild blendet darüber ein, sobald es da ist.
  - Das Video liegt über dem Bild und wird erst sichtbar, wenn das erste Bild gerendert ist, also kein schwarzer Kasten.
  - Das Video lädt erst, wenn die Detailseite offen ist, und pausiert beim Verlassen.
- **Caching:**
  - Die Links sind 24 h lang identisch.
  - Die Dateien sind als „für immer cachebar“ markiert (jeder Upload hat einen neuen Namen).
  - Einmal geladene Bilder kommen dann vom Gerät statt aus dem Netz.
- **Listen** rendern nur die Zeilen in der Nähe des Bildschirms. Bilder werden auf Android in Anzeigegröße dekodiert (weniger Speicher).

## Deploy-Reihenfolge

1. Migration `20270112120000_training_v2_exercise_library.sql` ausführen (vor dem API-Deploy).
2. API deployen.
3. App-Update (EAS) ausrollen.

Ältere Builds zeigen weiterhin den alten Platzhalter. Sie sehen die neuen Übungen aber schon in Suche und Plan-Editor.

Rollback: `docs/training/rollback_training_v2_exercise_library.sql`. Er entfernt die Favoriten-Tabelle, die Indizes und die Spalten. Die 65 neuen Übungen werden auf `unpublished` gesetzt, nicht gelöscht, damit Pläne und Verlauf mit diesen Übungen gültig bleiben. Ein erneutes Ausführen der Migration aktiviert sie wieder.

## Tests

- API: `npx vitest run tests/exerciseLibrary.test.ts` in `apps/api`. Getestet werden:
  - Gruppen
  - Validierung
  - Routen, inklusive Login-Pflicht und 404
  - Favoriten
  - SQL-Sichtbarkeit
  - Migration
  - Upload-Regeln, Bild-/Video-Verarbeitung, Ordner-Upload und Checkliste
- App: `node --test features/tools/training-v2/library/exerciseLibrary.test.cjs` in `apps/mobile`.
- Auf dem Gerät prüfen:
  1. Bibliothek öffnen. Zähler, beliebte Übungen und Platzhalterbilder erscheinen.
  2. Muskelgruppe, Equipment und Ziel antippen. Die Liste stimmt und lädt beim Scrollen nach.
  3. Suche („bank“) und Filter-Sheet kombinieren, dann zurücksetzen.
  4. Herz in Karte, Liste und Detail setzen. Die Übung erscheint unter „Meine Favoriten“. Entfernen geht auch dort. Im Flugmodus kommt eine Meldung und das Herz springt zurück.
  5. Detail öffnen, zurückgehen. Die Übung steht unter „Zuletzt angesehen“. Nach einem Kontowechsel ist die Liste leer.
  6. Mit einem hochgeladenen Video: erst das Bild, dann das Video, ohne schwarzen Kasten. Es spielt stumm in Schleife und pausiert beim Verlassen der Seite.
  7. Mit hochgeladenen Bildern: die Liste scrollt flüssig. Beim zweiten Öffnen der Bibliothek erscheinen die Bilder sofort (Cache).
  8. Die Tab-Leiste ist unverändert, und Zurück wischen funktioniert.

## Ziel-Zuordnung zum Gegenlesen

„neu“ = in dieser Runde ergänzt, „Grow-Plan“ = aus den Grow-Plänen (Inhalte in dieser Runde ergänzt).

| Übung | Neu | Ziele | Level |
|---|---|---|---|
| 90/90-Hüftwechsel |  | Dehnung & Mobilität | Einsteiger |
| Adduktorendehnung |  | Dehnung & Mobilität | Einsteiger |
| Armkreisen | neu | Dehnung & Mobilität, Rehabilitation | Einsteiger |
| Arnold Press | neu | Muskelaufbau | Fortgeschritten |
| Ausfallschritt rückwärts | neu | Muskelaufbau | Einsteiger |
| Ausfallschritte gehend mit Kurzhanteln |  | Muskelaufbau | Fortgeschritten |
| Außenrotation am Kabelzug | neu | Rehabilitation | Einsteiger |
| Außenrotation seitlich liegend | neu | Rehabilitation | Einsteiger |
| Bankdrücken mit Kurzhanteln |  | Muskelaufbau | Einsteiger |
| Bankdrücken mit Langhantel |  | Muskelaufbau, Kraft | Fortgeschritten |
| Bauchatmung | neu | Dehnung & Mobilität, Rehabilitation | Einsteiger |
| Bauchmaschine | Grow-Plan | Muskelaufbau | Einsteiger |
| Beinbeuger liegend |  | Muskelaufbau | Einsteiger |
| Beinbeuger sitzend |  | Muskelaufbau | Einsteiger |
| Beine an der Wand | neu | Dehnung & Mobilität, Rehabilitation | Einsteiger |
| Beinheben hängend |  | Muskelaufbau | Fortgeschritten |
| Beinheben seitlich liegend | neu | Rehabilitation | Einsteiger |
| Beinpresse |  | Muskelaufbau | Einsteiger |
| Beinstrecker |  | Muskelaufbau | Einsteiger |
| Bird Dog | neu | Muskelaufbau, Rehabilitation | Einsteiger |
| Bizepscurls am Kabelzug |  | Muskelaufbau | Einsteiger |
| Bizepscurls mit Kurzhanteln |  | Muskelaufbau | Einsteiger |
| Bizepscurls mit Langhantel |  | Muskelaufbau | Einsteiger |
| Bodendrücken mit Kurzhanteln | neu | Muskelaufbau, Rehabilitation | Einsteiger |
| Brustdehnung im Türrahmen |  | Dehnung & Mobilität | Einsteiger |
| Brustgestütztes Rudern an der Maschine |  | Muskelaufbau, Rehabilitation | Einsteiger |
| Brustpresse |  | Muskelaufbau | Einsteiger |
| Bulgarian Split Squat mit Kurzhanteln |  | Muskelaufbau | Fortgeschritten |
| Burpee | neu | Kraft | Fortgeschritten |
| Butterfly | Grow-Plan | Muskelaufbau | Einsteiger |
| Butterfly an der Maschine |  | Muskelaufbau | Einsteiger |
| Cable Crossover | neu | Muskelaufbau | Einsteiger |
| Cable Crunch |  | Muskelaufbau | Einsteiger |
| Clamshell | neu | Rehabilitation | Einsteiger |
| Copenhagen Plank | neu | Muskelaufbau, Rehabilitation | Erfahren |
| Couch Stretch | neu | Dehnung & Mobilität | Fortgeschritten |
| Crosstrainer |  | Rehabilitation | Einsteiger |
| Crunch | neu | Muskelaufbau | Einsteiger |
| Dead Bug | neu | Muskelaufbau, Rehabilitation | Einsteiger |
| Dehnung der hinteren Oberschenkel |  | Dehnung & Mobilität | Einsteiger |
| Dehnung der vorderen Oberschenkel |  | Dehnung & Mobilität | Einsteiger |
| Dips | Grow-Plan | Muskelaufbau, Kraft | Fortgeschritten |
| Dips am Barren |  | Muskelaufbau, Kraft | Fortgeschritten |
| Dips an der Bank | neu | Muskelaufbau | Einsteiger |
| Einarmiges Landmine Press |  | Muskelaufbau | Fortgeschritten |
| Einarmiges Rudern mit Kurzhantel |  | Muskelaufbau | Einsteiger |
| Einarmiges Seitheben am Kabelzug |  | Muskelaufbau | Einsteiger |
| Einbeinige Glute Bridge | neu | Muskelaufbau, Rehabilitation | Fortgeschritten |
| Einbeiniges Wadenheben | neu | Muskelaufbau, Rehabilitation | Einsteiger |
| Einbeinstand | neu | Rehabilitation | Einsteiger |
| Enge Liegestütze | neu | Muskelaufbau | Fortgeschritten |
| Enges Bankdrücken mit Langhantel |  | Muskelaufbau, Kraft | Fortgeschritten |
| Exzentrisches Fersenabsenken | neu | Rehabilitation | Einsteiger |
| Face Pull am Kabelzug |  | Muskelaufbau, Rehabilitation | Einsteiger |
| Fahrradergometer |  | Rehabilitation | Einsteiger |
| Farmer Walk mit Kurzhanteln |  | Kraft | Einsteiger |
| Fliegende mit Kurzhanteln |  | Muskelaufbau | Fortgeschritten |
| Frontheben mit Kurzhanteln | neu | Muskelaufbau | Einsteiger |
| Frontkniebeuge mit Langhantel |  | Muskelaufbau, Kraft | Erfahren |
| Gesäßdehnung |  | Dehnung & Mobilität | Einsteiger |
| Glute Bridge |  | Muskelaufbau, Rehabilitation | Einsteiger |
| Goblet Squat |  | Muskelaufbau | Einsteiger |
| Good Mornings mit Langhantel |  | Muskelaufbau, Kraft | Erfahren |
| Hackenschmidt-Kniebeuge |  | Muskelaufbau | Einsteiger |
| Hammer Curls | Grow-Plan | Muskelaufbau | Einsteiger |
| Hammercurls am Kabelzug | neu | Muskelaufbau | Einsteiger |
| Hammercurls mit Kurzhanteln |  | Muskelaufbau | Einsteiger |
| Hampelmann | neu | – (Cardio) | Einsteiger |
| Handgelenk-Mobilisation | neu | Dehnung & Mobilität, Rehabilitation | Einsteiger |
| Hip Thrust | Grow-Plan | Muskelaufbau, Kraft | Fortgeschritten |
| Hip Thrust an der Multipresse |  | Muskelaufbau | Einsteiger |
| Hip Thrust mit Langhantel |  | Muskelaufbau, Kraft | Fortgeschritten |
| Hollow Hold | neu | Muskelaufbau | Fortgeschritten |
| Hüftabduktion an der Maschine |  | Muskelaufbau | Einsteiger |
| Hüftadduktion an der Maschine |  | Muskelaufbau | Einsteiger |
| Hüftbeuger-Dehnung |  | Dehnung & Mobilität, Rehabilitation | Einsteiger |
| Hüftkreisen | neu | Dehnung & Mobilität, Rehabilitation | Einsteiger |
| Inverted Row |  | Muskelaufbau | Einsteiger |
| Kabel Curls | Grow-Plan | Muskelaufbau | Einsteiger |
| Kabel Flys | Grow-Plan | Muskelaufbau | Einsteiger |
| Katze-Kuh-Mobilisation |  | Dehnung & Mobilität, Rehabilitation | Einsteiger |
| Kettlebell Swing |  | Muskelaufbau, Kraft | Fortgeschritten |
| Kickbacks am Kabelzug | neu | Muskelaufbau | Einsteiger |
| Kindhaltung | neu | Dehnung & Mobilität, Rehabilitation | Einsteiger |
| Klimmzug im Obergriff |  | Muskelaufbau, Kraft | Fortgeschritten |
| Klimmzug im Untergriff |  | Muskelaufbau, Kraft | Fortgeschritten |
| Kniebeuge an der Multipresse |  | Muskelaufbau | Einsteiger |
| Kniebeuge mit Langhantel |  | Muskelaufbau, Kraft | Fortgeschritten |
| Kniebeuge ohne Gewicht | neu | Muskelaufbau, Rehabilitation | Einsteiger |
| Kobra | neu | Dehnung & Mobilität | Einsteiger |
| Konzentrationscurls | neu | Muskelaufbau | Einsteiger |
| Kreuzheben konventionell |  | Muskelaufbau, Kraft | Erfahren |
| Kreuzheben mit Trap Bar |  | Muskelaufbau, Kraft | Fortgeschritten |
| Landmine Row |  | Muskelaufbau | Fortgeschritten |
| Latissimus-Dehnung |  | Dehnung & Mobilität | Einsteiger |
| Latzug |  | Muskelaufbau | Einsteiger |
| Latzug eng | Grow-Plan | Muskelaufbau | Einsteiger |
| Latzug mit engem Griff | neu | Muskelaufbau | Einsteiger |
| Laufen auf dem Laufband |  | – (Cardio) | Einsteiger |
| Liegende Drehdehnung | neu | Dehnung & Mobilität, Rehabilitation | Einsteiger |
| Liegestütz |  | Muskelaufbau | Einsteiger |
| Liegestütz erhöht | neu | Muskelaufbau, Rehabilitation | Einsteiger |
| Liegestütz mit erhöhten Füßen | neu | Muskelaufbau | Fortgeschritten |
| McGill Curl-up | neu | Rehabilitation | Einsteiger |
| Mittelbreites Rudern | Grow-Plan | Muskelaufbau | Fortgeschritten |
| Mountain Climber | neu | Muskelaufbau | Einsteiger |
| Nackendehnung | neu | Dehnung & Mobilität, Rehabilitation | Einsteiger |
| Nackenmobilisation | neu | Dehnung & Mobilität, Rehabilitation | Einsteiger |
| Overhead Trizeps Extension | Grow-Plan | Muskelaufbau | Einsteiger |
| Pallof Press | neu | Muskelaufbau, Rehabilitation | Einsteiger |
| Pike Push-up | neu | Muskelaufbau | Fortgeschritten |
| Preacher Curl Maschine | Grow-Plan | Muskelaufbau | Einsteiger |
| Pull-through am Kabelzug | neu | Muskelaufbau | Einsteiger |
| Reverse Butterfly |  | Muskelaufbau, Rehabilitation | Einsteiger |
| Reverse Crunch | neu | Muskelaufbau | Einsteiger |
| Rotation der Brustwirbelsäule |  | Dehnung & Mobilität, Rehabilitation | Einsteiger |
| Ruderergometer |  | – (Cardio) | Einsteiger |
| Rudermaschine mittlerer Griff | Grow-Plan | Muskelaufbau | Einsteiger |
| Rudern am Kabelzug sitzend |  | Muskelaufbau | Einsteiger |
| Rumänisches Kreuzheben mit Kurzhanteln |  | Muskelaufbau | Einsteiger |
| Rumänisches Kreuzheben mit Langhantel |  | Muskelaufbau, Kraft | Fortgeschritten |
| Russian Twist | neu | Muskelaufbau | Fortgeschritten |
| Rückenstrecken |  | Muskelaufbau | Einsteiger |
| Rückenstrecker Maschine | Grow-Plan | Muskelaufbau, Rehabilitation | Einsteiger |
| Schrägbankdrücken | Grow-Plan | Muskelaufbau, Kraft | Fortgeschritten |
| Schrägbankdrücken mit Kurzhanteln |  | Muskelaufbau | Einsteiger |
| Schrägbankdrücken mit Langhantel |  | Muskelaufbau, Kraft | Fortgeschritten |
| Schulterblatt-Liegestütz | neu | Rehabilitation | Einsteiger |
| Schulterdehnung vor dem Körper | neu | Dehnung & Mobilität | Einsteiger |
| Schulterdrücken | Grow-Plan | Muskelaufbau, Kraft | Fortgeschritten |
| Schulterdrücken mit Kurzhanteln |  | Muskelaufbau | Einsteiger |
| Schulterdrücken mit Langhantel |  | Muskelaufbau, Kraft | Fortgeschritten |
| Schulterheben mit Kurzhanteln | neu | Muskelaufbau | Einsteiger |
| Schulterheben mit Langhantel | neu | Muskelaufbau, Kraft | Einsteiger |
| Schulterpresse |  | Muskelaufbau | Einsteiger |
| Scottcurls mit SZ-Stange | neu | Muskelaufbau | Einsteiger |
| Seitheben | Grow-Plan | Muskelaufbau | Einsteiger |
| Seitheben mit Kurzhanteln |  | Muskelaufbau | Einsteiger |
| Seitstütz |  | Muskelaufbau, Rehabilitation | Einsteiger |
| Shrugs | Grow-Plan | Muskelaufbau | Einsteiger |
| Skull Crusher mit SZ-Stange |  | Muskelaufbau | Fortgeschritten |
| Spazierengehen | neu | Rehabilitation | Einsteiger |
| Sprunggelenk-Mobilisation |  | Dehnung & Mobilität, Rehabilitation | Einsteiger |
| Steiles Gehen auf dem Laufband |  | Rehabilitation | Einsteiger |
| Step-down | neu | Rehabilitation | Einsteiger |
| Step-ups mit Kurzhanteln |  | Muskelaufbau | Fortgeschritten |
| Sumo-Kniebeuge mit Kurzhantel | neu | Muskelaufbau | Einsteiger |
| Sumo-Kreuzheben |  | Muskelaufbau, Kraft | Erfahren |
| Superman | neu | Muskelaufbau, Rehabilitation | Einsteiger |
| T-Bar Rows | Grow-Plan | Muskelaufbau, Kraft | Fortgeschritten |
| Taube | neu | Dehnung & Mobilität | Fortgeschritten |
| Thread the Needle | neu | Dehnung & Mobilität, Rehabilitation | Einsteiger |
| Tiefe Kniebeugen-Mobilisation |  | Dehnung & Mobilität | Einsteiger |
| Treppensteiger |  | – (Cardio) | Fortgeschritten |
| Trizeps Pushdowns | Grow-Plan | Muskelaufbau | Einsteiger |
| Trizepsdehnung | neu | Dehnung & Mobilität | Einsteiger |
| Trizepsdrücken am Kabelzug |  | Muskelaufbau | Einsteiger |
| Trizepsstrecken über Kopf am Kabelzug |  | Muskelaufbau | Einsteiger |
| Trizepsstrecken über Kopf mit Kurzhantel |  | Muskelaufbau | Einsteiger |
| Unterarmcurls mit Kurzhanteln | neu | Muskelaufbau, Rehabilitation | Einsteiger |
| Unterarmdehnung | neu | Dehnung & Mobilität, Rehabilitation | Einsteiger |
| Unterarmstütz |  | Muskelaufbau, Rehabilitation | Einsteiger |
| Vorgebeugtes Rudern mit Langhantel |  | Muskelaufbau, Kraft | Fortgeschritten |
| Vorgebeugtes Seitheben mit Kurzhanteln |  | Muskelaufbau | Einsteiger |
| Wadendehnung |  | Dehnung & Mobilität | Einsteiger |
| Wadenheben | Grow-Plan | Muskelaufbau | Einsteiger |
| Wadenheben sitzend an der Maschine |  | Muskelaufbau | Einsteiger |
| Wadenheben stehend an der Maschine |  | Muskelaufbau | Einsteiger |
| Wall Slides für die Schulter |  | Dehnung & Mobilität, Rehabilitation | Einsteiger |
| Wandsitzen | neu | Muskelaufbau, Rehabilitation | Einsteiger |
| Woodchopper am Kabelzug |  | Muskelaufbau | Fortgeschritten |
| World's Greatest Stretch | neu | Dehnung & Mobilität | Einsteiger |
| Y-T-W-Heben bäuchlings | neu | Muskelaufbau, Rehabilitation | Einsteiger |
| Überzüge mit gestreckten Armen am Kabelzug |  | Muskelaufbau | Einsteiger |
| Überzüge mit Kurzhantel | neu | Muskelaufbau | Fortgeschritten |
