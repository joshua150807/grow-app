import { z } from 'zod';
import { baseProfileResponseSchema } from '../profiles/profileSchemas.js';

// Same rule as the registration form in the app (dots are allowed there).
const registrationUsernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9_.]{3,24}$/,
    'Username must have 3-24 characters: letters, numbers, dots and underscores.',
  );

export const registrationCheckRequestSchema = z
  .object({
    username: registrationUsernameSchema,
    email: z.string().trim().toLowerCase().max(254).email(),
  })
  .strict();

export const registrationCompletionRequestSchema = z
  .object({ username: registrationUsernameSchema })
  .strict();

export const registrationCompletionResponseSchema = z.object({
  status: z.literal('completed'),
  profile: baseProfileResponseSchema,
});

export type RegistrationCheckResponse = { status: 'available' };
export type RegistrationCompletionResponse =
  z.infer<typeof registrationCompletionResponseSchema>;
