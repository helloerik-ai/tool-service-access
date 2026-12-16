import type { JsonValue } from '@helloerik-ai/tool-service-runtime';
import { ToolExecutionError, type ToolHandler } from './app.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ACTION = /^[a-z][a-z0-9_.:-]{0,119}$/;
const MAX_ITEMS = 200;
const MAX_CAPABILITIES = 50;
const SECRET_VALUE = /(-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\bBearer\s+\S+|\bxox[baprs]-[A-Za-z0-9-]+|\bsk-[A-Za-z0-9_-]{20,}|\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+|https?:\/\/[^\s/:]+:[^\s/@]+@|\b(?:token|secret|password|authorization)\s*[:=]\s*\S+)/i;

function failure(argument = false, message = 'Erik returned an invalid response.'): never {
    throw new ToolExecutionError(argument ? 'invalid_arguments' : 'invalid_api_response', message,
        argument ? 'not-started' : 'unknown', argument ? 400 : 502);
}

function secretField(key: string): boolean {
    const normalized = key.replaceAll(/[^a-z0-9]/gi, '').toLowerCase();
    return ['password', 'passphrase', 'secret', 'credential', 'privatekey', 'apikey', 'accesskey', 'signingkey',
        'sessionkey', 'token', 'authorization', 'authentication', 'auth', 'cookie']
        .some(name => normalized === name || normalized.endsWith(name))
        || normalized.endsWith('key') || normalized.includes('webhook');
}

function inspect(value: unknown, state = { nodes: 0 }, depth = 0): void {
    if (++state.nodes > 2_000 || depth > 6) failure();
    if (value === null || typeof value === 'boolean') return;
    if (typeof value === 'number') { if (!Number.isFinite(value)) failure(); return; }
    if (typeof value === 'string') { if (value.length > 2_000 || SECRET_VALUE.test(value)) failure(); return; }
    if (Array.isArray(value)) {
        if (value.length > MAX_ITEMS) failure();
        for (const item of value) inspect(item, state, depth + 1);
        return;
    }
    const source = record(value);
    const entries = Object.entries(source);
    if (entries.length > 100 || entries.some(([key]) => !key || key.length > 80 || key.includes('.')
        || key.startsWith('$') || ['__proto__', 'constructor', 'prototype'].includes(key) || secretField(key))) failure();
    for (const [, item] of entries) inspect(item, state, depth + 1);
}

function record(value: unknown): Record<string, unknown> {
    if (!value || Array.isArray(value) || typeof value !== 'object'
        || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) failure();
    return value as Record<string, unknown>;
}

function exactArguments(value: Record<string, JsonValue>, allowed: readonly string[], required: readonly string[] = []): void {
    const keys = Object.keys(value);
    if (keys.some(key => !allowed.includes(key)) || required.some(key => !keys.includes(key))) failure(true);
}

function string(value: unknown, max: number, optional = false): string | undefined {
    if (value === undefined && optional) return undefined;
    if (typeof value !== 'string' || !value.trim() || value.length > max || SECRET_VALUE.test(value)) failure();
    return value;
}

function boundedString(value: unknown, max: number): string {
    if (typeof value !== 'string' || value.length > max || SECRET_VALUE.test(value)) failure();
    return value;
}

function argumentString(value: JsonValue | undefined, max: number): string {
    if (typeof value !== 'string' || !value.trim() || value.length > max || SECRET_VALUE.test(value)) failure(true);
    return value.trim();
}

function id(value: unknown, argument = false): string {
    if (typeof value !== 'string' || !UUID.test(value)) failure(argument, argument ? 'A valid id is required.' : undefined);
    return value;
}

function safeAction(value: unknown): string {
    const result = string(value, 120)!;
    if (!ACTION.test(result)) failure();
    return result;
}

function timestamp(value: unknown, optional = false): string | undefined {
    if (value === undefined && optional) return undefined;
    const result = string(value, 40)!;
    const parsed = new Date(result);
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString() !== result) failure();
    return result;
}

function integer(value: unknown, minimum: number, maximum: number): number {
    if (!Number.isInteger(value) || (value as number) < minimum || (value as number) > maximum) failure();
    return value as number;
}

function duration(value: JsonValue | undefined): number | undefined {
    if (value === undefined) return undefined;
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 8_760) failure(true);
    return value;
}

function approval(value: unknown, argument = false): 'none' | 'required' | undefined {
    if (value === undefined) return undefined;
    if (value !== 'none' && value !== 'required') failure(argument);
    return value;
}

