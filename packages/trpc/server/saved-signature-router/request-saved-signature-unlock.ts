import { TWO_FACTOR_EMAIL_EXPIRATION_MINUTES } from '@documenso/lib/server-only/2fa/email/constants';
import { assertRateLimit } from '@documenso/lib/server-only/rate-limit/rate-limit-middleware';
import { requestSavedSignatureUnlockRateLimit } from '@documenso/lib/server-only/rate-limit/rate-limits';
import { getSavedSignatureRecipient } from '@documenso/lib/server-only/saved-signature/get-saved-signature-recipient';
import { sendSavedSignatureUnlockEmail } from '@documenso/lib/server-only/saved-signature/send-saved-signature-unlock-email';
import { DateTime } from 'luxon';

import { procedure } from '../trpc';
import {
  ZRequestSavedSignatureUnlockRequestSchema,
  ZRequestSavedSignatureUnlockResponseSchema,
} from './request-saved-signature-unlock.types';

export const requestSavedSignatureUnlockRoute = procedure
  .input(ZRequestSavedSignatureUnlockRequestSchema)
  .output(ZRequestSavedSignatureUnlockResponseSchema)
  .mutation(async ({ input, ctx: { metadata } }) => {
    const { token } = input;

    const recipient = await getSavedSignatureRecipient({ token });

    const rateLimitResult = await requestSavedSignatureUnlockRateLimit.check({
      ip: metadata.requestMetadata.ipAddress ?? 'unknown',
      identifier: `recipient:${recipient.id}`,
    });

    assertRateLimit(rateLimitResult);

    await sendSavedSignatureUnlockEmail({ recipient });

    return {
      expiresAt: DateTime.now().plus({ minutes: TWO_FACTOR_EMAIL_EXPIRATION_MINUTES }).toJSDate(),
    };
  });
