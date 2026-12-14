# Community-Redesign – Plan

Stand: 09.12.2026 · Branch: `claude/peaceful-ritchie-yfm0zc` · Vorlage: Designer-Entwürfe (Community, Chats, Chat, Menschen, Feed, Chat-Aktionen, Challenges, Fortschritt, Icons)

## Entscheidungen (09.12.2026)

| Thema | Entscheidung |
|---|---|
| Tabs oben | Chats · Challenges · Feed. „Freunde“ zieht auf die neue Seite **Menschen** (Freunde · Entdecken · Anfragen) |
| Tab-Icon | Variante 03 „Sprechgruppe“ (eigenes SVG) |
| Stift oben rechts | Im Tab Chats: Neuer Chat / Neue Gruppe. Im Tab Feed: Beitrag / Story |
| Feed-Umschalter | „Gefolgt“ (statt „Freunde“, weil es die Beiträge der Leute zeigt, denen man folgt) · „Entdecken“ |
| Anrufe / Videoanrufe | Kommen nicht |
| Datei-Anhänge | Kommen nicht |
| Später senden | Wird parallel in einem anderen Branch gebaut. Das Redesign fasst das Chat-Eingabefeld dafür nicht an und lässt im „+“-Menü Platz |
| Nachrichten von Fremden | Jede Person darf schreiben, die Nachricht landet als Nachrichtenanfrage (annehmen, löschen, melden). Neue Einstellung „Wer darf mir schreiben: Alle / Leute, denen ich folge / Nur Freunde“, Standard „Alle“ |
| Online-Status | „Gerade aktiv“ mit grünem Punkt, abschaltbar in den Einstellungen (dann sieht man ihn auch bei anderen nicht) |
| Entdecken | Feed-Entdecken zeigt nur Beiträge öffentlicher Profile. Vorschläge bei Menschen zeigen von privaten Profilen nur Name und Bild |
| Challenges | Erst nach dem Redesign, mit eigenem Plan. Nur Challenges mit nachvollziehbarer Datenquelle (z. B. Schritte), kein reines Selbst-Abhaken |
| Native Abhängigkeiten | `expo-clipboard` für „Kopieren“ (kommt mit dem nächsten nativen Build, der wegen Sentry ohnehin ansteht). Alte Builds bekommen das OTA-Update trotzdem, dort wird „Kopieren“ ausgeblendet (`utils/clipboard.js`) |
| Look | Ohne neue native Abhängigkeiten (Verläufe und Sternen-Textur über `react-native-svg`), damit alles per OTA-Update ausgeliefert werden kann |

## Tickets

### Phase R – Redesign mit bestehenden Funktionen (nur App)
| Ticket | Inhalt | Status |
|---|---|---|
| R1 | Design-Bausteine (Glow-Karte, Tabs, Suchfeld, Abschnittstitel), Kopfzeile, Tab-Icon 03, Chats-Tab (Momente, Nachrichten, Anfragen-Link), Menschen-Seite (Freunde · Entdecken = Suche · Anfragen) | fertig (abgenommen 09.12.) |
| R2 | Chat-Screen im neuen Look: Kopfzeile mit ⋮-Menü, Tagestrenner, Bubbles mit Avatar/Name, Seed-/Beitrags-Karten, Eingabefeld, Halten-Menü (Kopieren, Zurückrufen, Melden). Das „+“-Menü kommt mit B4 (vorher hätte es keine funktionierenden Einträge) | fertig (abgenommen 09.12.) |
| R3 | Feed im neuen Look: Momente-Überschrift, gerahmte Beitragskarte (Kopf mit @Name · Zeit, Medien mit „1 / 3“, Zähler neben den Icons, Kommentar-Link). Der Umschalter Gefolgt/Entdecken und das Lesezeichen kommen mit B10, vorher hätten sie keine Funktion | fertig (abgenommen 09.12.) |
| R4 | Gruppeninfo (Kopfkarte, Bearbeiten für Admins, Benachrichtigungen Alle/Aus, Mitglieder, Verlassen/Melden), Neue Gruppe, Freundesauswahl, Nachrichtenanfragen und die Anfrage-Leiste im Chat im neuen Look. „Erwähnungen“ als dritte Benachrichtigungsstufe braucht das Backend und kommt mit B2 | umgesetzt, Abnahme offen |

