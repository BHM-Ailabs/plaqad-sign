import { formatPath, NEXT_PUBLIC_WEBAPP_URL } from '@documenso/lib/constants/app';
import { formatHostCookieName, isSigninDisabledGlobally, shouldUseSecureCookies } from '@documenso/lib/constants/auth';
import { AppError, AppErrorCode } from '@documenso/lib/errors/app-error';
import { deletedServiceAccountEmail } from '@documenso/lib/server-only/user/service-accounts/deleted-account';
import { legacyServiceAccountEmail } from '@documenso/lib/server-only/user/service-accounts/legacy-service-account';
import { env } from '@documenso/lib/utils/env';
import { normalizeReturnTo } from '@documenso/lib/utils/is-valid-return-to';
import { prisma } from '@documenso/prisma';
import { UserSecurityAuditLogType } from '@prisma/client';
import { CodeChallengeMethod, generateCodeVerifier, generateState, OAuth2Client } from 'arctic';
import type { Context } from 'hono';
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie';
import { createRemoteJWKSet, type JWTVerifyGetKey } from 'jose';

import type { HonoAuthContext } from '../../types/context';
import { AuthenticationErrorCode } from '../errors/error-codes';
import { getAuthSecret } from '../session/session-cookies';
import { onAuthorize } from './authorizer';
import {
  PLAQAD_FLOW_MAX_AGE_SECONDS,
  type PlaqadFlow,
  type PlaqadIdentity,
  selectPlaqadProvisionedUser,
  validatePlaqadFlow,
  validatePlaqadIdentity,
  validatePlaqadRedirectPath,
} from './plaqad-policy';

const getPlaqadOptions = () => {
  if (isSigninDisabledGlobally()) {
    throw new AppError(AuthenticationErrorCode.SigninDisabled, { statusCode: 403 });
  }

  const clientId = env('NEXT_PRIVATE_PLAQAD_CLIENT_ID');
  const clientSecret = env('NEXT_PRIVATE_PLAQAD_CLIENT_SECRET');
  const serviceId = env('NEXT_PRIVATE_PLAQAD_SERVICE_ID');
  const authUrl = env('NEXT_PRIVATE_PLAQAD_AUTH_URL') || 'https://account-api.plaqad.com';

  if (!clientId || !clientSecret || !serviceId) {
    throw new AppError(AppErrorCode.NOT_SETUP, { statusCode: 400 });
  }

  const url = new URL(authUrl);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
  ) {
    throw new AppError(AppErrorCode.NOT_SETUP, { statusCode: 400 });
  }

  return {
    clientId,
    clientSecret,
    serviceId,
    authUrl,
    endpointBase: authUrl.replace(/\/$/, ''),
    redirectUrl: new URL(formatPath('/api/auth/callback/plaqad'), NEXT_PUBLIC_WEBAPP_URL()).toString(),
  };
};

const getFlowCookieOptions = () => ({
  httpOnly: true,
  secure: shouldUseSecureCookies(),
  sameSite: 'lax' as const,
  path: '/',
});

let jwks: { url: string; key: JWTVerifyGetKey } | undefined;

const getPlaqadKey = (authUrl: string) => {
  const url = `${authUrl}/.well-known/jwks.json`;
  if (jwks?.url !== url) {
    jwks = { url, key: createRemoteJWKSet(new URL(url)) };
  }
  return jwks.key;
};

export const handlePlaqadAuthorize = async (c: Context<HonoAuthContext>, redirectPath?: string) => {
  const options = getPlaqadOptions();
  const origin = c.req.header('origin');
  if (
    (origin && origin !== new URL(NEXT_PUBLIC_WEBAPP_URL()).origin) ||
    c.req.header('sec-fetch-site') === 'cross-site'
  ) {
    throw new AppError(AuthenticationErrorCode.InvalidRequest, { statusCode: 400 });
  }

  const localPath = redirectPath === undefined ? formatPath('/') : validatePlaqadRedirectPath(redirectPath);
  const flow: PlaqadFlow = {
    state: generateState(),
    codeVerifier: generateCodeVerifier(),
    issuedAt: Date.now(),
    redirectPath: validatePlaqadRedirectPath(normalizeReturnTo(localPath) ?? formatPath('/')),
  };

  const client = new OAuth2Client(options.clientId, options.clientSecret, options.redirectUrl);
  const url = client.createAuthorizationURLWithPKCE(
    `${options.endpointBase}/authorize`,
    flow.state,
    CodeChallengeMethod.S256,
    flow.codeVerifier,
    [],
  );

  await setSignedCookie(c, formatHostCookieName('plaqad_oauth_flow'), JSON.stringify(flow), getAuthSecret(), {
    ...getFlowCookieOptions(),
    maxAge: PLAQAD_FLOW_MAX_AGE_SECONDS,
  });
  c.header('Cache-Control', 'no-store');
  return c.json({ redirectUrl: url.toString() });
};

