import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TOOL_SERVICE_HEADERS, toolServiceInvocationPath } from '@helloerik-ai/tool-service-runtime';
import {
    archiveAccessPreset, assignAccessPreset, createAccessPreset, describeAccessGrant, describeAccessPreset,
    listAccessActivity, listAccessGrants, listAccessPresetAssignments, listAccessPresets, listGrantableCapabilities,
    proposeAccess, proposeAccessRevocation, reviseAccessPreset, revokeAccessPresetAssignment,
} from '../src/access.js';
import { createToolServiceApp } from '../src/app.js';
import { manifest } from '../src/manifest.js';
import { claimResponse, invocationHeaders, withServer } from './harness.js';

const GRANT_ID = '123e4567-e89b-42d3-a456-426614174000';
const MEMBER_ID = '223e4567-e89b-42d3-a456-426614174000';
const CONNECTION_ID = '323e4567-e89b-42d3-a456-426614174000';
const PRESET_ID = '423e4567-e89b-42d3-a456-426614174000';
const ASSIGNMENT_ID = '523e4567-e89b-42d3-a456-426614174000';
const PROPOSAL_ID = '623e4567-e89b-42d3-a456-426614174000';
const ACTIVITY_ID = '723e4567-e89b-42d3-a456-426614174000';

const tools = {
    list_access_grants: listAccessGrants,
    describe_access_grant: describeAccessGrant,
    list_grantable_capabilities: listGrantableCapabilities,
    list_access_activity: listAccessActivity,
    propose_access: proposeAccess,
    propose_access_revocation: proposeAccessRevocation,
    list_access_presets: listAccessPresets,
    describe_access_preset: describeAccessPreset,
    create_access_preset: createAccessPreset,
    revise_access_preset: reviseAccessPreset,
    archive_access_preset: archiveAccessPreset,
    list_access_preset_assignments: listAccessPresetAssignments,
    assign_access_preset: assignAccessPreset,
    revoke_access_preset_assignment: revokeAccessPresetAssignment,
};

type ToolName = keyof typeof tools;

function tool(name: ToolName) {
    return manifest.tools.find(item => item.name === name)!;
}

function app(fetcher: typeof fetch) {
    return createToolServiceApp({
        apiUrl: 'http://127.0.0.1:3001', buildCommit: 'development', manifest,
        registration: () => undefined, tools, fetcher,
    });
}

function fetcherFor(name: ToolName, respond: (url: URL, init?: RequestInit) => Response | Promise<Response>): typeof fetch {
    return async (input, init) => {
        const url = new URL(input instanceof Request ? input.url : input.toString());
        if (url.pathname === '/api/tool-service/invocation/claim') return claimResponse(tool(name).api, init, name);
        return respond(url, init);
    };
}

async function invoke(origin: string, name: ToolName, argumentsValue: unknown): Promise<Response> {
    return fetch(`${origin}${toolServiceInvocationPath(name)}`, {
        method: 'POST', headers: invocationHeaders({ [TOOL_SERVICE_HEADERS.tool]: name }), body: JSON.stringify(argumentsValue),
    });
}

function grant(overrides: Record<string, unknown> = {}) {
    return {
        id: GRANT_ID, subject: { type: 'member', id: MEMBER_ID, label: 'Ada' },
        connectionId: CONNECTION_ID, connectionLabel: 'Agency Slack', resourceType: '', match: 'all',
        action: 'slack.messages.read', approval: 'none', scope: 'standing', status: 'active', origin: 'agent',
        grantedBy: 'Grace', createdAt: '2026-12-16T10:00:00.000Z', ...overrides,
    };
}

function preset(overrides: Record<string, unknown> = {}) {
    return {
        id: PRESET_ID, name: 'Support reader', description: 'Read support conversations', status: 'active', revision: 2,
        capabilityCount: 1, createdAt: '2026-12-15T10:00:00.000Z', updatedAt: '2026-12-16T10:00:00.000Z',
        capabilities: [{
            connectionId: CONNECTION_ID, connectionLabel: 'Agency Slack', action: 'slack.messages.read',
            label: 'Read messages', description: 'Read messages in allowed channels.', approval: 'none',
        }],
        ...overrides,
    };
}

function assignment(overrides: Record<string, unknown> = {}) {
    return {
        id: ASSIGNMENT_ID, presetId: PRESET_ID, presetName: 'Support reader', revision: 2,
        memberId: MEMBER_ID, memberName: 'Ada', status: 'active', createdAt: '2026-12-16T10:00:00.000Z', ...overrides,
    };
}

function proposal(overrides: Record<string, unknown> = {}) {
    return {
        id: PROPOSAL_ID, summary: 'Ada may read messages in Agency Slack.', expiresAt: '2026-12-16T10:10:00.000Z', ...overrides,
    };
}

