import { config } from '../../config/index.js';
import { AppError, type AppErrorCode } from '../../errors/appError.js';
import { createAgeService, type AgeStatus } from './ageService.js';

/**
 * Minimum age for single features (KI Mentor 16+, later Creator). Without AGE_DECLARATION_ENABLED
 * there is no check, so builds without the birth date field behave as before.
 * No saved birth date: 403 AGE_DECLARATION_REQUIRED (the app then asks for it).
 */
export type AgeRequirement = (userId: string) => Promise<void>;

export function createAgeRequirement(options: {
  minimumAge: number;
  code: AppErrorCode;
  enabled?: boolean;
  getAgeStatus?: (userId: string) => Promise<Pick<AgeStatus, 'declared' | 'age'>>;
}): AgeRequirement {
  const enabled = options.enabled ?? config.AGE_DECLARATION_ENABLED;
  let lookup = options.getAgeStatus ?? null;
  return async (userId) => {
    if (!enabled) return;
    lookup ??= ((service) => (id: string) => service.getAgeStatus(id))(createAgeService());
    const status = await lookup(userId);
    if (!status.declared) {
      throw new AppError(403, 'AGE_DECLARATION_REQUIRED', 'Please add your birth date first.');
    }
    if (status.age === null || status.age < options.minimumAge) {
      throw new AppError(403, options.code, `This feature is available from the age of ${options.minimumAge}.`, {
        minimum_age: options.minimumAge,
      });
    }
  };
}

/** KI Mentor: 16+ (consent to health data, Art. 8/9 DSGVO in Germany). */
export const MENTOR_MINIMUM_AGE = 16;
