import { deleteSavedSignatureSession } from '@documenso/lib/server-only/saved-signature/saved-signature-session';

import { ZGenericSuccessResponse } from '../schema';
import { procedure } from '../trpc';
import { ZLockSavedSignaturesResponseSchema } from './lock-saved-signatures.types';

export const lockSavedSignaturesRoute = procedure
  .output(ZLockSavedSignaturesResponseSchema)
  .mutation(async ({ ctx }) => {
    const clearedCookie = await deleteSavedSignatureSession(ctx.req.headers);

    ctx.res.headers.append('Set-Cookie', clearedCookie);

    return ZGenericSuccessResponse;
  });
