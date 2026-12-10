# InspectFlow

InspectFlow helps workshop teams inspect equipment from their phones and follow up on problems in one place. Register an asset, print its QR label, and scan it to open the equipment record. A failed inspection creates a linked maintenance work order, so the team can track the issue from the first report through repair.

- **Find equipment at the point of work.** Scan with the in-app camera or your phone’s Camera app, or enter the asset ID by hand. Each record is protected by sign-in and workspace permissions.
- **Standardize inspections.** Reorder checklist items, set evidence requirements, and preview the phone layout before publishing. Inspectors keep the checklist version they started with.
- **Follow through on maintenance.** Assign work orders, schedule recurring checks, and review or export equipment history.

Built with Next.js, TypeScript, PostgreSQL, Prisma, and Better Auth. Distributed under the [MIT License](LICENSE).

## Screenshots

**Workshop dashboard**

![InspectFlow dashboard showing equipment readiness, due inspections, and maintenance](docs/screenshots/dashboard.jpg)

**QR scanner and asset lookup**

![Scan QR screen with camera controls and a manual asset ID lookup](docs/screenshots/scanner.jpg)

**Template builder and phone preview**

![Template builder showing published versions and a phone-size inspection preview](docs/screenshots/template-builder.jpg)

## Requirements

- Node.js **22.13 or newer** (Node 22 LTS recommended), npm, and Docker Desktop running with Linux containers.
- Free ports 3000 (web), 5432 (PostgreSQL), 1025 (development SMTP), and 8025 (Mailpit).
- First installation needs access to npm and Prisma's engine download host.

## Exact local setup (PowerShell)

Run from this folder:

