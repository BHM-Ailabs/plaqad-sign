import { prisma } from '@documenso/prisma';
import type { DocumentMeta } from '@prisma/client';
import { DocumentStatus, EnvelopeType, SigningStatus } from '@prisma/client';

import { AppError, AppErrorCode } from '../../errors/app-error';
import { isRecipientEmailValidForSending, isRecipientExpired } from '../../utils/recipients';

export type GetSavedSignatureRecipientOptions = {
  token: string;
};

export type SavedSignatureRecipient = {
  id: number;
  name: string;
  /** Lower-cased: it is the library key. */
  email: string;
  teamId: number;
  emailMeta: Pick<DocumentMeta, 'emailId' | 'emailReplyTo' | 'language'>;
};

/**
 * The recipient behind a signing link that can still sign. Saved signatures are only reachable from such a link.
 */
export const getSavedSignatureRecipient = async ({
  token,
}: GetSavedSignatureRecipientOptions): Promise<SavedSignatureRecipient> => {
  const recipient = await prisma.recipient.findFirst({
    where: {
      token,
      signingStatus: SigningStatus.NOT_SIGNED,
      envelope: {
        type: EnvelopeType.DOCUMENT,
        status: DocumentStatus.PENDING,
        deletedAt: null,
      },
    },
    select: {
      id: true,
      name: true,
      email: true,
      expiresAt: true,
      envelope: {
        select: {
          teamId: true,
          documentMeta: {
            select: {
              emailId: true,
              emailReplyTo: true,
              language: true,
            },
          },
        },
      },
    },
  });

  if (!recipient || isRecipientExpired(recipient) || !isRecipientEmailValidForSending(recipient)) {
    throw new AppError(AppErrorCode.NOT_FOUND, {
      message: 'Recipient not found',
    });
  }

  return {
    id: recipient.id,
    name: recipient.name,
    email: recipient.email.trim().toLowerCase(),
    teamId: recipient.envelope.teamId,
    emailMeta: recipient.envelope.documentMeta,
  };
};
