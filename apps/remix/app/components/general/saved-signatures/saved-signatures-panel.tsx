import { SAVED_SIGNATURES_LIMIT } from '@documenso/lib/constants/saved-signatures';
import { isBase64Image } from '@documenso/lib/constants/signatures';
import { DO_NOT_INVALIDATE_QUERY_ON_MUTATION } from '@documenso/lib/constants/trpc';
import { trpc } from '@documenso/trpc/react';
import { cn } from '@documenso/ui/lib/utils';
import { Button } from '@documenso/ui/primitives/button';
import { SignatureRender } from '@documenso/ui/primitives/signature-pad/signature-render';
import { useToast } from '@documenso/ui/primitives/use-toast';
import { Trans, useLingui } from '@lingui/react/macro';
import { Trash2Icon } from 'lucide-react';
import { useState } from 'react';

import { useOptionalSavedSignaturesContext } from './saved-signatures-provider';
import { SavedSignaturesUnlock } from './saved-signatures-unlock';

export type SavedSignaturesPanelProps = {
  /** The signature currently in the pad below the panel. */
  value: string;
  onSelect: (signature: string) => void;
  typedSignatureEnabled?: boolean;
  uploadSignatureEnabled?: boolean;
  drawSignatureEnabled?: boolean;
};

/**
 * Lets the recipient pick, save, update and delete their saved signatures. Renders nothing outside a
 * `SavedSignaturesProvider`.
 */
export const SavedSignaturesPanel = (props: SavedSignaturesPanelProps) => {
  const context = useOptionalSavedSignaturesContext();

  if (!context) {
    return null;
  }

  return <SavedSignaturesPanelContent {...props} token={context.token} email={context.email} />;
};

type SavedSignaturesPanelContentProps = SavedSignaturesPanelProps & {
  token: string;
  email: string;
};

