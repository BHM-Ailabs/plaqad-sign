# Plaqad Sign

Plaqad Sign is Plaqad's electronic signing service. It is a modified build of
[Documenso](https://github.com/documenso/documenso) Community Edition **v2.21.1**, distributed under the GNU Affero
General Public License v3.0.

Production runs at <https://sign.plaqad.com>, where Plaqad Talent sends HR documents for signature. The former host
`sign.talent.plaqad.com` redirects there.

Production is hosted in the **ailabs-bhm** Railway workspace:
[plaqad-sign](https://railway.com/project/445f0008-e256-4e5b-a28d-4746f9ed9090).
The Cloudflare `plaqad-sign-proxy` Worker preserves the public URL and cookie isolation.
The app uses a private GHCR image pinned by digest and PostgreSQL 18 on a persistent Railway volume.
PDFs remain in PostgreSQL; daily and weekly Railway volume backups are enabled.
Deployment settings and rollback procedures are in Plaqad Talent's `deploy/documenso/README.md`.

## Changes from Documenso

Plaqad changes include:

- product name, logos, icons, colours and page metadata;
- email presentation and default sender identity;
- "Powered by Documenso" attribution and an in-product link to this source code;
- default support address and PDF signature reason;
- request-bound email-code guidance, resend recovery and a separate final signature confirmation after code entry;
- native Plaqad sign-in for existing, administrator-provisioned Sign accounts;
- [saved signatures](#saved-signatures) for signers.

Signing policy, sealing, audit evidence, document APIs, webhooks and document storage remain unchanged. This repository
is a fork of Documenso; the exact modifications are the commits on top of upstream tag `v2.21.1`
(`git log v2.21.1..main`).

### Saved signatures

Signers can keep up to 10 drawn, typed or uploaded signatures and reuse them on any document. The signature dialogs
on the signing page let them pick, add, update and delete saved signatures. Picking one only fills the signature pad.
The signer still applies it to each field and completes the document as before.

Signers have no Plaqad Sign accounts, so saved signatures belong to the recipient's email address. They are shared
across all documents sent to that address. They stay locked until the signer proves control of the mailbox. **Email
me a code** sends a 6-digit code, valid for 5 minutes, to the recipient's address. Entering it unlocks that browser for
30 days, or until the signer selects **Lock on this device**. A signing link alone cannot read or change the
library, so operators who copy links and anyone a link was forwarded to see nothing. A browser unlocked for one
address never shows those signatures on another recipient's link. The unlock code is separate from a document's
access code: neither can stand in for the other.

The data is in the `SavedSignature` and `SavedSignatureSession` tables (migration
`20261218120000_add_saved_signatures`). Sessions are stored as hashes of the cookie token.

## Private access and Plaqad login

Plaqad Sign remains a private service. Keep `NEXT_PUBLIC_DISABLE_SIGNUP=true` in production.
Administrators must provision each user's Sign account with their work email and grant the required
organisation/team membership separately. A central Plaqad account alone does not grant access to Sign.

To enable **Continue with Plaqad**:

1. Register Sign as a client in central Plaqad Auth with the exact redirect URI
   `https://sign.plaqad.com/api/auth/callback/plaqad` (or your Sign origin followed by
   `/api/auth/callback/plaqad`). Set `NEXT_PUBLIC_WEBAPP_URL` to that Sign origin.
2. Configure server-only `NEXT_PRIVATE_PLAQAD_CLIENT_ID`, `NEXT_PRIVATE_PLAQAD_CLIENT_SECRET` and
   `NEXT_PRIVATE_PLAQAD_SERVICE_ID`. Use the central service's internal database ID, not a workspace ID or OAuth client ID.
   `NEXT_PRIVATE_PLAQAD_AUTH_URL` defaults to `https://account-api.plaqad.com`.
   Never expose these settings through `NEXT_PUBLIC_*` variables.
3. Use **Continue with Plaqad** on the normal sign-in page. The central account must have a verified email
   matching an existing Sign account. If access is not provisioned, ask the Sign administrator to enable that
   work email. Central roles and entitlements do not change Sign permissions or memberships.

This integration uses Plaqad's authorization-code flow, not OIDC discovery; leave existing Google, Microsoft
and OIDC configuration separate. Password and passkey login remain available according to their existing
settings. Users with local two-factor authentication must use password or passkey login. The global
`NEXT_PUBLIC_DISABLE_SIGNIN` switch also disables Plaqad login.

Plaqad login is not offered in embedded signing popups: those use a separate nonce-bound authentication flow.
Existing embedded login methods remain unchanged.

## Source code offer

AGPL-3.0 section 13 requires offering every network user the source of the version they are using. Each release
links to its exact tag from the product footer through `PLAQAD_SIGN_SOURCE_URL` in
`packages/lib/constants/plaqad-sign.ts`. Release tags are named `v<upstream version>-plaqad.<n>`.

## Release

1. Set `PLAQAD_SIGN_RELEASE` in `packages/lib/constants/plaqad-sign.ts` to the new tag and merge the release
   through a reviewed PR with required checks passing.
2. Tag that approved commit with the same name and push the tag.
3. Run the **Release signing image** GitHub Action (`.github/workflows/release-image.yml`) with that tag. It checks
   the tag against `PLAQAD_SIGN_RELEASE`, builds, pushes and prints the image digest. To build by hand instead, from a
   clean checkout of the tag with GHCR package-write access:

   ```sh
   docker buildx build --platform linux/amd64 -f docker/Dockerfile \
     -t ghcr.io/bhm-ailabs/plaqad-sign:<tag> --push .
   ```

4. Record the currently deployed Railway image digest for rollback and take a database-volume backup.
   In the `plaqad-sign` service's source settings, pin
   `ghcr.io/bhm-ailabs/plaqad-sign:<tag>@sha256:<digest>` and deploy. Change only the source image;
   preserve database references, signing certificate, encryption keys and all other service settings.
   Private-image credentials live in Railway's registry settings, never application variables or source control.
5. Verify `/api/health`, `/api/certificate-status`, the signed-in UI and the exact source link at the public URL.
   Roll back to the preceding Railway image only when its schema remains compatible; otherwise restore the
   matching database backup under a write freeze, following the Talent runbook.

Fly's database is a frozen migration copy, not a live replica. Never switch traffic back to it after Railway
has accepted writes.

## Upgrading Documenso

1. Fetch upstream tags: `git fetch upstream --tags` (`upstream` = <https://github.com/documenso/documenso>).
2. On a branch from `main`, rebase the Plaqad commits onto the new tag, resolving conflicts:
   `git rebase --onto <new-upstream-tag> <previous-upstream-tag>`.
3. Bump `PLAQAD_SIGN_RELEASE` and release as above. Upstream database migrations run on boot, so follow the Talent
   runbook's snapshot-before-upgrade step.

## Development

Development setup, configuration and self-hosting documentation are upstream's: <https://docs.documenso.com>. The
original project README is at <https://github.com/documenso/documenso/blob/v2.21.1/README.md>.

## License

- AGPL-3.0: see [LICENSE](./LICENSE).
- `packages/ee` remains under the Documenso Commercial License ([packages/ee/LICENSE](./packages/ee/LICENSE)). Plaqad
  Sign does not enable or modify Enterprise Edition features.
- Attribution and modification notice: [NOTICE](./NOTICE).

Report Plaqad Sign security issues to support@plaqad.com. Report vulnerabilities in Documenso itself through
[Documenso's security policy](https://github.com/documenso/documenso/security/policy).
