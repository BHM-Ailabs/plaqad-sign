import { generateTwoFactorTokenFromEmail } from '@documenso/lib/server-only/2fa/email/generate-2fa-token-from-email';
import { createDocumentAuthOptions } from '@documenso/lib/utils/document-auth';
import { prisma } from '@documenso/prisma';
import { seedPendingDocumentWithFullFields } from '@documenso/prisma/seed/documents';
import { seedUser } from '@documenso/prisma/seed/users';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { FieldType } from '@prisma/client';

import { apiSignin } from '../fixtures/authentication';
import { signSignaturePad } from '../fixtures/signature';

async function requestEmail(page: Page, button: Locator) {
  const responsePromise = page.waitForResponse(
    (response) =>
      response.url().includes('/api/trpc/document.accessAuth.request2FAEmail') &&
      response.request().method() === 'POST',
  );
  await button.click();
  const response = await responsePromise;
  expect(response.ok()).toBe(true);
  await response.finished();
}

for (const viewer of ['anonymous', 'recipient', 'other-account'] as const) {
  test(`email confirmation retains review and requires explicit signing: ${viewer}`, async ({ page }) => {
    const { user: owner, team } = await seedUser();
    const { user: signer } = await seedUser();
    const document = await seedPendingDocumentWithFullFields({
      owner,
      teamId: team.id,
      recipients: [signer],
      fields: [FieldType.SIGNATURE],
      updateDocumentOptions: {
        title: 'Employment contract verification',
        authOptions: createDocumentAuthOptions({ globalAccessAuth: ['TWO_FACTOR_AUTH'], globalActionAuth: [] }),
      },
    });
    const recipient = document.recipients[0];
    if (viewer !== 'anonymous') {
      await apiSignin({ page, email: viewer === 'recipient' ? signer.email : owner.email });
    }
    await page.goto(`/sign/${recipient.token}`, { waitUntil: 'networkidle' });
    await signSignaturePad(page);
    await page.locator(`#field-${recipient.fields[0].id}`).getByRole('button').click();
    await page.getByRole('button', { name: 'Complete', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Sign', exact: true }).click();
    await expect(dialog.getByRole('heading', { name: 'Confirm it’s you' })).toBeVisible();
    await expect(dialog).toContainText('Employment contract verification');
    const [name, domain] = signer.email.split('@');
    await expect(dialog).toContainText(`${name.slice(0, 2)}•••@${domain}`);
    await requestEmail(page, dialog.getByRole('button', { name: /Email verification/ }));
    await expect(dialog.getByRole('button', { name: /Resend in/ })).toBeDisabled();
    const input = dialog.getByRole('textbox', { name: 'Verification code' });
    await expect(input).toHaveAttribute('autocomplete', 'one-time-code');
    const validCode = await generateTwoFactorTokenFromEmail({ envelopeId: recipient.envelopeId, email: signer.email });
    await input.fill(validCode === '000000' ? '111111' : '000000');
    await dialog.getByRole('button', { name: 'Continue to final review' }).click();
    expect((await prisma.recipient.findUniqueOrThrow({ where: { id: recipient.id } })).signingStatus).toBe(
      'NOT_SIGNED',
    );
    await dialog.getByRole('button', { name: 'Sign', exact: true }).click();
    await expect(dialog.getByRole('alert')).toContainText('incorrect or has expired');
    await expect(input).toBeVisible();
    const currentCode = await generateTwoFactorTokenFromEmail({
      envelopeId: recipient.envelopeId,
      email: signer.email,
    });
    if (viewer === 'anonymous') {
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
      await input.fill('');
      await page.evaluate((code) => navigator.clipboard.writeText(`${code.slice(0, 3)} ${code.slice(3)}`), currentCode);
      await input.focus();
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+V' : 'Control+V');
      await expect(input).toHaveValue(currentCode);
    } else {
      await input.fill(currentCode);
    }
    await dialog.getByRole('button', { name: 'Continue to final review' }).click();
    await expect(dialog).toContainText('Your code will be checked when you confirm below');
    expect((await prisma.recipient.findUniqueOrThrow({ where: { id: recipient.id } })).signingStatus).toBe(
      'NOT_SIGNED',
    );
    await dialog.getByRole('button', { name: 'Sign', exact: true }).click();
    await page.waitForURL(`/sign/${recipient.token}/complete`);
    expect((await prisma.recipient.findUniqueOrThrow({ where: { id: recipient.id } })).signingStatus).toBe('SIGNED');
  });
}

test('expired email code offers resend without losing document fields', async ({ page }) => {
  const { user: owner, team } = await seedUser();
  const { user: signer } = await seedUser();
  const { recipients } = await seedPendingDocumentWithFullFields({
    owner,
    teamId: team.id,
    recipients: [signer],
    fields: [FieldType.SIGNATURE],
    updateDocumentOptions: {
      authOptions: createDocumentAuthOptions({ globalAccessAuth: ['TWO_FACTOR_AUTH'], globalActionAuth: [] }),
    },
  });
  const recipient = recipients[0];
  await page.clock.install();
  await page.goto(`/sign/${recipient.token}`, { waitUntil: 'networkidle' });
  await signSignaturePad(page);
  await page.locator(`#field-${recipient.fields[0].id}`).getByRole('button').click();
  await page.getByRole('button', { name: 'Complete', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Sign', exact: true }).click();
  await requestEmail(page, dialog.getByRole('button', { name: /Email verification/ }));
  await page.clock.fastForward(6 * 60_000);
  await expect(dialog).toContainText('This code has expired');
  await expect(dialog.getByRole('button', { name: 'Continue to final review' })).toBeDisabled();
  await requestEmail(page, dialog.getByRole('button', { name: 'Resend code', exact: true }));
  await expect(dialog.getByRole('button', { name: /Resend in/ })).toBeDisabled();
  await expect(page.locator(`#field-${recipient.fields[0].id}`)).toHaveAttribute('data-inserted', 'true');
  expect((await prisma.recipient.findUniqueOrThrow({ where: { id: recipient.id } })).signingStatus).toBe('NOT_SIGNED');
});
