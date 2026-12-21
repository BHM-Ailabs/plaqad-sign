import { z } from 'zod';

import { ZSuccessResponseSchema } from '../schema';

export const ZUnlockSavedSignaturesRequestSchema = z.object({
  token: z.string().min(1),
  code: z.string().length(6),
});

export const ZUnlockSavedSignaturesResponseSchema = ZSuccessResponseSchema;

export type TUnlockSavedSignaturesRequest = z.infer<typeof ZUnlockSavedSignaturesRequestSchema>;
export type TUnlockSavedSignaturesResponse = z.infer<typeof ZUnlockSavedSignaturesResponseSchema>;
