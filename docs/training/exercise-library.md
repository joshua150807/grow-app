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
- **Bilder** sind Platzhalter (Icon und Kategorie), bis Bilder hochgeladen sind.

## Katalog

- Die 90 bestehenden System-Übungen bleiben, inklusive ihrer IDs, also bleiben Pläne und Verlauf gültig.
- 65 neue Übungen kommen dazu. Darunter sind Regeneration, Reha und Mobility, z. B. Bird Dog, Dead Bug, McGill Curl-up, Clamshell, Außenrotation, Exzentrisches Fersenabsenken, Bauchatmung und Beine an der Wand.
- Alle 155 Übungen haben:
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
- Bild- und Video-URLs sind signierte R2-URLs (1 h, stabil für 30 min). Ohne R2-Konfiguration kommt `null`, und die App zeigt den Platzhalter.
- Die bestehenden Endpunkte `/v1/training/exercises` und der Shared-Contract sind unverändert, also gibt es keinen Bruch für alte Builds.

## Bilder und Videos hochladen

Das Script lädt die Dateien nach R2 (`exercises/<system_key>/...`) und verknüpft sie:

```bash
# Erst prüfen (lädt nichts hoch)
npm --workspace @grow/api run exercise:media -- barbell_bench_press --image ./bench.jpg --video ./bench.mp4 --dry-run
# Hochladen und verknüpfen (alte Datei wird danach gelöscht)
npm --workspace @grow/api run exercise:media -- barbell_bench_press --image ./bench.jpg --video ./bench.mp4
# Entfernen
npm --workspace @grow/api run exercise:media -- barbell_bench_press --remove-video
```

- Dafür braucht es die API-Umgebung (`DATABASE_URL`, `R2_*`), z. B. über `apps/api/.env`.
- Den `system_key` liefert diese SQL-Abfrage:
  `select system_key, name from public.training_exercises_v2 where scope = 'system' order by name;`
- **Bilder**: jpg/png/webp, höchstens 5 MB, am besten quadratisch, etwa 1080 px.
- **Videos**: mp4 (H.264) oder mov, höchstens 60 MB, Hochformat 4:5 oder 9:16, 10–40 s, ohne Ton.
  - Die App spielt Videos stumm in Schleife.
  - Gute Kompression vorher, z. B. `ffmpeg -i in.mov -vf scale=1080:-2 -c:v libx264 -crf 26 -preset slow -an -movflags +faststart out.mp4`.
- Jeder Upload bekommt einen neuen Dateinamen, damit gecachte Links nie das falsche Bild zeigen.
- Ob Videos selbst gedreht oder mit KI erstellt werden: das Script ist für beides gleich. KI-Videos bitte auf korrekte Technik prüfen, bevor sie hochgeladen werden.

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
  - Upload-Regeln
- App: `node --test features/tools/training-v2/library/exerciseLibrary.test.cjs` in `apps/mobile`.
- Auf dem Gerät prüfen:
  1. Bibliothek öffnen. Zähler, beliebte Übungen und Platzhalterbilder erscheinen.
  2. Muskelgruppe, Equipment und Ziel antippen. Die Liste stimmt und lädt beim Scrollen nach.
  3. Suche („bank“) und Filter-Sheet kombinieren, dann zurücksetzen.
  4. Herz in Karte, Liste und Detail setzen. Die Übung erscheint unter „Meine Favoriten“. Entfernen geht auch dort. Im Flugmodus kommt eine Meldung und das Herz springt zurück.
  5. Detail öffnen, zurückgehen. Die Übung steht unter „Zuletzt angesehen“. Nach einem Kontowechsel ist die Liste leer.
  6. Mit einem hochgeladenen Video: es spielt stumm in Schleife und pausiert beim Verlassen der Seite.
  7. Die Tab-Leiste ist unverändert, und Zurück wischen funktioniert.

