import { z } from 'zod';

import { ZSuccessResponseSchema } from '../schema';

export const ZDeleteSavedSignatureRequestSchema = z.object({
  token: z.string().min(1),
  id: z.string().min(1),
});

export const ZDeleteSavedSignatureResponseSchema = ZSuccessResponseSchema;

export type TDeleteSavedSignatureRequest = z.infer<typeof ZDeleteSavedSignatureRequestSchema>;
export type TDeleteSavedSignatureResponse = z.infer<typeof ZDeleteSavedSignatureResponseSchema>;
