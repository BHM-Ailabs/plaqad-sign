import { z } from 'zod';

export const ZSavedSignatureSchema = z.object({
  id: z.string(),
  signature: z.string(),
});

export const ZFindSavedSignaturesRequestSchema = z.object({
  token: z.string().min(1),
});

export const ZFindSavedSignaturesResponseSchema = z.object({
  isUnlocked: z.boolean(),
  signatures: z.array(ZSavedSignatureSchema),
});

export type TSavedSignature = z.infer<typeof ZSavedSignatureSchema>;
export type TFindSavedSignaturesRequest = z.infer<typeof ZFindSavedSignaturesRequestSchema>;
export type TFindSavedSignaturesResponse = z.infer<typeof ZFindSavedSignaturesResponseSchema>;
