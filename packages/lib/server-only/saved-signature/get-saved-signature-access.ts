import { AppError, AppErrorCode } from '../../errors/app-error';
import { getSavedSignatureRecipient, type SavedSignatureRecipient } from './get-saved-signature-recipient';
import { getSavedSignatureSessionEmail } from './saved-signature-session';

export type GetSavedSignatureAccessOptions = {
  token: string;
  headers: Headers;
};

export type SavedSignatureAccess = {
  recipient: SavedSignatureRecipient;
  isUnlocked: boolean;
};

/**
 * Whether this browser may use the saved signatures of the signing link's recipient.
 *
 * The session must belong to the link's own email: a browser unlocked by one signer must not show their
 * signatures on a shared machine to a different signer opening their own link.
 */
export const getSavedSignatureAccess = async ({
  token,
  headers,
}: GetSavedSignatureAccessOptions): Promise<SavedSignatureAccess> => {
  const [recipient, sessionEmail] = await Promise.all([
    getSavedSignatureRecipient({ token }),
    getSavedSignatureSessionEmail(headers),
  ]);

  return {
    recipient,
    isUnlocked: sessionEmail === recipient.email,
  };
};

/**
 * @returns The library email, or throws when this browser has not unlocked it for the link's recipient.
 */
export const getUnlockedSavedSignatureEmail = async (options: GetSavedSignatureAccessOptions) => {
  const { recipient, isUnlocked } = await getSavedSignatureAccess(options);

  if (!isUnlocked) {
    throw new AppError(AppErrorCode.UNAUTHORIZED, {
      message: 'Saved signatures are locked on this device',
    });
  }

  return recipient.email;
};
