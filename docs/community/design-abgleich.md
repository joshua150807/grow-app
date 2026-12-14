# Design-Abgleich Community (Entwürfe ↔ Code)

Stand: 14.12.2026.

Die Entwürfe liegen in [`design/`](./design/), Nummern 01–11. Grundlage für diesen Abgleich ist der Code auf `claude/social-profile-dev` (8b55dc7). Screenshots aus Build 61 kommen noch dazu. Mit ihnen prüfen wir Farben, Abstände und Schriftgrößen.

Legende:
- 🟢 passt
- 🟡 kleine Abweichung, nur App, per OTA nachlieferbar
- 🟠 Umbau eines Bildschirms
- 🔴 Funktion im Entwurf, die es noch nicht gibt

## 01 · Chats
- 🟢 **Kopf:** Logo, „GROW COMMUNITY“, Menschen, Glocke und Stift.
- 🟢 **Darunter:** Suchfeld, Momente mit Notiz-Blase, „Nachrichten · Anfragen 2 ›“.
- 🟢 **Chat-Karten:** Glow-Karte, goldene Zahl, Pin und Stumm.
- 🟢 „Archivierte Chats“.
- 🟢 **Tab-Icon:** 03 Sprechgruppe.
- 🟡 **Reihenfolge der Tabs:** Im Entwurf steht „Chats · Challenges · Feed“, im Code „Chats · Feed · Challenges“.
- 🟠 **Challenge-Karte über den Chats:** Im Entwurf steht die laufende Challenge mit „Tag 4/10 · 6 von 10 im Ziel“, „8.420 / 10.000“ und Balken über der Chatliste. Im Code gibt es sie nur im Challenge-Tab und als Leiste im Gruppenchat.

## 02 · Challenges (Entdecken)
- 🟠 **Aufbau:** Der Entwurf hat:
  - ein Suchfeld „Challenges suchen“
  - einen Schalter „Meine · Entdecken“
  - Kategorien als Chips: Alle, Bewegung, Fokus, Ernährung
  - eine Zeile „Meine Challenges · 2 aktiv ›“
  - „Gemeinsam wachsen“ mit „Erstellen +“
  - eine große Hauptkarte, darunter ein Raster mit 2 Spalten und großen Gold-Icons

  Der Code zeigt eine Liste mit Einladungen, Laufend und Grow-Challenges in breiten Karten.
- 🔴 **Challenge-Arten:** Im Entwurf stehen „Bewusst scrollen“, „Wasserziel“, „25 km pro Woche“ und „Training im Plan“. Gebaut sind Schritte, Deep Work und Training. Wasser, Kilometer und Bildschirmzeit gibt es nicht.
- 🔴 Die Kategorie **Ernährung** hat keine Datenquelle.

## 03 · Direktchat
- 🟢 **Kopf:** „Gerade aktiv“ mit grünem Punkt.
- 🟢 **Nachrichten:** Trenner „Heute“, Seed-Karte, Antwort mit Zitat, Herz-Reaktion, Sprachnachricht mit Wellenform, ✓✓ und „Gelesen“, „…“ beim Tippen.
- 🟡 **Challenge-Leiste:** Im Entwurf trägt sie den Titel „Gemeinsame Challenge“ mit „10.000 Schritte · Tag 4/10“. Ob das so aussieht, prüfen wir am Screenshot.
- 🟡 **Eingabezeile:** Im Entwurf gibt es ein Smiley im Feld und eigene Knöpfe für Kamera und Mikrofon. Im Code: „+“, Feld, Mikrofon oder Senden. Die Kamera liegt im „+“-Menü.
- 🔴 **Telefon und Video im Kopf:** Anrufe gibt es nicht. Vorschlag: weglassen, nicht vor dem Release.