test('manifest exposes exactly 14 tools with exact route ceilings and no caller-selected invocation identity', () => {
    assert.deepEqual(manifest.tools.map(item => item.name), Object.keys(tools));
    assert.deepEqual(Object.fromEntries(manifest.tools.map(item => [item.name, item.api])), {
        list_access_grants: [{ method: 'GET', path: '/api/grants' }],
        describe_access_grant: [{ method: 'GET', path: '/api/grants/{grantId}' }],
        list_grantable_capabilities: [{ method: 'GET', path: '/api/connections' }],
        list_access_activity: [{ method: 'GET', path: '/api/activity' }],
        propose_access: [{ method: 'POST', path: '/api/access-proposals' }],
        propose_access_revocation: [{ method: 'POST', path: '/api/access-proposals' }],
        list_access_presets: [{ method: 'GET', path: '/api/access-presets' }],
        describe_access_preset: [{ method: 'GET', path: '/api/access-presets/{presetId}' }],
        create_access_preset: [{ method: 'POST', path: '/api/access-presets' }],
        revise_access_preset: [{ method: 'POST', path: '/api/access-presets/{presetId}/revisions' }],
        archive_access_preset: [{ method: 'POST', path: '/api/access-presets/{presetId}/archive' }],
        list_access_preset_assignments: [{ method: 'GET', path: '/api/access-preset-assignments' }],
        assign_access_preset: [{ method: 'POST', path: '/api/access-proposals' }],
        revoke_access_preset_assignment: [{ method: 'POST', path: '/api/access-proposals' }],
    });
    for (const item of manifest.tools) {
        const properties = item.inputSchema.properties as Record<string, unknown>;
        for (const forbidden of ['organizationId', 'orgId', 'actorId', 'conversationId', 'requestId']) {
            assert.equal(properties[forbidden], undefined, `${item.name} must not accept ${forbidden}`);
        }
    }
});

test('lists and describes only bounded user-facing stored grant fields', async () => {
    const unsafe = { ...grant(), credential: 'not-returned', internalVersion: 4 };
    const listFetcher = fetcherFor('list_access_grants', url => {
        assert.equal(url.pathname, '/api/grants');
        return Response.json([unsafe]);
    });
    await withServer(app(listFetcher), async origin => {
        const response = await invoke(origin, 'list_access_grants', {});
        assert.equal(response.status, 502, 'secret-shaped response fields are rejected rather than silently projected');
        assert.doesNotMatch(await response.text(), /credential|not-returned/);
    });
    const describeFetcher = fetcherFor('describe_access_grant', url => {
        assert.equal(url.pathname, `/api/grants/${GRANT_ID}`);
        return Response.json({ ...grant(), harmlessInternalVersion: 4 });
    });
    await withServer(app(describeFetcher), async origin => {
        const response = await invoke(origin, 'describe_access_grant', { grantId: GRANT_ID });
        assert.equal(response.status, 200);
        assert.deepEqual((await response.json() as { result: unknown }).result, grant());
    });
});

test('projects only connection identity and current capability fields', async () => {
    const fetcher = fetcherFor('list_grantable_capabilities', url => {
        assert.equal(url.pathname, '/api/connections');
        return Response.json([{
            id: CONNECTION_ID, label: 'Agency Slack', status: 'active', maxLevel: 'change', internalVersion: 3,
            capabilities: [{ action: 'slack.messages.read', label: 'Read messages', description: 'Read messages.', approval: 'always', level: 'read' }],
        }]);
    });
    await withServer(app(fetcher), async origin => {
        const response = await invoke(origin, 'list_grantable_capabilities', {});
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), { result: { connections: [{
            connectionId: CONNECTION_ID, connectionLabel: 'Agency Slack',
            capabilities: [{ action: 'slack.messages.read', label: 'Read messages', description: 'Read messages.', approval: 'always' }],
        }] } });
    });
});

test('projects authorization activity without presenting it as grant-management audit', async () => {
    const fetcher = fetcherFor('list_access_activity', url => {
        assert.equal(url.pathname, '/api/activity');
        return Response.json([{
            id: ACTIVITY_ID, at: '2026-12-16T10:00:00.000Z', who: 'Ada', action: 'slack.messages.read',
            connectionLabel: 'Agency Slack', resource: 'slack.channel C1', outcome: 'allowed', reason: 'Active grant.',
            conversationId: GRANT_ID, grantId: GRANT_ID,
        }]);
    });
    await withServer(app(fetcher), async origin => {
        const response = await invoke(origin, 'list_access_activity', {});
        assert.equal(response.status, 200);
        const text = await response.text();
        assert.doesNotMatch(text, /grantId/);
        assert.match(text, /slack\.messages\.read/);
    });
});

