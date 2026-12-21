import { createSavedSignature } from '@documenso/lib/server-only/saved-signature/create-saved-signature';
import { getUnlockedSavedSignatureEmail } from '@documenso/lib/server-only/saved-signature/get-saved-signature-access';

import { procedure } from '../trpc';
import {
  ZCreateSavedSignatureRequestSchema,
  ZCreateSavedSignatureResponseSchema,
} from './create-saved-signature.types';

export const createSavedSignatureRoute = procedure
  .input(ZCreateSavedSignatureRequestSchema)
  .output(ZCreateSavedSignatureResponseSchema)
  .mutation(async ({ input, ctx }) => {
    const { token, signature } = input;

    const email = await getUnlockedSavedSignatureEmail({ token, headers: ctx.req.headers });

    return await createSavedSignature({ email, signature });
  });
