import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import { createAgeRequirement } from '../src/modules/age/ageRequirement.js';
import { createTeenGuard, looseningTeenSettings } from '../src/modules/age/teenProtection.js';
import { createPresenceService } from '../src/modules/community/presenceService.js';
import type { PresenceRepository } from '../src/modules/community/presenceRepository.js';

const userId = '11111111-1111-4111-8111-111111111111';

describe('teen protections', () => {
  it('finds only changes that loosen a protection', () => {
    expect(looseningTeenSettings({ is_private: true, message_permission: 'friends', story_replies: 'off', tag_permission: 'following', allow_suggestions: false })).toEqual([]);
    expect(looseningTeenSettings({ is_private: false, message_permission: 'everyone', story_replies: 'everyone', tag_permission: 'everyone', allow_suggestions: true }))
      .toEqual(['is_private', 'message_permission', 'story_replies', 'tag_permission', 'allow_suggestions']);
  });

  it('blocks loosening under 16 only', async () => {
    const guardFor = (age: number | null, declared = true) => createTeenGuard(async () => ({ declared, age }));
    await expect(guardFor(15).assertAllowed(userId, { is_private: false })).rejects.toMatchObject({
      statusCode: 403, code: 'TEEN_SETTING_LOCKED', details: { settings: ['is_private'], unlock_age: 16 },
    });
    await expect(guardFor(15).assertAllowed(userId, { is_private: true })).resolves.toBeUndefined();
    await expect(guardFor(16).assertAllowed(userId, { message_permission: 'everyone' })).resolves.toBeUndefined();
    await expect(guardFor(30).assertAllowed(userId, { allow_suggestions: true })).resolves.toBeUndefined();
    await expect(guardFor(null, false).assertAllowed(userId, { is_private: false })).resolves.toBeUndefined();
  });

  it('chat settings refuse a locked change before writing', async () => {
    const repository = { updateSettings: vi.fn() } as unknown as PresenceRepository;
    const service = createPresenceService(repository, createTeenGuard(async () => ({ declared: true, age: 14 })));
    await expect(service.updateSettings({ id: userId, email: null, role: 'authenticated' }, { message_permission: 'everyone' }))
      .rejects.toMatchObject({ code: 'TEEN_SETTING_LOCKED' });
    expect(repository.updateSettings).not.toHaveBeenCalled();
  });
});

describe('feature age requirement (mentor 16+)', () => {
  const check = (status: { declared: boolean; age: number | null }, enabled = true) =>
    createAgeRequirement({ minimumAge: 16, code: 'MENTOR_AGE_RESTRICTED', enabled, getAgeStatus: async () => status });

  it('passes from 16, refuses younger users and asks for a missing birth date', async () => {
    await expect(check({ declared: true, age: 16 })(userId)).resolves.toBeUndefined();
    await expect(check({ declared: true, age: 15 })(userId)).rejects.toMatchObject({ statusCode: 403, code: 'MENTOR_AGE_RESTRICTED' });
    await expect(check({ declared: false, age: null })(userId)).rejects.toMatchObject({ code: 'AGE_DECLARATION_REQUIRED' });
  });

  it('does nothing while the age flag is off', async () => {
    await expect(check({ declared: false, age: null }, false)(userId)).resolves.toBeUndefined();
  });

  it('mentor routes use it for consent and messages', async () => {
    const verify: AuthTokenVerifier = async () => ({ id: userId, email: null, role: 'authenticated' });
    const mentorService = { grantConsent: vi.fn(), sendMessage: vi.fn() };
    const server = buildApp({
      authTokenVerifier: verify,
      mentorEnabled: true,
      mentorService: mentorService as never,
      mentorAgeRequirement: check({ declared: true, age: 14 }),
    });
    const headers = { authorization: 'Bearer x' };
    for (const [method, url] of [['PUT', '/v1/mentor/consent'], ['POST', '/v1/mentor/messages'], ['POST', '/v1/mentor/messages/stream']] as const) {
      const response = await server.inject({ method, url, headers, payload: {} });
      expect(response.statusCode).toBe(403);
      expect(response.json().error.code).toBe('MENTOR_AGE_RESTRICTED');
    }
    expect(mentorService.grantConsent).not.toHaveBeenCalled();
    expect(mentorService.sendMessage).not.toHaveBeenCalled();
    await server.close();
  });
});
