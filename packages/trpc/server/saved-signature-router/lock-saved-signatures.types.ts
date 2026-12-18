import type { z } from 'zod';

import { ZSuccessResponseSchema } from '../schema';

export const ZLockSavedSignaturesResponseSchema = ZSuccessResponseSchema;

export type TLockSavedSignaturesResponse = z.infer<typeof ZLockSavedSignaturesResponseSchema>;
