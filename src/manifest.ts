import { parseToolServiceManifest } from '@helloerik-ai/tool-service-runtime';

const emptyInput = { type: 'object', properties: {}, additionalProperties: false } as const;
const id = { type: 'string', format: 'uuid' } as const;
const timestamp = { type: 'string', maxLength: 40 } as const;
const approval = { type: 'string', enum: ['none', 'required'] } as const;
const action = { type: 'string', pattern: '^[a-z][a-z0-9_.:-]{0,119}$' } as const;
const durationHours = { type: 'integer', minimum: 1, maximum: 8760 } as const;
const idInput = (name: string) => ({
    type: 'object', properties: { [name]: id }, required: [name], additionalProperties: false,
}) as const;
const subject = {
    type: 'object', properties: {
        type: { type: 'string', enum: ['member', 'automation'] }, id, label: { type: 'string', minLength: 1, maxLength: 300 },
    }, required: ['type', 'id', 'label'], additionalProperties: false,
} as const;
const grant = {
    type: 'object', properties: {
        id, subject, connectionId: id, connectionLabel: { type: 'string', minLength: 1, maxLength: 500 },
        resourceType: { type: 'string', maxLength: 100 },
        match: { type: 'string', enum: ['exact', 'subtree', 'all'] },
        resourceId: { type: 'string', minLength: 1, maxLength: 300 }, action,
        level: { type: 'string', enum: ['read', 'prepare', 'change', 'irreversible'] }, approval,
        actionApproval: { const: 'always' }, scope: { type: 'string', enum: ['standing', 'task'] }, expiresAt: timestamp,
        status: { type: 'string', enum: ['active', 'revoked'] }, origin: { type: 'string', enum: ['person', 'agent'] },
        grantedBy: { type: 'string', minLength: 1, maxLength: 300 }, createdAt: timestamp,
    },
    required: ['id', 'subject', 'connectionId', 'connectionLabel', 'resourceType', 'match', 'approval', 'scope',
        'status', 'origin', 'grantedBy', 'createdAt'],
    additionalProperties: false,
} as const;
const capability = {
    type: 'object', properties: {
        action, label: { type: 'string', minLength: 1, maxLength: 200 },
        description: { type: 'string', minLength: 1, maxLength: 1000 }, approval: { const: 'always' },
    }, required: ['action', 'label', 'description'], additionalProperties: false,
} as const;
const presetCapabilityInput = {
    type: 'object', properties: { connectionId: id, action, approval },
    required: ['connectionId', 'action'], additionalProperties: false,
} as const;
const presetCapability = {
    type: 'object', properties: {
        connectionId: id, connectionLabel: { type: 'string', minLength: 1, maxLength: 500 }, action,
        label: { type: 'string', minLength: 1, maxLength: 200 },
        description: { type: 'string', minLength: 1, maxLength: 1000 }, approval,
    }, required: ['connectionId', 'connectionLabel', 'action', 'label', 'description', 'approval'], additionalProperties: false,
} as const;
const presetSummaryProperties = {
    id, name: { type: 'string', minLength: 1, maxLength: 120 },
    description: { type: 'string', minLength: 1, maxLength: 1000 },
    status: { type: 'string', enum: ['active', 'archived'] }, revision: { type: 'integer', minimum: 1, maximum: 1_000_000 },
    capabilityCount: { type: 'integer', minimum: 1, maximum: 50 }, createdAt: timestamp, updatedAt: timestamp,
} as const;
const presetSummary = {
    type: 'object', properties: presetSummaryProperties,
    required: ['id', 'name', 'status', 'revision', 'capabilityCount', 'createdAt', 'updatedAt'], additionalProperties: false,
} as const;
const preset = {
    type: 'object', properties: {
        ...presetSummaryProperties, capabilities: { type: 'array', items: presetCapability, minItems: 1, maxItems: 50 },
    }, required: [...presetSummary.required, 'capabilities'], additionalProperties: false,
} as const;
const proposal = {
    type: 'object', properties: {
        proposalId: id, summary: { type: 'string', minLength: 1, maxLength: 1000 }, expiresAt: timestamp,
        status: { const: 'pending_confirmation' }, changed: { const: false },
        message: { const: 'Nothing changed. This proposal must be confirmed before access changes.' },
    }, required: ['proposalId', 'summary', 'expiresAt', 'status', 'changed', 'message'], additionalProperties: false,
} as const;
const assignment = {
    type: 'object', properties: {
        id, presetId: id, presetName: { type: 'string', minLength: 1, maxLength: 120 },
        revision: { type: 'integer', minimum: 1, maximum: 1_000_000 }, memberId: id,
        memberName: { type: 'string', minLength: 1, maxLength: 300 }, status: { type: 'string', enum: ['active', 'revoked'] },
        expiresAt: timestamp, createdAt: timestamp, revokedAt: timestamp,
    }, required: ['id', 'presetId', 'presetName', 'revision', 'memberId', 'memberName', 'status', 'createdAt'],
    additionalProperties: false,
} as const;
const presetDefinitionProperties = {
    name: { type: 'string', minLength: 1, maxLength: 120 },
    description: { type: 'string', minLength: 1, maxLength: 1000 },
    capabilities: { type: 'array', items: presetCapabilityInput, minItems: 1, maxItems: 50 },
} as const;

