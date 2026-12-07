import type { AnswerKind, AnswerQualityInput, AnswerQualityResult } from './answerQualityEvaluator.js';

/**
 * Free, deterministic checks that catch low-effort answers written only to farm points:
 * too short, "1" or "...", keyboard mashing, copy of the question, the same text pasted everywhere.
 * It does not judge whether an answer is "good" – only whether it is an honest attempt.
 */

type Thresholds = { minChars: number; minWords: number };

const THRESHOLDS: Record<AnswerKind, Thresholds> = {
  leitfragen: { minChars: 40, minWords: 7 },
  feedback: { minChars: 20, minWords: 4 },
};

const RELAXED: Thresholds = { minChars: 8, minWords: 2 };

const VOWELS = new Set('aeiouyäöüáàâéèêíìîóòôúùû');

export function normalizeText(value: string): string {
  return value.normalize('NFC').replace(/\s+/g, ' ').trim();
}

function words(text: string): string[] {
  return text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 0);
}

function trigrams(text: string): Set<string> {
  const compact = ` ${words(text).join(' ')} `;
  const result = new Set<string>();
  for (let index = 0; index + 3 <= compact.length; index += 1) result.add(compact.slice(index, index + 3));
  return result;
}

/** Jaccard similarity of character trigrams, 0 … 1. */
export function similarity(left: string, right: string): number {
  const a = trigrams(left);
  const b = trigrams(right);
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const gram of a) if (b.has(gram)) shared += 1;
  return shared / (a.size + b.size - shared);
}

function letterStats(text: string) {
  let letters = 0;
  let vowels = 0;
  let visible = 0;
  for (const char of text.toLowerCase()) {
    if (/\s/.test(char)) continue;
    visible += 1;
    if (/\p{L}/u.test(char)) {
      letters += 1;
      if (VOWELS.has(char)) vowels += 1;
    }
  }
  return { letters, vowels, visible };
}

/** Share of words (≥ 4 letters) without any vowel or with ≥ 5 consonants in a row, e.g. "sdfghj". */
function mashedWordRatio(tokens: string[]): number {
  const candidates = tokens.filter((word) => /^\p{L}+$/u.test(word) && word.length >= 4);
  if (candidates.length === 0) return 0;
  const mashed = candidates.filter((word) => {
    const chars = [...word];
    if (!chars.some((char) => VOWELS.has(char))) return true;
    let run = 0;
    for (const char of chars) {
      run = VOWELS.has(char) ? 0 : run + 1;
      // German has "schst"/"rschst" (5–6); 7+ consonants in a row is not a real word.
      if (run >= 7) return true;
    }
    return false;
  });
  return mashed.length / candidates.length;
}

export function evaluateAnswerByRules(input: AnswerQualityInput): AnswerQualityResult {
  const text = normalizeText(input.answer ?? '');
  const { minChars, minWords } = input.relaxedLength ? RELAXED : THRESHOLDS[input.kind];
  const tokens = words(text);
  const reject = (reason: string, score = 0): AnswerQualityResult => ({
    verdict: 'reject', score, reasons: [reason], source: 'rules',
  });

  if (text.length < minChars || tokens.length < minWords) return reject('too_short');
  if (/(.)\1{5,}/u.test(text)) return reject('repeated_characters');

  const { letters, vowels, visible } = letterStats(text);
  if (visible === 0 || letters / visible < 0.6) return reject('not_enough_letters');

  const uniqueRatio = new Set(tokens).size / tokens.length;
  if (uniqueRatio < 0.4) return reject('repetitive_words');

  const vowelRatio = letters === 0 ? 0 : vowels / letters;
  if (vowelRatio < 0.2 || vowelRatio > 0.7) return reject('keyboard_mash');

  const mashed = mashedWordRatio(tokens);
  if (mashed >= 0.3) return reject('keyboard_mash');

  if (input.questionText && similarity(text, input.questionText) >= 0.6) return reject('copy_of_question');

  for (const other of input.otherAnswers ?? []) {
    const normalizedOther = normalizeText(other);
    if (normalizedOther.length > 0 && similarity(text, normalizedOther) >= 0.8) return reject('duplicate_answer');
  }

  // Soft signals: plausible but suspicious -> let the optional AI (or the fallback) decide.
  const softReasons: string[] = [];
  if (uniqueRatio < 0.5) softReasons.push('low_word_variety');
  if (mashed >= 0.15) softReasons.push('some_mashed_words');
  if (vowelRatio < 0.27 || vowelRatio > 0.6) softReasons.push('unusual_letter_mix');
  const averageWordLength = tokens.reduce((sum, word) => sum + word.length, 0) / tokens.length;
  if (averageWordLength < 2.8 || averageWordLength > 12) softReasons.push('unusual_word_length');
  if (text.length < minChars * 1.25) softReasons.push('borderline_length');
  if (input.questionText && similarity(text, input.questionText) >= 0.4) softReasons.push('close_to_question');

  if (softReasons.length >= 2) {
    return { verdict: 'uncertain', score: 0.5, reasons: softReasons, source: 'rules' };
  }
  return { verdict: 'approve', score: softReasons.length === 0 ? 1 : 0.8, reasons: softReasons, source: 'rules' };
}