```powershell
npm ci
npm run env:setup
docker compose up -d
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

Open [InspectFlow](http://localhost:3000). In a **second terminal**, run:

```powershell
npm run worker
```

Open the [development email inbox](http://localhost:8025). PostgreSQL data persists in the Docker volume; private images persist in `storage/`. Stop infrastructure with `docker compose stop`. Application and worker stop with Ctrl+C. Avoid removing the volume unless you intend to erase your local database.

`env:setup` copies `.env.example` and generates a private random Better Auth secret. It never overwrites an existing `.env`. The example database and email credentials are **local development only**. `.env`, uploads, and build outputs are ignored by Git. Do not commit secrets.

## Development accounts

The seed is explicit, repeatable, and disabled when `NODE_ENV=production`. It creates a fictional Atlas Workshop, four assets, a safety checklist, and an overdue weekly inspection schedule. It does not fabricate inspections or maintenance outcomes.

- Owner: `owner@inspectflow.local`
- Manager: `manager@inspectflow.local`
- Technician: `tech@inspectflow.local`
- Password for all three: the `SEED_PASSWORD` value in `.env` (default example: `Workshop-dev-2026!`).

Existing account passwords and roles are never reset by re-running the seed.

Public registration is disabled. To provision your own workspace or add a member without fictional equipment:

```powershell
$env:ACCOUNT_PASSWORD='Choose-a-new-long-password!'
$env:WORKSPACE_TIMEZONE='Africa/Casablanca'
npm run account:create -- 'you@example.com' 'Your Name' 'Your Workshop' OWNER
Remove-Item Env:ACCOUNT_PASSWORD
```

Use the same workspace name with `MANAGER` or `TECHNICIAN` to add members. This is a trusted local administration command, not a public endpoint. Existing workspace names should be unique when using this command. Existing users can be added to another workspace with the same email; their password remains unchanged. Switch active workspaces on the Workspace screen. Owners can change roles there, while the server prevents removal of the last owner.

## Using the workflow

1. Sign in as the owner or manager. Add an equipment record with a unique asset ID, category, location, serial number, notes, and optional photo.
2. Open its **Print QR** page and print the label. QR contents are ordinary equipment URLs, with no access tokens. Opening the link still requires sign-in and workspace membership.
3. Create a checklist under **Templates**. Checks support pass/fail/not applicable, or numeric readings with optional limits and units. Use the up/down buttons to reorder checks on touch screens or with a keyboard. Choose whether notes/photos are required for every answer; failed checks and out-of-range readings always require notes. **Mobile preview** shows the current order, labels, limits, and evidence settings without saving an inspection. Publishing an edit creates a preserved version; expand **Published versions** to read earlier revisions. Concurrent stale edits are rejected and require a reload. Existing inspection snapshots and submitted answers remain immutable.
4. Start an inspection from an equipment page. This immediately creates a server draft with a frozen template snapshot. Use **Save draft** to persist progress; reopen it under Inspections. Only the inspector can edit that draft. Submission validates every answer and evidence requirement. Failed checks always require notes. Submitted answers and template snapshots cannot be edited.
5. A failed submission atomically creates **one** linked, high-priority work order and flags operational equipment as needing attention. Repeated or concurrent submissions cannot create another order.
6. A manager assigns the order, priority and due date. The assigned technician can record progress, comments, photos, blocking conditions and completion notes. Owners/managers can also manage orders. Work order updates preserve before/after history. A completion requires notes and **never automatically returns equipment to service**.
7. A manager explicitly changes the equipment's operational status with a recorded reason. Archiving pauses schedules and preserves inspections, work orders and history; records are not deleted.
8. Create recurring schedules with a local first due date, an IANA timezone, interval in calendar days, checklist and reminder recipient. Submission of that equipment/template inspection moves matching schedules to the next due date, calculated from submission time in each schedule's timezone. Paused schedules do not advance. Overdue work stays visible until inspection or pause.
9. Open **History report** on equipment for versioned inspection answers, evidence, maintenance records and activity. Export a CSV or use **Print / save as PDF** and select your browser's PDF destination. This MVP uses browser printing rather than a separate PDF generator.

### Phone / QR testing

The in-app **Scan QR** action appears in desktop navigation, the mobile header, and the mobile drawer. It uses an on-device software decoder, including on browsers without `BarcodeDetector`. Camera access requires a **secure context**: HTTPS on phones. `http://localhost:3000` works for desktop camera development, but `http://192.168.x.x:3000` on a phone does **not** enable camera access. The manual asset-ID lookup remains available. Only equipment URLs from the current origin are accepted; arbitrary URLs, report links, query strings, and other QR contents are rejected.

For a real phone test using a trusted HTTPS development tunnel:

