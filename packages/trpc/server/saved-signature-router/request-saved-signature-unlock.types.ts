import { z } from 'zod';

export const ZRequestSavedSignatureUnlockRequestSchema = z.object({
  token: z.string().min(1),
});

export const ZRequestSavedSignatureUnlockResponseSchema = z.object({
  expiresAt: z.date(),
});

export type TRequestSavedSignatureUnlockRequest = z.infer<typeof ZRequestSavedSignatureUnlockRequestSchema>;
export type TRequestSavedSignatureUnlockResponse = z.infer<typeof ZRequestSavedSignatureUnlockResponseSchema>;
