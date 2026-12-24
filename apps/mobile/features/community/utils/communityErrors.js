const MESSAGES = {
  TEEN_SETTING_LOCKED: 'Unter 16 bleibt diese Schutzeinstellung an, so wie bei Teen-Konten üblich.',
  RATE_LIMITED: 'Zu viele Anfragen. Bitte warte kurz und versuch es erneut.',
  USER_NOT_FOUND: 'Diese Person wurde nicht gefunden.',
  USERNAME_AMBIGUOUS: 'Mehrere Personen passen zu diesem Namen. Bitte wähle sie in der Suche aus.',
  FRIEND_REQUEST_NOT_FOUND: 'Diese Anfrage gibt es nicht mehr.',
  FRIENDSHIP_CONFLICT: 'Ihr seid schon befreundet oder es gibt bereits eine Anfrage.',
  NOT_FRIENDS: 'Das geht nur mit Freunden.',
  MESSAGES_NOT_ALLOWED: 'Diese Person nimmt gerade keine Nachrichten an.',
  MESSAGE_REQUEST_LIMIT: 'Du kannst weiterschreiben, sobald deine Anfrage angenommen ist.',
  STORY_REPLIES_OFF: 'Diese Person hat Antworten auf ihre Stories eingeschränkt.',
  MESSAGE_REQUEST_NOT_FOUND: 'Diese Anfrage gibt es nicht mehr.',
  // S17b: story stickers
  MENTION_NOT_ALLOWED: 'Diese Person kannst du hier nicht erwähnen. In Enge-Freunde-Stories gehen nur Personen von deiner Liste.',
  STICKER_NOT_FOUND: 'Diesen Sticker gibt es in der Story nicht mehr.',
  ALREADY_VOTED: 'Du hast schon abgestimmt.',
  ANSWER_LIMIT: 'Du hast schon 3 Antworten auf diese Frage geschickt.',
  ANSWER_NOT_FOUND: 'Diese Antwort gibt es nicht mehr.',
  USER_BLOCKED: 'Mit dieser Person kannst du gerade nicht interagieren.',
  GROUP_MEMBER_LIMIT: 'Eine Gruppe kann höchstens 20 Mitglieder haben.',
  CONVERSATION_FORBIDDEN: 'Das dürfen nur Admins der Gruppe.',
  CONVERSATION_NOT_FOUND: 'Diesen Chat gibt es nicht mehr oder du bist kein Mitglied mehr.',
  MESSAGE_NOT_FOUND: 'Diese Nachricht gibt es nicht mehr.',
  EDIT_WINDOW_OVER: 'Nachrichten lassen sich nur 15 Minuten nach dem Senden bearbeiten.',
  CHAT_PIN_LIMIT: 'Du kannst bis zu 3 Chats anpinnen.',
  CHAT_IMAGE_UNUSABLE: 'Ein Foto konnte nicht verwendet werden. Tippe auf die Nachricht, um es erneut zu senden.',
  CHAT_VOICE_UNUSABLE: 'Die Sprachnachricht konnte nicht verwendet werden. Tippe auf die Nachricht, um es erneut zu versuchen.',
  GIF_UNAVAILABLE: 'GIFs sind gerade nicht verfügbar. Bitte versuch es später erneut.',
  GIF_NOT_ALLOWED: 'Dieses GIF kann nicht gesendet werden.',
  NOTE_NOT_FOUND: 'Diese Notiz ist nicht mehr verfügbar.',
  NOTE_NOT_ALLOWED: 'Diese Notiz kann so nicht geteilt werden. Links und bestimmte Wörter sind nicht erlaubt.',
  MEDIA_AUDIO_TOO_LONG: 'Sprachnachrichten dürfen höchstens 10 Minuten lang sein.',
  SCHEDULED_MESSAGE_NOT_FOUND: 'Diese geplante Nachricht wurde schon gesendet oder gelöscht.',
  SCHEDULED_MESSAGE_LIMIT: 'Du hast schon 50 geplante Nachrichten. Lösche eine, um eine neue zu planen.',
  VIDEO_NOT_FOUND: 'Dieses Video ist nicht mehr verfügbar.',
  COMMUNITY_TERMS_REQUIRED: 'Bitte akzeptiere zuerst die Community-Richtlinien.',
  COMMUNITY_SUSPENDED: 'Dein Community-Zugang ist vorübergehend gesperrt.',
  FOLLOW_REQUEST_NOT_FOUND: 'Diese Follow-Anfrage gibt es nicht mehr.',
  FOLLOWER_NOT_FOUND: 'Diese Person folgt dir nicht mehr.',
  PROFILE_PRIVATE: 'Dieses Profil ist privat.',
  POST_NOT_FOUND: 'Dieser Beitrag ist nicht mehr verfügbar.',
  POST_MEDIA_INVALID: 'Ein Bild konnte nicht verwendet werden. Bitte wähle es neu aus.',
  STORY_NOT_FOUND: 'Diese Story ist nicht mehr verfügbar.',
  HIGHLIGHT_NOT_FOUND: 'Dieses Highlight gibt es nicht mehr.',
  MEDIA_STORAGE_UNAVAILABLE: 'Hochladen ist gerade nicht möglich. Bitte versuch es später erneut.',
  MEDIA_UPLOAD_INVALID: 'Die Datei ist beschädigt oder kein unterstütztes Format.',
  MEDIA_UPLOAD_EXPIRED: 'Der Upload hat zu lange gedauert. Bitte versuch es erneut.',
  MEDIA_UPLOAD_MISSING: 'Der Upload ist nicht angekommen. Bitte versuch es erneut.',
  MEDIA_UPLOAD_FAILED: 'Das Hochladen hat nicht geklappt. Bitte prüfe deine Verbindung.',
  MEDIA_UNSUPPORTED: 'Dieses Format wird nicht unterstützt.',
  MEDIA_TOO_LARGE: 'Die Datei ist zu groß.',
  MEDIA_BLOCKED: 'Dieser Inhalt verstößt gegen die Community-Regeln und kann nicht geteilt werden.',
  // C2: challenges
  CHALLENGE_NOT_FOUND: 'Diese Challenge gibt es nicht mehr.',
  CHALLENGE_ENDED: 'Diese Challenge ist vorbei oder wurde abgesagt.',
  CHALLENGE_INVITE_NOT_ALLOWED: 'Du kannst nur Freunde einladen.',
  CHALLENGE_LIMIT: 'Du hast schon 10 laufende Challenges erstellt. Warte, bis eine endet.',
  CHALLENGE_START_INVALID: 'Der Start muss innerhalb der nächsten 14 Tage liegen.',
  CHALLENGE_FULL: 'Eine Challenge hat höchstens 20 Personen.',
  CHALLENGE_CANCEL_NOT_ALLOWED: 'Nur wer die Challenge erstellt hat, kann sie absagen.',
  CHALLENGE_ALREADY_STARTED: 'Die Challenge hat schon begonnen.',
  FORBIDDEN: 'Das ist hier nicht möglich.',
  NOT_FOUND: 'Die Community ist gerade nicht verfügbar.',
  VALIDATION_ERROR: 'Bitte prüfe deine Eingabe.',
  API_NETWORK_ERROR: 'Keine Verbindung. Bitte prüfe dein Internet.',
  API_SESSION_MISSING: 'Bitte melde dich erneut an.',
  API_URL_MISSING: 'Die Community ist in dieser Version nicht eingerichtet.',
  API_URL_INVALID: 'Die Community ist in dieser Version nicht eingerichtet.',
};

const FALLBACK = 'Etwas ist schiefgelaufen. Bitte versuch es erneut.';

export function getCommunityErrorMessage(error, fallback = FALLBACK) {
  const code = error?.code;
  if (typeof code === 'string' && MESSAGES[code]) {
    return MESSAGES[code];
  }
  return fallback;
}

/** The API answers 404 NOT_FOUND on every community route while the kill switch is off. */
export function isCommunityUnavailableError(error) {
  return error?.status === 404 && error?.code === 'NOT_FOUND';
}
