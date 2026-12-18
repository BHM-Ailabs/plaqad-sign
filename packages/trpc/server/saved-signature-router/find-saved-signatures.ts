import { getSavedSignatureAccess } from '@documenso/lib/server-only/saved-signature/get-saved-signature-access';
import { prisma } from '@documenso/prisma';

import { procedure } from '../trpc';
import { ZFindSavedSignaturesRequestSchema, ZFindSavedSignaturesResponseSchema } from './find-saved-signatures.types';

export const findSavedSignaturesRoute = procedure
  .input(ZFindSavedSignaturesRequestSchema)
  .output(ZFindSavedSignaturesResponseSchema)
  .query(async ({ input, ctx }) => {
    const { token } = input;

    const { recipient, isUnlocked } = await getSavedSignatureAccess({ token, headers: ctx.req.headers });

    if (!isUnlocked) {
      return {
        isUnlocked: false,
        signatures: [],
      };
    }

    const signatures = await prisma.savedSignature.findMany({
      where: {
        email: recipient.email,
      },
      select: {
        id: true,
        signature: true,
      },
      orderBy: {
        createdAt: 'asc',
      },
    });

    return {
      isUnlocked: true,
      signatures,
    };
  });
