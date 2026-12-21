import { createHash, randomBytes } from 'node:crypto';

import { prisma } from '@documenso/prisma';
import { parse, serialize } from 'hono/utils/cookie';

import { formatHostCookieName, shouldUseSecureCookies } from '../../constants/auth';
import { SAVED_SIGNATURE_SESSION_DAYS } from '../../constants/saved-signatures';

const SAVED_SIGNATURE_SESSION_COOKIE_NAME = formatHostCookieName('saved_signatures');

// Host-only and not partitioned: the library is offered on top-level signing pages, never inside embeds.
const savedSignatureSessionCookieOptions = {
  httpOnly: true,
  path: '/',
  sameSite: 'Lax',
  secure: shouldUseSecureCookies(),
} as const;

const hashSessionToken = (token: string) => createHash('sha256').update(token).digest('hex');

const readSessionToken = (headers: Headers) => {
  const cookies = parse(headers.get('cookie') ?? '', SAVED_SIGNATURE_SESSION_COOKIE_NAME);

  return cookies[SAVED_SIGNATURE_SESSION_COOKIE_NAME] || null;
};

/**
 * Starts a session for a browser that just proved control of `email`, replacing the one the browser already had.
 *
 * @returns The `Set-Cookie` header value that carries the session.
 */
export const createSavedSignatureSession = async ({ email, headers }: { email: string; headers: Headers }) => {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SAVED_SIGNATURE_SESSION_DAYS * 24 * 60 * 60 * 1000);
  const previousToken = readSessionToken(headers);

  await prisma.$transaction([
    prisma.savedSignatureSession.deleteMany({
      where: {
        OR: [
          ...(previousToken ? [{ id: hashSessionToken(previousToken) }] : []),
          { email, expiresAt: { lte: new Date() } },
        ],
      },
    }),
    prisma.savedSignatureSession.create({
      data: {
        id: hashSessionToken(token),
        email,
        expiresAt,
      },
    }),
  ]);

  return serialize(SAVED_SIGNATURE_SESSION_COOKIE_NAME, token, {
    ...savedSignatureSessionCookieOptions,
    expires: expiresAt,
  });
};

/**
 * The email whose saved signatures this browser has unlocked, if any.
 */
export const getSavedSignatureSessionEmail = async (headers: Headers) => {
  const token = readSessionToken(headers);

  if (!token) {
    return null;
  }

  const session = await prisma.savedSignatureSession.findFirst({
    where: {
      id: hashSessionToken(token),
      expiresAt: {
        gt: new Date(),
      },
    },
    select: {
      email: true,
    },
  });

  return session?.email ?? null;
};

/**
 * Ends this browser's session.
 *
 * @returns The `Set-Cookie` header value that clears the session cookie.
 */
export const deleteSavedSignatureSession = async (headers: Headers) => {
  const token = readSessionToken(headers);

  if (token) {
    await prisma.savedSignatureSession.deleteMany({
      where: {
        id: hashSessionToken(token),
      },
    });
  }

  return serialize(SAVED_SIGNATURE_SESSION_COOKIE_NAME, '', {
    ...savedSignatureSessionCookieOptions,
    maxAge: 0,
  });
};