test('all access changes send exact proposal bodies and explicitly report that nothing changed', async () => {
    const cases: [ToolName, unknown, unknown][] = [
        ['propose_access', { memberId: MEMBER_ID, connectionId: CONNECTION_ID, actions: ['slack.messages.read'], durationHours: 24, approval: 'required' },
            { kind: 'grant', memberId: MEMBER_ID, connectionId: CONNECTION_ID, actions: ['slack.messages.read'], durationHours: 24, approval: 'required', requestId: 'invocation-1' }],
        ['propose_access_revocation', { grantId: GRANT_ID }, { kind: 'revoke_grant', grantId: GRANT_ID, requestId: 'invocation-1' }],
        ['assign_access_preset', { presetId: PRESET_ID, memberId: MEMBER_ID, durationHours: 48 },
            { kind: 'assign_preset', presetId: PRESET_ID, memberId: MEMBER_ID, durationHours: 48, requestId: 'invocation-1' }],
        ['revoke_access_preset_assignment', { assignmentId: ASSIGNMENT_ID },
            { kind: 'revoke_preset_assignment', assignmentId: ASSIGNMENT_ID, requestId: 'invocation-1' }],
    ];
    for (const [name, args, expectedBody] of cases) {
        let body: unknown;
        const fetcher = fetcherFor(name, (url, init) => {
            assert.equal(url.pathname, '/api/access-proposals');
            assert.equal(init?.method, 'POST');
            body = JSON.parse(String(init?.body));
            return Response.json(proposal());
        });
        await withServer(app(fetcher), async origin => {
            const response = await invoke(origin, name, args);
            assert.equal(response.status, 200);
            assert.deepEqual(body, expectedBody);
            assert.deepEqual((await response.json() as { result: unknown }).result, {
                proposalId: PROPOSAL_ID, summary: proposal().summary, expiresAt: proposal().expiresAt,
                status: 'pending_confirmation', changed: false,
                message: 'Nothing changed. This proposal must be confirmed before access changes.',
            });
        });
    }
});

test('rejects expanded proposal responses and never exposes their control fields', async () => {
    for (const expanded of [{ ...proposal(), grants: [grant()] }, { ...proposal(), confirmationToken: 'private' }]) {
        const fetcher = fetcherFor('propose_access', () => Response.json(expanded));
        await withServer(app(fetcher), async origin => {
            const response = await invoke(origin, 'propose_access', {
                memberId: MEMBER_ID, connectionId: CONNECTION_ID, actions: ['slack.messages.read'],
            });
            const text = await response.text();
            assert.equal(response.status, 502);
            assert.doesNotMatch(text, /grants|confirmationToken|private/);
        });
    }
});

test('preset definition tools use exact routes and idempotent request bodies', async () => {
    const capabilities = [{ connectionId: CONNECTION_ID, action: 'slack.messages.read', approval: 'required' }];
    const createFetcher = fetcherFor('create_access_preset', (url, init) => {
        assert.equal(url.pathname, '/api/access-presets');
        assert.deepEqual(JSON.parse(String(init?.body)), {
            name: 'Support reader', description: 'Read support', capabilities, requestId: 'invocation-1',
        });
        return Response.json(preset());
    });
    await withServer(app(createFetcher), async origin => {
        assert.equal((await invoke(origin, 'create_access_preset', {
            name: ' Support reader ', description: ' Read support ', capabilities,
        })).status, 200);
    });

    const reviseFetcher = fetcherFor('revise_access_preset', (url, init) => {
        assert.equal(url.pathname, `/api/access-presets/${PRESET_ID}/revisions`);
        assert.deepEqual(JSON.parse(String(init?.body)), { capabilities, requestId: 'invocation-1' });
        return Response.json(preset({ revision: 3 }));
    });
    await withServer(app(reviseFetcher), async origin => {
        assert.equal((await invoke(origin, 'revise_access_preset', { presetId: PRESET_ID, capabilities })).status, 200);
    });

    const archiveFetcher = fetcherFor('archive_access_preset', (url, init) => {
        assert.equal(url.pathname, `/api/access-presets/${PRESET_ID}/archive`);
        assert.deepEqual(JSON.parse(String(init?.body)), { requestId: 'invocation-1' });
        const { capabilities: _capabilities, ...summary } = preset({ status: 'archived' });
        return Response.json(summary);
    });
    await withServer(app(archiveFetcher), async origin => {
        assert.equal((await invoke(origin, 'archive_access_preset', { presetId: PRESET_ID })).status, 200);
    });
});

test('preset mutations reject expanded responses', async () => {
    const fetcher = fetcherFor('create_access_preset', () => Response.json({ ...preset(), materializedGrantIds: [GRANT_ID] }));
    await withServer(app(fetcher), async origin => {
        const response = await invoke(origin, 'create_access_preset', {
            name: 'Support reader', capabilities: [{ connectionId: CONNECTION_ID, action: 'slack.messages.read' }],
        });
        const text = await response.text();
        assert.equal(response.status, 502);
        assert.doesNotMatch(text, /materializedGrantIds/);
    });
});

