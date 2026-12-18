import { DO_NOT_INVALIDATE_QUERY_ON_MUTATION } from '@documenso/lib/constants/trpc';
import { AppError, AppErrorCode } from '@documenso/lib/errors/app-error';
import { trpc } from '@documenso/trpc/react';
import { Button } from '@documenso/ui/primitives/button';
import { PinInput, PinInputGroup, PinInputSlot } from '@documenso/ui/primitives/pin-input';
import { Trans, useLingui } from '@lingui/react/macro';
import { useState } from 'react';
import { match } from 'ts-pattern';

const CODE_LENGTH = 6;

export type SavedSignaturesUnlockProps = {
  token: string;
  email: string;
};

// No <form>: this renders inside signature dialogs that can sit inside the signing form, and a nested submit would
// bubble to it through the portal.
export const SavedSignaturesUnlock = ({ token, email }: SavedSignaturesUnlockProps) => {
  const { t } = useLingui();
  const trpcUtils = trpc.useUtils();

  const [isCodeSent, setIsCodeSent] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const { mutateAsync: requestUnlock, isPending: isRequesting } = trpc.savedSignature.requestUnlock.useMutation(
    DO_NOT_INVALIDATE_QUERY_ON_MUTATION,
  );

  const { mutateAsync: unlock, isPending: isUnlocking } = trpc.savedSignature.unlock.useMutation(
    DO_NOT_INVALIDATE_QUERY_ON_MUTATION,
  );

  const onRequestCode = async () => {
    setError(null);

    try {
      await requestUnlock({ token });

      setCode('');
      setIsCodeSent(true);
    } catch (err) {
      const appError = AppError.parseError(err);

      setError(
        appError.code === AppErrorCode.TOO_MANY_REQUESTS
          ? t`Too many codes requested. Please try again later.`
          : t`We could not send the code. Please try again.`,
      );
    }
  };

  const onUnlock = async (value: string) => {
    if (value.length !== CODE_LENGTH || isUnlocking) {
      return;
    }

    setError(null);

    try {
      await unlock({ token, code: value });

      await trpcUtils.savedSignature.find.invalidate({ token });
    } catch (err) {
      const appError = AppError.parseError(err);

      setError(
        match(appError.code)
          .with(AppErrorCode.TWO_FACTOR_AUTH_FAILED, () => t`The code is incorrect or has expired.`)
          .with(AppErrorCode.TOO_MANY_REQUESTS, () => t`Too many attempts. Please try again later.`)
          .otherwise(() => t`We could not unlock your saved signatures. Please try again.`),
      );
    }
  };

  if (!isCodeSent) {
    return (
      <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-muted-foreground text-xs">
          <Trans>
            Reuse signatures you saved before, or save this one for future documents. We'll email a code to {email} to
            confirm it's you.
          </Trans>
        </p>

        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="shrink-0"
          loading={isRequesting}
          onClick={() => void onRequestCode()}
        >
          <Trans>Email me a code</Trans>
        </Button>

        {error && <p className="text-destructive text-xs">{error}</p>}
      </div>
    );
  }

  return (
    <div className="mt-2 flex flex-col gap-2">
      <p className="text-muted-foreground text-xs">
        <Trans>Enter the 6-digit code we sent to {email}.</Trans>
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <PinInput
          value={code}
          onChange={setCode}
          onComplete={(value: string) => void onUnlock(value)}
          maxLength={CODE_LENGTH}
          autoFocus
          inputMode="numeric"
          pattern="^\d+$"
          aria-label={t`Saved signatures code`}
          disabled={isUnlocking}
        >
          <PinInputGroup>
            {Array.from({ length: CODE_LENGTH }, (_, index) => (
              <PinInputSlot key={index} className="h-9 w-9" index={index} />
            ))}
          </PinInputGroup>
        </PinInput>

        <Button
          type="button"
          size="sm"
          loading={isUnlocking}
          disabled={code.length !== CODE_LENGTH}
          onClick={() => void onUnlock(code)}
        >
          <Trans>Unlock</Trans>
        </Button>

        <Button type="button" size="sm" variant="ghost" disabled={isRequesting} onClick={() => void onRequestCode()}>
          <Trans>Resend code</Trans>
        </Button>
      </div>

      {error && <p className="text-destructive text-xs">{error}</p>}
    </div>
  );
};
