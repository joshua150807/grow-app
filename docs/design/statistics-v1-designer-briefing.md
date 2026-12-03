# Designer-Briefing: Statistiken V1 (Profil + Gesamtstatistik)

Stand: 01.12.2026

## Worum es geht

Die Statistiken im Profil werden neu aufgebaut. Der Statistikkasten bekommt eine Zeitleiste (Heute · Woche · Monat · Jahr · Gesamt), drei antippbare Tool-Icons und eine Zeile „Gesamtstatistik ›“. Dazu kommt eine neue Vollbildseite „Gesamtstatistik“ mit Tool-Kacheln.

Unterschied zum Mockup: Das dritte Icon im Profil ist **Gewohnheiten (Flamme)** statt Ernährung, weil es das Ernährungs-Tool noch nicht gibt.

## Warum ein neues Hintergrundbild?

Das Profil ist **ein einziges gemaltes Bild** (`profile_background.webp`). Die App legt Texte und Buttons an exakten Pixelpositionen darüber. Die goldenen Kreuzlinien des alten 3×2-Rasters sind fest ins Bild gemalt und würden durch das neue Layout scheinen.

Regel: **Ins Bild kommt nur, was sich nie ändert.** Alles, was sich ändert (Text, gewählter Zeitraum, Icons mit Antipp-Effekt), baut die App im Code. Nur so bleibt es antippbar, für den Screenreader lesbar und ohne neues Bild änderbar.

Alle Koordinaten unten sind in **855er-Koordinaten** angegeben, also dem Raster des heutigen Bilds (855 × 1840 px). Bei 2×-Export bitte alle Werte verdoppeln.

---

## Asset 1 – `profile_background.webp` (neue Version)

**Format**
- WebP, RGB, Breite **1710 px** (2× des heutigen Rasters, damit es auf großen iPhones schärfer ist).
- Höhe **3940 px** (= 855 × 1970 im heutigen Raster, siehe „Dritter Aktionskasten“).
- Dateigröße möglichst unter 700 KB.

**Bleibt deckungsgleich (nicht verschieben, nicht in der Größe ändern)**
- Avatar-Ring und Kamera-Kreis.
- Die beiden Kästen für GROW Points und GROW Coins.
- Der **Außenrahmen des Statistikkastens**: ca. x 35–820, y 935–1500.
- Die Kästen „Profil bearbeiten“ und „Einstellungen“.

Wenn sich etwas davon verschiebt, müssen wir alle Positionen im Code neu vermessen.

**Im Statistikkasten**
1. **Entfernen:** die zwei senkrechten und die waagerechte Goldlinie. Galaxie und Rahmen bleiben.
2. **Einfügen, Zeitleisten-Spur:** eine dünne goldene Pillen-Kontur **ohne Text**, ca. x 75–780, y 993–1053, Stil wie im Mockup. Die fünf Felder sind gleich breit (je ca. 141 px), Trennstriche zwischen den Feldern sind nicht nötig.
3. **Einfügen, Trennlinie:** eine dünne goldene Linie bei ca. y 1401, x 75–780, im Stil der bisherigen Rasterlinien. Sie trennt die Icon-Reihe von der Zeile „Gesamtstatistik ›“.
4. **Frei lassen**, weil die App hier Inhalte darüber legt:
   - Titel „Deine Tool-Statistiken“: y ~1090–1135.
   - Icon-Reihe: y ~1160–1330, Icon-Mitten bei x ≈ 191 / 429 / 666.
   - Zeile „Gesamtstatistik ›“: y ~1405–1490.

   Bitte **keine hellen Galaxie-Hotspots direkt hinter die Icons und den Text** legen, sonst sinkt der Kontrast.

**Dritter Aktionskasten: „Feedback“**
- Unter „Profil bearbeiten“ und „Einstellungen“ kommt ein **dritter Kasten in exakt gleicher Größe und gleichem Stil**.
- Abstand wie zwischen den beiden bestehenden Kästen (Raster ca. 131 px): Oberkante ca. y 1786, Höhe ca. 115.
- Unten ca. 40 px schwarzen Rand lassen. Die Leinwand wird damit ca. 855 × 1970 (exportiert 1710 × 3940).
- Kein Text und kein Icon im Kasten, das kommt aus der App.

