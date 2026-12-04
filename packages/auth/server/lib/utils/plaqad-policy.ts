import { AppError, AppErrorCode } from '@documenso/lib/errors/app-error';
import { type JWTVerifyGetKey, jwtVerify } from 'jose';
import { z } from 'zod';

import { AuthenticationErrorCode } from '../errors/error-codes';
import { isEqualSecret } from './is-equal-secret';

export const PLAQAD_FLOW_MAX_AGE_SECONDS = 600;

const ZPlaqadUser = z.object({
  sub: z.string().min(1),
  email: z.string().email(),
  name: z.string(),
  emailVerified: z.boolean(),
});

const ZPlaqadExchange = z.object({
  token: z.string().min(1),
  user: ZPlaqadUser,
});

const ZPlaqadFlow = z.object({
  state: z.string().min(32),
  codeVerifier: z.string().min(43).max(128),
  issuedAt: z.number().int(),
  redirectPath: z.string(),
});

export type PlaqadIdentity = z.infer<typeof ZPlaqadUser>;
export type PlaqadFlow = z.infer<typeof ZPlaqadFlow>;

export const validatePlaqadIdentity = async (
  exchange: unknown,
  options: { issuer: string; serviceId: string; key: JWTVerifyGetKey },
): Promise<PlaqadIdentity> => {
  const parsed = ZPlaqadExchange.safeParse(exchange);

  if (!parsed.success) {
    throw new AppError(AuthenticationErrorCode.InvalidToken, { statusCode: 401 });
  }

  const { token, user } = parsed.data;
  const { payload } = await jwtVerify(token, options.key, {
    algorithms: ['RS256'],
    issuer: options.issuer,
    requiredClaims: ['iss', 'exp', 'iat', 'sub', 'email', 'name', 'service_id'],
  }).catch(() => {
    throw new AppError(AuthenticationErrorCode.InvalidToken, { statusCode: 401 });
  });

  if (
    payload.service_id !== options.serviceId ||
    payload.sub !== user.sub ||
    payload.email !== user.email ||
    payload.name !== user.name ||
    typeof payload.iat !== 'number' ||
    payload.iat > Math.floor(Date.now() / 1000)
  ) {
    throw new AppError(AuthenticationErrorCode.InvalidToken, { statusCode: 401 });
  }

  // Plaqad's exchange endpoint supplies verification status; its JWT is not an OIDC ID token.
  if (user.emailVerified !== true) {
    throw new AppError(AuthenticationErrorCode.UnverifiedEmail, { statusCode: 403 });
  }

  return user;
};

export const validatePlaqadRedirectPath = (path: string): string => {
  // Reject encoded separators too: a later router must not reinterpret a local path as an authority.
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    throw new AppError(AuthenticationErrorCode.InvalidRequest, { statusCode: 400 });
  }

  if (
    !path.startsWith('/') ||
    path.startsWith('//') ||
    !decoded.startsWith('/') ||
    decoded.startsWith('//') ||
    /[\\\s\p{Cc}]/u.test(decoded)
  ) {
    throw new AppError(AuthenticationErrorCode.InvalidRequest, { statusCode: 400 });
  }

  return path;
};

export const validatePlaqadFlow = (raw: string | false | undefined, state: string | undefined): PlaqadFlow => {
  let value: unknown;
  try {
    value = raw ? JSON.parse(raw) : null;
  } catch {
    throw new AppError(AuthenticationErrorCode.InvalidRequest, { statusCode: 400 });
  }

  const parsed = ZPlaqadFlow.safeParse(value);
  if (!parsed.success || !state || !isEqualSecret(state, parsed.data.state)) {
    throw new AppError(AuthenticationErrorCode.InvalidRequest, { statusCode: 400 });
  }

  const age = Date.now() - parsed.data.issuedAt;
  if (age < 0 || age >= PLAQAD_FLOW_MAX_AGE_SECONDS * 1000) {
    throw new AppError(AuthenticationErrorCode.InvalidRequest, { statusCode: 400 });
  }

  validatePlaqadRedirectPath(parsed.data.redirectPath);
  return parsed.data;
};

export type PlaqadProvisionedUser = {
  id: number;
  email: string;
  emailVerified: Date | null;
  disabled: boolean;
  twoFactorEnabled: boolean;
};

export const selectPlaqadProvisionedUser = ({
  identity,
  linkedUser,
  emailCandidates,
  serviceAccountEmails,
}: {
  identity: PlaqadIdentity;
  linkedUser: PlaqadProvisionedUser | null;
  emailCandidates: PlaqadProvisionedUser[];
  serviceAccountEmails: string[];
}): PlaqadProvisionedUser => {
  const user = linkedUser ?? (emailCandidates.length === 1 ? emailCandidates[0] : undefined);

  if (!user || (!linkedUser && user.email.toLowerCase() !== identity.email.toLowerCase())) {
    throw new AppError(AuthenticationErrorCode.PlaqadAccountNotProvisioned, { statusCode: 403 });
  }

  if (
    serviceAccountEmails.some(
      (email) =>
        email.toLowerCase() === user.email.toLowerCase() || email.toLowerCase() === identity.email.toLowerCase(),
    )
  ) {
    throw new AppError(AppErrorCode.FORBIDDEN, { statusCode: 403 });
  }

  if (user.disabled) {
    throw new AppError(AuthenticationErrorCode.AccountDisabled, { statusCode: 403 });
  }

  if (user.twoFactorEnabled) {
    throw new AppError(AppErrorCode.TWO_FACTOR_AUTH_FAILED, {
      statusCode: 403,
      message:
        'Your Sign account has two-factor authentication enabled. Sign in with your email/password or passkey instead.',
    });
  }

  // Do not silently retain a potentially pre-claimed password on an unverified local account.
  if (!user.emailVerified) {
    throw new AppError(AuthenticationErrorCode.UnverifiedEmail, { statusCode: 403 });
  }

  return user;
};
