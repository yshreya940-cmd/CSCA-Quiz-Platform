# CSCA Quiz Platform: deployment and operations

This handoff describes the source and recorded production setup as of December 14, 2026. It does not deploy the snapshot, change the existing service or provide server credentials.

## Architecture

The browser runs React/TypeScript built by Vite. The same Express service hosts the compiled frontend and `/api` endpoints. The API checks the student's Supabase session, calls database RPCs using that student's access token, grades source practice and provides the optional AI tutor. Supabase supplies PostgreSQL and email/password authentication. Google Vertex AI supplies tutoring through server-side workload identity federation.

| Source | Responsibility |
| --- | --- |
| `src/main.tsx`, `src/App.tsx` | Browser entry and application navigation |
| `src/components/`, `src/auth/`, `src/services/` | Practice UI, sign-in, recovery, student administration and API client |
| `server.ts`, `server/app.ts` | HTTP server and routes |
| `server/supabase.ts`, `server/authProxy.ts` | Authenticated database access and restricted authentication proxy |
| `server/content.ts`, `server/grading.ts`, `server/data/` | Source content and backend grading |
| `server/ai.ts`, `server/modelClient.ts`, `server/workloadIdentity.ts` | AI tutor and Google workload identity |
| `supabase/migrations/` | Database schema, policies, practice RPCs and student administration |
| `supabase/functions/` | Exact archived source of six retired one-off Edge Functions; these return HTTP 410 and are not used by the active Express application |
| `scripts/seed-supabase.ts` | One-off source content import generation / import |
| `public/`, `src/assets/` | Original papers, question crops, syllabi and images; obtain complete binary assets from the private full source release archive |
| `Dockerfile` | Production frontend and server build |

The runtime uses the public Supabase publishable/anon key and the signed-in user's token. Do not configure a Supabase service-role key on the running web service or in browser variables. Backend answer-key files must remain outside the frontend bundle; the server blocks private source paths.

## Current hosting

- Public origin: **https://csca.applyforchina.com**.
- Provider: **DigitalOcean Droplet**, not App Platform.
- Droplet: `ubuntu-a4c-blog-master`, IP `209.38.148.199`, ID `458632561`.
- Database/authentication: Supabase project `eqyircubnaqgdenqfxri`.
- HTTPS and public routing: nginx, with the CSCA include `/etc/nginx/conf.d/csca-practice.conf`.
- Application: Docker image/container; nginx forwards to a loopback-only host port, and the container uses port `8080`.
- Latest recorded application release: `20261203-1200`, loopback port `3088`, image `sha256:c30f2ed0287b662eb49a8dacca852c16ac6d5a467795ed9feda804d95a598cbb`.
- Application files: `/opt/csca-practice/releases/`; runtime configuration and private credentials: `/opt/csca-practice/shared/`; route backups: `/opt/csca-practice/backups/`.
- Health endpoint: `/api/health`.

There is also a separate staff site on this Droplet. Preserve its container, nginx virtual host and certificates when updating CSCA.

The existing Git remote is `https://github.com/ApplyForChina/CSCA-Exam-Practice.git`. It contains older source; the current account has read access but cannot push this handoff there. This private snapshot is intended for `yshreya940-cmd/CSCA-Quiz-Platform`. No automatic deployment from the new repository is configured by this handoff. The existing workflow uses manually prepared, versioned Docker releases.

## Local setup

Start with the complete private source ZIP, including binary assets, and use Node.js 22. From `app/`:

```bash
npm ci
cp .env.example .env
```

Edit `.env` locally:

```dotenv
PORT=3000
NODE_ENV=development
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_ANON_KEY=YOUR_PUBLIC_PUBLISHABLE_OR_ANON_KEY
```

Then start the integrated Express/Vite server:

```bash
npm run dev
```

Open `http://localhost:3000`. Sign-in requires an authorized account in the configured Supabase project. Adding a local redirect origin or provisioning a new development database should be coordinated with the project owner.

For ordinary checks:

```bash
npm run lint
npm run test:server
node --import tsx --test tests/*.test.mjs
npm run build
```

`npm run build` regenerates PDF.js browser assets through its prebuild script. The handoff snapshot passed TypeScript checking, the production build and all 91 existing tests (32 server and 59 frontend/content tests). These checks do not validate production SMTP delivery or constitute a new production deployment.

## Database setup and migration history

Keep the existing production database intact. First inspect its migration history and compare the installed functions and policies with this snapshot. Do not run the initial table-creation SQL against an initialized project.

The local migration files are:

1. `20261026020542_source_practice.sql`
2. `20261026030858_practice_hardening.sql`
3. `20261124020856_student_directory.sql`
4. `20261125085500_confirm_student.sql`

**Known history mismatch:** the live student confirmation migration is recorded as version `20261125083504`, while the corresponding local file is `20261125085500_confirm_student.sql`. Reconcile its content and migration bookkeeping before using automated migration tooling. A filename difference does not mean the live migration is missing, and replaying it can fail or duplicate work.

