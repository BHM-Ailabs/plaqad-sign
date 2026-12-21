import { SavedSignatureUnlockEmailTemplate } from '@documenso/email/templates/saved-signature-unlock';
import { msg } from '@lingui/core/macro';
import { createElement } from 'react';

import { getI18nInstance } from '../../client-only/providers/i18n-server';
import { NEXT_PUBLIC_WEBAPP_URL } from '../../constants/app';
import { AppError, AppErrorCode } from '../../errors/app-error';
import { renderEmailWithI18N } from '../../utils/render-email-with-i18n';
import { TWO_FACTOR_EMAIL_EXPIRATION_MINUTES } from '../2fa/email/constants';
import { getEmailContext } from '../email/get-email-context';
import type { SavedSignatureRecipient } from './get-saved-signature-recipient';
import { generateSavedSignatureUnlockCode } from './saved-signature-unlock-code';

export type SendSavedSignatureUnlockEmailOptions = {
  recipient: SavedSignatureRecipient;
};

export const sendSavedSignatureUnlockEmail = async ({ recipient }: SendSavedSignatureUnlockEmailOptions) => {
  const { branding, emailLanguage, senderEmail, replyToEmail, emailTransport, emailsDisabled } = await getEmailContext({
    emailType: 'RECIPIENT',
    source: {
      type: 'team',
      teamId: recipient.teamId,
    },
    meta: recipient.emailMeta,
  });

  if (emailsDisabled) {
    throw new AppError(AppErrorCode.NOT_SETUP, {
      message: 'Emails are disabled for this organisation',
    });
  }

  const code = await generateSavedSignatureUnlockCode({ email: recipient.email });

  const i18n = await getI18nInstance(emailLanguage);

  const template = createElement(SavedSignatureUnlockEmailTemplate, {
    code,
    userName: recipient.name,
    expiresInMinutes: TWO_FACTOR_EMAIL_EXPIRATION_MINUTES,
    assetBaseUrl: NEXT_PUBLIC_WEBAPP_URL(),
  });

  const [html, text] = await Promise.all([
    renderEmailWithI18N(template, { lang: emailLanguage, branding }),
    renderEmailWithI18N(template, { lang: emailLanguage, branding, plainText: true }),
  ]);

  await emailTransport.sendMail({
    to: {
      address: recipient.email,
      name: recipient.name,
    },
    from: senderEmail,
    replyTo: replyToEmail,
    subject: i18n._(msg`Your code to unlock saved signatures`),
    html,
    text,
  });
};
