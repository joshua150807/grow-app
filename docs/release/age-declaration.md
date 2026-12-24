# Geburtsdatum und Mindestalter 16 (E5)

Stand: 24.12.2026. Hinter Schaltern, Standard aus.

## Ablauf

- **Registrierung:** Feld „Geburtsdatum (TT.MM.JJJJ)“ mit Hinweis „Grow ist ab 16 Jahren“. Unter 16 erscheint eine
  Meldung und **es wird kein Konto angelegt** (Prüfung vor `signUp`). Nach erfolgreicher Registrierung speichert die
  App das Datum über `PUT /v1/me/age` (`source: registration`).
- **Bestandskonten** (und falls das Speichern bei der Registrierung scheitert): Nach dem Login öffnet die App einmalig
  `/age-check` (ohne Zurück-Wischen). Unter 16: Erklärung, „Konto löschen“, „Abmelden“; gespeichert wird nichts.
- Das Datum lässt sich **nur einmal** setzen (`409 AGE_ALREADY_DECLARED`); Korrekturen nur über den Support. So kann
  niemand eine Altersgrenze (z. B. Creator) durch Ändern des Datums umgehen. Es bleibt eine Selbstauskunft.

## Backend

- Tabelle `public.user_age_declarations` (Migration `20270120180000`), nur Backend, RLS ohne App-Rechte,
  `ON DELETE CASCADE` (Konto löschen).
- `GET /v1/me/age` → `{ age: { declared, age, meetsMinimumAge, isAdult, minimumAge } }`. Das Geburtsdatum selbst geht
  nicht zurück an die App.
- `PUT /v1/me/age` mit `{ birthDate: "YYYY-MM-DD", source }`; unter 16 → `403 AGE_BELOW_MINIMUM`, nichts gespeichert.
- Alter nach Kalendertag in Berlin.

**Für spätere Funktionen** (Creator-System, personalisierte Werbung): `createAgeService().getAgeStatus(userId)`
aus `apps/api/src/modules/age/ageService.ts` verwenden, nicht die Tabelle direkt lesen. Beispiel Creator-Antrag:
`if (!(await ages.getAgeStatus(user.id)).isAdult) throw new AppError(403, …)`.

## Schalter

- Backend: `AGE_DECLARATION_ENABLED=true` (erst nach der Migration).
- App: `EXPO_PUBLIC_AGE_DECLARATION_ENABLED=true`.
- Reihenfolge: Migration → Backend → App-Build.

## Testanleitung

1. Neue Registrierung mit Geburtsdatum vor 16 Jahren (heute minus 15 Jahre): Meldung, kein Konto in `auth.users`.
2. Registrierung mit genau 16 Jahren (heute minus 16 Jahre): klappt, Eintrag in `user_age_declarations`
   mit `source = registration`.
3. Bestandskonto ohne Eintrag: Nach dem Login erscheint „Wann hast du Geburtstag?“, Zurück-Wischen geht nicht.
   Datum speichern → Tabs. App neu starten → keine erneute Abfrage.
4. Bestandskonto mit Datum unter 16: Erklärung, Konto löschen / Abmelden, kein Eintrag in der Tabelle.
5. Offline beim Start: keine Abfrage, beim nächsten Start mit Netz erscheint sie.

Automatische Tests: `apps/api/tests/age.test.ts`, `apps/api/tests/ageDeclarations.integration.test.ts`,
`apps/mobile/features/age/age.test.cjs`.
