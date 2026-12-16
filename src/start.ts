import { createToolServiceApp } from './app.js';
import { readConfig } from './config.js';
import {
    archiveAccessPreset, assignAccessPreset, createAccessPreset, describeAccessGrant, describeAccessPreset,
    listAccessActivity, listAccessGrants, listAccessPresetAssignments, listAccessPresets, listGrantableCapabilities,
    proposeAccess, proposeAccessRevocation, reviseAccessPreset, revokeAccessPresetAssignment,
} from './access.js';
import { manifest } from './manifest.js';
import { readBuildCommit } from './provenance.js';
import { nextRegistrationDelay, registrationOptions, ToolServiceRegistration } from './registration.js';

const config = readConfig();
const buildCommit = readBuildCommit(config.environment);
const registration = new ToolServiceRegistration();
const server = createToolServiceApp({
    apiUrl: config.apiUrl,
    buildCommit,
    manifest,
    registration: registration.current,
    tools: {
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
    },
});

async function register(): Promise<void> {
    await registration.refresh(registrationOptions(config));
}

let stopping = false;
let registrationTimer: NodeJS.Timeout | undefined;
async function refreshRegistration(): Promise<void> {
    let error: unknown;
    try { await register(); }
    catch (caught) {
        error = caught;
        console.error(JSON.stringify({ event: 'registration_failed' }));
    }
    if (!stopping) {
        registrationTimer = setTimeout(() => void refreshRegistration(), nextRegistrationDelay(error));
        registrationTimer.unref();
    }
}

server.listen(config.port, config.host, () => {
    console.log(JSON.stringify({ event: 'listening', environment: config.environment, port: config.port, buildCommit }));
    void refreshRegistration();
});

async function shutdown(): Promise<void> {
    if (stopping) return;
    stopping = true;
    if (registrationTimer) clearTimeout(registrationTimer);
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
}
process.on('SIGTERM', () => void shutdown());
process.on('SIGINT', () => void shutdown());