For a separate, genuinely fresh database, review and apply all local SQL files in filename order. The student administration migration expects the owner's verified `info@applyforchina.com` account; review that ownership rule for a different environment. This archive does not include Auth accounts, student profiles, practice history or a live database dump.

To prepare the question content import locally:

```bash
npm run db:seed:sql
```

This creates ignored `supabase/seed-source.sql` and `supabase/seed-batches.json` from the included source content and backend keys. Import through an authorized database connection. Alternatively, `npm run db:seed` uses a **local, one-off** `SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_SECRET_KEY`. Never commit those credentials, generated seed exports or student records. Do not set a privileged key on the web runtime.

## Production configuration and AI

The recorded private runtime environment file is `/opt/csca-practice/shared/runtime-vertex.env`. It is outside the release directory and Docker image. Required application settings include `NODE_ENV=production`, `PORT=8080`, public Supabase configuration and `TRUST_PROXY_HOPS=1` for the current nginx-only loopback deployment. Local development defaults to zero trusted proxy hops.

Recorded AI settings:

```dotenv
AI_PROVIDER=vertex
GOOGLE_CLOUD_PROJECT=csca-512901
GOOGLE_CLOUD_LOCATION=global
GEMINI_MODEL=gemini-3.5-flash-lite
AI_DISABLE_AFTER=2027-01-25T16:00:00Z
```

The AI cutoff is January 26, 2027 at 00:00 in China. It stops new AI requests; it does not impose a spending cap or monitor remaining credit. Review billing and the cutoff before extending service.

Production uses file-sourced Workload Identity Federation rather than an exported Google service-account private key. Its private signer and external-account configuration remain under `/opt/csca-practice/shared/`, mounted read-only into the container's `/run/secrets/` paths. `GOOGLE_WIF_SIGNING_KEY` and `GOOGLE_APPLICATION_CREDENTIALS` point to those private mounts. The signer and credential contents are excluded from this handoff.

`scripts/setup-vertex-federation.sh` describes the public trust configuration; do not rerun identity setup or rotate issuer keys as a normal application deployment. Coordinate identity changes with the owner. The alternative Gemini Developer API configuration in `.env.example` is for an explicitly selected environment; the current production container is recorded as using Vertex and no Developer API key.

## Password recovery: remaining work

The `/sign-in` page includes password recovery and `/reset-password` handles a verified recovery session. The recorded Supabase Site URL is `https://csca.applyforchina.com`, and the recovery URL is included in the redirect allow list.

Company SMTP configuration is still pending. The existing mailbox uses Google Workspace, but a prepared SMTP form is not a saved configuration. The owner must enter its Google App Password directly in Supabase, save the SMTP settings and verify delivery to an authorized test inbox before relying on password recovery for students. No mailbox password is included here.

## Updating the Droplet

1. Obtain authorized server access from the owner and inspect the live container, mounts, nginx route and current database history. The recorded values above are a starting point, not a substitute for inspecting the running service.
2. Prepare a clean release from the complete source archive. Exclude environment files, credentials, `tmp/`, `node_modules/`, generated seed exports and macOS metadata.
3. Build a new, unique Docker image tag from `app/` using the supplied Dockerfile. The build needs no production secrets.
4. Run a candidate container on a spare **loopback-only** host port using the existing private runtime file and required read-only credential mounts. Preserve the production restrictions, resource limits, restart policy and health check.
5. Check health, sign-in, original assets, authenticated practice/grading, saved attempts, administration and recovery routing. Keep real student data out of reports and use authorized test accounts.
6. Retain the previous image/container and copy the current CSCA nginx include for rollback. Change only the CSCA upstream after candidate validation, run `nginx -t`, then reload nginx and verify public HTTPS.
7. Retain a documented rollback target and remove temporary deployment access when finished. Keep the separate staff service intact.

The recorded pre-recovery rollback container was `csca-practice-20261125-0835` on port `3087`; the route backup was `/opt/csca-practice/backups/csca-before-password-recovery-20261203-1200.conf`. Verify those still exist before depending on them.

TLS is managed by Certbot for `csca.applyforchina.com` with webroot `/var/www/csca-acme`. Preserve its HTTP challenge route and nginx reload hook during updates.

## Alternative DigitalOcean App Platform template

`.do/app.yaml` is an optional template, not evidence of the current hosting connection. It names the older `ApplyForChina/CSCA-Exam-Practice` repository and branch `codex/csca-blue-source-supabase`, with `deploy_on_push: false`.

If intentionally migrating to App Platform, update its repository/ref, change `source_dir` to `app` and `dockerfile_path` to `app/Dockerfile` for this handoff's layout, supply the complete binary assets, and replace the Supabase placeholders. Configure runtime secrets separately and decide how Vertex workload identity will work in that environment; the current Droplet's private mounts do not transfer automatically. A new App Platform deployment does not migrate the database, production domain or existing runtime credentials by itself.