## 04 · Gruppenchat einer Challenge
- 🟠 **Kopf:** Challenge-Icon, „Tag 4 / 10 · 10 Mitglieder“ und die Tabs **Chat · Fortschritt · Info** direkt im Chat. Im Code sind Challenge-Seite, Gruppenchat und Gruppeninfo drei getrennte Bildschirme, verbunden über Leiste und Knopf.
- 🟠 **Karte im Chat:** „Gemeinsam ins Tagesziel · 6 von 10 haben es geschafft“ mit Balken und „Du: 8.420 / 10.000“. Im Code ist es eine schmale Leiste.
- 🟢 **Inhalt:** Systemzeile „✓ Raphael hat sein Tagesziel erreicht“, Namen über den Blasen, @Erwähnung in Gold, Reaktionen mit Zahl.
- 🔴 **Knopf „Deinen Fortschritt teilen“:** Er postet den eigenen Stand als Karte in den Chat. Diese Funktion gibt es nicht.

## 05 · Fortschritt
- 🟠 **Aufbau im Entwurf:**
  - Schalter „Heute · Verlauf“ und „Aktualisiert 16:34“ mit Neu-laden-Knopf
  - Karte „Dein Tagesziel“ mit großer Zahl, „Noch 1.580 Schritte“ und Ring
  - Karte „Gemeinsam geschafft 6/10“
  - „Heutiger Stand“: Rangliste mit Balken pro Person und „vor 1 Min.“, gekürzt mit „…“ und der eigenen Zeile hervorgehoben

  Im Code gibt es Ring, Heute, Verlauf und Rangliste, aber anders angeordnet und ohne Balken pro Person.
- 🔴 „Fortschritt im Chat teilen“, wie bei 04.

## 06 · Menschen (Anfragen)
- 🟢 **Tabs** „Freunde · Entdecken · Anfragen“ mit Zahlen.
- 🟢 **Freundschaftsanfragen:** Annehmen und Ablehnen, gemeinsame Freunde.
- 🟢 **Nachrichtenanfragen:** „Prüfen“, „Erst annehmen, dann antworten.“
- 🟡 **Kopf:** Zahnrad oben rechts (Privatsphäre).
- 🟡 **Fußzeile:** Links „Blockierte Profile ›“ und „Privatsphäre ›“.
- 🟡 **„Menschen entdecken“:** Unten im Anfragen-Tab ein Raster mit 2 Spalten und „Verbinden“.
- 🔴 **„Interesse: Laufen“:** Interessen gibt es im Profil nicht. Vorschlag: stattdessen „1 gemeinsamer Freund“.

## 07 · Feed
- 🟢 **Beiträge:** Glow-Karte, Karussell 1/3, Herz, Kommentar, Teilen, Lesezeichen, Kommentar-Vorschau, „Alle 4 Kommentare ansehen ›“.
- 🟡 **Schalter:** Im Entwurf heißt er „Freunde · Entdecken“, im Code „Gefolgt · Entdecken“.
- 🟡 **Momente:** Die Reihe steht im Entwurf auch im Feed. Im Code steht sie nur bei Chats.
- 🔴 **Filter-Knopf:** Unklar, was er filtern soll. Vorschlag: weglassen, bis klar ist, wofür.

## 08 / 10 · Chat-Aktionen
- 🟢 **Halten:** Emoji-Leiste und Liste mit Antworten, Kopieren, Bearbeiten, Weiterleiten, Anpinnen, Zurückrufen, Melden und Für mich löschen.
- 🟢 **Nachricht planen:** „Später senden“ mit Datum, Uhrzeit und „Geplante Nachrichten“.
- 🟡 **„+“-Menü:** Der Entwurf zeigt ein Blatt „Hinzufügen“ mit Kacheln für Foto/Video, Kamera, GIF, Seed, Beitrag und Challenge, darunter „GIF suchen“ und GIF-Vorschläge. Im Code gibt es Kamera, Fotos und GIF.
- 🟡 **Seed, Beitrag, Challenge:** Diese Kacheln könnten auf vorhandene Funktionen zeigen: Seed teilen, Beitrag teilen, Challenge erstellen.
- 🔴 **Datei, Umfrage und Videos im Chat:** gibt es nicht.
- 🔴 **„Seed teilen“ aus dem Chat heraus:** Der Entwurf zeigt eine Empfängerliste mit Haken, ein Feld für einen Text und „Link kopieren“. Zu prüfen ist, was das heutige Teilen aus dem Feed schon kann.

