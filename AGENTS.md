# Access Tool Service Instructions

This repository is Erik's independently deployed Access tool service. It is a small Node 24.15 TypeScript service with service id `access-tools` and package name `@helloerik-ai/tool-service-access`.

## Capability Boundary

1. Keep exactly the 14 tools declared in [`src/manifest.ts`](src/manifest.ts). They inspect stored grants, current grantable capabilities, authorization activity, access presets and preset assignments; create grant, revocation and assignment proposals; and directly manage preset definitions.
2. Call Erik only through `DelegatedErikApiClient` in [`src/erik-api.ts`](src/erik-api.ts), using each tool's exact reviewed and claimed route grants. Do not add direct database access, connector calls, credentials, membership administration, provider policy or durable local storage.
3. Derive the organization, actor, conversation, manifest revision, deadline and authority only from the claimed invocation. Tool arguments never select any of them. Member ids are access subjects, not actor identity.
4. `propose_access`, `propose_access_revocation`, `assign_access_preset` and `revoke_access_preset_assignment` only create confirmation proposals. They never write or revoke grants. Their result must state that nothing changed before confirmation.
5. `create_access_preset`, `revise_access_preset` and `archive_access_preset` are direct administrator-authorized definition changes. A revision affects future assignments only. Archiving does not revoke existing assignments or grants.
6. Every POST sends the claimed invocation id as API-only `requestId`. It is never a tool argument or result. Erik owns durable idempotency; do not retry an uncertain dispatch.
7. Stored grants and preset assignments are records, not a complete computation of effective access. `/api/activity` is authorization-decision activity, not a grant-management audit log. Keep those distinctions in tool descriptions and results.

## Data Boundary

1. Parse and project every API response in [`src/access.ts`](src/access.ts). Lists, strings, arrays, nesting and object counts remain bounded. Return only fields declared in the manifest output schemas.
2. Reject malformed values, secret-shaped field names or values, prototype-like keys and over-bounds responses. Never return credentials, tokens, authorization headers, cookies, proposal controls, materialized grant ids, internal versions or other control-plane fields.
3. Proposal APIs must return exactly `id`, `summary` and `expiresAt`. Reject expanded proposal responses before returning a result.
4. Preset capabilities contain one exact `connectionId`, `action` and approval default. The API enriches read projections with the safe connection and capability labels and descriptions.
5. Erik 401, 403 and 404 responses remain safe `not-started` refusals. Transport failure, timeout or an unreadable successful response after dispatch remains `unknown` and is never retried.
6. Never log invocation credentials, registration secrets, request bodies, API responses, environment values or thrown error details.

## Shared Packages

1. Keep `@helloerik-ai/tool-service-runtime` pinned to `519efb0057bdc03b9ea5358482cf86f208c4fbbc`.
2. Keep `@helloerik-ai/tool-service-deployment` pinned to `cc59deb1fa74f4a44ce541b68f97ae3de4aee2f5`.
3. The runtime owns manifest parsing, invocation parsing and claim, delegated headers, route matching and result-envelope validation. The deployment package owns provenance, descriptors, artifacts, secret scanning, Dev deployment and rollback. Do not copy those mechanisms locally.

## Environments

1. Local pairs with `http://127.0.0.1:3001`. Dev is `https://access-tools-dev.helloerik.ai` paired only with `https://api-dev.helloerik.ai`. Production is `https://access-tools.helloerik.ai` paired only with `https://api.helloerik.ai`.
2. Keep [`environments/dev.json`](environments/dev.json) and [`environments/production.json`](environments/production.json) blocked until provisioning and the exact accepted manifest revision are confirmed. Never infer a revision or bypass a deployment block.
3. Descriptors and [`.env.example`](.env.example) contain setting names and public identities only. Live provisioning, DNS, target markers, private settings and registry installation are platform actions outside this repository.
4. Build identity comes from clean Git metadata. Production startup refuses missing, dirty or development provenance.

## Verification

Preserve the baseline invocation refusals in [`test/contract.test.ts`](test/contract.test.ts) and capability contracts in [`test/access.test.ts`](test/access.test.ts). Access and data guards need success and refusal coverage plus a deliberate weakening check.

Before handover:

```sh
n exec 24.15.0 pnpm install --frozen-lockfile
n exec 24.15.0 pnpm verify
n exec 24.15.0 pnpm secret-scan
git diff --check
```

Create an artifact only from a clean task commit. Dev deployment uses the guarded deployment package after the descriptor is unblocked. Production deploys only from accepted `main` through the configured Velumi GitHub source.