function actions(value: JsonValue | undefined): string[] {
    if (!Array.isArray(value) || value.length < 1 || value.length > MAX_CAPABILITIES) failure(true);
    const result = value.map(item => {
        if (typeof item !== 'string' || !ACTION.test(item)) failure(true);
        return item;
    });
    if (new Set(result).size !== result.length) failure(true);
    return result;
}

function list(value: unknown): unknown[] {
    inspect(value);
    if (!Array.isArray(value) || value.length > MAX_ITEMS) failure();
    return value;
}

function safeCapability(value: unknown): Record<string, JsonValue> {
    const source = record(value);
    const action = safeAction(source.action);
    if (source.approval !== undefined && source.approval !== 'always') failure();
    return {
        action,
        label: string(source.label, 200)!,
        description: string(source.description, 1_000)!,
        ...(source.approval !== undefined && { approval: 'always' as const }),
    };
}

function safePresetCapability(value: unknown): Record<string, JsonValue> {
    const source = record(value);
    const action = safeAction(source.action);
    return {
        connectionId: id(source.connectionId),
        connectionLabel: string(source.connectionLabel, 500)!,
        action,
        label: string(source.label, 200)!,
        description: string(source.description, 1_000)!,
        approval: approval(source.approval) ?? 'none',
    };
}

function presetCapabilitiesArgument(value: JsonValue | undefined): { connectionId: string; action: string; approval: 'none' | 'required' }[] {
    if (!Array.isArray(value) || value.length < 1 || value.length > MAX_CAPABILITIES) failure(true);
    const result = value.map(item => {
        if (!item || Array.isArray(item) || typeof item !== 'object') failure(true);
        const source = item as Record<string, JsonValue>;
        exactArguments(source, ['connectionId', 'action', 'approval'], ['connectionId', 'action']);
        const action = argumentString(source.action, 120);
        if (!ACTION.test(action)) failure(true);
        return { connectionId: id(source.connectionId, true), action, approval: approval(source.approval, true) ?? 'none' };
    });
    if (new Set(result.map(item => `${item.connectionId}:${item.action}`)).size !== result.length) failure(true);
    return result;
}

function safeGrant(value: unknown): Record<string, JsonValue> {
    const source = record(value);
    const subject = record(source.subject);
    if (!['member', 'automation'].includes(String(subject.type)) || !['exact', 'subtree', 'all'].includes(String(source.match))
        || !['none', 'required'].includes(String(source.approval)) || !['standing', 'task'].includes(String(source.scope))
        || !['active', 'revoked'].includes(String(source.status)) || !['person', 'agent'].includes(String(source.origin))) failure();
    if (source.action !== undefined && source.level !== undefined) failure();
    if (source.action === undefined && !['read', 'prepare', 'change', 'irreversible'].includes(String(source.level))) failure();
    if (source.actionApproval !== undefined && source.actionApproval !== 'always') failure();
    return {
        id: id(source.id),
        subject: { type: subject.type as 'member' | 'automation', id: id(subject.id), label: string(subject.label, 300)! },
        connectionId: id(source.connectionId),
        connectionLabel: string(source.connectionLabel, 500)!,
        resourceType: boundedString(source.resourceType, 100),
        match: source.match as 'exact' | 'subtree' | 'all',
        ...(source.resourceId !== undefined && { resourceId: string(source.resourceId, 300)! }),
        ...(source.action !== undefined && { action: safeAction(source.action) }),
        ...(source.level !== undefined && { level: source.level as 'read' | 'prepare' | 'change' | 'irreversible' }),
        approval: source.approval as 'none' | 'required',
        ...(source.actionApproval !== undefined && { actionApproval: 'always' as const }),
        scope: source.scope as 'standing' | 'task',
        ...(source.expiresAt !== undefined && { expiresAt: timestamp(source.expiresAt)! }),
        status: source.status as 'active' | 'revoked',
        origin: source.origin as 'person' | 'agent',
        grantedBy: string(source.grantedBy, 300)!,
        createdAt: timestamp(source.createdAt)!,
    };
}

function safeActivity(value: unknown): Record<string, JsonValue> {
    const source = record(value);
    if (!['allowed', 'approval_required', 'denied'].includes(String(source.outcome))) failure();
    return {
        id: id(source.id), at: timestamp(source.at)!, who: string(source.who, 300)!,
        action: safeAction(source.action), connectionLabel: string(source.connectionLabel, 500)!,
        resource: string(source.resource, 500)!, outcome: source.outcome as 'allowed' | 'approval_required' | 'denied',
        reason: string(source.reason, 1_000)!,
        ...(source.conversationId !== undefined && { conversationId: id(source.conversationId) }),
    };
}