test('preset reads use exact routes and canonical optional query while projecting safe fields', async () => {
    const listFetcher = fetcherFor('list_access_presets', url => {
        assert.equal(url.pathname, '/api/access-presets');
        const { capabilities: _capabilities, ...summary } = preset();
        return Response.json([{ ...summary, internalVersion: 3 }]);
    });
    await withServer(app(listFetcher), async origin => {
        assert.equal((await invoke(origin, 'list_access_presets', {})).status, 200);
    });

    const describeFetcher = fetcherFor('describe_access_preset', url => {
        assert.equal(url.pathname, `/api/access-presets/${PRESET_ID}`);
        return Response.json(preset({ internalVersion: 3 }));
    });
    await withServer(app(describeFetcher), async origin => {
        const response = await invoke(origin, 'describe_access_preset', { presetId: PRESET_ID });
        assert.equal(response.status, 200);
        assert.doesNotMatch(await response.text(), /internalVersion/);
    });

    const assignmentFetcher = fetcherFor('list_access_preset_assignments', url => {
        assert.equal(url.pathname, '/api/access-preset-assignments');
        assert.equal(url.search, `?presetId=${PRESET_ID}`);
        return Response.json([{ ...assignment(), materializedGrantIds: [GRANT_ID] }]);
    });
    await withServer(app(assignmentFetcher), async origin => {
        const response = await invoke(origin, 'list_access_preset_assignments', { presetId: PRESET_ID });
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), { result: { assignments: [assignment()] } });
    });
});

test('response lists, capability lists, strings, malformed values, and secret shapes are bounded', async () => {
    const cases: [ToolName, unknown, unknown][] = [
        ['list_access_grants', {}, Array.from({ length: 201 }, () => grant())],
        ['list_grantable_capabilities', {}, [{ id: CONNECTION_ID, label: 'x', capabilities: Array.from({ length: 51 }, () => ({ action: 'a', label: 'a', description: 'a' })) }]],
        ['list_access_activity', {}, [{ id: ACTIVITY_ID, at: 'not-a-time', who: 'Ada', action: 'a', connectionLabel: 'c', resource: 'r', outcome: 'allowed', reason: 'r' }]],
        ['list_access_presets', {}, [{ ...preset(), name: 'x'.repeat(121) }]],
        ['list_access_preset_assignments', {}, [{ ...assignment(), apiToken: 'private' }]],
    ];
    for (const [name, args, apiResponse] of cases) {
        const fetcher = fetcherFor(name, () => Response.json(apiResponse));
        await withServer(app(fetcher), async origin => {
            const response = await invoke(origin, name, args);
            assert.equal(response.status, 502, name);
            assert.doesNotMatch(await response.text(), /private|apiToken|not-a-time/);
        });
    }
});

test('invalid and identity-expanding arguments are refused before delegated API dispatch', async () => {
    let apiCalls = 0;
    const fetcher = fetcherFor('propose_access', () => {
        apiCalls += 1;
        return Response.json(proposal());
    });
    await withServer(app(fetcher), async origin => {
        assert.equal((await invoke(origin, 'propose_access', {
            memberId: MEMBER_ID, connectionId: CONNECTION_ID, actions: ['slack.messages.read'], organizationId: GRANT_ID,
        })).status, 400);
        assert.equal((await invoke(origin, 'propose_access', {
            memberId: MEMBER_ID, connectionId: CONNECTION_ID, actions: ['slack.messages.read', 'slack.messages.read'],
        })).status, 400);
    });
    assert.equal(apiCalls, 0);
});

test('API refusals remain safe and proposal transport uncertainty is not retried', async () => {
    for (const status of [401, 403, 404]) {
        let calls = 0;
        const fetcher = fetcherFor('propose_access_revocation', () => {
            calls += 1;
            return new Response('PRIVATE REFUSAL DETAIL', { status });
        });
        await withServer(app(fetcher), async origin => {
            const response = await invoke(origin, 'propose_access_revocation', { grantId: GRANT_ID });
            const text = await response.text();
            assert.equal(response.status, status);
            assert.match(text, /api_refused/);
            assert.doesNotMatch(text, /PRIVATE/);
        });
        assert.equal(calls, 1);
    }
    let calls = 0;
    const uncertain = fetcherFor('assign_access_preset', () => {
        calls += 1;
        throw new Error('lost after dispatch');
    });
    await withServer(app(uncertain), async origin => {
        const response = await invoke(origin, 'assign_access_preset', { presetId: PRESET_ID, memberId: MEMBER_ID });
        assert.equal(response.status, 502);
        assert.match(await response.text(), /outcome_unknown/);
    });
    assert.equal(calls, 1);
});