## Ziel-Zuordnung zum Gegenlesen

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
| Hammercurls am Kabelzug | neu | Muskelaufbau | Einsteiger |
| Hammercurls mit Kurzhanteln |  | Muskelaufbau | Einsteiger |
| Hampelmann | neu | – (Cardio) | Einsteiger |
| Handgelenk-Mobilisation | neu | Dehnung & Mobilität, Rehabilitation | Einsteiger |
| Hip Thrust an der Multipresse |  | Muskelaufbau | Einsteiger |
| Hip Thrust mit Langhantel |  | Muskelaufbau, Kraft | Fortgeschritten |
| Hollow Hold | neu | Muskelaufbau | Fortgeschritten |
| Hüftabduktion an der Maschine |  | Muskelaufbau | Einsteiger |
| Hüftadduktion an der Maschine |  | Muskelaufbau | Einsteiger |
| Hüftbeuger-Dehnung |  | Dehnung & Mobilität, Rehabilitation | Einsteiger |
| Hüftkreisen | neu | Dehnung & Mobilität, Rehabilitation | Einsteiger |
| Inverted Row |  | Muskelaufbau | Einsteiger |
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
| Latzug mit engem Griff | neu | Muskelaufbau | Einsteiger |
| Laufen auf dem Laufband |  | – (Cardio) | Einsteiger |
| Liegende Drehdehnung | neu | Dehnung & Mobilität, Rehabilitation | Einsteiger |
| Liegestütz |  | Muskelaufbau | Einsteiger |
| Liegestütz erhöht | neu | Muskelaufbau, Rehabilitation | Einsteiger |
| Liegestütz mit erhöhten Füßen | neu | Muskelaufbau | Fortgeschritten |
| McGill Curl-up | neu | Rehabilitation | Einsteiger |
| Mountain Climber | neu | Muskelaufbau | Einsteiger |
| Nackendehnung | neu | Dehnung & Mobilität, Rehabilitation | Einsteiger |
| Nackenmobilisation | neu | Dehnung & Mobilität, Rehabilitation | Einsteiger |
| Pallof Press | neu | Muskelaufbau, Rehabilitation | Einsteiger |
| Pike Push-up | neu | Muskelaufbau | Fortgeschritten |
| Pull-through am Kabelzug | neu | Muskelaufbau | Einsteiger |
| Reverse Butterfly |  | Muskelaufbau, Rehabilitation | Einsteiger |
| Reverse Crunch | neu | Muskelaufbau | Einsteiger |
| Rotation der Brustwirbelsäule |  | Dehnung & Mobilität, Rehabilitation | Einsteiger |
| Ruderergometer |  | – (Cardio) | Einsteiger |
| Rudern am Kabelzug sitzend |  | Muskelaufbau | Einsteiger |
| Rumänisches Kreuzheben mit Kurzhanteln |  | Muskelaufbau | Einsteiger |
| Rumänisches Kreuzheben mit Langhantel |  | Muskelaufbau, Kraft | Fortgeschritten |
| Russian Twist | neu | Muskelaufbau | Fortgeschritten |
| Rückenstrecken |  | Muskelaufbau | Einsteiger |
| Schrägbankdrücken mit Kurzhanteln |  | Muskelaufbau | Einsteiger |
| Schrägbankdrücken mit Langhantel |  | Muskelaufbau, Kraft | Fortgeschritten |
| Schulterblatt-Liegestütz | neu | Rehabilitation | Einsteiger |
| Schulterdehnung vor dem Körper | neu | Dehnung & Mobilität | Einsteiger |
| Schulterdrücken mit Kurzhanteln |  | Muskelaufbau | Einsteiger |
| Schulterdrücken mit Langhantel |  | Muskelaufbau, Kraft | Fortgeschritten |
| Schulterheben mit Kurzhanteln | neu | Muskelaufbau | Einsteiger |
| Schulterheben mit Langhantel | neu | Muskelaufbau, Kraft | Einsteiger |
| Schulterpresse |  | Muskelaufbau | Einsteiger |
| Scottcurls mit SZ-Stange | neu | Muskelaufbau | Einsteiger |
| Seitheben mit Kurzhanteln |  | Muskelaufbau | Einsteiger |
| Seitstütz |  | Muskelaufbau, Rehabilitation | Einsteiger |
| Skull Crusher mit SZ-Stange |  | Muskelaufbau | Fortgeschritten |
| Spazierengehen | neu | Rehabilitation | Einsteiger |
| Sprunggelenk-Mobilisation |  | Dehnung & Mobilität, Rehabilitation | Einsteiger |
| Steiles Gehen auf dem Laufband |  | Rehabilitation | Einsteiger |
| Step-down | neu | Rehabilitation | Einsteiger |
| Step-ups mit Kurzhanteln |  | Muskelaufbau | Fortgeschritten |
| Sumo-Kniebeuge mit Kurzhantel | neu | Muskelaufbau | Einsteiger |
| Sumo-Kreuzheben |  | Muskelaufbau, Kraft | Erfahren |
| Superman | neu | Muskelaufbau, Rehabilitation | Einsteiger |
| Taube | neu | Dehnung & Mobilität | Fortgeschritten |
| Thread the Needle | neu | Dehnung & Mobilität, Rehabilitation | Einsteiger |
| Tiefe Kniebeugen-Mobilisation |  | Dehnung & Mobilität | Einsteiger |
| Treppensteiger |  | – (Cardio) | Fortgeschritten |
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
| Wadenheben sitzend an der Maschine |  | Muskelaufbau | Einsteiger |
| Wadenheben stehend an der Maschine |  | Muskelaufbau | Einsteiger |
| Wall Slides für die Schulter |  | Dehnung & Mobilität, Rehabilitation | Einsteiger |
| Wandsitzen | neu | Muskelaufbau, Rehabilitation | Einsteiger |
| Woodchopper am Kabelzug |  | Muskelaufbau | Fortgeschritten |
| World's Greatest Stretch | neu | Dehnung & Mobilität | Einsteiger |
| Y-T-W-Heben bäuchlings | neu | Muskelaufbau, Rehabilitation | Einsteiger |
| Überzüge mit gestreckten Armen am Kabelzug |  | Muskelaufbau | Einsteiger |
| Überzüge mit Kurzhantel | neu | Muskelaufbau | Fortgeschritten |
