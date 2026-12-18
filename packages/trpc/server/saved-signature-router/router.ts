import { router } from '../trpc';
import { createSavedSignatureRoute } from './create-saved-signature';
import { deleteSavedSignatureRoute } from './delete-saved-signature';
import { findSavedSignaturesRoute } from './find-saved-signatures';
import { lockSavedSignaturesRoute } from './lock-saved-signatures';
import { requestSavedSignatureUnlockRoute } from './request-saved-signature-unlock';
import { unlockSavedSignaturesRoute } from './unlock-saved-signatures';
import { updateSavedSignatureRoute } from './update-saved-signature';

export const savedSignatureRouter = router({
  find: findSavedSignaturesRoute,
  create: createSavedSignatureRoute,
  update: updateSavedSignatureRoute,
  delete: deleteSavedSignatureRoute,
  requestUnlock: requestSavedSignatureUnlockRoute,
  unlock: unlockSavedSignaturesRoute,
  lock: lockSavedSignaturesRoute,
});
