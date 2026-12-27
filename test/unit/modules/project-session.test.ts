import {describe, expect, jest, test} from '@jest/globals';
import {
    projectSession,
    detachProjectSession,
    leaveProjectSource,
    setLoadHandoff,
    takeLoadHandoff
} from '../../../src/modules/project-session';

describe('projectSession', () => {
    test('starts with the values an untouched VM had', () => {
        expect(projectSession({})).toEqual({
            pendingDiskOverwrite: false,
            requireExplicitPush: false,
            approvedRemotes: new Set(),
            historyHydration: null,
            openedFrom: null,
            isReplacedByFile: false,
            unsavedData: null
        });
    });

    test('returns the same record for the same VM', () => {
        const vm = {};
        projectSession(vm).pendingDiskOverwrite = true;
        expect(projectSession(vm)).toBe(projectSession(vm));
        expect(projectSession(vm).pendingDiskOverwrite).toBe(true);
    });

    test('keeps two VMs apart', () => {
        const first = {};
        const second = {};
        projectSession(first).requireExplicitPush = true;
        projectSession(first).approvedRemotes.add('https://example.com/first.git');
        expect(projectSession(second).requireExplicitPush).toBe(false);
        expect(projectSession(second).approvedRemotes.size).toBe(0);
        expect(projectSession(first).approvedRemotes).not.toBe(projectSession(second).approvedRemotes);
    });
});

describe('detachProjectSession', () => {
    test('detaches the workspace', () => {
        const vm = {};
        const data = {};
        const session = projectSession(vm);
        const remotes = session.approvedRemotes;
        Object.assign(session, {
            pendingDiskOverwrite: true,
            historyHydration: {key: 'p1', ready: true, manifest: null, promise: null},
            openedFrom: 'project:7',
            unsavedData: data
        });
        remotes.add('https://example.com/imported.git');

        expect(detachProjectSession(vm)).toBe(session);
        expect(session).toEqual({
            pendingDiskOverwrite: false,
            requireExplicitPush: true,
            approvedRemotes: new Set(),
            historyHydration: null,
            openedFrom: null,
            isReplacedByFile: false,
            unsavedData: data
        });
        expect(session.approvedRemotes).not.toBe(remotes);
    });

    test('only touches the VM it is given', () => {
        const other = {};
        projectSession(other).pendingDiskOverwrite = true;
        detachProjectSession({});
        expect(projectSession(other).pendingDiskOverwrite).toBe(true);
        expect(projectSession(other).requireExplicitPush).toBe(false);
    });
});

describe('leaveProjectSource', () => {
    test('forgets where the project came from, and can put that back', () => {
        const vm = {};
        const source = {openedFrom: 'project:7', isReplacedByFile: true, unsavedData: {}};
        Object.assign(projectSession(vm), source);
        const putBack = leaveProjectSource(vm);
        expect(projectSession(vm)).toMatchObject({openedFrom: null, isReplacedByFile: false, unsavedData: null});
        putBack();
        expect(projectSession(vm)).toMatchObject(source);
    });
});

describe('load handoff', () => {
    test('is empty when nothing was handed off', () => {
        expect(takeLoadHandoff({})).toEqual({});
    });

    test('hands the callbacks over once', () => {
        const vm = {};
        const release = jest.fn();
        const handoff = {prepareHistory: jest.fn(() => Promise.resolve()), release};
        setLoadHandoff(vm, handoff);
        expect(takeLoadHandoff(vm)).toBe(handoff);
        expect(takeLoadHandoff(vm)).toEqual({});
    });

    test('replaces an earlier handoff and keeps VMs apart', () => {
        const first = {};
        const second = {};
        const earlier = {release: jest.fn()};
        const later = {release: jest.fn()};
        setLoadHandoff(first, earlier);
        setLoadHandoff(first, later);
        setLoadHandoff(second, earlier);
        expect(takeLoadHandoff(first)).toBe(later);
        expect(takeLoadHandoff(second)).toBe(earlier);
    });
});
