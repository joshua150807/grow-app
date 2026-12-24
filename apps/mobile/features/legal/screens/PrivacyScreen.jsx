import { ScrollView, StyleSheet, Text } from 'react-native';
import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { SUPPORT_EMAIL } from '../../../constants/support';
 
export default function PrivacyScreen() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>DATENSCHUTZ</Text>
 
      <Text style={styles.text}>
        Diese Datenschutzerklärung informiert über die Verarbeitung personenbezogener Daten
        innerhalb der App „GROW".
      </Text>
 
      <Text style={styles.heading}>1. Verantwortlicher</Text>
      <Text style={styles.text}>
        Dominik Vilz / GROW{'\n'}
        Neustraße 50, 53949 Dahlem{'\n'}
        E-Mail: {SUPPORT_EMAIL}
      </Text>
 
      <Text style={styles.heading}>2. Allgemeines zur Datenverarbeitung</Text>
      <Text style={styles.text}>
        Wir nehmen den Schutz Ihrer persönlichen Daten sehr ernst. Personenbezogene Daten werden
        von uns ausschließlich im Rahmen der gesetzlichen Bestimmungen verarbeitet.{'\n\n'}
        Personenbezogene Daten sind alle Daten, mit denen Sie persönlich identifiziert werden
        können (z. B. E-Mail-Adresse, Nutzername).
      </Text>
 
      <Text style={styles.heading}>3. Erhebung und Speicherung personenbezogener Daten</Text>
      <Text style={styles.text}>
        Wir erheben und verarbeiten folgende Daten:{'\n\n'}
        <Text style={styles.subheading}>Bei Registrierung:{'\n'}</Text>
        • E-Mail-Adresse{'\n'}
        • Benutzername{'\n'}
        • Passwort (verschlüsselt gespeichert){'\n'}
        • Geburtsdatum. Grow ist ab 13 Jahren. Damit prüfen wir das Mindestalter, schützen Konten
        unter 18 (privates Profil, Nachrichten nur von Leuten, denen du folgst; unter 16 lassen
        sich diese Einstellungen nicht lockern) und Altersgrenzen einzelner Funktionen (KI Mentor
        ab 16, Creator). Das Geburtsdatum ist für andere nicht sichtbar, wird nicht für Werbung
        genutzt und mit deinem Account gelöscht. Bist du jünger als 13, speichern wir es nicht.
        Rechtsgrundlage ist die Vertragserfüllung (Art. 6 Abs. 1 lit. b DSGVO).{'\n\n'}
        <Text style={styles.subheading}>Bei Nutzung der App:{'\n'}</Text>
        • Angesehene Videos{'\n'}
        • Interaktionen (z. B. Likes){'\n'}
        • Nutzungsdauer (zur Verbesserung der App){'\n'}
        • Laufdaten aus Apple Health / Health Connect, nur nach deiner Freigabe (siehe 3a){'\n\n'}
        <Text style={styles.subheading}>Bei Nutzung der Community:{'\n'}</Text>
        • Benutzername, Profilbild und Bio (für andere eingeloggte Nutzer über die Suche auffindbar){'\n'}
        • Freundschaften und Freundschaftsanfragen{'\n'}
        • von dir blockierte Personen (nur für dich sichtbar){'\n'}
        • Chats und Gruppen mit den darin gesendeten Nachrichten und geteilten Videos sowie dein Lesestatus{'\n'}
        • Lesebestätigungen: In 1:1-Chats sieht dein Gegenüber, wann du seine Nachrichten gelesen hast, in Gruppen
        nur, ob alle gelesen haben. In den Einstellungen abschaltbar (dann siehst du es bei anderen auch nicht){'\n'}
        • Online-Status: der Zeitpunkt deiner letzten Aktivität in der App (nur der jeweils letzte, ohne Verlauf).
        Sichtbar nur für Personen, mit denen du einen angenommenen Chat hast, und nur, wenn ihr beide ihn eingeschaltet
        habt. In den Einstellungen abschaltbar{'\n'}
        • „Schreibt …“-Hinweis: wird live an die Mitglieder des Chats übertragen und nicht gespeichert{'\n'}
        • Meldungen, die du abgibst, zusammen mit einer Kopie des gemeldeten Inhalts{'\n'}
        • Zeitpunkt und Version deiner Zustimmung zu den Community-Regeln{'\n\n'}
        <Text style={styles.subheading}>Bei Nutzung des Social-Profils:{'\n'}</Text>
        • Beiträge mit Fotos, Videos und Bildunterschrift, Likes und Kommentare{'\n'}
        • Stories (24 Stunden sichtbar, danach nur noch in deinem Archiv), Highlights und Story-Antworten{'\n'}
        • wer deine Stories gesehen hat (nur für dich sichtbar){'\n'}
        • Follower, Gefolgt und Follow-Anfragen sowie deine Privatsphäre-Einstellung (Profile sind standardmäßig privat){'\n'}
        • Ergebnisse der automatischen Inhaltsprüfung und Entscheidungen unseres Moderationsteams{'\n'}
        Fotos werden auf unserem Server neu gespeichert; Standortdaten und andere Metadaten werden aus Fotos und Videos entfernt.{'\n\n'}
        <Text style={styles.subheading}>Bei Nutzung der Leitfragen:{'\n'}</Text>
        • deine Antworten auf die Leitfragen mit Zeitpunkt der Erstellung und letzten Änderung{'\n'}
        • ob eine Antwort für Grow Points zählt (automatische Regelprüfung auf unserem Server){'\n'}
        • bei „Brief an dich“: Text deines Briefs, gewählter Ankunftstag, Erstell- und Öffnungszeitpunkt{'\n'}
        Deine Antworten speichern wir auf unserem Server und zusätzlich auf deinem Gerät, damit du
        auch ohne Internet weiterschreiben kannst. Sie sind nur für dich sichtbar.{'\n'}
        Der Brief bleibt bis zum Ankunftstag versiegelt, auch die App zeigt ihn vorher nicht an. Er wird
        nicht von einer KI ausgewertet. Die Erinnerung zum Ankunftstag plant dein Gerät selbst, sie
        enthält keinen Briefinhalt.{'\n'}
        Die Sperre der Leitfragen nutzt Face ID, Touch ID oder deinen Gerätecode. Diese Prüfung
        erfolgt ausschließlich auf deinem Gerät; wir erhalten keine biometrischen Daten.{'\n\n'}
        <Text style={styles.subheading}>Bei Diktat und Vorlesen (Leitfragen):{'\n'}</Text>
        • Diktat: Nur wenn du auf „Einsprechen“ tippst und Mikrofon und Spracherkennung erlaubst,
        nimmt dein Gerät deine Sprache auf und wandelt sie in Text um. Dafür nutzt Grow die
        Spracherkennung deines Betriebssystems: unter iOS von Apple, unter Android von Google bzw.
        dem Anbieter deines Geräts. Die Audiodaten können dazu an diesen Anbieter übertragen und dort
        nach dessen Datenschutzbestimmungen verarbeitet werden. Grow erhält und speichert keine
        Audioaufnahmen, sondern nur den erkannten Text, wenn du deine Antwort speicherst.{'\n'}
        • Vorlesen: Das Szenario wird mit der Sprachausgabe deines Geräts vorgelesen. Dabei werden
        keine Daten an uns oder Dritte übertragen.{'\n\n'}
        <Text style={styles.subheading}>Bei Push-Benachrichtigungen:{'\n'}</Text>
        • gerätebezogener Push-Token, Plattform und App-Version (nur wenn du Benachrichtigungen erlaubst){'\n\n'}
        <Text style={styles.subheading}>Technische Daten:{'\n'}</Text>
        • Gerätetyp{'\n'}
        • Betriebssystem{'\n'}
        • IP-Adresse (gekürzt/anonymisiert, soweit möglich)
      </Text>
 
      <Text style={styles.heading}>3a. Gesundheits- und Fitnessdaten (Lauf-Tool)</Text>
      <Text style={styles.text}>
        <Text style={styles.subheading}>Welche Daten:{'\n'}</Text>
        Nur wenn du im Lauf-Tool „Verbinden" wählst und im Systemdialog von Apple Health (iOS)
        bzw. Health Connect (Android) zustimmst, liest Grow deine Läufe der letzten 30 Tage und
        alle neuen Läufe. Dabei werden ausschließlich gespeichert:{'\n'}
        • Start- und Endzeit{'\n'}
        • Dauer und Distanz{'\n'}
        • Name bzw. Kennung der App, die den Lauf aufgezeichnet hat (z. B. Strava){'\n\n'}
        Grow liest keine GPS-Strecken, keine Herzfrequenz und keine anderen Gesundheitsdaten.
        Grow schreibt keine Daten in Apple Health oder Health Connect.{'\n\n'}
        <Text style={styles.subheading}>Zweck:{'\n'}</Text>
        Anzeige deiner Läufe im Lauf-Tool, Wochenübersicht, Eintragen eines Laufs in deinen
        Trainingsplan und deine Statistiken in der App.{'\n\n'}
        <Text style={styles.subheading}>Rechtsgrundlage:{'\n'}</Text>
        Deine ausdrückliche Einwilligung (Art. 9 Abs. 2 lit. a i. V. m. Art. 6 Abs. 1 lit. a
        DSGVO).{'\n\n'}
        <Text style={styles.subheading}>Keine Weitergabe, keine Werbung:{'\n'}</Text>
        Deine Laufdaten werden nicht verkauft, nicht an Dritte weitergegeben, nicht für Werbung
        oder Tracking genutzt und nicht zum Trainieren von KI-Modellen verwendet. Die Daten
        werden nur bei unserem Hosting-Dienstleister gespeichert, der sie in unserem Auftrag
        verarbeitet. Die Nutzung von Daten aus Health Connect entspricht den
        Health-Connect-Berechtigungsrichtlinien einschließlich der Anforderungen an die
        eingeschränkte Nutzung (Limited Use).{'\n\n'}
        <Text style={styles.subheading}>Widerruf und Löschung:{'\n'}</Text>
        Du kannst die Freigabe jederzeit widerrufen: unter iOS in der Health-App (Profil → Apps
        → Grow), unter Android in den Health-Connect-Einstellungen oder im Lauf-Tool über
        „Verbindung verwalten". Danach liest Grow keine neuen Läufe mehr. Bereits übernommene
        Läufe bleiben gespeichert, bis du deinen Account löschst oder uns um Löschung bittest.
      </Text>

      <Text style={styles.heading}>3b. Werbung, Affiliate-Links und Premium</Text>
      <Text style={styles.text}>
        <Text style={styles.subheading}>Werbung im Feed:{'\n'}</Text>
        Im Feed zeigen wir in regelmäßigen Abständen einen als „Anzeige“ oder „Gesponsert“
        gekennzeichneten Beitrag. Mit Grow Premium siehst du keine Werbung.{'\n\n'}
        • Eigene Sponsor-Beiträge: Wir zählen pro Kampagne und Tag, wie oft sie angezeigt und
        angetippt wurde. Damit jede Person pro Tag nur einmal zählt, speichern wir dazu deine
        Nutzer-ID, die Kampagne und den Tag für rund fünf Wochen. Werbepartner erhalten nur die
        zusammengezählten Zahlen, nie deine Daten.{'\n'}
        • Google AdMob (Google Ireland Limited, Irland; Google LLC, USA): Füllt die übrigen
        Werbeplätze. Dabei verarbeitet Google Geräte- und Nutzungsdaten wie IP-Adresse,
        Werbe-ID (IDFA/GAID), Gerätetyp, Betriebssystem sowie Einblendungen und Klicks, um Anzeigen
        auszuliefern, zu messen und Betrug zu verhindern. In der EU fragen wir über die
        Einwilligungsplattform von Google (UMP) nach deiner Einwilligung. Personalisierte Werbung
        gibt es nur mit deiner Einwilligung (Art. 6 Abs. 1 lit. a DSGVO, § 25 Abs. 1 TDDDG) und
        unter iOS zusätzlich nur, wenn du das Tracking erlaubst (App-Tracking-Transparenz).
        Ohne Einwilligung zeigen wir nur nicht-personalisierte Werbung. Deine Auswahl kannst du
        jederzeit in den Einstellungen unter „Werbe-Einstellungen“ ändern. Wir lassen nur
        jugendfreie Anzeigen zu und schließen sensible Kategorien wie Alkohol, Glücksspiel,
        Dating und sexuelle Inhalte aus. Die Übermittlung in die USA erfolgt auf Grundlage des
        EU-US Data Privacy Framework bzw. der EU-Standardvertragsklauseln.{'\n'}
        • Wir geben keine Inhalte deiner Leitfragen, Chats, Trainings- oder Gesundheitsdaten an
        Werbenetzwerke weiter.{'\n\n'}
        <Text style={styles.subheading}>Amazon-Partnerprogramm:{'\n'}</Text>
        Als Amazon-Partner verdient Grow an qualifizierten Verkäufen. Einige Empfehlungen haben
        einen als „Anzeige · Affiliate-Link“ gekennzeichneten Link zu Amazon. Erst wenn du ihn
        antippst, öffnet sich Amazon (Amazon Europe Core S.à r.l., Luxemburg); ab dann gilt die
        Datenschutzerklärung von Amazon. Amazon erfährt über den Link, dass du von Grow kommst,
        aber nicht, wer du bei Grow bist. Wir zählen nur, wie oft ein Link pro Tag angetippt wurde,
        ohne Bezug zu deiner Person. Für dich ändert sich der Preis nicht.{'\n\n'}
        <Text style={styles.subheading}>Grow Premium (Abo):{'\n'}</Text>
        Die Zahlung wickelt ausschließlich Apple (App Store) bzw. Google (Google Play) ab. Wir
        erhalten keine Zahlungsdaten. Für die Verwaltung der Abos nutzen wir RevenueCat
        (RevenueCat, Inc., USA). Übermittelt werden deine Grow-Nutzer-ID, die gekauften Produkte,
        Kauf- und Ablaufzeitpunkte sowie Transaktionskennungen des Stores. Wir speichern, ob und
        bis wann du Premium hast, und ein Protokoll der Abo-Ereignisse, solange dein Account
        besteht. Rechtsgrundlage ist die Vertragserfüllung (Art. 6 Abs. 1 lit. b DSGVO). Die
        Übermittlung in die USA erfolgt auf Grundlage der EU-Standardvertragsklauseln.{'\n'}
        Wichtig: Wenn du deinen Grow-Account löschst, endet dein Abo nicht automatisch. Kündige es
        bitte vorher in den Abo-Einstellungen deines App-Store- bzw. Google-Play-Kontos.
      </Text>

      <Text style={styles.heading}>3c. KI Mentor (Teil von Grow Premium)</Text>
      <Text style={styles.text}>
        <Text style={styles.subheading}>Was passiert:{'\n'}</Text>
        Der KI Mentor ist ein Chat mit einer künstlichen Intelligenz. Er steht nur mit Grow Premium
        zur Verfügung und erst, nachdem du im Mentor ausdrücklich eingewilligt hast.{'\n\n'}
        <Text style={styles.subheading}>Welche Daten:{'\n'}</Text>
        • deine Nachrichten an den Mentor und seine Antworten{'\n'}
        • Erinnerungen, die der Mentor sich merkt (du siehst und löschst sie unter „Was der Mentor
        über mich weiß“){'\n'}
        • für die Antwort nötige Daten aus deinen Tools: Gewohnheiten, To-dos, Ziele, Termine,
        Trainingsdaten, Affirmationen und Leitfragen. Journal und Notizen nur, wenn du das extra
        erlaubst{'\n'}
        • deine Bewertungen von Antworten (Daumen hoch/runter) und der gewählte Stil{'\n\n'}
        <Text style={styles.subheading}>Empfänger:{'\n'}</Text>
        Zur Beantwortung übermitteln wir diese Daten an Anthropic (Anthropic PBC, USA) als
        Auftragsverarbeiter. Anthropic nutzt die Daten nicht zum Training seiner Modelle. Die
        Übermittlung in die USA erfolgt auf Grundlage der EU-Standardvertragsklauseln. Dein Name
        und deine E-Mail-Adresse werden nicht übermittelt.{'\n\n'}
        <Text style={styles.subheading}>Rechtsgrundlage:{'\n'}</Text>
        Deine ausdrückliche Einwilligung (Art. 6 Abs. 1 lit. a und Art. 9 Abs. 2 lit. a DSGVO, da
        Trainings- und Gesundheitsangaben enthalten sein können). Du kannst sie im Mentor jederzeit
        widerrufen; danach übermitteln wir nichts mehr.{'\n\n'}
        <Text style={styles.subheading}>Wochenreview:{'\n'}</Text>
        Mit Premium erstellt der Mentor einmal pro Woche ein kurzes Review deiner Woche. Du kannst
        das jederzeit abschalten.{'\n\n'}
        <Text style={styles.subheading}>Wichtig:{'\n'}</Text>
        Der Mentor ersetzt keine ärztliche, therapeutische, rechtliche oder finanzielle Beratung.
        Änderungen an deinen Daten schlägt er nur vor; sie passieren erst nach deiner Bestätigung.
        Gesprächsinhalte nutzen wir nie für Werbung.
      </Text>

      <Text style={styles.heading}>4. Zweck der Datenverarbeitung</Text>
      <Text style={styles.text}>
        • Bereitstellung und Betrieb der App{'\n'}
        • Verbesserung der Inhalte und Nutzererfahrung{'\n'}
        • Personalisierung von Inhalten{'\n'}
        • Bereitstellung der Community (Freunde, Chats, Gruppen) und von Push-Benachrichtigungen{'\n'}
        • Bereitstellung der Leitfragen und des „Briefs an dich“ sowie Vergabe von Grow Points für ehrliche Antworten{'\n'}
        • Moderation von Meldungen und Schutz vor Missbrauch{'\n'}
        • automatische Prüfung von Fotos, Vorschaubildern und Texten in Beiträgen, Stories und Kommentaren auf verbotene Inhalte; Videos prüft zusätzlich ein Mensch vor der Veröffentlichung{'\n'}
        • Gewährleistung der Sicherheit der Plattform{'\n'}
        • Finanzierung der App über Werbung, Affiliate-Links und Grow Premium (siehe 3b){'\n'}
        • Bereitstellung des KI Mentors (siehe 3c){'\n'}
        • Erkennen und Beheben von Abstürzen und Fehlern
      </Text>
 
      <Text style={styles.heading}>5. Rechtsgrundlagen der Verarbeitung</Text>
      <Text style={styles.text}>
        • Ihrer Einwilligung (Art. 6 Abs. 1 lit. a DSGVO){'\n'}
        • zur Vertragserfüllung (Art. 6 Abs. 1 lit. b DSGVO){'\n'}
        • berechtigtem Interesse (Art. 6 Abs. 1 lit. f DSGVO)
      </Text>
 
      <Text style={styles.heading}>6. Speicherung und Löschung der Daten</Text>
      <Text style={styles.text}>
        Ihre personenbezogenen Daten werden nur so lange gespeichert, wie dies für die jeweiligen
        Zwecke erforderlich ist. Sie können jederzeit die Löschung Ihres Accounts und Ihrer Daten
        verlangen.{'\n\n'}
        • Community-Daten (Freundschaften, Chats, Nachrichten) speichern wir, bis du deinen
        Account löschst; sie werden dann automatisch mitgelöscht.{'\n'}
        • Gelöschte Nachrichten werden sofort unkenntlich gemacht.{'\n'}
        • Meldungen bewahren wir zur Moderation bis zu 12 Monate nach ihrer Bearbeitung auf.{'\n'}
        • Push-Tokens löschen wir beim Logout und wenn ein Gerät nicht mehr erreichbar ist.{'\n'}
        • Beiträge, Stories, Highlights, Likes, Kommentare und Follows speichern wir, bis du sie
        löschst oder deinen Account löschst. Stories sind nach 24 Stunden nur noch in deinem Archiv
        sichtbar. Beim Löschen deines Accounts entfernen wir auch alle deine Fotos und Videos aus
        unserem Speicher.{'\n'}
        • Antworten auf die Leitfragen speichern wir, bis du sie änderst oder deinen Account löschst.
        Briefe an dich speichern wir, bis du sie löschst oder deinen Account löschst.{'\n'}
        • Protokolle der Inhaltsprüfung bewahren wir zur Nachvollziehbarkeit bis zur Löschung des
        Inhalts bzw. deines Accounts auf.{'\n'}
        • Chats mit dem KI Mentor und seine Erinnerungen speichern wir, bis du sie löschst, deine
        Einwilligung widerrufst oder deinen Account löschst.{'\n'}
        • Absturzberichte löscht Sentry nach 90 Tagen.
      </Text>
 
      <Text style={styles.heading}>7. Weitergabe von Daten</Text>
      <Text style={styles.text}>
        Eine Weitergabe Ihrer personenbezogenen Daten an Dritte erfolgt grundsätzlich nicht,
        es sei denn:{'\n'}
        • Sie haben ausdrücklich eingewilligt{'\n'}
        • Es besteht eine gesetzliche Verpflichtung{'\n'}
        • Es ist zur technischen Bereitstellung der App notwendig (z. B. Hosting-Dienstleister){'\n\n'}
        Für die technische Bereitstellung setzen wir folgende Dienstleister ein:{'\n'}
        • Supabase (Datenbank und Anmeldung){'\n'}
        • Railway (Betrieb unseres Servers){'\n'}
        • Cloudflare R2 (Speicherung von Videos, Fotos und Vorschaubildern, Rechenzentrum in der EU){'\n'}
        • OpenAI (OpenAI, L.L.C., USA) für die automatische Inhaltsprüfung (Moderation-Schnittstelle).
        Übermittelt werden die zu prüfenden Fotos bzw. Vorschaubilder (über einen kurzlebigen Link)
        und Texte von Beiträgen, Stories und Kommentaren, nicht aber dein Name oder deine
        E-Mail-Adresse. OpenAI nutzt diese Daten nach eigenen Angaben nicht zum Training und
        speichert sie höchstens 30 Tage zur Missbrauchserkennung. Die Übermittlung in die USA
        erfolgt auf Grundlage der EU-Standardvertragsklauseln bzw. des EU-US Data Privacy
        Framework. Rechtsgrundlage ist unser berechtigtes Interesse an einer sicheren Community
        (Art. 6 Abs. 1 lit. f DSGVO).{'\n'}
        • Expo Push Service (650 Industries, Inc., USA) für Push-Benachrichtigungen. Expo gibt die
        Benachrichtigung an Apple (APNs) bzw. Google (Firebase Cloud Messaging) weiter. Übermittelt
        werden der Push-Token sowie Titel und Text der Benachrichtigung (z. B. Absendername und eine
        Nachrichtenvorschau). Du kannst Benachrichtigungen jederzeit in den Einstellungen deines
        Geräts deaktivieren.{'\n'}
        • Sentry (Functional Software, Inc., USA) für Absturz- und Fehlerberichte. Übermittelt
        werden technische Daten wie Gerätetyp, Betriebssystem, App-Version und der Fehlerverlauf,
        ohne Namen, E-Mail-Adresse oder Inhalte. Die Daten werden in der EU gespeichert; für einen
        Zugriff aus den USA gelten die EU-Standardvertragsklauseln. Rechtsgrundlage ist unser berechtigtes Interesse an einer
        stabilen App (Art. 6 Abs. 1 lit. f DSGVO).{'\n'}
        • Anthropic (Anthropic PBC, USA) für den KI Mentor, siehe 3c.{'\n'}
        • Google AdMob (Werbung), RevenueCat (Abo-Verwaltung) und Amazon (Partnerprogramm), siehe 3b.
      </Text>
 
      <Text style={styles.heading}>8. Rechte der Nutzer</Text>
      <Text style={styles.text}>
        Sie haben jederzeit das Recht:{'\n'}
        • Auskunft über Ihre gespeicherten Daten zu erhalten{'\n'}
        • Berichtigung unrichtiger Daten zu verlangen{'\n'}
        • Löschung Ihrer Daten zu verlangen{'\n'}
        • Einschränkung der Verarbeitung zu verlangen{'\n'}
        • Ihre Einwilligung jederzeit zu widerrufen
      </Text>
 
      <Text style={styles.heading}>9. Datensicherheit</Text>
      <Text style={styles.text}>
        Wir verwenden geeignete technische und organisatorische Sicherheitsmaßnahmen, um Ihre
        Daten gegen Manipulation, Verlust oder unbefugten Zugriff zu schützen.{'\n'}
        • Verschlüsselte Datenübertragung (HTTPS){'\n'}
        • Sichere Speicherung von Passwörtern
      </Text>
 
      <Text style={styles.heading}>10. Nutzung von Inhalten (Videos)</Text>
      <Text style={styles.text}>
        Die in der App dargestellten Inhalte stammen entweder von uns selbst oder von Creatorn,
        die der Nutzung ihrer Inhalte zugestimmt haben.
      </Text>
 
      <Text style={styles.heading}>11. Änderungen dieser Datenschutzerklärung</Text>
      <Text style={styles.text}>
        Wir behalten uns vor, diese Datenschutzerklärung bei Bedarf anzupassen, um sie an aktuelle
        rechtliche Anforderungen oder Änderungen unserer Leistungen anzupassen.{'\n\n'}
        Stand: Dezember 2026
      </Text>
 
      <Text style={styles.heading}>12. Kontakt</Text>
      <Text style={styles.text}>
        Bei Fragen zum Datenschutz, für Support und für Meldungen aus der Community erreichen Sie
        uns jederzeit:{'\n'}
        E-Mail: {SUPPORT_EMAIL}
      </Text>
 
      {/* Nutzerrechte */}
      <Text style={[styles.title, { marginTop: sv(40) }]}>DEINE RECHTE</Text>
 
      <Text style={styles.text}>
        Wir legen großen Wert auf Transparenz und geben dir jederzeit die Kontrolle über deine
        Daten.
      </Text>
 
      <Text style={styles.heading}>1. Recht auf Auskunft</Text>
      <Text style={styles.text}>
        Du hast das Recht zu erfahren, welche personenbezogenen Daten wir über dich speichern.
        Dazu gehören insbesondere:{'\n'}
        • deine E-Mail-Adresse{'\n'}
        • dein Benutzername{'\n'}
        • deine Aktivitäten innerhalb der App (z. B. angesehene Inhalte)
      </Text>
 
      <Text style={styles.heading}>2. Recht auf Berichtigung</Text>
      <Text style={styles.text}>
        Sollten deine Daten nicht korrekt sein, hast du das Recht, diese berichtigen zu lassen
        (z. B. falscher Benutzername, veraltete E-Mail-Adresse).
      </Text>
 
      <Text style={styles.heading}>3. Recht auf Löschung</Text>
      <Text style={styles.text}>
        Du hast jederzeit das Recht, die Löschung deiner personenbezogenen Daten zu verlangen.
        Dies beinhaltet die vollständige Löschung deines Accounts und aller gespeicherten Daten.
      </Text>
 
      <Text style={styles.heading}>4. Recht auf Einschränkung der Verarbeitung</Text>
      <Text style={styles.text}>
        Du hast das Recht, die Verarbeitung deiner Daten einschränken zu lassen, wenn du die
        Richtigkeit der Daten bestreitest oder die Verarbeitung unrechtmäßig ist.
      </Text>
 
      <Text style={styles.heading}>5. Recht auf Datenübertragbarkeit</Text>
      <Text style={styles.text}>
        Du hast das Recht, deine Daten in einem strukturierten, gängigen Format zu erhalten
        (z. B. Export deiner Account-Daten).
      </Text>
 
      <Text style={styles.heading}>6. Recht auf Widerruf deiner Einwilligung</Text>
      <Text style={styles.text}>
        Wenn du der Verarbeitung deiner Daten zugestimmt hast, kannst du diese Einwilligung
        jederzeit widerrufen. Der Widerruf gilt für die Zukunft.
      </Text>
 
      <Text style={styles.heading}>7. Beschwerderecht</Text>
      <Text style={styles.text}>
        Du hast das Recht, dich bei einer Datenschutzaufsichtsbehörde zu beschweren, wenn du der
        Ansicht bist, dass die Verarbeitung deiner Daten gegen geltendes Recht verstößt.
      </Text>
 
      <Text style={styles.heading}>Datenverwaltung in der App</Text>
      <Text style={styles.text}>
        Du kannst folgende Funktionen direkt in der App nutzen:{'\n'}
        • Änderung deiner E-Mail-Adresse{'\n'}
        • Änderung deines Benutzernamens{'\n'}
        • Löschen deines Accounts (Profil → Einstellungen → Konto löschen)
      </Text>
 
      <Text style={styles.heading}>Kontakt für Datenschutzanfragen</Text>
      <Text style={styles.text}>
        Für alle Anfragen zu deinen Daten kannst du uns jederzeit kontaktieren:{'\n'}
        E-Mail: {SUPPORT_EMAIL}{'\n\n'}
        Für bestimmte Anfragen (z. B. Datenauskunft oder Datenübertragbarkeit) kann es
        erforderlich sein, dass du uns direkt kontaktierst. Wir bearbeiten solche Anfragen
        zeitnah im Rahmen der gesetzlichen Vorgaben.
      </Text>
    </ScrollView>
  );
}
 
const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.black,
  },
  content: {
    padding: s(20),
    paddingTop: sv(70),
    paddingBottom: sv(50),
  },
  title: {
    color: COLORS.paleGold,
    fontSize: sf(24),
    fontWeight: '700',
    marginBottom: sv(20),
  },
  heading: {
    color: COLORS.softGold,
    fontSize: sf(16),
    fontWeight: '700',
    marginTop: sv(16),
    marginBottom: sv(6),
  },
  subheading: {
    color: COLORS.softGold,
    fontWeight: '600',
  },
  text: {
    color: COLORS.textMuted,
    fontSize: sf(14),
    lineHeight: sf(22),
    marginBottom: 30,
  },
});