### Phase B – neue Funktionen (Backend + App)
| Ticket | Inhalt | Status |
|---|---|---|
| B1 | Lesestatus (Haken, „Gelesen“), „tippt …“, Online-Status + Einstellung | umgesetzt, Abnahme offen ([Plan](./b1-plan.md); Migration `20261218120000_community_presence.sql` muss vor dem Update laufen) |
| B2 | Antworten mit Zitat, Reaktionen, Bearbeiten, Weiterleiten, Nachricht anpinnen, Für mich löschen, Benachrichtigungsstufe „Erwähnungen“ | B2a abgenommen. B2b umgesetzt (Bearbeiten 15 Min., Weiterleiten an bis zu 5 Chats, bis zu 3 angepinnte Nachrichten, Gruppen-Admins, Erwähnungen + Stufe „Erwähnungen“), Abnahme offen ([Plan](./b2-plan.md)) |
| B3 | Chats anpinnen, stummschalten, archivieren (+ „Archivierte Chats“) | Umgesetzt (bis zu 3 angepinnte Chats, Stummschalten 8 Std. · 1 Woche · Immer, Archiv ohne Push und Badge, Wischen + Halten-Menü), Abnahme offen ([Plan](./b3-plan.md)) |
| B4 | Fotos und Kamera im Chat: Alben bis 10 Fotos, Vollbild, KI-Prüfung wie bei WhatsApp (unsicher = verschwommen + Admin), Melden | fertig (abgenommen 10.12.) ([Plan](./b4-plan.md)) |
| B5 | Sprachnachrichten | fertig (abgenommen 11.12.) ([Plan](./b5-plan.md)) |
| B6 | GIFs (Anbieter mit Key nur im Backend, Jugendschutz-Filter) | fertig (abgenommen 11.12.) ([Plan](./b6-plan.md)) |
| B7 | Notiz-Blase über dem Avatar („Abendrunde?“) | fertig (abgenommen 12.12.) ([Plan](./b7-plan.md)) |
| B8 | Nachrichten von allen als Nachrichtenanfrage + Einstellung „Wer darf mir schreiben“ | fertig (abgenommen 12.12.) ([Plan](./b8-plan.md)) |
| B9 | Gemeinsame Freunde, Menschen entdecken (Vorschläge) | fertig (abgenommen 13.12.) ([Plan](./b9-plan.md)) |
| B10 | Feed: Kommentar-Vorschau, Beiträge speichern, Entdecken | fertig (abgenommen 13.12.) ([Plan](./b10-plan.md)) |

### Phase C – Challenges (eigener Plan nach Phase R/B)
Challenges ansehen/beitreten/erstellen, Challenge-Gruppenchat, Fortschritt (Heute/Verlauf), Gruppeninfo. Plan mit Tickets C1–C4 ([Plan](./c-plan.md)). C1 (Backend) und C2 (App: Tab, Challenge-Seite, Erstellen, Einladen) umgesetzt; C3 (Gruppenchat, Systemnachrichten, Tagesstand, Einladungs- und Erinnerungs-Pushes) umgesetzt ([Plan](./c3-plan.md)). C4 (Ergebnis, Grow Points fest 7 pro Tag, Grow-Challenges im Admin-Dashboard, Absagen und Melden) umgesetzt ([Plan](./c4-plan.md)), wartet auf Abnahme.

## Regeln für die Umsetzung
- Bestehende Endpunkte ändern ihr Antwortformat nicht (alte Builds, EAS Updates). Neue Felder nur additiv.
- Neue Tabellen nur über additive Migrationen mit Rückbau-Skript, Zugriff im Backend über Postgres (siehe AGENTS.md).
- Systemtexte geschlechtsneutral formulieren („… hat das Tagesziel erreicht“).
- Leer-, Lade- und Fehlerzustände, Community-Regeln, Push-Hinweis, Sperr-Hinweis und „Ältere Chats laden“ bleiben erhalten.
