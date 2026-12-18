import { NEXT_PUBLIC_WEBAPP_URL } from '@documenso/lib/constants/app';
import { SAVED_SIGNATURES_LIMIT } from '@documenso/lib/constants/saved-signatures';
import { generateSavedSignatureUnlockCode } from '@documenso/lib/server-only/saved-signature/saved-signature-unlock-code';
import { prisma } from '@documenso/prisma';
import { seedPendingDocumentWithFullFields } from '@documenso/prisma/seed/documents';
import { seedUser } from '@documenso/prisma/seed/users';
import type { APIRequestContext, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { FieldType } from '@prisma/client';

import { WEBAPP_ORIGIN_HEADERS } from '../../../fixtures/authentication';

const WEBAPP_BASE_URL = NEXT_PUBLIC_WEBAPP_URL();

type SavedSignatureList = {
  isUnlocked: boolean;
  signatures: { id: string; signature: string }[];
};

const callMutation = async (request: APIRequestContext, procedure: string, input?: Record<string, unknown>) => {
  return await request.post(`${WEBAPP_BASE_URL}/api/trpc/savedSignature.${procedure}`, {
    headers: { ...WEBAPP_ORIGIN_HEADERS, 'content-type': 'application/json' },
    data: JSON.stringify({ json: input ?? null }),
  });
};

const findSavedSignatures = async (request: APIRequestContext, token: string): Promise<SavedSignatureList> => {
  const inputParam = encodeURIComponent(JSON.stringify({ json: { token } }));
  const response = await request.get(`${WEBAPP_BASE_URL}/api/trpc/savedSignature.find?input=${inputParam}`);

  expect(response.status()).toBe(200);

  return (await response.json()).result.data.json;
};

const uniqueEmail = (label: string) =>
  `saved-${label}-${Date.now()}-${Math.random().toString(36).slice(2)}@test.documenso.com`;

const seedSigningLink = async (email: string) => {
  const { user: owner, team } = await seedUser();

  const { recipients } = await seedPendingDocumentWithFullFields({
    owner,
    teamId: team.id,
    recipients: [email],
    fields: [FieldType.SIGNATURE],
    updateDocumentOptions: { internalVersion: 2 },
  });

  return recipients[0].token;
};

const unlock = async (page: Page, token: string, email: string) => {
  const code = await generateSavedSignatureUnlockCode({ email });
  const response = await callMutation(page.context().request, 'unlock', { token, code });

  expect(response.status()).toBe(200);
};

test('[SAVED_SIGNATURES]: a signing link alone cannot read or change the saved signatures', async ({ page }) => {
  const email = uniqueEmail('link-only');
  const token = await seedSigningLink(email);
  const request = page.context().request;

  const saved = await prisma.savedSignature.create({ data: { email, signature: 'Original' } });

  expect(await findSavedSignatures(request, token)).toEqual({ isUnlocked: false, signatures: [] });

  const create = await callMutation(request, 'create', { token, signature: 'Injected' });
  const update = await callMutation(request, 'update', { token, id: saved.id, data: { signature: 'Tampered' } });
  const remove = await callMutation(request, 'delete', { token, id: saved.id });

  expect([create.status(), update.status(), remove.status()]).toEqual([401, 401, 401]);

  const validCode = await generateSavedSignatureUnlockCode({ email });
  const wrongCode = String((Number(validCode) + 1) % 1_000_000).padStart(6, '0');

  const wrongUnlock = await callMutation(request, 'unlock', { token, code: wrongCode });

  expect(wrongUnlock.status()).toBe(401);

  expect(await prisma.savedSignature.findMany({ where: { email }, select: { signature: true } })).toEqual([
    { signature: 'Original' },
  ]);
});

test('[SAVED_SIGNATURES]: the emailed code unlocks the library on every link for that email and no other', async ({
  page,
}) => {
  const email = uniqueEmail('owner');
  const firstToken = await seedSigningLink(email);
  const secondToken = await seedSigningLink(email.toUpperCase());
  const strangerToken = await seedSigningLink(uniqueEmail('stranger'));
  const request = page.context().request;

  await unlock(page, firstToken, email);

  const created = await callMutation(request, 'create', { token: firstToken, signature: 'First' });

  expect(created.status()).toBe(200);

  const { id } = (await created.json()).result.data.json;

  const update = await callMutation(request, 'update', { token: secondToken, id, data: { signature: 'Updated' } });

  expect(update.status()).toBe(200);

  expect(await findSavedSignatures(request, secondToken)).toEqual({
    isUnlocked: true,
    signatures: [{ id, signature: 'Updated' }],
  });

  expect(await findSavedSignatures(request, strangerToken)).toEqual({ isUnlocked: false, signatures: [] });

  const strangerDelete = await callMutation(request, 'delete', { token: strangerToken, id });

  expect(strangerDelete.status()).toBe(401);

  const lock = await callMutation(request, 'lock');

  expect(lock.status()).toBe(200);
  expect(await findSavedSignatures(request, firstToken)).toEqual({ isUnlocked: false, signatures: [] });
  expect(await prisma.savedSignature.count({ where: { email } })).toBe(1);
});

test('[SAVED_SIGNATURES]: caps the library and does not store duplicates', async ({ page }) => {
  const email = uniqueEmail('limit');
  const token = await seedSigningLink(email);
  const request = page.context().request;

  await unlock(page, token, email);

  for (let i = 0; i < SAVED_SIGNATURES_LIMIT; i++) {
    const response = await callMutation(request, 'create', { token, signature: `Signature ${i}` });

    expect(response.status()).toBe(200);
  }

  const duplicate = await callMutation(request, 'create', { token, signature: 'Signature 0' });
  const overflow = await callMutation(request, 'create', { token, signature: 'Overflow' });

  expect(duplicate.status()).toBe(200);
  expect(overflow.status()).toBe(400);
  expect(await prisma.savedSignature.count({ where: { email } })).toBe(SAVED_SIGNATURES_LIMIT);
});
