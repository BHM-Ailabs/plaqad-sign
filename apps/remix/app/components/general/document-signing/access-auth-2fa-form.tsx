import type { TRecipientAccessAuth } from '@documenso/lib/types/document-auth';
import { trpc } from '@documenso/trpc/react';
import { cn } from '@documenso/ui/lib/utils';
import { Alert } from '@documenso/ui/primitives/alert';
import { Button } from '@documenso/ui/primitives/button';
import { Form, FormField, FormItem, FormMessage } from '@documenso/ui/primitives/form/form';
import { PinInput, PinInputGroup, PinInputSlot } from '@documenso/ui/primitives/pin-input';
import { useToast } from '@documenso/ui/primitives/use-toast';
import { zodResolver } from '@hookform/resolvers/zod';
import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react';
import { Trans } from '@lingui/react/macro';
import { ArrowLeftIcon, KeyIcon, MailIcon } from 'lucide-react';
import { DateTime } from 'luxon';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { useRequiredDocumentSigningAuthContext } from './document-signing-auth-provider';

type FormStep = 'method-selection' | 'code-input';
type TwoFactorMethod = 'email' | 'authenticator';

const ZAccessAuth2FAFormSchema = z.object({
  token: z.string().regex(/^\d{6}$/, { message: 'Enter the 6-digit code' }),
});

type TAccessAuth2FAFormSchema = z.infer<typeof ZAccessAuth2FAFormSchema>;

export type AccessAuth2FAFormProps = {
  onSubmit: (accessAuthOptions: TRecipientAccessAuth) => void;
  token: string;
  error?: string | null;
};

