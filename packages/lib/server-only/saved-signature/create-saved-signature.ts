import { prisma } from '@documenso/prisma';

import { SAVED_SIGNATURES_LIMIT } from '../../constants/saved-signatures';
import { AppError, AppErrorCode } from '../../errors/app-error';

export type CreateSavedSignatureOptions = {
  email: string;
  signature: string;
};

/**
 * Saves a signature, or returns the identical one already saved.
 *
 * The limit is best-effort under concurrency; only an unlocked session can write, so overshoot needs the
 * signer racing themselves.
 */
export const createSavedSignature = async ({ email, signature }: CreateSavedSignatureOptions) => {
  return await prisma.$transaction(async (tx) => {
    const existing = await tx.savedSignature.findFirst({
      where: {
        email,
        signature,
      },
      select: {
        id: true,
        signature: true,
      },
    });

    if (existing) {
      return existing;
    }

    const count = await tx.savedSignature.count({
      where: {
        email,
      },
    });

    if (count >= SAVED_SIGNATURES_LIMIT) {
      throw new AppError(AppErrorCode.LIMIT_EXCEEDED, {
        message: `You can save up to ${SAVED_SIGNATURES_LIMIT} signatures`,
      });
    }

    return await tx.savedSignature.create({
      data: {
        email,
        signature,
      },
      select: {
        id: true,
        signature: true,
      },
    });
  });
};
