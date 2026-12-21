import { generateSavedSignatureUnlockCode } from '@documenso/lib/server-only/saved-signature/saved-signature-unlock-code';
import { prisma } from '@documenso/prisma';
import { seedPendingDocumentWithFullFields } from '@documenso/prisma/seed/documents';
import { seedUser } from '@documenso/prisma/seed/users';
import { expect, type Page, test } from '@playwright/test';
import { FieldType } from '@prisma/client';

const PDF_PAGE_SELECTOR = 'img[data-page-number]';

test.describe.configure({ mode: 'parallel' });

const openSignatureDialog = async (page: Page, token: string) => {
  await page.goto(`/sign/${token}`);

  await expect(page.locator(PDF_PAGE_SELECTOR).first()).toBeVisible({ timeout: 30_000 });

  await page.getByTestId('signature-pad-dialog-button').click();

  return page.getByTestId('saved-signatures');
};

for (const internalVersion of [1, 2] as const) {
  test(`[SAVED_SIGNATURES]: a signer saves, reuses, updates and deletes a signature across documents (v${internalVersion})`, async ({
    page,
  }) => {
    const email = `saved-ui-v${internalVersion}-${Date.now()}@test.documenso.com`;
    const { user: owner, team } = await seedUser();

    const seedSigningLink = async () => {
      const { recipients } = await seedPendingDocumentWithFullFields({
        owner,
        teamId: team.id,
        recipients: [email],
        fields: [FieldType.SIGNATURE],
        updateDocumentOptions: { internalVersion },
      });

      return recipients[0].token;
    };

    const firstToken = await seedSigningLink();
    const secondToken = await seedSigningLink();

    const firstPanel = await openSignatureDialog(page, firstToken);

    await firstPanel.getByRole('button', { name: 'Email me a code' }).click();
    await expect(firstPanel.getByText(`Enter the 6-digit code we sent to ${email}.`)).toBeVisible();

    await firstPanel.getByLabel('Saved signatures code').fill(await generateSavedSignatureUnlockCode({ email }));
    await expect(firstPanel.getByText('Nothing saved yet.', { exact: false })).toBeVisible();

    await page.getByRole('tab', { name: 'Type' }).click();
    await page.getByTestId('signature-pad-type-input').fill('Ada Lovelace');
    await firstPanel.getByRole('button', { name: 'Save as new' }).click();

    await expect(firstPanel.getByRole('button', { name: 'Use saved signature 1' })).toBeVisible();
    await expect
      .poll(() => prisma.savedSignature.findMany({ where: { email }, select: { signature: true } }))
      .toEqual([{ signature: 'Ada Lovelace' }]);

    // The browser stays unlocked, so the second document offers the signature without another code.
    const secondPanel = await openSignatureDialog(page, secondToken);

    await secondPanel.getByRole('button', { name: 'Use saved signature 1' }).click();
    await expect(page.getByTestId('signature-pad-type-input')).toHaveValue('Ada Lovelace');

    await page.getByTestId('signature-pad-type-input').fill('A. Lovelace');
    await secondPanel.getByRole('button', { name: 'Update selected' }).click();

    await expect
      .poll(() => prisma.savedSignature.findMany({ where: { email }, select: { signature: true } }))
      .toEqual([{ signature: 'A. Lovelace' }]);

    await secondPanel.getByRole('button', { name: 'Delete saved signature 1' }).click();

    await expect(secondPanel.getByText('Nothing saved yet.', { exact: false })).toBeVisible();
    await expect.poll(() => prisma.savedSignature.count({ where: { email } })).toBe(0);
  });
}
