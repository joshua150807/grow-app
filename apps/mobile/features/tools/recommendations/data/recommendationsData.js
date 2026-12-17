// Kuratierte Grow-Empfehlungen (statisch, rein clientseitig).
//
// Felder pro Eintrag:
// - id:           stabil halten – gemerkte/erledigte Einträge werden per ID lokal gespeichert
// - type:         'book' | 'podcast' | 'youtube' | 'doku' | 'product'
// - growScore:    redaktionelle Bewertung des Grow-Teams (0–10)
// - badge:        kurzes Label, z. B. 'Klassiker'
// - featured:     erscheint in „Heute empfohlen“
// - coverTone:    Farbschema für das generierte Platzhalter-Cover (siehe COVER_TONES)
// - image:        optional, echtes Cover (require(...) oder { uri }) – ersetzt das Platzhalter-Cover
// - originalTitle: optional, Originaltitel bei deutschen Ausgaben (wird klein angezeigt)
// - shop:         bleibt null. Kauf-Links (Amazon-Partnerprogramm) liefert das Backend
//                 (GET /v1/recommendations/shop-links, Schalter AFFILIATE_ENABLED), damit Partner-Tag
//                 und Produkte ohne App-Update gepflegt werden. Zuordnung:
//                 apps/api/src/modules/affiliate/recommendationShopLinks.ts

import { BOOKS } from './items/books';
import { PODCASTS } from './items/podcasts';
import { VIDEOS } from './items/videos';
import { DOCS } from './items/docs';
import { PRODUCTS } from './items/products';

export const RECOMMENDATION_TYPES = [
  {
    key: 'book',
    label: 'Bücher',
    tileLabel: 'Bücher',
    tagline: 'Wissen, das bleibt',
    railTitle: 'Beliebte Bücher',
    icon: 'book',
    coverShape: 'portrait',
  },
  {
    key: 'podcast',
    label: 'Podcasts',
    tileLabel: 'Podcasts',
    tagline: 'Inspiration für unterwegs',
    railTitle: 'Inspirierende Podcasts',
    icon: 'mic',
    coverShape: 'square',
  },
  {
    key: 'youtube',
    label: 'YouTube',
    tileLabel: 'YouTube',
    tagline: 'Lehrreiche Videos',
    railTitle: 'YouTube-Videos',
    icon: 'logo-youtube',
    coverShape: 'landscape',
  },
  {
    key: 'doku',
    label: 'Dokus',
    tileLabel: 'Dokus',
    tagline: 'Geschichten, die antreiben',
    railTitle: 'Dokus & Filme',
    icon: 'film',
    coverShape: 'landscape',
  },
  {
    key: 'product',
    label: 'Produkte',
    tileLabel: 'Produkte',
    tagline: 'Tools, die dich voranbringen',
    railTitle: 'Empfohlene Produkte',
    icon: 'bag-handle',
    coverShape: 'square',
  },
];

// Themen-Filter: fassen die freien Kategorien der Einträge zu wenigen Themen zusammen.
// Neue Kategorie? Hier einem Thema zuordnen (ein Test prüft, dass keine Kategorie fehlt).
export const RECOMMENDATION_TOPICS = [
  {
    key: 'mindset',
    label: 'Mindset',
    icon: 'bulb-outline',
    categories: [
      'Mindset', 'Growth Mindset', 'Selbstbild', 'Identität', 'Mentale Stärke', 'Sport & Mindset', 'Persönlichkeit',
      'Psychologie', 'Philosophie', 'Lebensweg', 'Lebensstrategie', 'Verantwortung',
    ],
  },
  {
    key: 'discipline',
    label: 'Disziplin & Fokus',
    icon: 'flash-outline',
    categories: [
      'Disziplin', 'Gewohnheiten', 'Prokrastination', 'Fokus', 'Mut & Fokus', 'Produktivität', 'Planung', 'Leistung',
      'Performance', 'Meisterschaft',
    ],
  },
  {
    key: 'finance',
    label: 'Finanzen',
    icon: 'cash-outline',
    categories: ['Finanzen', 'Investieren', 'Börse', 'Vermögen'],
  },
  {
    key: 'business',
    label: 'Business',
    icon: 'briefcase-outline',
    categories: ['Business', 'Unternehmertum', 'Verkauf', 'Strategie', 'Führung'],
  },
  {
    key: 'health',
    label: 'Gesundheit & Fitness',
    icon: 'barbell-outline',
    categories: ['Gesundheit', 'Fitness'],
  },
  {
    key: 'learning',
    label: 'Lernen & Denken',
    icon: 'school-outline',
    categories: [
      'Lernen', 'Denken & Lernen', 'Gehirn & Lernen', 'Gehirn & Motivation', 'Entscheidungen', 'Technologie',
      'Digitales Leben',
    ],
  },
  {
    key: 'communication',
    label: 'Kommunikation',
    icon: 'chatbubbles-outline',
    categories: ['Kommunikation', 'Beziehungen', 'Gespräche'],
  },
];

export const RECOMMENDATIONS = [...BOOKS, ...PODCASTS, ...VIDEOS, ...DOCS, ...PRODUCTS];