function safeProposal(value: unknown): Record<string, JsonValue> {
    inspect(value);
    const source = record(value);
    if (Object.keys(source).some(key => !['id', 'summary', 'expiresAt'].includes(key))
        || Object.keys(source).length !== 3) failure(false, 'Erik returned an unsafe proposal response.');
    return {
        proposalId: id(source.id), summary: string(source.summary, 1_000)!, expiresAt: timestamp(source.expiresAt)!,
        status: 'pending_confirmation', changed: false,
        message: 'Nothing changed. This proposal must be confirmed before access changes.',
    };
}

function safePreset(value: unknown, detailed = false): Record<string, JsonValue> {
    const source = record(value);
    if (!['active', 'archived'].includes(String(source.status))) failure();
    const result: Record<string, JsonValue> = {
        id: id(source.id), name: string(source.name, 120)!,
        ...(source.description !== undefined && { description: string(source.description, 1_000)! }),
        status: source.status as 'active' | 'archived', revision: integer(source.revision, 1, 1_000_000),
        capabilityCount: integer(source.capabilityCount, 1, MAX_CAPABILITIES),
        createdAt: timestamp(source.createdAt)!, updatedAt: timestamp(source.updatedAt)!,
    };
    if (detailed) {
        if (!Array.isArray(source.capabilities) || source.capabilities.length < 1 || source.capabilities.length > MAX_CAPABILITIES) failure();
        result.capabilities = source.capabilities.map(safePresetCapability);
    }
    return result;
}

function exactPresetMutation(value: unknown, detailed: boolean): void {
    const source = record(value);
    const allowed = ['id', 'name', 'description', 'status', 'revision', 'capabilityCount', 'createdAt', 'updatedAt',
        ...(detailed ? ['capabilities'] : [])];
    if (Object.keys(source).some(key => !allowed.includes(key))
        || allowed.filter(key => key !== 'description').some(key => !(key in source))) {
        failure(false, 'Erik returned an unsafe preset response.');
    }
}

function safeAssignment(value: unknown): Record<string, JsonValue> {
    const source = record(value);
    if (!['active', 'revoked'].includes(String(source.status))) failure();
    return {
        id: id(source.id), presetId: id(source.presetId), presetName: string(source.presetName, 120)!,
        revision: integer(source.revision, 1, 1_000_000), memberId: id(source.memberId), memberName: string(source.memberName, 300)!,
        status: source.status as 'active' | 'revoked',
        ...(source.expiresAt !== undefined && { expiresAt: timestamp(source.expiresAt)! }),
        createdAt: timestamp(source.createdAt)!,
        ...(source.revokedAt !== undefined && { revokedAt: timestamp(source.revokedAt)! }),
    };
}

async function proposal(context: Parameters<ToolHandler>[1], body: Record<string, JsonValue>): Promise<JsonValue> {
    return safeProposal(await context.erik.request({ method: 'POST', path: '/api/access-proposals', body: {
        ...body, requestId: context.invocation.invocationId,
    } }));
}

export const listAccessGrants: ToolHandler = async (args, context) => {
    exactArguments(args, []);
    return { grants: list(await context.erik.request({ method: 'GET', path: '/api/grants' })).map(safeGrant) };
};

export const describeAccessGrant: ToolHandler = async (args, context) => {
    exactArguments(args, ['grantId'], ['grantId']);
    const grantId = id(args.grantId, true);
    const result = await context.erik.request({ method: 'GET', path: `/api/grants/${encodeURIComponent(grantId)}` });
    inspect(result);
    return safeGrant(result);
};

export const listGrantableCapabilities: ToolHandler = async (args, context) => {
    exactArguments(args, []);
    const connections = list(await context.erik.request({ method: 'GET', path: '/api/connections' })).map(value => {
        const source = record(value);
        if (!Array.isArray(source.capabilities) || source.capabilities.length > MAX_CAPABILITIES) failure();
        return {
            connectionId: id(source.id), connectionLabel: string(source.label, 500)!,
            capabilities: source.capabilities.map(safeCapability),
        };
    }).filter(connection => connection.capabilities.length);
    return { connections };
};