**Nicht ins Bild**
- Texte und Zeitraum-Beschriftungen.
- Die aktive Zeitraum-Pille (Asset 3).
- Tool-Icons (Asset 2).
- Pfeile und Chevrons.

---

## Asset 2 – drei Tool-Icons für den Profilkasten

Einzeln und freigestellt:
- `stats_icon_training.webp`: Hantel.
- `stats_icon_todo.webp`: Häkchen im Quadrat.
- `stats_icon_habits.webp`: Flamme, wie die Gewohnheiten-Kachel im Gesamtstatistik-Mockup.

**Format**
- 512 × 512 px, **transparenter Hintergrund** (WebP mit Alpha).
- Motiv zentriert mit ca. 10 % Rand. Der Glow darf nicht abgeschnitten werden.
- Gleicher Look wie die bestehenden goldenen 3D-Tool-Icons.
- Alle drei sollen **optisch gleich groß und gleich schwer** wirken. Bitte nebeneinander prüfen.

**Warum einzeln?** Die App gibt beim Antippen ein Feedback (leichtes Abdunkeln bzw. Skalieren), der Screenreader liest den Tool-Namen vor, und wir können später ein Icon tauschen (z. B. Besteck für Ernährung), ohne das Hintergrundbild neu zu machen.

Optional jetzt schon: `stats_icon_nutrition.webp` (Besteck) für später.

---

## Asset 3 – aktive Zeitraum-Pille

- `stats_period_pill_active.webp`: die goldene, leicht glühende Pille hinter „Heute“ aus dem Mockup, **ohne Text**.
- **Format:** 282 × 120 px (= 2× von 141 × 60, also ein Fünftel der Spur aus Asset 1), transparent außerhalb der Pille.
- Die App schiebt die Pille unter den gewählten Zeitraum. Alle fünf Felder sind gleich breit, deshalb reicht ein Asset.

---

## Asset 4 – neue Kacheln für die Gesamtstatistik

Die Gesamtstatistik nutzt die **bestehenden Tool-Kacheln** (Trainingsplan, To-do, Gewohnheiten, Journal, Ziele, Tagesplaner, Notizen, Leitfragen). Es fehlen zwei:

- `laufen.webp`: goldener Laufschuh.
- `schritte.webp`: goldene Fußspuren oder Schrittzähler. Das Motiv muss sich klar vom Laufschuh unterscheiden.

**Format: exakt wie die bestehenden Kacheln**
- 1254 × 1254 px, RGB.
- Rahmen, Galaxie-Hintergrund und Icon sind im Bild enthalten.
- Das Icon steht in derselben Höhe und Größe wie z. B. bei `trainingsplan.webp`.
- Die **untere Hälfte bleibt frei**. Die App legt dort den Tool-Namen und darunter eine Kennzahl über das Bild (Mockup: Name bei ca. 55 %, Kennzahl bei ca. 67 % der Kachelhöhe).

Bitte bei den bestehenden Kacheln kurz prüfen, ob unter dem Namen genug ruhige Fläche für eine zweite Textzeile ist. Falls nicht, bitte sagen, welche Kacheln eine angepasste Version brauchen.

---

## Lieferung

Bitte alle Dateien mit genau diesen Namen liefern:

| Datei | Größe | Hintergrund |
|---|---|---|
| `profile_background.webp` | 1710 × 3940 | RGB |
| `stats_icon_training.webp` | 512 × 512 | transparent |
| `stats_icon_todo.webp` | 512 × 512 | transparent |
| `stats_icon_habits.webp` | 512 × 512 | transparent |
| `stats_period_pill_active.webp` | 282 × 120 | transparent |
| `laufen.webp` | 1254 × 1254 | RGB |
| `schritte.webp` | 1254 × 1254 | RGB |
| `stats_icon_nutrition.webp` (optional) | 512 × 512 | transparent |

Am hilfreichsten ist zusätzlich ein Screenshot bzw. eine Vorschau des Profils mit allen Ebenen übereinander.