const SavedSignaturesPanelContent = ({
  token,
  email,
  value,
  onSelect,
  typedSignatureEnabled = true,
  uploadSignatureEnabled = true,
  drawSignatureEnabled = true,
}: SavedSignaturesPanelContentProps) => {
  const { t } = useLingui();
  const { toast } = useToast();
  const trpcUtils = trpc.useUtils();

  const [selectedId, setSelectedId] = useState<string | null>(null);

  const { data, isError } = trpc.savedSignature.find.useQuery({ token }, { retry: false });

  const { mutateAsync: createSavedSignature, isPending: isCreating } = trpc.savedSignature.create.useMutation(
    DO_NOT_INVALIDATE_QUERY_ON_MUTATION,
  );

  const { mutateAsync: updateSavedSignature, isPending: isUpdating } = trpc.savedSignature.update.useMutation(
    DO_NOT_INVALIDATE_QUERY_ON_MUTATION,
  );

  const { mutateAsync: deleteSavedSignature, isPending: isDeleting } = trpc.savedSignature.delete.useMutation(
    DO_NOT_INVALIDATE_QUERY_ON_MUTATION,
  );

  const { mutateAsync: lockSavedSignatures, isPending: isLocking } = trpc.savedSignature.lock.useMutation(
    DO_NOT_INVALIDATE_QUERY_ON_MUTATION,
  );

  if (isError || !data) {
    return null;
  }

  const { isUnlocked, signatures } = data;

  const isBusy = isCreating || isUpdating || isDeleting || isLocking;

  // The pad keeps the value of a picked signature until the signer changes it, so a match also marks a
  // signature picked before this dialog opened.
  const selectedSignature =
    signatures.find((saved) => saved.id === selectedId) ?? signatures.find((saved) => saved.signature === value);

  const isValueSaved = signatures.some((saved) => saved.signature === value);
  const hasUnsavedValue = value !== '' && !isValueSaved;
  const isAtLimit = signatures.length >= SAVED_SIGNATURES_LIMIT;

  const runMutation = async (mutation: () => Promise<unknown>) => {
    try {
      await mutation();
    } catch {
      toast({
        title: t`Something went wrong`,
        description: t`We could not update your saved signatures. Please try again.`,
        variant: 'destructive',
      });
    } finally {
      await trpcUtils.savedSignature.find.invalidate({ token });
    }
  };

  const onSaveAsNew = async () =>
    runMutation(async () => {
      const created = await createSavedSignature({ token, signature: value });

      setSelectedId(created.id);
    });

  const onUpdateSelected = async () => {
    if (!selectedSignature) {
      return;
    }

    await runMutation(async () =>
      updateSavedSignature({ token, id: selectedSignature.id, data: { signature: value } }),
    );
  };

  const onDelete = async (id: string) =>
    runMutation(async () => {
      await deleteSavedSignature({ token, id });

      if (selectedId === id) {
        setSelectedId(null);
      }
    });

  const onLock = async () =>
    runMutation(async () => {
      await lockSavedSignatures();

      setSelectedId(null);
    });

  return (
    <section
      data-testid="saved-signatures"
      aria-label={t`Saved signatures`}
      className="mb-4 rounded-lg border border-border p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium text-sm">
          <Trans>Saved signatures</Trans>
        </p>

        {isUnlocked && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            disabled={isBusy}
            onClick={() => void onLock()}
          >
            <Trans>Lock on this device</Trans>
          </Button>
        )}
      </div>

      {!isUnlocked && <SavedSignaturesUnlock token={token} email={email} />}

      {isUnlocked && signatures.length === 0 && (
        <p className="mt-2 text-muted-foreground text-xs">
          <Trans>Nothing saved yet. Create a signature below, then save it to reuse it on future documents.</Trans>
        </p>
      )}

      {isUnlocked && signatures.length > 0 && (
        <ul className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {signatures.map((saved, index) => {
            const isSelected = saved.id === selectedSignature?.id;
            const isAllowed = isBase64Image(saved.signature)
              ? uploadSignatureEnabled || drawSignatureEnabled
              : typedSignatureEnabled;

            return (
              <li key={saved.id} className="relative">
                <button
                  type="button"
                  aria-label={t`Use saved signature ${index + 1}`}
                  aria-pressed={isSelected}
                  title={isAllowed ? undefined : t`This type of signature is not accepted for this document`}
                  disabled={!isAllowed || isBusy}
                  className={cn(
                    'block aspect-signature-pad w-full rounded-md border border-border bg-background transition-colors hover:border-primary disabled:cursor-not-allowed disabled:opacity-50',
                    {
                      'border-primary ring-1 ring-primary': isSelected,
                    },
                  )}
                  onClick={() => {
                    setSelectedId(saved.id);
                    onSelect(saved.signature);
                  }}
                >
                  <SignatureRender className="pointer-events-none" value={saved.signature} />
                </button>

                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label={t`Delete saved signature ${index + 1}`}
                  className="absolute top-0.5 right-0.5 h-6 w-6 p-0"
                  disabled={isBusy}
                  onClick={() => void onDelete(saved.id)}
                >
                  <Trash2Icon className="h-3.5 w-3.5" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      {isUnlocked && hasUnsavedValue && (
        <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
          {isAtLimit && (
            <p className="mr-auto text-muted-foreground text-xs">
              <Trans>You can save up to {SAVED_SIGNATURES_LIMIT} signatures. Delete one to save another.</Trans>
            </p>
          )}

          {selectedSignature && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={isBusy}
              loading={isUpdating}
              onClick={() => void onUpdateSelected()}
            >
              <Trans>Update selected</Trans>
            </Button>
          )}

          {!isAtLimit && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={isBusy}
              loading={isCreating}
              onClick={() => void onSaveAsNew()}
            >
              <Trans>Save as new</Trans>
            </Button>
          )}
        </div>
      )}
    </section>
  );
};
