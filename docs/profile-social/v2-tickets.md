# Social-Profil V2 – Tickets (Stand 06.12.2026)

Wünsche des Gründers nach dem ersten Gerätetest von S5–S16. Jedes Ticket wird einzeln geplant und umgesetzt (AGENTS.md). Vor dem Bau eines Tickets klärt der Gründer die offenen Fragen.

## Was es schon gibt (nicht neu bauen)
| Wunsch | Stand heute |
|---|---|
| Beiträge teilen | Beitrag in einen Chat senden (S7, `SharePostSheet`). Es fehlen: in die eigene Story teilen, Link nach außen |
| Beiträge liken + sehen, wer geliked hat | Fertig (S6: Herz, Doppeltipp, Liste `social/post/likes`) |
| Auf Stories antworten → Chat | Antwort landet im Chat (S9), aber nur als Text „Story-Antwort: …“, ohne Story-Vorschau und nur unter Freunden |
| Stories liken, Reaktionen | Fehlt |
| Markieren | Fehlt |
| Profilbild groß ansehen | Fehlt |

## Reihenfolge (Vorschlag)
0. **Upload-Fehler** (`MEDIA_STORAGE_UNAVAILABLE`): R2-Variablen auf Railway `community-test`. Kein Code, blockiert alles mit Medien.
1. **S19** Profilbild groß ansehen: klein, per OTA.
2. **S18** Story-Interaktionen: Likes, Reaktionen, Antwort mit Vorschau. Per OTA, Migration nötig.
3. **S20** Markieren in Beiträgen und Stories. Per OTA, Migration nötig.
4. **S21** Teilen: Beitrag in die eigene Story. Baut auf S17 auf.
5. **S17** Story-Kamera und Editor wie Instagram: **neuer nativer Build**. S17c (Musik) hängt am Lizenzvertrag.

S17 ist das größte Ticket. Es kann parallel geplant werden, der Build wird gesammelt (mit den neuen Berechtigungstexten).

---

## S17 – Story-Erstellung wie Instagram
Funktionsumfang und Ablauf wie Instagram, Optik im Grow-Design (App-Store-Guideline 4.1: keine Kopie des Aussehens).

**S17a Kamera** (nativer Build, `expo-camera`)
- [ ] Vollbild-Kamera als Startpunkt, Galerie-Vorschau unten links (letzte Fotos/Videos)
- [ ] Tippen = Foto, Halten = Video (max. 30 s, Fortschrittsring), Blitz, Kamera wechseln (auch Doppeltipp)
- [ ] Zoom per Wischen beim Halten
- [ ] Modi unten: Story · Beitrag (wechselt in den Beitrags-Flow)

**S17b Editor**
- [ ] Werkzeugleiste rechts: Text, Sticker, Zeichnen, Musik, Speichern aufs Gerät
- [ ] Text: mehrere Schriften, Farben, Hintergrund, Ausrichtung, Schriftgröße per Regler (Basis aus S12)
- [ ] Zeichnen: Stift, Marker, Neon, Radierer, Farben, Strichstärke (als Daten gespeichert und vom Server geprüft wie Text)
- [ ] Sticker: Emoji, Uhrzeit/Datum, Erwähnung (@ → S20), Umfrage? (offen), Frage? (offen)
- [ ] Hilfslinien beim Verschieben, Papierkorb (vorhanden)
- [ ] Teilen an: „Deine Story“ oder „Enge Freunde“

**S17c Musik** (Option A: lizenzierte Bibliothek)
- [ ] Bibliothek mit Suche, Genres und „Beliebt“; Tracks liegen bei uns (R2), nicht beim Nutzer
- [ ] Ausschnitt wählen (5–15 s, Wellenform), Musik-Sticker in mehreren Stilen oder nur Ton
- [ ] Gespeichert als `track_id` + Startzeit + Länge; der Viewer spielt den Ausschnitt ab
- [ ] Voraussetzung: Lizenz, die Nutzung in nutzergenerierten Inhalten in einer App erlaubt (Recherche und Preise vor dem Bau)

**S17d Enge Freunde**
- [ ] Liste „Enge Freunde“ verwalten; Story nur für diese Liste (grüner statt goldener Ring, Farbe im Grow-Design)

**S17e Viewer**
- [ ] Wischen zur nächsten/vorigen Person, Wischen nach unten schließt
- [ ] Musik abspielen, Ton an/aus