1. Finish local setup above, including `npm run db:migrate`. Use only the fictional development workspace for this test. A tunnel exposes this app through its provider; it does not expose PostgreSQL or Mailpit. Stop the tunnel when finished.
2. Install the Windows CLI from the [official ngrok download](https://ngrok.com/download), create/sign in to an ngrok account, and copy your authtoken from its dashboard. In a separate PowerShell terminal run the commands below, replacing the token. Keep the tunnel terminal running and copy its exact HTTPS forwarding origin (no trailing slash). See the [ngrok quickstart](https://ngrok.com/docs/start).

   ```powershell
   ngrok config add-authtoken YOUR_NGROK_AUTHTOKEN
   ngrok http 3000
   ```

3. Stop the web process and worker with Ctrl+C. Set **both** `APP_URL` and `BETTER_AUTH_URL` in `.env` to that exact HTTPS forwarding origin, for example `https://your-assigned-domain.ngrok-free.app`. Keep `BETTER_AUTH_SECRET` unchanged. Run `npm run build`, then `npm start`, and restart `npm run worker` in another terminal. Building after changing the origin ensures the production process uses the new configuration.
4. Open that HTTPS origin on desktop and phone (Safari on iPhone or Chrome on Android). If the tunnel shows its own visit notice, proceed to the app. Sign in using a development account and select **Atlas Workshop** under Workspace. Open **Equipment → Pillar drill → Print QR** on desktop at this same HTTPS origin; print the label or display it on another screen. Labels generated at localhost or a previous tunnel origin must be regenerated for the in-app scanner.
5. On the phone tap **Scan QR → Start camera**, allow camera access, and point the rear camera at the whole label. Confirm **Pillar drill / EQ-001** opens. Reopen the scanner and hold the same label steadily: one scan must trigger one navigation. Leave the screen or background the browser and confirm the camera indicator switches off.
6. Deny camera permission and confirm the explanation plus manual lookup are available. Restore camera permission in the browser's site settings and retry. Enter `EQ-001` manually and confirm the same equipment opens; enter `MISSING-ASSET` and confirm no navigation. Try an unrelated QR and confirm it is rejected. An insecure HTTP phone origin should show the HTTPS/camera-support explanation while manual lookup still works.
7. Confirm access controls separately: sign out, then scan the label with the phone's **system Camera app**. Its ordinary equipment link must show sign-in and open that equipment after successful sign-in. Test a label for another workspace while the current workspace is active: it must stay unavailable until an authorized workspace is selected. A user without membership must never see its equipment. No label contains an access token.
8. As a manager, open **Templates → Edit** on phone. Reorder checks with the arrows, change notes/photo requirements, and open **Mobile preview**. Confirm order and evidence labels match. Publish, expand **Published versions**, and verify the earlier revision still has its original order/settings. Reopen an inspection created before publication and confirm its frozen version is unchanged. Submitted inspections must have no editing controls.
9. Stop the tunnel and app/worker. Restore both origins in `.env` to `http://localhost:3000`, rebuild, and restart for ordinary local use. HTTPS-origin labels continue to depend on that domain being available; production labels should use a stable production domain.

For system-camera links/manual lookup only on a trusted LAN, set both origins to the same phone-reachable address, e.g. `http://192.168.1.20:3000`, rebuild/restart, and print from that origin. Allow necessary local firewall access. This HTTP path does not test in-app phone camera scanning.

## Production build and verification

Stop running app/worker processes before generating Prisma on Windows; an open Prisma DLL can otherwise cause an `EPERM` rename error.

```powershell
npm run lint
npm run typecheck
npm test
npm run test:integration
npm run build
npm start
```

In a second terminal, verify HTTP behavior against the running production build:

```powershell
$env:TEST_BASE_URL='http://localhost:3000'
npm run test:integration
Remove-Item Env:TEST_BASE_URL
```

The test origin must match `APP_URL` / `BETTER_AUTH_URL`. Integration tests create isolated, randomly named test organizations and accounts, then clean up those records and uploaded files. Queue tests are scoped to their own schedules and do not consume development reminders. Run these only against a local development database. No real email addresses are used.

Tests cover role enforcement, cross-organization record/attachment access, validation and evidence, immutable template versions, conflicting concurrent template publication, concurrent inspection submission, one linked work order, completion safety, history after archival, timezone/DST behavior, concurrent reminder enqueue, retries, decoded upload restrictions, closed public registration, request origins, private downloads and CSV contents. Scanner tests decode an actual generated label, reject unsafe/non-equipment URLs, exercise camera denial/unavailable states, release late streams, suppress duplicate lookups, verify manual retry and navigation after authorization, and prevent navigation after unmount. Reordering tests preserve item IDs, evidence settings, and original input. Unit/component tests run without PostgreSQL; `tests/integration.ts` requires it. The lockfile captures the tested dependency versions. Webpack is selected explicitly because Turbopack junction creation can be restricted on Windows.

## Architecture and operational limits

Verification for this change: lint, TypeScript, all 35 unit/component tests, PostgreSQL integration tests, authenticated production HTTP workflow with photo upload and CSV export, and a production build. Scanner and template screens were inspected in the browser at desktop and phone-sized viewports, including manual lookup, missing IDs, reorder, and preview/evidence changes. An existing equipment label URL was opened while signed out and reached the same equipment after sign-in. Browser automation can request camera access but cannot verify a physical camera or permission prompt here. **Not physically verified:** real iPhone/Android camera acquisition, printed-label scanning/focus/lighting, physical camera permission recovery, background camera indicator behavior on a phone, the HTTPS tunnel recipe on a phone, physical printing, or external production SMTP. Synthetic decoder/component checks do not substitute for the phone steps above.

- **Web:** Next.js App Router, React, TypeScript, Tailwind CSS and a responsive indigo/lavender interface with semantic mint/amber/red status labels.
- **Auth:** Better Auth email/password with scrypt hashes and server-side sessions. Every application request resolves current membership from the database. Owner, manager and technician permissions are checked on the server. Client-supplied workspace IDs and cookies are selectors, never grants of access. Reports and photos use the same membership checks.
- **Database:** PostgreSQL 17 and Prisma. The initial SQL migration is in `prisma/migrations/`. All domain operations are scoped to the active organization. Inspections, automatic work orders, equipment flags, history entries and schedule advancement are transactional. A unique inspection/work-order relation and a conditional draft transition prevent duplicate work orders.
- **Template history:** `Template` holds the current head; `TemplateVersion` preserves each publication without an editing endpoint. The migration backfills the current head of existing templates. Earlier revisions overwritten before this migration cannot be reconstructed unless an inspection already captured their snapshot. Publication conditionally advances the head and inserts a version in one transaction, rejecting conflicting editors.
- **Files:** Private local storage outside `public/`. Uploads are bounded by actual streamed bytes (8 MB), decoded using Sharp, limited to 24 megapixels, allow only single-frame JPEG/PNG/WebP, rotate by orientation, resize and re-encode to JPEG without metadata. Downloads recheck organization authorization and disable caching. Files are never served as user-provided HTML or SVG.
- **Worker:** Separate Node process backed by persisted PostgreSQL jobs. Unique schedule/occurrence keys, conflict-safe enqueue, `FOR UPDATE SKIP LOCKED` claims, ten-minute leases, capped exponential retry and terminal failure after eight attempts. Stale, paused, archived or no-longer-current occurrences are cancelled. One due reminder is sent per occurrence; overdue inspections do not send a daily email flood. A stable Message-ID is reused across retries.
- **Delivery limit:** SMTP cannot atomically commit with PostgreSQL. If a process dies after SMTP accepts a message but before the database marks it sent, retry can deliver a duplicate. Production exactly-once delivery requires an email provider with an idempotency API. The implementation prevents routine concurrent duplicate enqueue/claims, but does not promise impossible SMTP exactly-once semantics.
- **Local MVP limits:** Membership provisioning is a CLI; no invite/reset/MFA/email verification UI. Auth rate limits are per-process memory. Use durable shared rate limits for multiple web replicas. Lists load workspace records in one request, and the general activity view loads the newest 250 events; CSV history is complete. Add pagination and indexed search before large deployments.
- **Before hosting:** Configure HTTPS, real SMTP with TLS/authentication, managed secrets, private object storage, database and upload backups, retention/cleanup, monitoring for FAILED jobs, upload quotas/malware scanning, reverse-proxy request limits and shared auth rate limiting. Local file storage needs a persistent disk shared by web replicas. Bind development services only to trusted networks. This MVP enforces tenant boundaries in the application; it does not enable PostgreSQL row-level security.
- **Intentionally deferred:** Billing, public registration, IoT, AI, purchasing, offline sync and external integrations.

Official references used: [Next.js installation](https://nextjs.org/docs/app/getting-started/installation), [Better Auth Next.js](https://better-auth.com/docs/integrations/next), [Better Auth Prisma adapter](https://better-auth.com/docs/adapters/prisma), and [email/password authentication](https://better-auth.com/docs/authentication/email-password). The application uses Prisma 7.10 with its PostgreSQL driver adapter and `prisma7.config.ts`; there is no dependency on the Prisma 8 release candidate.
