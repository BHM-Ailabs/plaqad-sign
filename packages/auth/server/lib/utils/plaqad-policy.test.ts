import { createLocalJWKSet, exportJWK, generateKeyPair, type JWTPayload, type JWTVerifyGetKey, SignJWT } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';

import {
  PLAQAD_FLOW_MAX_AGE_SECONDS,
  type PlaqadProvisionedUser,
  selectPlaqadProvisionedUser,
  validatePlaqadFlow,
  validatePlaqadIdentity,
  validatePlaqadRedirectPath,
} from './plaqad-policy';

const issuer = 'https://account-api.plaqad.com';
const serviceId = 'sign-service';
const identity = { sub: 'central-user-1', email: 'Person@Example.com', name: 'Person', emailVerified: true };
let privateKey: CryptoKey;
let otherPrivateKey: CryptoKey;
let key: JWTVerifyGetKey;

beforeAll(async () => {
  const pair = await generateKeyPair('RS256');
  privateKey = pair.privateKey;
  otherPrivateKey = (await generateKeyPair('RS256')).privateKey;
  key = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), kid: 'sign-key', alg: 'RS256' }] });
});

const exchange = async (claims: JWTPayload = {}, signingKey = privateKey) => ({
  user: identity,
  token: await new SignJWT({
    iss: issuer,
    sub: identity.sub,
    email: identity.email,
    name: identity.name,
    service_id: serviceId,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 300,
    ...claims,
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'sign-key' })
    .sign(signingKey),
});

const verify = async (response: unknown) => validatePlaqadIdentity(response, { issuer, serviceId, key });

describe('Plaqad exchange identity verification', () => {
  it('accepts a signed, verified identity without importing central roles or entitlements', async () => {
    const response = await exchange({ roles: ['admin'], entitlements: ['*'] });
    expect(await verify(response)).toEqual(identity);
  });

  it.each([
    ['issuer', { iss: 'https://attacker.example' }],
    ['service', { service_id: 'another-service' }],
    ['expiry', { exp: Math.floor(Date.now() / 1000) - 60 }],
    ['future issuance', { iat: Math.floor(Date.now() / 1000) + 3600 }],
    ['subject', { sub: 'another-user' }],
    ['email', { email: 'another@example.com' }],
    ['name', { name: 'Another Person' }],
    ['missing expiry', { exp: undefined }],
    ['missing service', { service_id: undefined }],
  ])('rejects an invalid %s claim', async (_name, claims) => {
    await expect(verify(await exchange(claims))).rejects.toMatchObject({ code: 'INVALID_TOKEN' });
  });

  it('rejects a signature from a different RSA key', async () => {
    await expect(verify(await exchange({}, otherPrivateKey))).rejects.toMatchObject({ code: 'INVALID_TOKEN' });
  });

  it('rejects a valid signature using an algorithm other than RS256', async () => {
    const pair = await generateKeyPair('PS256');
    const token = await new SignJWT({
      iss: issuer,
      sub: identity.sub,
      email: identity.email,
      name: identity.name,
      service_id: serviceId,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 300,
    })
      .setProtectedHeader({ alg: 'PS256' })
      .sign(pair.privateKey);
    const psKey = createLocalJWKSet({ keys: [await exportJWK(pair.publicKey)] });
    await expect(
      validatePlaqadIdentity({ token, user: identity }, { issuer, serviceId, key: psKey }),
    ).rejects.toMatchObject({ code: 'INVALID_TOKEN' });
  });

  it('requires the authoritative verified-email boolean, not truthy values or a JWT claim', async () => {
    const response = await exchange({ email_verified: true });
    await expect(verify({ ...response, user: { ...identity, emailVerified: false } })).rejects.toMatchObject({
      code: 'UNVERIFIED_EMAIL',
    });
    await expect(verify({ ...response, user: { ...identity, emailVerified: 'true' } })).rejects.toMatchObject({
      code: 'INVALID_TOKEN',
    });
    const { emailVerified: _emailVerified, ...unverifiedIdentity } = identity;
    await expect(verify({ ...response, user: unverifiedIdentity })).rejects.toMatchObject({ code: 'INVALID_TOKEN' });
  });
});

