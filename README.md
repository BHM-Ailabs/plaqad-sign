# Plaqad Sign

Plaqad Sign is Plaqad's electronic signing service. It is a modified build of
[Documenso](https://github.com/documenso/documenso) Community Edition **v2.21.1**, distributed under the GNU Affero
General Public License v3.0.

Production runs at <https://sign.talent.plaqad.com>, where Plaqad Talent sends HR documents for signature.

Production is hosted in the **ailabs-bhm** Railway workspace:
[plaqad-sign](https://railway.com/project/445f0008-e256-4e5b-a28d-4746f9ed9090).
The Cloudflare `plaqad-sign-proxy` Worker preserves the public URL and cookie isolation.
The app uses a private GHCR image pinned by digest and PostgreSQL 18 on a persistent Railway volume.
PDFs remain in PostgreSQL; daily and weekly Railway volume backups are enabled.
Deployment settings and rollback procedures are in Plaqad Talent's `deploy/documenso/README.md`.

## Changes from Documenso

Plaqad changes presentation and the recipient confirmation experience:

- product name, logos, icons, colours and page metadata;
- email presentation and default sender identity;
- "Powered by Documenso" attribution and an in-product link to this source code;
- default support address and PDF signature reason.
- request-bound email-code guidance, resend recovery and a separate final signature confirmation after code entry.

Signing policy, sealing, audit evidence, the API, webhooks and data handling are unchanged from upstream. This repository
is a fork of Documenso; the exact modifications are the commits on top of upstream tag `v2.21.1`
(`git log v2.21.1..main`).

## Source code offer

AGPL-3.0 section 13 requires offering every network user the source of the version they are using. Each release
links to its exact tag from the product footer through `PLAQAD_SIGN_SOURCE_URL` in
`packages/lib/constants/plaqad-sign.ts`. Release tags are named `v<upstream version>-plaqad.<n>`.

## Release

1. Set `PLAQAD_SIGN_RELEASE` in `packages/lib/constants/plaqad-sign.ts` to the new tag and merge the release
   through a reviewed PR with required checks passing.
2. Tag that approved commit with the same name and push the tag.
3. From a clean checkout of the tag, authenticate to GHCR with package-write access, then build and push:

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
