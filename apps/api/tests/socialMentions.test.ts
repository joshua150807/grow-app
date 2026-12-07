import { describe, expect, it } from 'vitest';
import { extractMentions, MAX_MENTIONS_PER_TEXT } from '../src/modules/social/mentions.js';

describe('extractMentions (S20)', () => {
  it('finds unique, lower-cased @names and ignores e-mail addresses', () => {
    expect(extractMentions('@Alpha mit @bravo_1 und @alpha. Mail: x@bravo.de, (@charlie)')).toEqual(['alpha', 'bravo_1', 'charlie']);
  });

  it('ignores too short names and trailing punctuation', () => {
    expect(extractMentions('@ab @abc... @a.b.c!')).toEqual(['abc', 'a.b.c']);
    expect(extractMentions('')).toEqual([]);
    expect(extractMentions('@@double')).toEqual([]);
  });

  it('stops after the limit', () => {
    const text = Array.from({ length: 15 }, (_, index) => `@user${index}`).join(' ');
    expect(extractMentions(text)).toHaveLength(MAX_MENTIONS_PER_TEXT);
  });
});