## 09 · Challenges starten
- 🟠 **Challenge ansehen:**
  - Hauptkarte mit großem Icon
  - „08.–17. Dezember“ und „8 von 10 Plätzen belegt“
  - Faktentabelle: Ziel, Dauer, Gruppe, Zeitzone
  - „Was die Gruppe sieht“ mit dem Haken „Fortschritt mit dieser Gruppe teilen“; erst danach geht „Beitreten“. Das ist ein Datenschutz-Plus, sinnvoll vor dem Release.
- 🟠 **Neue Challenge:** Der Entwurf ist ein Formular mit Auswahlfeldern: Name, Tool, Täglich oder Gesamt, Tagesziel, Zeitraum, Teilnehmerlimit, Sichtbarkeit, Beitritt, Zeitzone und „Vorschau“. Der Code nutzt Chips und Plus/Minus und hat die gleichen Grundfelder ohne Limit, Sichtbarkeit und Beitritt.
- 🔴 **Öffentliche Challenges von Nutzern:** Teilnehmerlimit, „Mit Einladung“ und „Beitrittsanfragen“ gibt es nicht. Heute sind nur private Challenges mit Freunden und Grow-Challenges vom Admin möglich.
- 🟠 **Gruppeninfo der Challenge:**
  - Mitglieder, Einladen, Regeln & Ziel, Geteilte Daten
  - Benachrichtigungen
  - Admins verwalten, Beitrittsanfragen
  - Challenge verlassen, Gruppe melden

  Im Code ist das heute über die Gruppeninfo und die Challenge-Seite verteilt.

## 11 · Icons
- 🟢 Variante 03 ist im Tab umgesetzt.

---

## Vorschlag für die Reihenfolge (Phase D, je ein Ticket)

| Ticket | Inhalt | Art | Aufwand |
|---|---|---|---|
| D1 | **Schnelle Optik:**<br>• Tab-Reihenfolge „Chats · Challenges · Feed“<br>• Feed-Schalter „Freunde · Entdecken“<br>• Momente auch im Feed<br>• Menschen: Zahnrad, Fußzeilen-Links, „Menschen entdecken“-Raster<br>• Eingabezeile mit Kamera-Knopf<br>• „+“-Blatt als „Hinzufügen“ mit Kacheln (Seed, Beitrag, Challenge auf vorhandene Funktionen) | nur App, OTA | klein |
| D2 | **Challenge-Karte über der Chatliste** (laufende Challenge mit Balken) | nur App, OTA | klein |
| D3 | **Challenges-Tab im Entwurfs-Look:**<br>• Meine · Entdecken<br>• Kategorie-Chips<br>• Hauptkarte und Raster mit 2 Spalten<br>• Suche | nur App, OTA | mittel |
| D4 | **Challenge als ein Ort:**<br>• Chat · Fortschritt · Info als Tabs<br>• neuer Fortschritt-Tab (Heute/Verlauf, Rangliste mit Balken)<br>• Info-Tab | App, vielleicht kleine API-Erweiterung | groß |
| D5 | **Challenge ansehen und Beitritt mit Haken** „Fortschritt mit dieser Gruppe teilen“, Erstellen als Formular | App + API | mittel |
| D6 | **„Fortschritt teilen“** als Karte im Chat | App + API + Migration | mittel |
| später | Öffentliche Challenges mit Limit und Beitrittsanfragen, neue Challenge-Arten (Wasser, km, Bildschirmzeit), Interessen, Datei, Umfrage, Video im Chat, Anrufe | Features | groß |

Was „nur App“ ist, kommt per OTA auf den Test-Build. Ein neuer Build ist nicht nötig.
