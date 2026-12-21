import { AppError, AppErrorCode } from '@documenso/lib/errors/app-error';
import { getUnlockedSavedSignatureEmail } from '@documenso/lib/server-only/saved-signature/get-saved-signature-access';
import { prisma } from '@documenso/prisma';

import { ZGenericSuccessResponse } from '../schema';
import { procedure } from '../trpc';
import {
  ZDeleteSavedSignatureRequestSchema,
  ZDeleteSavedSignatureResponseSchema,
} from './delete-saved-signature.types';

export const deleteSavedSignatureRoute = procedure
  .input(ZDeleteSavedSignatureRequestSchema)
  .output(ZDeleteSavedSignatureResponseSchema)
  .mutation(async ({ input, ctx }) => {
    const { token, id } = input;

    const email = await getUnlockedSavedSignatureEmail({ token, headers: ctx.req.headers });

    const { count } = await prisma.savedSignature.deleteMany({
      where: {
        id,
        email,
      },
    });

    if (count === 0) {
      throw new AppError(AppErrorCode.NOT_FOUND, {
        message: 'Saved signature not found',
      });
    }

    return ZGenericSuccessResponse;
  });