export const AccessAuth2FAForm = ({ onSubmit, token, error }: AccessAuth2FAFormProps) => {
  const [step, setStep] = useState<FormStep>('method-selection');
  const [selectedMethod, setSelectedMethod] = useState<TwoFactorMethod | null>(null);

  const [expiresAt, setExpiresAt] = useState<Date | null>(null);
  const [millisecondsRemaining, setMillisecondsRemaining] = useState<number | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const [resendSeconds, setResendSeconds] = useState(0);
  const [requestError, setRequestError] = useState<string | null>(null);

  const { _ } = useLingui();
  const { toast } = useToast();

  const { user, recipient } = useRequiredDocumentSigningAuthContext();
  const [emailName, emailDomain] = recipient.email.split('@');
  const maskedEmail = emailDomain ? `${emailName.slice(0, 2)}•••@${emailDomain}` : '•••';

  const { mutateAsync: request2FAEmail, isPending: isRequesting2FAEmail } =
    trpc.document.accessAuth.request2FAEmail.useMutation();

  const form = useForm({
    resolver: zodResolver(ZAccessAuth2FAFormSchema),
    mode: 'onChange',
    defaultValues: {
      token: '',
    },
  });

  useEffect(() => {
    if (error) {
      form.setFocus('token');
    }
  }, [error, form]);

  const hasAuthenticatorEnabled = user?.twoFactorEnabled === true && user.email === recipient.email;

  const onMethodSelect = async (method: TwoFactorMethod) => {
    if (method === 'email' && (isRequesting2FAEmail || resendSeconds > 0)) {
      return;
    }
    setRequestError(null);
    setSelectedMethod(method);

    if (method === 'email') {
      try {
        const result = await request2FAEmail({
          token: token,
        });

        setExpiresAt(result.expiresAt);
        setMillisecondsRemaining(result.expiresAt.valueOf() - Date.now());
        setResendAt(Date.now() + 60_000);
        setResendSeconds(60);
        form.reset();

        setStep('code-input');
      } catch (error) {
        const message = _(
          msg`We couldn't send a code. Wait a minute and try again. If this continues, contact the sender.`,
        );
        setRequestError(message);
        toast({ title: _(msg`Code not sent`), description: message, variant: 'destructive' });

        return;
      }
    }

    setStep('code-input');
  };

  const onFormSubmit = (data: TAccessAuth2FAFormSchema) => {
    if (!selectedMethod) {
      return;
    }

    const accessAuthOptions: TRecipientAccessAuth = {
      type: 'TWO_FACTOR_AUTH',
      token: data.token,
      method: selectedMethod,
    };

    onSubmit(accessAuthOptions);
  };

  const onGoBack = () => {
    setStep('method-selection');
    setSelectedMethod(null);
  };

  const onResendEmail = async () => {
    if (selectedMethod !== 'email' || isRequesting2FAEmail || resendSeconds > 0) {
      return;
    }

    setRequestError(null);
    try {
      const result = await request2FAEmail({
        token: token,
      });

      setExpiresAt(result.expiresAt);
      setMillisecondsRemaining(result.expiresAt.valueOf() - Date.now());
      setResendAt(Date.now() + 60_000);
      setResendSeconds(60);
      form.reset();
    } catch (error) {
      const message = _(msg`We couldn't resend the code. Wait a minute and try again. Your document is unchanged.`);
      setRequestError(message);
      toast({ title: _(msg`Code not sent`), description: message, variant: 'destructive' });
    }
  };

  useEffect(() => {
    const interval = setInterval(() => {
      if (expiresAt) {
        setMillisecondsRemaining(expiresAt.valueOf() - Date.now());
      }
      setResendSeconds(Math.max(0, Math.ceil((resendAt - Date.now()) / 1000)));
    }, 1000);

    return () => clearInterval(interval);
  }, [expiresAt, resendAt]);

  return (
    <div className="py-4">
      {(error || requestError) && (
        <Alert role="alert" variant="destructive" padding="tight" className="mb-4 text-sm">
          {requestError || error}
        </Alert>
      )}
      {step === 'method-selection' && (
        <div className="space-y-4">
          <div>
            <h3 className="font-semibold text-lg">
              <Trans>Confirm it’s you</Trans>
            </h3>
            <p className="text-muted-foreground text-sm">
              <Trans>
                This document requires a separate identity check. Your document and entries stay here; you will still
                review and confirm the final action.
              </Trans>
            </p>
          </div>

          <div className="space-y-3">
            <Button
              type="button"
              variant="outline"
              className="flex h-auto w-full justify-start gap-3 p-4"
              onClick={async () => onMethodSelect('email')}
              disabled={isRequesting2FAEmail || resendSeconds > 0}
            >
              <MailIcon className="h-5 w-5" />
              <div className="text-left">
                <div className="font-medium">
                  <Trans>Email verification</Trans>
                </div>
                <div className="text-muted-foreground text-sm">
                  <Trans>Send a 6-digit code to {maskedEmail}</Trans>
                </div>
              </div>
            </Button>
            {resendSeconds > 0 && (
              <p role="status" className="text-muted-foreground text-sm">
                <Trans>You can request another code in {resendSeconds}s.</Trans>
              </p>
            )}
            {expiresAt && expiresAt.valueOf() > Date.now() && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setSelectedMethod('email');
                  setStep('code-input');
                }}
              >
                <Trans>Enter the code already sent</Trans>
              </Button>
            )}

            {hasAuthenticatorEnabled && (
              <Button
                type="button"
                variant="outline"
                className="flex h-auto w-full justify-start gap-3 p-4"
                onClick={async () => onMethodSelect('authenticator')}
                disabled={isRequesting2FAEmail}
              >
                <KeyIcon className="h-5 w-5" />
                <div className="text-left">
                  <div className="font-medium">
                    <Trans>Authenticator app</Trans>
                  </div>
                  <div className="text-muted-foreground text-sm">
                    <Trans>Use your authenticator app to generate a code</Trans>
                  </div>
                </div>
              </Button>
            )}
          </div>
        </div>
      )}

      {step === 'code-input' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onGoBack}
              aria-label={_(msg`Choose verification method`)}
            >
              <ArrowLeftIcon className="h-4 w-4" />
            </Button>

            <h3 className="font-semibold text-lg">
              <Trans>Enter verification code</Trans>
            </h3>
          </div>

          <div className="text-muted-foreground text-sm">
            {selectedMethod === 'email' ? (
              <Trans>
                We've sent a 6-digit code to {maskedEmail}. Enter it to continue to the final review. Entering a code
                does not sign or approve this document.
              </Trans>
            ) : (
              <Trans>Please open your authenticator app and enter the 6-digit code for this document.</Trans>
            )}
          </div>

          <Form {...form}>
            <form id="access-auth-2fa-form" className="space-y-4" onSubmit={form.handleSubmit(onFormSubmit)}>
              <fieldset disabled={isRequesting2FAEmail || form.formState.isSubmitting}>
                <FormField
                  control={form.control}
                  name="token"
                  render={({ field }) => (
                    <FormItem className="flex-1 items-center justify-center">
                      <PinInput
                        {...field}
                        maxLength={6}
                        autoFocus
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        pasteTransformer={(value) => value.replace(/[\s-]/g, '')}
                        pattern="^\d+$"
                        aria-label={_(msg`Verification code`)}
                        containerClassName="h-12 justify-center"
                        className="selection:bg-transparent selection:text-transparent"
                      >
                        <PinInputGroup>
                          <PinInputSlot className="h-12 w-12 text-lg" index={0} />
                          <PinInputSlot className="h-12 w-12 text-lg" index={1} />
                          <PinInputSlot className="h-12 w-12 text-lg" index={2} />
                          <PinInputSlot className="h-12 w-12 text-lg" index={3} />
                          <PinInputSlot className="h-12 w-12 text-lg" index={4} />
                          <PinInputSlot className="h-12 w-12 text-lg" index={5} />
                        </PinInputGroup>
                      </PinInput>
                      <FormMessage />

                      {expiresAt && millisecondsRemaining !== null && (
                        <div
                          className={cn('mt-2 text-center text-muted-foreground text-sm', {
                            'text-destructive': millisecondsRemaining <= 0,
                          })}
                        >
                          {millisecondsRemaining <= 0 ? (
                            <Trans>
                              This code has expired. Request a new code below. Your document entries are kept.
                            </Trans>
                          ) : (
                            <Trans>Expires in {DateTime.fromMillis(millisecondsRemaining).toFormat('mm:ss')}</Trans>
                          )}
                        </div>
                      )}
                    </FormItem>
                  )}
                />

                <div className="mt-4 space-y-2">
                  <Button
                    type="submit"
                    form="access-auth-2fa-form"
                    className="w-full"
                    disabled={
                      !form.formState.isValid ||
                      (selectedMethod === 'email' && millisecondsRemaining !== null && millisecondsRemaining <= 0)
                    }
                    loading={isRequesting2FAEmail || form.formState.isSubmitting}
                  >
                    <Trans>Continue to final review</Trans>
                  </Button>

                  {selectedMethod === 'email' && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="w-full"
                      onClick={onResendEmail}
                      disabled={resendSeconds > 0}
                      loading={isRequesting2FAEmail}
                    >
                      {resendSeconds > 0 ? <Trans>Resend in {resendSeconds}s</Trans> : <Trans>Resend code</Trans>}
                    </Button>
                  )}
                </div>
              </fieldset>
            </form>
          </Form>
        </div>
      )}
    </div>
  );
};
