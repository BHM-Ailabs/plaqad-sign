import { z } from 'zod';

import { ZEmbedSignatureValueSchema } from '../embedding-router/persist-embed-signature.types';
import { ZSuccessResponseSchema } from '../schema';

export const ZUpdateSavedSignatureRequestSchema = z.object({
  token: z.string().min(1),
  id: z.string().min(1),
  data: z.object({
    signature: ZEmbedSignatureValueSchema,
  }),
});

export const ZUpdateSavedSignatureResponseSchema = ZSuccessResponseSchema;

export type TUpdateSavedSignatureRequest = z.infer<typeof ZUpdateSavedSignatureRequestSchema>;
export type TUpdateSavedSignatureResponse = z.infer<typeof ZUpdateSavedSignatureResponseSchema>;
