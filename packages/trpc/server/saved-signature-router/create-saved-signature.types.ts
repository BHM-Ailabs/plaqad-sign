import { z } from 'zod';

import { ZEmbedSignatureValueSchema } from '../embedding-router/persist-embed-signature.types';
import { ZSavedSignatureSchema } from './find-saved-signatures.types';

export const ZCreateSavedSignatureRequestSchema = z.object({
  token: z.string().min(1),
  signature: ZEmbedSignatureValueSchema,
});

export const ZCreateSavedSignatureResponseSchema = ZSavedSignatureSchema;

export type TCreateSavedSignatureRequest = z.infer<typeof ZCreateSavedSignatureRequestSchema>;
export type TCreateSavedSignatureResponse = z.infer<typeof ZCreateSavedSignatureResponseSchema>;
