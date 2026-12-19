# Musik-Bibliothek befüllen (S17c)

Grow hat keine Musiklizenzen. Die Bibliothek besteht deshalb nur aus Tracks, die wir ohne Vertrag in einer App nutzen dürfen.

## 1. Welche Tracks dürfen rein?

| Lizenz | Erlaubt | Pflicht |
|---|---|---|
| **CC0 / Public Domain** | ja, bevorzugt | nichts (Quelle trotzdem notieren) |
| **CC BY** | ja | Namensnennung, Spalte `attribution`. Die App zeigt sie unter dem Song an. |
| CC BY-SA, CC BY-NC, CC BY-ND | **nein** | NC verbietet kommerzielle Nutzung. SA/ND passen nicht dazu, dass Nutzer Ausschnitte mit eigenem Video kombinieren. |
| „Royalty free“ ohne klare Lizenz, YouTube-Audio-Library, Spotify usw. | **nein** | Die Nutzung in fremden Apps und nutzergenerierten Inhalten ist dort nicht erlaubt oder nicht klar geregelt. |

Mögliche Quellen (vor dem Import pro Track die Lizenz auf der Seite prüfen und den Link in `source_url` eintragen):
- FreePD (alles CC0; falls die Seite offline ist, gibt es Spiegel)
- Free Music Archive, nur mit dem Filter CC0
- OpenGameArt, nur CC0

Sicher ist es, die Lizenzseite jedes Tracks als Screenshot oder PDF abzulegen (z. B. im Drive-Ordner „Musik-Lizenzen“). Falls ein Track später beanstandet wird: im Admin deaktivieren. Er verschwindet dann sofort aus Bibliothek, Storys und Beiträgen.

## 2. Ordner vorbereiten

```
musik-import/
  tracks.csv
  morning-run.mp3
  calm-focus.wav
```

`tracks.csv` darf Komma oder Semikolon als Trennzeichen haben (Excel speichert in Deutschland mit Semikolon). Die erste Zeile enthält die Spaltennamen:

```
file;title;artist;genre;license;source_name;source_url;attribution
morning-run.mp3;Morning Run;Kevin MacLeod;energy;cc0;FreePD;https://freepd.com/...;
calm-focus.wav;Calm Focus;Jane Doe;lofi;cc_by;Free Music Archive;https://freemusicarchive.org/...;"Calm Focus by Jane Doe, CC BY 4.0"
```

- `file`: Dateiname im Ordner (mp3, m4a, wav, ogg, flac, aac)
- `genre`: chill, lofi, pop, hiphop, electronic, rock, acoustic, cinematic, ambient, classical, energy (wird in der App als „Workout“ angezeigt)
- `license`: `cc0`, `cc_by` (dann ist `attribution` Pflicht) oder `licensed` (nur mit schriftlichem Vertrag)
- Länge: 5 Sekunden bis 15 Minuten

## 3. Import

Voraussetzungen: `ffmpeg` und `ffprobe` installiert (`brew install ffmpeg`), dazu `apps/api/.env` mit `DATABASE_URL` und den `R2_*`-Werten der Zielumgebung. Die Migration `20270110120000_social_music.sql` muss gelaufen sein.

```
npm --workspace @grow/api run music:import -- /pfad/zu/musik-import --dry-run
npm --workspace @grow/api run music:import -- /pfad/zu/musik-import
```

- `--dry-run` prüft die Liste und die Dateien, lädt aber nichts hoch.
- Ist eine Zeile fehlerhaft, bricht der Import ab, bevor irgendetwas hochgeladen wird.
- Jede Datei wird in AAC (m4a, 128 kbit/s) umgewandelt, auf gleiche Lautstärke gebracht (−14 LUFS) und ohne Metadaten gespeichert. Dazu wird die Wellenform berechnet.
- Tracks mit gleichem Titel und gleicher Künstlerin bzw. gleichem Künstler werden übersprungen. Der Befehl kann also einfach noch einmal laufen.

## 4. Kontrolle

```sql
select title, artist, genre, license, is_active, duration_ms / 1000 as sekunden
from public.music_tracks order by created_at desc limit 20;
```

Danach in der App: Story erstellen → Sticker → Musik → der Track erscheint unter „Neu“.

## 5. Track sperren

Im Admin-Dashboard unter „Musik“ den Track deaktivieren. Alternativ per SQL: `update public.music_tracks set is_active = false where id = '…';`. Ein Cache in der API hält Titel und Link höchstens eine Minute.
