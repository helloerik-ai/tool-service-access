# Erik Access Tool Service

`@helloerik-ai/tool-service-access` is Erik's independently deployed service for inspecting and managing connected-service access through model tools. Its service id is `access-tools`; its public hosts are `access-tools-dev.helloerik.ai` and `access-tools.helloerik.ai`.

The service publishes `/health` and `/.well-known/erik-tool-service.json`, registers with one environment-fixed Erik API, and accepts claimed invocations at `/erik/tool-service/tools/<tool>`. It has no database, connector integration, credential access, browser session or MCP transport.

## Tools

1. `list_access_grants` calls `GET /api/grants` for safely scoped stored grant records.
2. `describe_access_grant` calls `GET /api/grants/{grantId}` for one safely scoped stored grant.
3. `list_grantable_capabilities` calls `GET /api/connections` and returns only safe connection identity and current capability action, label, description and approval policy.
4. `list_access_activity` calls `GET /api/activity` for bounded authorization decisions.
5. `propose_access` calls `POST /api/access-proposals` with kind `grant`.
6. `propose_access_revocation` calls `POST /api/access-proposals` with kind `revoke_grant`.
7. `list_access_presets` calls `GET /api/access-presets`.
8. `describe_access_preset` calls `GET /api/access-presets/{presetId}`.
9. `create_access_preset` calls `POST /api/access-presets`.
10. `revise_access_preset` calls `POST /api/access-presets/{presetId}/revisions`.
11. `archive_access_preset` calls `POST /api/access-presets/{presetId}/archive`.
12. `list_access_preset_assignments` calls `GET /api/access-preset-assignments`, optionally with canonical `presetId` query filtering.
13. `assign_access_preset` calls `POST /api/access-proposals` with kind `assign_preset`.
14. `revoke_access_preset_assignment` calls `POST /api/access-proposals` with kind `revoke_preset_assignment`.

The manifest in [`src/manifest.ts`](src/manifest.ts) grants each tool only its named route. Arguments cannot select an organization, actor, conversation or request id. The claimed invocation supplies those values and the delegated authority.

## Access Semantics

Grant and assignment changes are proposal-only. The four access-changing tools return bounded proposal metadata and explicitly report that nothing changed; Erik applies a change only after confirmation and current-authority rechecks. Preset create, revise and archive operations are direct administrator-authorized definition changes.

Stored grants and preset assignments are not a complete calculation of effective access. Effective access can also depend on current organization roles, connection ownership, action policy and other authorization inputs. Likewise, authorization activity records allowed, denied and approval-required connector calls; it is not a combined grant-management audit log.

Preset definitions are versioned bundles of exact current connection capabilities and approval defaults. A revision affects future assignments only. Assigning a preset materializes ordinary grants after confirmation; revoking an assignment revokes that assignment's materialized grants after confirmation.

## Safe Results

[`src/access.ts`](src/access.ts) validates all API responses before returning only the fields declared in the manifest. Lists are capped at 200 items, preset and connection capability lists at 50 items, strings and nesting are bounded, identifiers are UUIDs and timestamps are canonical ISO strings. Secret-shaped fields and values, malformed objects and expanded proposal responses are rejected.

Every POST carries the claimed invocation id as an API-only `requestId`. The service does not retry uncertain mutations. API 401, 403 and 404 refusals remain `not-started`; transport or unreadable post-dispatch outcomes remain `unknown`.

## API Contract Required From Erik

The grant, connection-capability and activity projections match the existing Erik APIs. The new proposal and preset APIs must satisfy these contracts:

1. Every POST accepts `requestId` equal to the claimed invocation id and durably binds replay to the original request body and result.
2. `POST /api/access-proposals` accepts the four documented `kind` bodies and returns exactly `{ id, summary, expiresAt }`. It creates no access change before confirmation.
3. Proposal confirmation rechecks membership, administrator role where required, current grant authority, current connection capabilities and hard grant limits.
4. Preset capability input is `{ connectionId, action, approval? }`, where omitted approval means `none`. Read projections enrich it with `connectionLabel`, capability `label` and `description`.
5. Preset summaries contain `id`, `name`, optional `description`, `status`, current `revision`, `capabilityCount`, `createdAt` and `updatedAt`. A detail additionally contains current `capabilities`.
6. Assignment projections contain `id`, preset identity and name, fixed revision, member identity and name, status, optional expiry, creation time and optional revocation time.
7. `GET /api/access-preset-assignments?presetId=<uuid>` applies the same organization and administrator scope as the unfiltered route and never widens the manifest route.
8. All identifiers are UUIDs, timestamps are canonical ISO strings, list responses are arrays, and the API does not include credentials, tokens or control-plane fields in these responses.

## Provenance And Pins

This worktree was generated from accepted `tool-service-template` main commit `f4f1bb9`, whose accepted template source was `f7b2f5dd3f07defeadfa24535e6fad0adc373bdd`.

The shared packages remain pinned to reviewed full commits:

1. `@helloerik-ai/tool-service-runtime`: `519efb0057bdc03b9ea5358482cf86f208c4fbbc`
2. `@helloerik-ai/tool-service-deployment`: `cc59deb1fa74f4a44ce541b68f97ae3de4aee2f5`

Do not substitute a branch, tag, workspace link or floating range.

## Local Verification

Node 24.15.0 and pnpm 10.17.1 are required:

```sh
n exec 24.15.0 pnpm install --frozen-lockfile
n exec 24.15.0 pnpm verify
n exec 24.15.0 pnpm secret-scan
git diff --check
```

Use the setting names in [`.env.example`](.env.example) in an ignored local `.env`, supply local values, and run `n exec 24.15.0 pnpm dev` when an Erik API implementing the delegated routes is available.

## Environments And Deployment

The descriptors in [`environments/`](environments/) contain public identities and required setting names only. Local pairs with `http://127.0.0.1:3001`. Dev pairs `https://access-tools-dev.helloerik.ai` only with `https://api-dev.helloerik.ai`. Production pairs `https://access-tools.helloerik.ai` only with `https://api.helloerik.ai`.

Dev and Production remain blocked until their service, route, DNS, settings, registry entry and exact accepted manifest revision are confirmed. Do not remove a `deploymentBlockedReason` or invent `expectedManifestRevision`.

Production deploys only after acceptance and merge, from clean `main` equal to `origin/main`, through the configured Velumi GitHub source. Never upload a local artifact or deploy Production from a task branch.
