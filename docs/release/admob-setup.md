# AdMob: technische Vorbereitung

Stand: 23.12.2026.

## SKAdNetwork (iOS)

`apps/mobile/app.json` → Plugin `react-native-google-mobile-ads` → `skAdNetworkItems` enthält jetzt Googles
vollständige Liste (50 Einträge, abgerufen am 23.12.2026 von
developers.google.com/admob/ios/3p-skadnetworks). Vor jedem Store-Build mit Werbung kurz gegen die Seite prüfen;
neue Einträge unten anhängen. Das ist auch bei nicht-personalisierter Werbung sinnvoll: Werbetreibende messen damit
Installationen ohne Tracking, was die Vergütung pro Anzeige erhöht.

## app-ads.txt

Muss unter `https://joingrow.app/app-ads.txt` liegen (bzw. der Website aus dem Store-Eintrag) (Root der Domain, nicht in einem Unterordner).
Inhalt, nachdem das AdMob-Konto existiert (Publisher-ID steht in AdMob unter Einstellungen → Kontoinformationen):

```
google.com, pub-XXXXXXXXXXXXXXXX, DIRECT, f08c47fec0942fa0
```

- `pub-XXXXXXXXXXXXXXXX` durch die eigene Publisher-ID ersetzen.
- `f08c47fec0942fa0` ist Googles feste Zertifizierungs-ID und bleibt so.
- Die Website muss im Store-Eintrag (App Store Connect „Marketing-URL“ bzw. Google Play „Website“) stehen.
- AdMob prüft die Datei innerhalb von ca. 24 Stunden; Status unter Apps → App-Einstellungen → app-ads.txt.

## App-IDs und Anzeigenblöcke

| Wert | Wo | Stand |
|---|---|---|
| iOS-App-ID `ca-app-pub-…~…` | `app.json`, `iosAppId` | Google-Test-ID, ersetzen |
| Android-App-ID `ca-app-pub-…~…` | `app.json`, `androidAppId` | Google-Test-ID, ersetzen |
| Native-Block iOS | EAS-Env `EXPO_PUBLIC_ADMOB_NATIVE_UNIT_IOS` | fehlt |
| Native-Block Android | EAS-Env `EXPO_PUBLIC_ADMOB_NATIVE_UNIT_ANDROID` | fehlt |

App-IDs sind nicht geheim und stehen im Build; sie werden beim Merge in `app.json` eingetragen.
