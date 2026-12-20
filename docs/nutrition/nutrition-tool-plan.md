# Plan: Ernährungs-Tool

Status: Plan, noch nicht umgesetzt. Grundlage sind die 11 Design-Screens vom 20.12.2026
(Übersicht, Barcode, KI-Foto, Lebensmittel, Rezepte, Planer, Protein-Coach, Tagebuch, Ziele,
Auswertungen, Kalorienanpassung).

Der Release-Plan (`docs/grow_appstore_release_plan.md`, Abschnitt 14) sagt: „Nicht zu groß bauen,
lieber simple V1“. Die Designs zeigen dagegen ein vollständiges Ernährungs-Produkt. Darum wird das
Tool in Tickets geschnitten. Jedes Ticket ist für sich lauffähig und releasebar.

## Grundsätze

- **Daten nur über `/v1`.** Neue Tabellen sind Backend-only (Postgres über `getPgPool()`), die
  App spricht sie nicht direkt über Supabase an. Checkliste „Backend-only-Tabellen“ abarbeiten.
- **Keine medizinischen Versprechen.** Texte wie „Optimal für dein Ziel“ werden zu „Vorschlag“.
  Kalorienanpassung ist nie stillschweigend automatisch: Die App schlägt vor, der Nutzer übernimmt.
- **Ernährungsdaten sind Gesundheitsdaten.** Nicht für Werbung/Tracking, nicht an Dritte außer den
  im Datenschutz genannten Diensten (Lebensmittel-Datenbank, KI-Anbieter beim Foto).
  Datenschutzerklärung und App-Store-Angaben (`docs/store-health-declarations.md`) anpassen.
- **Keine Bild-Assets für Mahlzeiten in V1.** Die Designs zeigen Food-Fotos auf jeder Karte. Wir
  haben dafür keine Bildquelle. V1 nutzt Icons (Frühstück/Mittag/Abend/Snack) und, wo vorhanden,
  das Produktbild der Lebensmittel-Datenbank. Rezeptbilder kommen mit den Rezepten (Ticket N5).
- **Look:** Gold/Lila-Glow auf Schwarz wie in den Designs, bestehende Tool-Bausteine
  (Header, Segment-Tabs, Ring) wiederverwenden.

## Lebensmittel-Datenbank

Vorschlag: **Open Food Facts** (frei, ODbL-Lizenz, Barcode-Lookup + Suche, gute Abdeckung DE).
- Zugriff nur über das Backend (`GET /v1/nutrition/foods/barcode/:code`, `GET /v1/nutrition/foods/search?q=`),
  mit eigenem User-Agent, Timeout und Rate-Limit.
- Treffer werden in `nutrition_foods` zwischengespeichert (Nährwerte pro 100 g, Name, Marke,
  Bild-URL, Quelle, Barcode). Zweiter Scan desselben Produkts geht nicht mehr nach außen.
- Dazu eine kleine kuratierte Grundliste (~150 Basis-Lebensmittel wie Hähnchenbrust, Reis gekocht,
  Haferflocken, Skyr), damit die Suche auch ohne Markenprodukt sofort gute Treffer liefert.
- Eigene Lebensmittel: Nutzer kann ein Produkt manuell anlegen, wenn nichts gefunden wird.
- Pflicht: Quellenhinweis „Daten von Open Food Facts“ in der App.

## Datenmodell (Backend-only)

| Tabelle | Zweck |
|---|---|
| `nutrition_goals` | pro Nutzer: kcal, Protein, KH, Fett, Ballaststoffe, Wasser (ml), Modus `manual`/`suggestion` |
| `nutrition_foods` | Cache + Grundliste + eigene Lebensmittel (`owner_id` null = öffentlich) |
| `nutrition_entries` | Tagebuch: `user_id`, `day` (date, lokal), `meal` (`breakfast`/`lunch`/`dinner`/`snack`), `food_id` oder Freitext, `amount_g`, Nährwerte als Snapshot |
| `nutrition_water` | Wasser pro Tag (ml) |
| `nutrition_weights` | Gewicht pro Tag (kg) – für Trend „-0,5 kg (7 Tage)“ und Kalorienanpassung |
| `nutrition_favorites` | Favoriten-Lebensmittel |
| `nutrition_saved_days` | „Deine gespeicherten Tage“ (Name + Einträge als JSON-Snapshot) |