const state = 'a'.repeat(43);
const flow = () => ({
  state,
  codeVerifier: 'b'.repeat(43),
  issuedAt: Date.now(),
  redirectPath: '/documents?view=all',
});

describe('Plaqad callback state and return path', () => {
  it('retains the verifier and local return path only for the matching unexpired flow', () => {
    const payload = flow();
    expect(validatePlaqadFlow(JSON.stringify(payload), state)).toEqual(payload);
  });

  it('rejects missing, mismatched, malformed, expired, and future state cookies', () => {
    const payload = flow();
    const invalidFlows = [
      undefined,
      false,
      '{',
      JSON.stringify({ ...payload, state: 'wrong'.repeat(10) }),
      JSON.stringify({ ...payload, issuedAt: Date.now() - PLAQAD_FLOW_MAX_AGE_SECONDS * 1000 }),
      JSON.stringify({ ...payload, issuedAt: Date.now() + 60_000 }),
      JSON.stringify({ ...payload, codeVerifier: '' }),
    ];
    for (const raw of invalidFlows) {
      expect(() => validatePlaqadFlow(raw, state)).toThrow();
    }
    expect(() => validatePlaqadFlow(JSON.stringify(payload), undefined)).toThrow();
  });

  it.each([
    'https://attacker.example',
    '//attacker.example',
    '/\\attacker.example',
    '/%2fattacker.example',
    '/%5cattacker.example',
    '/\n/attacker.example',
    '/%0d%0aLocation:evil',
    'javascript:alert(1)',
    '%2f%2fattacker.example',
    '/%',
  ])('rejects an unsafe return path %j at initiation and callback', (redirectPath) => {
    expect(() => validatePlaqadRedirectPath(redirectPath)).toThrow();
    expect(() => validatePlaqadFlow(JSON.stringify({ ...flow(), redirectPath }), state)).toThrow();
  });
});

const provisionedUser: PlaqadProvisionedUser = {
  id: 42,
  email: 'person@example.com',
  emailVerified: new Date('2026-01-01T00:00:00Z'),
  disabled: false,
  twoFactorEnabled: false,
};
const selectUser = (emailCandidates: PlaqadProvisionedUser[], linkedUser: PlaqadProvisionedUser | null = null) =>
  selectPlaqadProvisionedUser({ identity, linkedUser, emailCandidates, serviceAccountEmails: ['service@example.com'] });

describe('Plaqad provisioned-account authorization', () => {
  it('links only one existing verified user, matching email case-insensitively', () => {
    expect(selectUser([provisionedUser])).toEqual(provisionedUser);
  });

  it('preserves the stable subject mapping after an email change', () => {
    const linkedUser = { ...provisionedUser, email: 'renamed@example.com' };
    expect(selectUser([{ ...provisionedUser, id: 99 }], linkedUser)).toEqual(linkedUser);
  });

  it('rejects unprovisioned, mismatched, and ambiguous email matches', () => {
    for (const candidates of [
      [],
      [{ ...provisionedUser, email: 'other@example.com' }],
      [provisionedUser, { ...provisionedUser, id: 99, email: 'PERSON@example.com' }],
    ]) {
      expect(() => selectUser(candidates)).toThrowError(
        expect.objectContaining({ code: 'PLAQAD_ACCOUNT_NOT_PROVISIONED' }),
      );
    }
  });

  it.each([
    [{ disabled: true }, 'ACCOUNT_DISABLED'],
    [{ twoFactorEnabled: true }, 'TWO_FACTOR_AUTH_FAILED'],
    [{ emailVerified: null }, 'UNVERIFIED_EMAIL'],
    [{ email: 'SERVICE@example.com' }, 'FORBIDDEN'],
  ])('rejects restricted linked accounts %j', (changes, code) => {
    expect(() => selectUser([], { ...provisionedUser, ...changes })).toThrowError(expect.objectContaining({ code }));
  });
});