export const listAccessActivity: ToolHandler = async (args, context) => {
    exactArguments(args, []);
    return { activity: list(await context.erik.request({ method: 'GET', path: '/api/activity' })).map(safeActivity) };
};

export const proposeAccess: ToolHandler = async (args, context) => {
    exactArguments(args, ['memberId', 'connectionId', 'actions', 'durationHours', 'approval'], ['memberId', 'connectionId', 'actions']);
    return proposal(context, { kind: 'grant', memberId: id(args.memberId, true), connectionId: id(args.connectionId, true),
        actions: actions(args.actions), ...(duration(args.durationHours) !== undefined && { durationHours: duration(args.durationHours)! }),
        ...(approval(args.approval, true) !== undefined && { approval: approval(args.approval, true)! }) });
};

export const proposeAccessRevocation: ToolHandler = async (args, context) => {
    exactArguments(args, ['grantId'], ['grantId']);
    return proposal(context, { kind: 'revoke_grant', grantId: id(args.grantId, true) });
};

export const listAccessPresets: ToolHandler = async (args, context) => {
    exactArguments(args, []);
    return { presets: list(await context.erik.request({ method: 'GET', path: '/api/access-presets' })).map(value => safePreset(value)) };
};

export const describeAccessPreset: ToolHandler = async (args, context) => {
    exactArguments(args, ['presetId'], ['presetId']);
    const presetId = id(args.presetId, true);
    const result = await context.erik.request({ method: 'GET', path: `/api/access-presets/${encodeURIComponent(presetId)}` });
    inspect(result);
    return safePreset(result, true);
};

export const createAccessPreset: ToolHandler = async (args, context) => {
    exactArguments(args, ['name', 'description', 'capabilities'], ['name', 'capabilities']);
    const result = await context.erik.request({ method: 'POST', path: '/api/access-presets', body: {
        name: argumentString(args.name, 120),
        ...(args.description !== undefined && { description: argumentString(args.description, 1_000) }),
        capabilities: presetCapabilitiesArgument(args.capabilities), requestId: context.invocation.invocationId,
    } });
    inspect(result);
    exactPresetMutation(result, true);
    return safePreset(result, true);
};

export const reviseAccessPreset: ToolHandler = async (args, context) => {
    exactArguments(args, ['presetId', 'name', 'description', 'capabilities'], ['presetId', 'capabilities']);
    const presetId = id(args.presetId, true);
    const result = await context.erik.request({ method: 'POST', path: `/api/access-presets/${encodeURIComponent(presetId)}/revisions`, body: {
        ...(args.name !== undefined && { name: argumentString(args.name, 120) }),
        ...(args.description !== undefined && { description: argumentString(args.description, 1_000) }),
        capabilities: presetCapabilitiesArgument(args.capabilities), requestId: context.invocation.invocationId,
    } });
    inspect(result);
    exactPresetMutation(result, true);
    return safePreset(result, true);
};

export const archiveAccessPreset: ToolHandler = async (args, context) => {
    exactArguments(args, ['presetId'], ['presetId']);
    const presetId = id(args.presetId, true);
    const result = await context.erik.request({ method: 'POST', path: `/api/access-presets/${encodeURIComponent(presetId)}/archive`,
        body: { requestId: context.invocation.invocationId } });
    inspect(result);
    exactPresetMutation(result, false);
    return safePreset(result);
};

export const listAccessPresetAssignments: ToolHandler = async (args, context) => {
    exactArguments(args, ['presetId']);
    const presetId = args.presetId === undefined ? undefined : id(args.presetId, true);
    const path = `/api/access-preset-assignments${presetId ? `?presetId=${encodeURIComponent(presetId)}` : ''}`;
    const assignments = list(await context.erik.request({ method: 'GET', path })).map(safeAssignment);
    return { assignments };
};

export const assignAccessPreset: ToolHandler = async (args, context) => {
    exactArguments(args, ['presetId', 'memberId', 'durationHours'], ['presetId', 'memberId']);
    const hours = duration(args.durationHours);
    return proposal(context, { kind: 'assign_preset', presetId: id(args.presetId, true), memberId: id(args.memberId, true),
        ...(hours !== undefined && { durationHours: hours }) });
};

export const revokeAccessPresetAssignment: ToolHandler = async (args, context) => {
    exactArguments(args, ['assignmentId'], ['assignmentId']);
    return proposal(context, { kind: 'revoke_preset_assignment', assignmentId: id(args.assignmentId, true) });
};