Nährwerte werden beim Eintragen als Snapshot gespeichert, damit sich alte Tage nicht ändern, wenn
der Cache aktualisiert wird. Summen (Tag, 7/30 Tage) rechnet das Backend.

## Tickets

### N1 – Fundament + Übersicht + Tagebuch (Kern-V1)
- Migration, Repository/Service/Routes `/v1/nutrition/*`, Zod-Schemas, Tests.
- Ziele setzen (kcal + Makros + Wasser), Screen „Ziele“ als einfaches Formular
  (der große „Ziele“-Screen aus dem Design ist das bestehende Ziele-Tool, siehe Offene Fragen).
- Übersicht: Datum-Navigation, Kalorienring (gegessen / übrig / Ziel), 4 Makro-Kacheln,
  Wasser (+250 ml), Gewicht eintragen + 7-Tage-Trend, 4 Mahlzeit-Karten, „Mahlzeit hinzufügen“.
- Eintragen: manuell (Name + kcal + Makros) und aus der Grundliste.
- Tagebuch: 7/30 Tage/3 Monate/Alle, Ø-Werte, Tagesleiste, Tag aufklappen, „Tag kopieren“,
  gespeicherte Tage („Tag verwenden“).
- Tool-Kachel im Tools-Tab + Eintrag in „Alle Tools“.

### N2 – Lebensmittel-Suche + Barcode
- Open-Food-Facts-Proxy + Cache im Backend.
- Screen „Lebensmittel“: Suche, Tabs Zuletzt/Favoriten/Häufig, Stern, „+“ mit Mengenwahl.
- Screen „Barcode scannen“ mit `expo-camera` (ist schon installiert), Blitz, Ergebnis-Karte,
  „Hinzufügen“. Nicht gefunden → eigenes Lebensmittel anlegen.

### N3 – Auswertungen + Protein-Coach
- Woche/Monat/Quartal/Jahr: Ø kcal, Ø Protein, Gewichtsänderung; gestapeltes Balkendiagramm
  Kalorien & Makros mit Ziellinie; Gewichtsverlauf.
- „Körperzusammensetzung“ nur, wenn der Nutzer Körperfett selbst einträgt – sonst ausgeblendet.
- „Leistung +3 %“ und „Trends & Erkenntnisse“ aus echten Daten (Vorwoche vs. diese Woche), keine
  erfundenen Werte.
- Protein-Coach: Ring, Protein pro Mahlzeit, Vorschläge für das offene Restprotein (aus
  Grundliste/Rezepten, regelbasiert, keine KI nötig).

### N4 – Kalorienanpassung + Verknüpfung Training
- Vorschlag aus Gewichtstrend (≥ 14 Tage Daten) und Zielrichtung (Aufbau/Halten/Abnehmen):
  „Aktuell 2.500 → Vorschlag 2.650 kcal“, mit Gründen. Modi: Empfehlung / Manuell.
  „Automatisch“ erst nach Feedback, und auch dann nur mit Benachrichtigung.
- Karte „Verknüpft mit deinem Training“: liest heutige Trainingseinheit aus Training V2 und zeigt
  einen groben Mehrbedarf. Klar als Schätzung gekennzeichnet.

### N5 – Rezepte + Planer
- Kuratierte Grow-Rezepte (Tabelle `nutrition_recipes`, gepflegt über Admin oder Migration) mit
  Bild (R2), Zeit, kcal, Protein, Zutaten. Filter Proteinreich/Schnell/Vegetarisch, Merken.
- Planer: Wochenplan pro Tag und Mahlzeit, „Tag bearbeiten“, Plan → ins Tagebuch übernehmen,
  Einkaufsliste aus Zutaten. Meal Prep/Vorlagen später.

### N6 – KI-Fotoerkennung
- Foto → Backend → Vision-Modell (Anthropic, wie beim Grow-Points-Check) → Gericht + geschätzte
  Nährwerte als JSON. Nutzer prüft und bearbeitet **immer** vor dem Übernehmen.
- Bild wird nicht gespeichert, nur verarbeitet. Tageslimit pro Nutzer, Kosten-Limit global,
  Feature-Flag. Datenschutz um KI-Bildanalyse ergänzen.

## Entscheidungen (beantwortet)

1. **Umfang:** alles (N1–N6) in einem Durchgang.
2. **Lebensmittel-Datenbank:** Open Food Facts (über Backend-Proxy mit Cache, Daten unter ODbL – Hinweis in der App).
3. **Ziele-Screen:** nur das Ernährungsziel (kcal, Makros, Ballaststoffe, Wasser, Zielrichtung).
   Das allgemeine Ziele-Tool bleibt unverändert.