const provisionedUserSelect = {
  id: true,
  email: true,
  emailVerified: true,
  disabled: true,
  twoFactorEnabled: true,
} as const;

const resolvePlaqadUser = async (identity: PlaqadIdentity, c: Context<HonoAuthContext>) => {
  const metadata = c.get('requestMetadata');
  return prisma.$transaction(
    async (tx) => {
      const account = await tx.account.findUnique({
        where: { provider_providerAccountId: { provider: 'plaqad', providerAccountId: identity.sub } },
        select: { user: { select: provisionedUserSelect } },
      });
      const emailCandidates = account
        ? []
        : await tx.user.findMany({
            where: { email: { equals: identity.email, mode: 'insensitive' } },
            select: provisionedUserSelect,
            take: 2,
          });
      const user = selectPlaqadProvisionedUser({
        identity,
        linkedUser: account?.user ?? null,
        emailCandidates,
        serviceAccountEmails: [
          legacyServiceAccountEmail(),
          deletedServiceAccountEmail(),
          'serviceaccount@documenso.com',
          'deleted-account@documenso.com',
        ],
      });

      if (!account) {
        const otherPlaqadAccount = await tx.account.findFirst({
          where: { provider: 'plaqad', userId: user.id },
          select: { id: true },
        });
        if (otherPlaqadAccount) {
          throw new AppError(AuthenticationErrorCode.InvalidCredentials, { statusCode: 403 });
        }

        await tx.account.create({
          data: { userId: user.id, type: 'oauth', provider: 'plaqad', providerAccountId: identity.sub },
        });
        await tx.userSecurityAuditLog.create({
          data: {
            userId: user.id,
            ipAddress: metadata.ipAddress,
            userAgent: metadata.userAgent,
            type: UserSecurityAuditLogType.ACCOUNT_SSO_LINK,
          },
        });
      }

      return user;
    },
    { isolationLevel: 'Serializable' },
  );
};

export const handlePlaqadCallback = async (c: Context<HonoAuthContext>) => {
  c.header('Cache-Control', 'no-store');
  c.header('Referrer-Policy', 'no-referrer');
  const cookieName = formatHostCookieName('plaqad_oauth_flow');

  try {
    let rawFlow: string | false | undefined;
    try {
      rawFlow = await getSignedCookie(c, getAuthSecret(), cookieName);
    } finally {
      // Consume even malformed cookies and provider error callbacks before any network request.
      deleteCookie(c, cookieName, getFlowCookieOptions());
    }

    const flow = validatePlaqadFlow(rawFlow, c.req.query('state'));
    const code = c.req.query('code');
    if (!code || c.req.query('error')) {
      throw new AppError(AuthenticationErrorCode.InvalidRequest, { statusCode: 400 });
    }

    const options = getPlaqadOptions();
    const response = await fetch(`${options.endpointBase}/api/v1/token/exchange`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        code,
        client_id: options.clientId,
        client_secret: options.clientSecret,
        redirect_uri: options.redirectUrl,
        code_verifier: flow.codeVerifier,
      }),
    });
    if (!response.ok) {
      throw new AppError(AuthenticationErrorCode.InvalidToken, { statusCode: 401 });
    }

    const identity = await validatePlaqadIdentity(await response.json(), {
      issuer: options.authUrl,
      serviceId: options.serviceId,
      key: getPlaqadKey(options.endpointBase),
    });
    const user = await resolvePlaqadUser(identity, c);
    await onAuthorize({ userId: user.id }, c);
    return c.redirect(flow.redirectPath, 302);
  } catch (error) {
    const errorUrl = new URL(formatPath('/signin'), NEXT_PUBLIC_WEBAPP_URL());
    errorUrl.searchParams.set('error', error instanceof AppError ? error.code : AuthenticationErrorCode.InvalidToken);
    return c.redirect(errorUrl.toString(), 302);
  }
};