export const manifest = parseToolServiceManifest({
    version: 1,
    service: {
        id: 'access-tools',
        name: 'Access tools',
        description: 'Inspects stored connected-service grants and authorization activity, manages access presets, and proposes access changes through Erik.',
    },
    tools: [
        {
            name: 'list_access_grants', title: 'List stored access grants',
            description: 'Lists safely scoped stored connected-service grants. These records are grant inputs, not a complete computation of effective access from every source.',
            inputSchema: emptyInput,
            outputSchema: { type: 'object', properties: { grants: { type: 'array', items: grant, maxItems: 200 } }, required: ['grants'], additionalProperties: false },
            api: [{ method: 'GET', path: '/api/grants' }],
        },
        {
            name: 'describe_access_grant', title: 'Describe a stored access grant',
            description: 'Returns one safely scoped stored connected-service grant. It does not claim to describe all effective access the subject may have.',
            inputSchema: idInput('grantId'), outputSchema: grant,
            api: [{ method: 'GET', path: '/api/grants/{grantId}' }],
        },
        {
            name: 'list_grantable_capabilities', title: 'List grantable capabilities',
            description: 'Lists current organization connections and the exact capabilities that Erik currently permits the actor to propose granting.',
            inputSchema: emptyInput,
            outputSchema: { type: 'object', properties: { connections: { type: 'array', maxItems: 200, items: {
                type: 'object', properties: {
                    connectionId: id, connectionLabel: { type: 'string', minLength: 1, maxLength: 500 },
                    capabilities: { type: 'array', items: capability, minItems: 1, maxItems: 50 },
                }, required: ['connectionId', 'connectionLabel', 'capabilities'], additionalProperties: false,
            } } }, required: ['connections'], additionalProperties: false },
            api: [{ method: 'GET', path: '/api/connections' }],
        },
        {
            name: 'list_access_activity', title: 'List authorization activity',
            description: 'Lists bounded existing authorization decisions for connected-service calls. This is authorization activity, not a grant-management audit log.',
            inputSchema: emptyInput,
            outputSchema: { type: 'object', properties: { activity: { type: 'array', maxItems: 200, items: {
                type: 'object', properties: {
                    id, at: timestamp, who: { type: 'string', minLength: 1, maxLength: 300 }, action,
                    connectionLabel: { type: 'string', minLength: 1, maxLength: 500 },
                    resource: { type: 'string', minLength: 1, maxLength: 500 },
                    outcome: { type: 'string', enum: ['allowed', 'approval_required', 'denied'] },
                    reason: { type: 'string', minLength: 1, maxLength: 1000 }, conversationId: id,
                }, required: ['id', 'at', 'who', 'action', 'connectionLabel', 'resource', 'outcome', 'reason'], additionalProperties: false,
            } } }, required: ['activity'], additionalProperties: false },
            api: [{ method: 'GET', path: '/api/activity' }],
        },
        {
            name: 'propose_access', title: 'Propose access',
            description: 'Creates a confirmation proposal for exact current connection capabilities. It does not grant access; nothing changes until the proposal is confirmed.',
            inputSchema: { type: 'object', properties: {
                memberId: id, connectionId: id, actions: { type: 'array', items: action, minItems: 1, maxItems: 50 },
                durationHours, approval,
            }, required: ['memberId', 'connectionId', 'actions'], additionalProperties: false },
            outputSchema: proposal, api: [{ method: 'POST', path: '/api/access-proposals' }],
        },
        {
            name: 'propose_access_revocation', title: 'Propose access revocation',
            description: 'Creates a confirmation proposal to revoke one stored grant. It does not revoke the grant; nothing changes until confirmation.',
            inputSchema: idInput('grantId'), outputSchema: proposal,
            api: [{ method: 'POST', path: '/api/access-proposals' }],
        },
        {
            name: 'list_access_presets', title: 'List access presets',
            description: 'Lists administrator-visible versioned bundles of connected-service capabilities for future assignment.',
            inputSchema: emptyInput,
            outputSchema: { type: 'object', properties: { presets: { type: 'array', items: presetSummary, maxItems: 200 } }, required: ['presets'], additionalProperties: false },
            api: [{ method: 'GET', path: '/api/access-presets' }],
        },
        {
            name: 'describe_access_preset', title: 'Describe an access preset',
            description: 'Returns the current revision of one access preset and its exact connection capabilities and approval defaults.',
            inputSchema: idInput('presetId'), outputSchema: preset,
            api: [{ method: 'GET', path: '/api/access-presets/{presetId}' }],
        },
        {
            name: 'create_access_preset', title: 'Create an access preset',
            description: 'Directly creates an administrator-authorized versioned access preset definition. It does not assign access to a member.',
            inputSchema: { type: 'object', properties: presetDefinitionProperties, required: ['name', 'capabilities'], additionalProperties: false },
            outputSchema: preset, api: [{ method: 'POST', path: '/api/access-presets' }],
        },
        {
            name: 'revise_access_preset', title: 'Revise an access preset',
            description: 'Directly creates a new administrator-authorized preset revision for future assignments. Existing assignments and grants do not change.',
            inputSchema: { type: 'object', properties: { presetId: id, ...presetDefinitionProperties }, required: ['presetId', 'capabilities'], additionalProperties: false },
            outputSchema: preset, api: [{ method: 'POST', path: '/api/access-presets/{presetId}/revisions' }],
        },
        {
            name: 'archive_access_preset', title: 'Archive an access preset',
            description: 'Directly archives an administrator-authorized preset definition. Existing assignments and materialized grants do not change.',
            inputSchema: idInput('presetId'), outputSchema: presetSummary,
            api: [{ method: 'POST', path: '/api/access-presets/{presetId}/archive' }],
        },
        {
            name: 'list_access_preset_assignments', title: 'List access preset assignments',
            description: 'Lists administrator-visible preset assignments, optionally limited to one preset. These are assignment records, not computed effective access.',
            inputSchema: { type: 'object', properties: { presetId: id }, additionalProperties: false },
            outputSchema: { type: 'object', properties: { assignments: { type: 'array', items: assignment, maxItems: 200 } }, required: ['assignments'], additionalProperties: false },
            api: [{ method: 'GET', path: '/api/access-preset-assignments' }],
        },
        {
            name: 'assign_access_preset', title: 'Propose an access preset assignment',
            description: 'Creates a confirmation proposal to assign the current preset revision to one member. Nothing changes until confirmation.',
            inputSchema: { type: 'object', properties: { presetId: id, memberId: id, durationHours }, required: ['presetId', 'memberId'], additionalProperties: false },
            outputSchema: proposal, api: [{ method: 'POST', path: '/api/access-proposals' }],
        },
        {
            name: 'revoke_access_preset_assignment', title: 'Propose preset assignment revocation',
            description: 'Creates a confirmation proposal to revoke one preset assignment and its materialized grants. Nothing changes until confirmation.',
            inputSchema: idInput('assignmentId'), outputSchema: proposal,
            api: [{ method: 'POST', path: '/api/access-proposals' }],
        },
    ],
});
