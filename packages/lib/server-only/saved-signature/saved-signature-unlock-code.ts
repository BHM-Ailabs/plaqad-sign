import { generateTwoFactorTokenFromEmail } from '../2fa/email/generate-2fa-token-from-email';
import { validateTwoFactorTokenFromEmail } from '../2fa/email/validate-2fa-token-from-email';

// Takes the place of the envelope ID in the email one-time-code HMAC identity. Envelope IDs are always
// `envelope_…`, so an unlock code can never complete a document and a document code never unlocks the library.
const SAVED_SIGNATURE_UNLOCK_CODE_SCOPE = 'saved-signatures';

// 30s periods, so codes stay valid for TWO_FACTOR_EMAIL_EXPIRATION_MINUTES (5 minutes), as document codes do.
const SAVED_SIGNATURE_UNLOCK_CODE_WINDOW = 10;

export const generateSavedSignatureUnlockCode = async ({ email }: { email: string }) => {
  return await generateTwoFactorTokenFromEmail({
    envelopeId: SAVED_SIGNATURE_UNLOCK_CODE_SCOPE,
    email,
  });
};

export const isSavedSignatureUnlockCodeValid = async ({ email, code }: { email: string; code: string }) => {
  return await validateTwoFactorTokenFromEmail({
    envelopeId: SAVED_SIGNATURE_UNLOCK_CODE_SCOPE,
    email,
    code,
    window: SAVED_SIGNATURE_UNLOCK_CODE_WINDOW,
  });
};
