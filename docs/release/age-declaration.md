# Geburtsdatum und Teen-Konten (E5)

Stand: 24.12.2026. Entscheidung: **wie bei Instagram.** Hinter Schaltern, Standard aus.

| Alter | Was gilt |
|---|---|
| unter 13 | keine Registrierung, kein Konto |
| 13–15 | Teen-Konto, Schutzeinstellungen **fest** (lassen sich nicht lockern), kein KI Mentor |
| 16–17 | Teen-Konto, Schutzeinstellungen als Standard, **selbst änderbar**, KI Mentor erlaubt |
| ab 18 | normales Konto |

Schutzeinstellungen (beim Speichern des Geburtsdatums gesetzt, auch für Bestandskonten):

- privates Profil;
- Nachrichten nur von Leuten, denen man folgt (`message_permission = following`);
- Story-Antworten und Markierungen nur von Leuten, denen man folgt;
- „Mich anderen vorschlagen“ aus.

Strenger einstellen geht immer, z. B. Nachrichten nur von Freunden. Lockern unter 16 → `403 TEEN_SETTING_LOCKED`, die App
zeigt „Unter 16 bleibt diese Schutzeinstellung an“. Instagram erlaubt das Lockern unter 16 nur mit Elternaufsicht; die
gibt es bei Grow (noch) nicht, deshalb ist es fest.

Werbung ist für alle nicht-personalisiert (`ADS_NON_PERSONALIZED_ONLY=true`), das deckt Teens bereits ab.

## Ablauf

- **Registrierung:** Feld „Geburtsdatum (TT.MM.JJJJ)“ mit Hinweis „Grow ist ab 13 Jahren … Unter 18 gelten automatisch
  Schutzeinstellungen“. Unter 13: Meldung, **kein Konto** (Prüfung vor `signUp`). Danach speichert die App das Datum über
  `PUT /v1/me/age` (`source: registration`).
- **Bestandskonten** (und falls das Speichern bei der Registrierung scheitert): nach dem Login einmalig `/age-check`
  (ohne Zurück-Wischen). Unter 13: Erklärung, „Konto löschen“, „Abmelden“; gespeichert wird nichts.
- Das Datum lässt sich **nur einmal** setzen (`409 AGE_ALREADY_DECLARED`), Korrekturen nur über den Support. So kann
  niemand eine Altersgrenze durch Ändern des Datums umgehen. Es bleibt eine Selbstauskunft.

## Backend

- Tabelle `public.user_age_declarations` (Migration `20270120180000`), nur Backend, RLS ohne App-Rechte,
  `ON DELETE CASCADE`.
- `GET /v1/me/age` → `{ age: { declared, age, meetsMinimumAge, isAdult, isTeen, teenProtectionLocked, minimumAge } }`.
  Das Geburtsdatum selbst geht nicht zurück an die App.
- `PUT /v1/me/age` mit `{ birthDate: "YYYY-MM-DD", source }`; unter 13 → `403 AGE_BELOW_MINIMUM`, nichts gespeichert;
  unter 18 → Schutzeinstellungen werden gesetzt (`teenProtection.ts`).
- Sperre beim Lockern: `PATCH /v1/social/me/settings` und `PATCH` der Chat-Einstellungen prüfen über `TeenGuard`.
- KI Mentor: `PUT /v1/mentor/consent`, `POST /v1/mentor/messages` und `/stream` verlangen 16+
  (`403 MENTOR_AGE_RESTRICTED`, ohne gespeichertes Datum `403 AGE_DECLARATION_REQUIRED`). Eigene Daten lesen und löschen
  bleibt für alle offen.
- Ist `AGE_DECLARATION_ENABLED` aus, gibt es keine dieser Prüfungen (alte Builds verhalten sich wie bisher).
- Alter nach Kalendertag in Berlin.

**Für weitere Altersgrenzen** (Creator-System): `createAgeRequirement({ minimumAge, code })` aus
`apps/api/src/modules/age/ageRequirement.ts` als `preHandler` oder im Service nutzen, oder
`createAgeService().getAgeStatus(userId)`. Nicht die Tabelle direkt lesen.

## Rechtlich prüfen lassen (vor dem Einschalten)

1. **Gesundheits- und Trainingsdaten unter 16:** Für den Mentor ist es durch „ab 16“ gelöst. Für Trainings-, Schritt-
   und Schlafdaten von 13- bis 15-Jährigen klären, ob die bestehende Einwilligung reicht oder die Eltern zustimmen müssen
   (Art. 8/9 DSGVO).
2. **Käufe unter 18:** Premium läuft über Apple/Google; dort greifen „Kaufen anfragen“ bzw. Familienfreigaben. Klären, ob
   Hinweise in den AGB reichen. Hinweis: 13- bis 15-Jährige sehen auf der Paywall den Mentor, den sie nicht nutzen
   dürfen. Vorschlag: Paywall-Text für sie anpassen (kleines Folge-Ticket).
3. Store-Altersfreigabe (Apple 13+, Google Altersgruppen 13–15/16–17/18+) passend zu den Angaben oben.

## Schalter

- Backend: `AGE_DECLARATION_ENABLED=true` (erst nach der Migration).
- App: `EXPO_PUBLIC_AGE_DECLARATION_ENABLED=true`.
- Reihenfolge: Migration → Backend → App-Build.

## Testanleitung

1. Registrierung mit 12 Jahren: Meldung, kein Konto in `auth.users`.
2. Registrierung mit 14 Jahren: klappt. Profil ist privat, Chat „Wer darf mir schreiben“ steht auf „Leute, denen ich
   folge“, „Mich vorschlagen“ ist aus. Profil öffentlich schalten → Meldung, bleibt privat. KI Mentor → „ab 16“.
3. Registrierung mit 16 Jahren: gleiche Standards, aber Profil lässt sich öffentlich schalten; Mentor geht (mit Premium).
4. Registrierung als Erwachsener: Einstellungen unverändert, keine Sperren.
5. Bestandskonto (öffentlich) gibt 14 Jahre an: wird privat, Sperren greifen.
6. Bestandskonto ohne Eintrag: einmalige Abfrage nach dem Login, kein Zurück-Wischen, nach Neustart keine erneute
   Abfrage. Offline beim Start: Abfrage beim nächsten Start mit Netz.

Automatische Tests: `apps/api/tests/age.test.ts`, `apps/api/tests/teenProtection.test.ts`,
`apps/api/tests/ageDeclarations.integration.test.ts`, `apps/api/tests/teenAccounts.integration.test.ts`,
`apps/mobile/features/age/age.test.cjs`.