4. **Navigation:** eigene Bereichs-Tabs im Tool (Übersicht / Tagebuch / Rezepte / Planer / Analyse),
   die App-Tabs bleiben wie sie sind.

## Umsetzungsstand

- Backend: `apps/api/src/modules/nutrition/*`, Routen unter `/v1/nutrition` (`apps/api/src/routes/v1/nutrition.ts`),
  Migration `supabase/migrations/20270106120000_add_nutrition_tool.sql` (Backend-only-Tabellen, 84 Grund-
  lebensmittel, 12 Rezepte). Tests: `apps/api/tests/nutrition.test.ts`, `apps/api/tests/nutritionMigration.test.ts`.
- App: `apps/mobile/features/tools/nutrition/*`, Routen `apps/mobile/app/(tabs)/tools/nutrition/*`,
  Tool-Eintrag „Ernährung“ in `data/tools.js`. Tests: `features/tools/nutrition/nutritionTool.test.cjs`.
- Kamera (Barcode) wird lazy geladen; ohne Kamera-Modul gibt es eine Barcode-Eingabe per Hand.
- KI-Foto: Bild wird verkleinert (max. 1024 px, JPEG) ans Backend geschickt, dort an die Claude-API
  weitergereicht und **nicht gespeichert**. Ergebnis ist ein Vorschlag, den der Nutzer prüft und bestätigt.
  Tageslimit pro Nutzer (Standard 15), standardmäßig **aus** (`NUTRITION_PHOTO_AI_ENABLED=false`).

## Release-Schritte

1. Migration im Supabase-SQL-Editor ausführen. Danach die Checkliste „Backend-only-Tabellen und die
   Supabase-API“ in `docs/architecture-security-review-notes.md` abarbeiten (Schema-Cache neu laden).
2. Backend-Umgebungsvariablen setzen:
   - `NUTRITION_OFF_USER_AGENT` – Open Food Facts verlangt einen eindeutigen User-Agent mit Kontakt,
     z. B. `GrowApp/1.0 (support@<eure-domain>)`.
   - Für KI-Foto: `NUTRITION_PHOTO_AI_ENABLED=true` und `ANTHROPIC_API_KEY` (nur im Backend!).
     Optional `NUTRITION_PHOTO_AI_MODEL` (Standard `claude-opus-5-5`; günstiger z. B. `claude-haiku-5-5`)
     und `NUTRITION_PHOTO_DAILY_LIMIT`.
3. **Backend vor dem OTA-Update deployen**, sonst bekommen neue App-Versionen 404 auf `/v1/nutrition`.
4. Die neue Kamera-Berechtigungs-Beschreibung in `app.json` greift erst mit dem nächsten nativen Build;
   der Barcode-Scanner funktioniert aber schon mit vorhandenen Builds, die `expo-camera` enthalten.
5. Datenschutzerklärung und App-Store-Angaben ergänzen: Ernährungs-, Gewichts- und Körperfettdaten
   (Gesundheits-/Fitnessdaten), Abfrage bei Open Food Facts (nur Barcode/Suchbegriff, keine Nutzerdaten),
   KI-Fotoanalyse über Anthropic (Bild wird nicht gespeichert).
6. Rezeptbilder fehlen noch (`image_url` ist leer, die App zeigt ein Icon) – Bilder können später per
   SQL-Update ergänzt werden.

## Testanleitung (manuell)

- Ziele setzen → Übersicht zeigt Ring/Makros mit diesen Werten.
- Barcode eines Supermarktprodukts scannen → Ergebnis, Menge wählen, eintragen. Unbekannten Barcode
  scannen → „Produkt anlegen“ → beim zweiten Scan wird es erkannt (nur für dich, nicht für andere).
- Wasser +250 ml (Tippen) / −250 ml (lange drücken); Gewicht + optional Körperfett eintragen.
- Tagebuch: Tag aufklappen, „Tag kopieren“, „Speichern“, gespeicherten Tag „verwenden“.
- Rezept einplanen → Planer → „Tag ins Tagebuch übernehmen“; Einkaufsliste prüfen.
- Auswertungen in allen vier Zeiträumen; Kalorienanpassung erst nach ≥ 3 Gewichtseinträgen über ≥ 10 Tage.
- Zweiter Account darf keine Einträge/eigene Lebensmittel des ersten sehen (Backend prüft Ownership).
