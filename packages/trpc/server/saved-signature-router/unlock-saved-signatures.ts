import { AppError, AppErrorCode } from '@documenso/lib/errors/app-error';
import { assertRateLimit } from '@documenso/lib/server-only/rate-limit/rate-limit-middleware';
import { unlockSavedSignaturesRateLimit } from '@documenso/lib/server-only/rate-limit/rate-limits';
import { getSavedSignatureRecipient } from '@documenso/lib/server-only/saved-signature/get-saved-signature-recipient';
import { createSavedSignatureSession } from '@documenso/lib/server-only/saved-signature/saved-signature-session';
import { isSavedSignatureUnlockCodeValid } from '@documenso/lib/server-only/saved-signature/saved-signature-unlock-code';

import { ZGenericSuccessResponse } from '../schema';
import { procedure } from '../trpc';
import {
  ZUnlockSavedSignaturesRequestSchema,
  ZUnlockSavedSignaturesResponseSchema,
} from './unlock-saved-signatures.types';

export const unlockSavedSignaturesRoute = procedure
  .input(ZUnlockSavedSignaturesRequestSchema)
  .output(ZUnlockSavedSignaturesResponseSchema)
  .mutation(async ({ input, ctx }) => {
    const { token, code } = input;

    const recipient = await getSavedSignatureRecipient({ token });

    const rateLimitResult = await unlockSavedSignaturesRateLimit.check({
      ip: ctx.metadata.requestMetadata.ipAddress ?? 'unknown',
      identifier: `recipient:${recipient.id}`,
    });

    assertRateLimit(rateLimitResult);

    const isCodeValid = await isSavedSignatureUnlockCodeValid({ email: recipient.email, code });

    if (!isCodeValid) {
      throw new AppError(AppErrorCode.TWO_FACTOR_AUTH_FAILED, {
        message: 'The code is incorrect or has expired',
      });
    }

    const sessionCookie = await createSavedSignatureSession({ email: recipient.email, headers: ctx.req.headers });

    ctx.res.headers.append('Set-Cookie', sessionCookie);

    return ZGenericSuccessResponse;
  });