Offene Fragen: Umfrage- und Frage-Sticker in V2 oder später? Speichern aufs Gerät mit oder ohne Grow-Wasserzeichen?

---

## S18 – Story-Interaktionen
- [ ] **Story liken** (Herz unten rechts). Nur die Person, die die Story erstellt hat, sieht die Likes (in der Zuschauer-Liste mit Herz); keine öffentliche Zahl, wie bei Instagram
- [ ] **Schnell-Reaktionen** (😂 😮 😍 😢 👏 🔥, Grow-Auswahl offen): gehen als Nachricht in den privaten Chat
- [ ] **Antwort im Chat mit Story-Vorschau:** die Nachricht zeigt ein kleines Bild der Story („Hat auf deine Story geantwortet“). Nach 24 h steht dort „Story nicht mehr verfügbar“, außer sie ist in einem Highlight
- [ ] Neue Spalte `messages.story_id` (wie `messages.post_id` aus S7), additiv mit Rückbau-Skript
- [ ] Push und Aktivität: „hat deine Story geliked“, „hat auf deine Story reagiert“
- [ ] Melden und Blockieren gelten weiter; Kill-Switch `STORIES_ENABLED`

Offene Frage: Antworten heute nur unter **Freunden** (Chat-Regel der Community). Instagram erlaubt es allen, die die Story sehen. Sollen auch Follower ohne Freundschaft antworten dürfen? Dann entsteht ein Chat mit Nicht-Freunden; das braucht eine Entscheidung zu Nachrichtenanfragen.

---

## S19 – Profilbild groß ansehen  ✅ Code fertig – Gerätetest offen
- [x] Langes Drücken (0,3 s) auf ein Profilbild öffnet es groß, mit abgedunkeltem Hintergrund; Loslassen schließt es
- [x] Eingebaut in: eigenes und fremdes Profil (auch mit Story-Ring), Story-Leiste, Feed-Beiträge, Kommentare, Aktivität, Follower-/Gefolgt-Listen, Freundes- und Suchlisten
- [x] Bei privaten Profilen ist das Bild ebenfalls sichtbar (wie heute klein); ohne Profilbild (Buchstabe) passiert nichts
- [x] Kein Backend, per OTA. Nicht eingebaut: Chat-Liste und Chat-Kopf (bei Bedarf nachziehen)

Umsetzung: `features/social/utils/avatarPreview.js` (kleiner Store), `components/AvatarPreviewHost.jsx` im Root-Layout. Kein Modal, weil ein Modal den laufenden Finger übernehmen würde und das Loslassen dann nicht mehr ankommt.

---

## S20 – Personen markieren
- [ ] **Beiträge:** beim Erstellen/Bearbeiten Personen auf dem Bild markieren (Tippen auf eine Stelle → Suche); in der Ansicht erscheinen die Namen durch Tippen aufs Bild
- [ ] **Stories:** Erwähnungs-Sticker „@name“ (Teil des Editors), die erwähnte Person bekommt eine Nachricht und kann die Story in die eigene Story teilen (→ S21)
- [ ] **@-Erwähnungen in Bildunterschriften und Kommentaren** als Link zum Profil
- [ ] Profil: Reiter „Markiert“ mit Beiträgen, in denen man markiert ist
- [ ] Markierung selbst entfernen; Einstellung „Wer darf mich markieren“: alle / Personen, denen ich folge / niemand
- [ ] Blockierte Personen können nicht markieren und werden nicht vorgeschlagen; private Profile nur für Follower sichtbar
- [ ] Neue Tabelle `post_tags` (Backend-only), Push und Aktivität „hat dich markiert“

Offene Frage: Sollen Markierungen auf Beiträgen erst nach Bestätigung der markierten Person erscheinen (sicherer, mehr Aufwand) oder sofort (wie Instagram, mit Entfernen-Möglichkeit)?

---

## S21 – Teilen erweitern
- [ ] **Beitrag in die eigene Story teilen** (Beitrag als Karte in der Story, Tippen öffnet den Beitrag). Nur öffentliche Beiträge oder für Follower, die ihn ohnehin sehen dürfen
- [ ] **Story, in der man erwähnt wurde, teilen** (aus S20)
- [ ] Senden an mehrere Chats auf einmal (heute ein Chat)
- [ ] **Link nach außen** (WhatsApp usw.): braucht eine Web-Seite für Beitrags-Links und Universal Links. Vorschlag: nach dem Release, weil es eine neue öffentliche Angriffsfläche ist

Offene Frage: Link nach außen schon vor dem Release?
