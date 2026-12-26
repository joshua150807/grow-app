import type { AuthUser } from '../../auth/types.js';
import { AppError } from '../../errors/appError.js';
import {
  registrationCheckRequestSchema,
  registrationCompletionRequestSchema,
  registrationCompletionResponseSchema,
  type RegistrationCheckResponse,
  type RegistrationCompletionResponse,
} from './registrationSchemas.js';
import {
  createRegistrationRepository,
  type RegistrationRepository,
} from './registrationRepository.js';

export type RegistrationService = {
  checkAvailability(input: unknown): Promise<RegistrationCheckResponse>;
  completeRegistration(user: AuthUser, input: unknown): Promise<RegistrationCompletionResponse>;
};

function normalizeAuthEmail(email: string | null): string {
  const normalized = email?.trim().toLowerCase() ?? '';

  if (!normalized) {
    throw new AppError(
      409,
      'AUTH_EMAIL_MISSING',
      'Authenticated user email is required to complete the registration.',
    );
  }

  return normalized;
}

export function createRegistrationService(
  repository: RegistrationRepository = createRegistrationRepository(),
): RegistrationService {
  return {
    async checkAvailability(input) {
      const { username, email } = registrationCheckRequestSchema.parse(input);

      await repository.assertAvailable({ username, recoveryEmail: email });

      return { status: 'available' };
    },

    async completeRegistration(user, input) {
      const { username } = registrationCompletionRequestSchema.parse(input);
      const recoveryEmail = normalizeAuthEmail(user.email);

      const profile = await repository.complete({
        userId: user.id,
        username,
        recoveryEmail,
      });

      return registrationCompletionResponseSchema.parse({
        status: 'completed',
        profile,
      });
    },
  };
}
