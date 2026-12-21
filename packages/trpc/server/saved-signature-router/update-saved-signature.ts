import { AppError, AppErrorCode } from '@documenso/lib/errors/app-error';
import { getUnlockedSavedSignatureEmail } from '@documenso/lib/server-only/saved-signature/get-saved-signature-access';
import { prisma } from '@documenso/prisma';

import { ZGenericSuccessResponse } from '../schema';
import { procedure } from '../trpc';
import {
  ZUpdateSavedSignatureRequestSchema,
  ZUpdateSavedSignatureResponseSchema,
} from './update-saved-signature.types';

export const updateSavedSignatureRoute = procedure
  .input(ZUpdateSavedSignatureRequestSchema)
  .output(ZUpdateSavedSignatureResponseSchema)
  .mutation(async ({ input, ctx }) => {
    const { token, id, data } = input;

    const email = await getUnlockedSavedSignatureEmail({ token, headers: ctx.req.headers });

    const { count } = await prisma.savedSignature.updateMany({
      where: {
        id,
        email,
      },
      data: {
        signature: data.signature,
      },
    });

    if (count === 0) {
      throw new AppError(AppErrorCode.NOT_FOUND, {
        message: 'Saved signature not found',
      });
    }

    return ZGenericSuccessResponse;
  });
