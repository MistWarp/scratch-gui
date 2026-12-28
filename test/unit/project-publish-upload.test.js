import JSZip from '@turbowarp/jszip';
const mockCreateProject = jest.fn();
const mockUploadProject = jest.fn();
const mockCheckProjectAssets = jest.fn();
const mockCollectExtensionSources = jest.fn();
const mockCreateMwp = jest.fn();
const mockCompressProjectSounds = jest.fn((vm, files) => Promise.resolve(files));
const mockGetProject = jest.fn();
const mockGetProjectCommits = jest.fn();
const mockRemixProject = jest.fn();
const mockDeleteRepo = jest.fn(() => Promise.resolve());

jest.mock('../../src/lib/community/api.js', () => ({
    createProject: (...args) => mockCreateProject(...args),
    uploadProject: (...args) => mockUploadProject(...args),
    publishProject: jest.fn(),
    updateProject: jest.fn(() => Promise.resolve({ok: true})),
    checkProjectAssets: (...args) => mockCheckProjectAssets(...args),
    getProject: (...args) => mockGetProject(...args),
    getProjectCommits: (...args) => mockGetProjectCommits(...args),
    remixProject: (...args) => mockRemixProject(...args),
    deleteProject: jest.fn(),
    bootstrapProjectHistory: jest.fn(),
    collectExtensionSources: (...args) => mockCollectExtensionSources(...args)
}));
jest.mock('../../src/lib/saved-sounds.js', () => ({
    compressProjectSounds: (...args) => mockCompressProjectSounds(...args),
    makePortable: project => Promise.resolve(project)
}));
jest.mock('../../src/lib/git/mwp.js', () => ({
    createMwp: (...args) => mockCreateMwp(...args)
}));
jest.mock('../../src/lib/git/workspace.js', () => jest.requireMock('../../src/lib/git/browser-git.js'));
jest.mock('../../src/lib/git/browser-git.js', () => ({
    embedRepoIntoSb3Blob: jest.fn(blob => Promise.resolve(blob)),
    deleteRepo: (...args) => mockDeleteRepo(...args),
    objectPath: oid => `.git/objects/${oid.slice(0, 2)}/${oid.slice(2)}`,
    recallHistorySounds: () => Promise.resolve()
}));
jest.mock('../../src/lib/git/sync-remotes.js', () => ({
    syncConfiguredRemotes: jest.fn(() => Promise.resolve([]))
}));
const mockReportActionableError = jest.fn();

jest.mock('../../src/lib/error-reporter.js', () => ({
    reportActionableError: (...args) => mockReportActionableError(...args)
}));
jest.mock('../../src/lib/git/project-history.js', () => ({
    adoptImportedProjectHistory: jest.fn(),
    ensureProjectHistoryHydrated: jest.fn(),
    isProjectHistoryHydrated: jest.fn(() => false),
    preloadProjectHistory: jest.fn(() => Promise.resolve()),
    setRemoteProjectHistory: jest.fn()
}));

const {
    publishToMistWarp, rememberPlatformProject, shareSavedProject, startProjectHistory
} = require('../../src/lib/community/publish.js');
const {projectSession} = require('../../src/modules/project-session');

describe('MistWarp project upload packaging', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        rememberPlatformProject(null);
        mockCreateProject.mockResolvedValue({id: 'project-1'});
        mockGetProject.mockResolvedValue({project: {id: 'project-1', isOwner: true}});
        mockGetProjectCommits.mockResolvedValue({
            branch: 'main', commits: [], graph: {branches: ['main'], branchLogs: [], nodes: []}
        });
        mockRemixProject.mockResolvedValue({id: 'fork-1'});
        mockCheckProjectAssets.mockResolvedValue({missing: []});
        mockCollectExtensionSources.mockResolvedValue({});
        mockCreateMwp.mockResolvedValue({blob: new Blob(['history']), manifest: {head: 'abc'}});
        mockUploadProject.mockResolvedValue({ok: true});
    });

    test('a background metadata refresh cannot authorize overwriting newer cloud code', async () => {
        rememberPlatformProject({id: 'project-1', isOwner: true, gitHead: 'opened', edited: 10});
        rememberPlatformProject({id: 'project-1', isOwner: true, gitHead: 'newer', edited: 20});
        mockGetProject.mockResolvedValue({project: {
            id: 'project-1', isOwner: true, gitHead: 'newer', edited: 20
        }});
        await expect(publishToMistWarp({vm: {}})).rejects.toMatchObject({code: 'head_changed'});
        expect(mockUploadProject).not.toHaveBeenCalled();
        expect(mockDeleteRepo).not.toHaveBeenCalled();
    });

    test('a project over the asset limit is refused before anything is uploaded', async () => {
        const file = '0123456789abcdef0123456789abcdef.png';
        mockCheckProjectAssets.mockResolvedValue({missing: [file], limits: {assetBytes: 4, projectBytes: 100}});
        const vm = {saveProjectSb3DontZip: () => ({'project.json': '{"targets":[]}', [file]: new Uint8Array(5)})};
        await expect(publishToMistWarp({vm, title: 'Big'})).rejects.toMatchObject({code: 'project_too_large'});
        expect(mockUploadProject).not.toHaveBeenCalled();
    });

    test('chosen tags are sent when a new project will be shared', async () => {
        const vm = {saveProjectSb3DontZip: () => ({'project.json': '{"targets":[]}'})};
        await publishToMistWarp({vm, title: 'Draft', tags: ['games']});
        expect(mockCreateProject).toHaveBeenLastCalledWith({title: 'Draft'});
        rememberPlatformProject(null);
        await publishToMistWarp({vm, title: 'Shared', tags: ['games'], share: true, shareProject: jest.fn()});
        expect(mockCreateProject).toHaveBeenLastCalledWith({title: 'Shared', tags: ['games']});
    });

    test('replacing the contents of a saved project keeps its cloud server', async () => {
        const {installProjectMetadata} = require('../../src/modules/project-metadata');
        const project = {id: 'project-1', isOwner: true, gitHead: 'opened', edited: 10};
        const handlers = [];
        const vm = {
            registerProjectMetadata: (key, handler) => handlers.push([key, handler]),
            saveProjectSb3DontZip: () => {
                const meta = {};
                for (const [key, handler] of handlers) handler.serialize(meta[key], meta);
                return {'project.json': JSON.stringify({meta})};
            }
        };
        installProjectMetadata(vm);
        const savedWith = async (cloudServer, openedMeta) => {
            rememberPlatformProject(null);
            rememberPlatformProject({...project, cloudServer});
            rememberPlatformProject(project);
            mockGetProject.mockResolvedValue({project});
            handlers[0][1].deserialize(null, openedMeta);
            await publishToMistWarp({vm});
            return JSON.parse(mockCreateMwp.mock.calls.pop()[0].sb3Files['project.json']).meta.cloudServer;
        };
        expect(await savedWith('mistwarp', {})).toBe('mistwarp');
        expect(await savedWith('turbowarp', {cloudServer: 'mistwarp'})).toBeUndefined();
    });

    test('the successful upload establishes the base for the next save', async () => {
        const project = {id: 'project-1', isOwner: true, gitHead: 'opened', edited: 10};
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValue({project});
        mockUploadProject.mockResolvedValue({ok: true, project: {gitHead: 'abc', edited: 20}});
        const vm = {saveProjectSb3DontZip: () => ({'project.json': '{}'})};
        await publishToMistWarp({vm});
        const {getRememberedPlatformProjectState} = require('../../src/lib/community/publish.js');
        expect(getRememberedPlatformProjectState().saveBase).toEqual({head: 'abc', edited: 20});
    });

    test('the upload and the new history hold the same compressed sounds', async () => {
        const project = {id: 'project-1', isOwner: true, gitHead: 'opened', edited: 10};
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValue({project});
        mockUploadProject.mockResolvedValue({ok: true, project: {gitHead: 'abc', edited: 20}});
        const openFiles = {'project.json': '{"targets":[]}', 'song.wav': 'wav'};
        const savedFiles = {'project.json': '{"targets":[]}', 'song.ogg': 'opus'};
        mockCompressProjectSounds.mockResolvedValueOnce(savedFiles);
        mockCheckProjectAssets.mockResolvedValue({missing: ['song.ogg']});
        const vm = {saveProjectSb3DontZip: () => openFiles};
        await publishToMistWarp({vm});
        expect(mockCompressProjectSounds).toHaveBeenCalledWith(vm, openFiles, expect.any(Function));
        expect(mockCreateMwp).toHaveBeenCalledWith(expect.objectContaining({sb3Files: savedFiles}));
        const zip = await JSZip.loadAsync(mockUploadProject.mock.calls[0][1]);
        expect(Object.keys(zip.files).sort()).toEqual(['project.json', 'song.ogg']);
    });

    test('uploads imported history in full without restoring the old remote graph', async () => {
        const project = {id: 'project-1', isOwner: true, workspaceUrl: '/old.mwp', gitHead: 'old'};
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValue({project});
        const vm = {saveProjectSb3DontZip: () => ({'project.json': '{"targets":[]}'})};
        projectSession(vm).historyHydration = {projectId: project.id, replaceHistory: true, ready: true};
        await publishToMistWarp({vm, title: 'Imported'});
        expect(mockDeleteRepo).not.toHaveBeenCalled();
        expect(mockGetProjectCommits).not.toHaveBeenCalled();
        expect(mockCreateMwp).toHaveBeenCalledWith(expect.objectContaining({
            remoteHead: '', shallow: false, requireChanges: false
        }));
        expect(mockUploadProject.mock.calls[0][4]).toEqual(expect.objectContaining({expectedHead: 'old', replaceHistory: true}));
        const {adoptImportedProjectHistory} = require('../../src/lib/git/project-history.js');
        expect(adoptImportedProjectHistory).toHaveBeenCalledWith(vm, {head: 'abc'},
            expect.objectContaining({id: project.id, gitHead: 'abc'}), false);
    });

    test('points history loading at the saved head after an unhydrated save', async () => {
        const project = {id: 'project-1', isOwner: true, workspaceUrl: '/w.mwp', gitHead: 'opened', edited: 10};
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValue({project});
        mockUploadProject.mockResolvedValue({ok: true, project: {gitHead: 'abc', edited: 20}});
        const vm = {saveProjectSb3DontZip: () => ({'project.json': '{}'})};
        await publishToMistWarp({vm});
        const {adoptImportedProjectHistory, setRemoteProjectHistory} =
            require('../../src/lib/git/project-history.js');
        expect(mockDeleteRepo).not.toHaveBeenCalled();
        expect(adoptImportedProjectHistory).not.toHaveBeenCalled();
        expect(setRemoteProjectHistory).toHaveBeenLastCalledWith(expect.objectContaining({
            id: 'project-1', gitHead: 'abc', workspaceUrl: '/w.mwp'
        }));
    });

    test.each([
        [true, false, true],
        [true, true, false],
        [false, false, false]
    ])('cold saves only load extra files for commits that need them (%s, %s)', async (commitChanges, fast, load) => {
        const project = {
            id: 'p1',
            isOwner: true,
            workspaceUrl: '/w.mwp',
            gitHead: 'opened',
            uploadFeatures: fast ? ['projectOnlyCommit'] : []
        };
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValue({project});
        const vm = {saveProjectSb3DontZip: () => ({'project.json': '{}'})};
        await publishToMistWarp({vm, commitChanges});
        expect(typeof mockCreateMwp.mock.calls[0][0].loadBaseWorkspace === 'function').toBe(load);
    });

    test('keeps a hydrated history usable after saving to it', async () => {
        const project = {id: 'project-1', isOwner: true, workspaceUrl: '/w.mwp', gitHead: 'opened', edited: 10};
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValue({project});
        mockUploadProject.mockResolvedValue({ok: true, project: {gitHead: 'abc', gitBranch: 'main', edited: 20}});
        const {adoptImportedProjectHistory, isProjectHistoryHydrated} =
            require('../../src/lib/git/project-history.js');
        isProjectHistoryHydrated.mockReturnValueOnce(true);
        const vm = {saveProjectSb3DontZip: () => ({'project.json': '{}'})};
        await publishToMistWarp({vm});
        expect(mockDeleteRepo).not.toHaveBeenCalled();
        expect(adoptImportedProjectHistory).toHaveBeenCalledWith(vm, {head: 'abc'},
            expect.objectContaining({id: 'project-1', gitHead: 'abc', workspaceUrl: '/w.mwp'}), false);
    });

    test('reloads history when the server saved a different head than the local repository', async () => {
        const project = {id: 'project-1', isOwner: true, workspaceUrl: '/w.mwp', gitHead: 'opened', edited: 10};
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValue({project});
        mockUploadProject.mockResolvedValue({ok: true, project: {gitHead: 'merged', edited: 20}});
        const {adoptImportedProjectHistory, isProjectHistoryHydrated, setRemoteProjectHistory} =
            require('../../src/lib/git/project-history.js');
        isProjectHistoryHydrated.mockReturnValueOnce(true);
        const vm = {saveProjectSb3DontZip: () => ({'project.json': '{}'})};
        await publishToMistWarp({vm});
        expect(adoptImportedProjectHistory).not.toHaveBeenCalled();
        expect(setRemoteProjectHistory).toHaveBeenLastCalledWith(expect.objectContaining({gitHead: 'merged'}));
    });

    test('replacing history uploads the approval for the current save', async () => {
        const project = {id: 'project-1', isOwner: true, gitHead: 'old', saveRevision: 'rev-1'};
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValue({project});
        const vm = {saveProjectSb3DontZip: () => ({'project.json': '{"targets":[]}'})};
        projectSession(vm).historyHydration = {projectId: 'project-1', replaceHistory: true, ready: true};
        const approveHistoryReplacement = jest.fn(async () => 'approval-1');
        await publishToMistWarp({vm, approveHistoryReplacement});
        expect(approveHistoryReplacement).toHaveBeenCalledWith('project-1', 'rev-1');
        expect(mockUploadProject.mock.calls[0][4]).toMatchObject({
            replaceHistory: true, replaceApproval: 'approval-1', expectedRevision: 'rev-1'
        });
    });

    test('declining keeps the import open and uploads nothing', async () => {
        const project = {id: 'project-1', isOwner: true, gitHead: 'old', saveRevision: 'rev-1'};
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValue({project});
        const vm = {saveProjectSb3DontZip: () => ({'project.json': '{"targets":[]}'})};
        projectSession(vm).historyHydration = {projectId: 'project-1', replaceHistory: true, ready: true};
        const approveHistoryReplacement = jest.fn(() => Promise.reject(new Error('Your saved project was not changed.')));
        await expect(publishToMistWarp({vm, approveHistoryReplacement})).rejects.toThrow('not changed');
        expect(mockCreateMwp).not.toHaveBeenCalled();
        expect(mockUploadProject).not.toHaveBeenCalled();
        expect(projectSession(vm).historyHydration.replaceHistory).toBe(true);
    });

    test('declining on a new remix keeps that remix for the next try', async () => {
        const original = {id: 'original', isOwner: false, canRemix: true, gitHead: 'tip', saveRevision: 'rev-1'};
        const remix = {id: 'fork-1', isOwner: true, gitHead: 'tip', saveRevision: 'rev-2'};
        rememberPlatformProject(original);
        mockGetProject.mockResolvedValueOnce({project: original}).mockResolvedValueOnce({project: remix});
        const vm = {saveProjectSb3DontZip: () => ({'project.json': '{}'})};
        projectSession(vm).historyHydration = {
            projectId: 'original', replaceHistory: true, ready: true, manifest: {head: 'new'}
        };
        const approveHistoryReplacement = jest.fn(() => Promise.reject(new Error('Your saved project was not changed.')));
        await expect(publishToMistWarp({vm, approveHistoryReplacement}))
            .rejects.toMatchObject({createdProjectId: 'fork-1'});
        expect(approveHistoryReplacement).toHaveBeenCalledWith('fork-1', 'rev-2');
        expect(require('../../src/lib/community/api.js').deleteProject).not.toHaveBeenCalled();
        expect(require('../../src/lib/git/project-history.js').adoptImportedProjectHistory)
            .toHaveBeenCalledWith(vm, {head: 'new'}, expect.objectContaining({id: 'fork-1'}));
        const {getRememberedPlatformProjectState} = require('../../src/lib/community/publish.js');
        expect(getRememberedPlatformProjectState().id).toBe('fork-1');
    });

    test('a failed upload to a new remix keeps the import ready to replace history', async () => {
        const original = {id: 'original', isOwner: false, canRemix: true, gitHead: 'tip', saveRevision: 'rev-1'};
        const remix = {id: 'fork-1', isOwner: true, gitHead: 'tip', saveRevision: 'rev-2'};
        rememberPlatformProject(original);
        mockGetProject.mockResolvedValueOnce({project: original}).mockResolvedValueOnce({project: remix});
        mockUploadProject.mockRejectedValueOnce(new Error('offline'));
        const vm = {saveProjectSb3DontZip: () => ({'project.json': '{}'})};
        const imported = {projectId: 'original', replaceHistory: true, ready: true, manifest: {head: 'new'}};
        projectSession(vm).historyHydration = imported;
        require('../../src/lib/git/project-history.js').adoptImportedProjectHistory.mockImplementationOnce(() => {
            projectSession(vm).historyHydration = {...imported, projectId: 'fork-1'};
        });
        await expect(publishToMistWarp({vm})).rejects.toThrow('offline');
        expect(projectSession(vm).historyHydration).toBe(imported);
    });

    test('an ordinary save asks for no approval', async () => {
        const project = {id: 'project-1', isOwner: true, gitHead: 'old', saveRevision: 'rev-1'};
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValue({project});
        const approveHistoryReplacement = jest.fn();
        await publishToMistWarp({vm: {saveProjectSb3DontZip: () => ({'project.json': '{}'})}, approveHistoryReplacement});
        expect(approveHistoryReplacement).not.toHaveBeenCalled();
    });

    test('keeps history replacement pending when an upload fails', async () => {
        rememberPlatformProject({id: 'project-1', isOwner: true});
        const vm = {saveProjectSb3DontZip: () => ({'project.json': '{"targets":[]}'})};
        projectSession(vm).historyHydration = {projectId: 'project-1', replaceHistory: true};
        mockUploadProject.mockRejectedValueOnce(Object.assign(new Error('Retry later'), {code: 'debounced'}));
        await expect(publishToMistWarp({vm})).rejects.toThrow('Retry later');
        expect(projectSession(vm).historyHydration.replaceHistory).toBe(true);
        const {adoptImportedProjectHistory} = require('../../src/lib/git/project-history.js');
        expect(adoptImportedProjectHistory).not.toHaveBeenCalled();
    });

    test('reports a save as soon as the server accepts it', async () => {
        const project = {id: 'project-1', isOwner: true, gitHead: 'opened', edited: 10};
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValue({project});
        mockUploadProject.mockResolvedValue({ok: true, project: {gitHead: 'abc', edited: 20}});
        const {preloadProjectHistory} = require('../../src/lib/git/project-history.js');
        let finishRefresh;
        let refreshStarted;
        const refreshing = new Promise(resolve => {
            refreshStarted = resolve;
        });
        preloadProjectHistory.mockImplementationOnce(() => {
            refreshStarted();
            return new Promise(resolve => {
                finishRefresh = resolve;
            });
        });
        const vm = {saveProjectSb3DontZip: () => ({'project.json': '{}'})};
        const saving = publishToMistWarp({vm, updateOnly: true, commitChanges: false});
        await refreshing;
        const {getSaveFeedback} = require('../../src/lib/mw/save-feedback.js');
        expect(getSaveFeedback(vm)).toBe('cloud');
        finishRefresh();
        await saving;
    });

    test('a failed history refresh does not fail an uploaded save', async () => {
        const project = {id: 'project-1', isOwner: true, gitHead: 'opened', edited: 10};
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValue({project});
        mockUploadProject.mockResolvedValue({ok: true, project: {gitHead: 'abc', edited: 20}});
        const {preloadProjectHistory} = require('../../src/lib/git/project-history.js');
        preloadProjectHistory.mockRejectedValueOnce(new Error('offline'));
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        const vm = {saveProjectSb3DontZip: () => ({'project.json': '{}'})};
        await expect(publishToMistWarp({vm, updateOnly: true, commitChanges: false}))
            .resolves.toMatchObject({id: 'project-1'});
        const {getRememberedPlatformProjectState} = require('../../src/lib/community/publish.js');
        expect(getRememberedPlatformProjectState().saveBase).toEqual({head: 'abc', edited: 20});
        warn.mockRestore();
    });

    test('references stored assets when the server supports it and retries with full files', async () => {
        const project = {
            id: 'project-1',
            isOwner: true,
            gitHead: 'opened',
            edited: 10,
            workspaceUrl: '/w.mwp',
            uploadFeatures: ['worktreeAssets']
        };
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValue({project});
        mockUploadProject
            .mockRejectedValueOnce(Object.assign(new Error('missing'), {code: 'worktree_assets_unavailable'}))
            .mockResolvedValueOnce({ok: true, project: {gitHead: 'abc', edited: 20}});
        const refsBlob = new Blob(['refs']);
        const fullBlob = new Blob(['full']);
        mockCreateMwp
            .mockResolvedValueOnce({blob: refsBlob, manifest: {head: 'abc'}})
            .mockResolvedValueOnce({blob: fullBlob, manifest: {head: 'abc'}});
        const vm = {saveProjectSb3DontZip: () => ({'project.json': '{}'})};
        await publishToMistWarp({vm, updateOnly: true, commitChanges: false});
        expect(mockCreateMwp.mock.calls[0][0].referenceStoredAssets).toBe(true);
        expect(mockCreateMwp.mock.calls[1][0].referenceStoredAssets).toBeUndefined();
        expect(mockUploadProject).toHaveBeenCalledTimes(2);
        expect(mockUploadProject.mock.calls[0][4].workspace).toBe(refsBlob);
        expect(mockUploadProject.mock.calls[1][4].workspace).toBe(fullBlob);
    });

    test('sends the first history without stored files, and with them when the server asks', async () => {
        const file = '0123456789abcdef0123456789abcdef.svg';
        const oid = 'ab'.repeat(20);
        mockCreateProject.mockResolvedValue({id: 'project-1', uploadFeatures: ['historyAssets']});
        mockUploadProject
            .mockRejectedValueOnce(Object.assign(new Error('missing'), {code: 'worktree_assets_unavailable'}))
            .mockResolvedValueOnce({ok: true, project: {gitHead: 'abc', edited: 20}});
        const history = new JSZip();
        history.file('mwp.json', '{}');
        history.file('.git/mistwarp-assets.json', '{}');
        const blob = await history.generateAsync({type: 'blob'});
        mockCreateMwp.mockResolvedValueOnce({
            blob,
            manifest: {head: 'abc'},
            leftOut: new Map([[oid, {asset: file, oid, size: 5, object: true, paths: ['Stage/assets/a.svg']}]])
        });
        const vm = {saveProjectSb3DontZip: () => ({'project.json': '{}', [file]: new Uint8Array([1, 2, 3, 4, 5])})};
        await publishToMistWarp({vm, title: 'New'});
        expect(mockCreateMwp).toHaveBeenCalledTimes(1);
        expect(mockCreateMwp.mock.calls[0][0].leaveOutStoredAssets).toBe(true);
        expect(mockUploadProject.mock.calls[0][4].workspace).toBe(blob);
        const full = await JSZip.loadAsync(mockUploadProject.mock.calls[1][4].workspace);
        expect(Object.values(full.files).filter(({dir}) => !dir)
            .map(({name}) => name)
            .sort()).toEqual([`.git/objects/ab/${oid.slice(2)}`, 'Stage/assets/a.svg', 'mwp.json']);
    });

    test('does not reference stored assets on servers without the feature', async () => {
        const project = {id: 'project-1', isOwner: true, gitHead: 'opened', edited: 10, workspaceUrl: '/w.mwp'};
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValue({project});
        const vm = {saveProjectSb3DontZip: () => ({'project.json': '{}'})};
        await publishToMistWarp({vm, updateOnly: true, commitChanges: false});
        expect(mockCreateMwp.mock.calls[0][0].referenceStoredAssets).toBe(false);
        expect(mockCreateMwp.mock.calls[0][0].leaveOutStoredAssets).toBe(false);
    });

    test('approved contributors save directly without becoming owners', async () => {
        const project = {id: 'project-1', isOwner: false, canSaveDirectly: true, edited: 123};
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValue({project});
        const vm = {saveProjectSb3DontZip: jest.fn(() => ({'project.json': '{"targets":[]}'}))};
        await publishToMistWarp({vm, title: 'Team project'});
        expect(mockRemixProject).not.toHaveBeenCalled();
        expect(mockUploadProject.mock.calls[0][0]).toBe(project.id);
        const {getRememberedPlatformProjectState} = require('../../src/lib/community/publish.js');
        expect(getRememberedPlatformProjectState().isOwner).toBe(false);
        expect(mockUploadProject.mock.calls[0][4]).toEqual(expect.objectContaining({expectedEdited: 123}));
    });

    test('revoked live approval does not silently remix or upload', async () => {
        rememberPlatformProject({id: 'project-1', isOwner: false, canSaveDirectly: true});
        mockGetProject.mockResolvedValue({project: {id: 'project-1', isOwner: false, canSaveDirectly: false}});
        await expect(publishToMistWarp({vm: {}, title: 'Team project'})).rejects.toThrow('access ended');
        expect(mockRemixProject).not.toHaveBeenCalled();
        expect(mockUploadProject).not.toHaveBeenCalled();
    });

    test('serializes the VM once and reuses those files for the commit', async () => {
        const files = {'project.json': JSON.stringify({targets: []})};
        const vm = {
            saveProjectSb3DontZip: jest.fn(() => files),
            saveProjectSb3: jest.fn()
        };

        await publishToMistWarp({vm, title: 'Fast upload'});

        expect(vm.saveProjectSb3DontZip).toHaveBeenCalledTimes(1);
        expect(vm.saveProjectSb3).not.toHaveBeenCalled();
        expect(mockCreateMwp).toHaveBeenCalledWith(expect.objectContaining({
            sb3Files: files,
            remoteHead: ''
        }));
        expect(mockUploadProject).toHaveBeenCalledTimes(1);
    });

    test('a stale remix window never renames or shares a project the user already owns', async () => {
        const api = require('../../src/lib/community/api.js');
        const project = {id: 'project-1', title: 'Racer', isOwner: true, shared: false, gitHead: 'opened', edited: 10};
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValue({project});
        const vm = {saveProjectSb3DontZip: () => ({'project.json': '{}'})};

        const result = await publishToMistWarp({vm, title: 'Racer remix', share: true, titleForNewOnly: true});

        expect(mockRemixProject).not.toHaveBeenCalled();
        expect(api.updateProject).not.toHaveBeenCalled();
        expect(api.publishProject).not.toHaveBeenCalled();
        expect(result.shared).toBe(false);
    });

    test('a new project is shared when asked and forgets its Scratch source afterwards', async () => {
        const api = require('../../src/lib/community/api.js');
        const {getScratchOrigin, rememberScratchOrigin} = require('../../src/lib/community/publish.js');
        rememberScratchOrigin('123456');
        const vm = {saveProjectSb3DontZip: () => ({'project.json': '{}'})};

        const result = await publishToMistWarp({vm, title: 'Pong', share: true});

        expect(mockCreateProject).toHaveBeenCalledWith({title: 'Pong', scratchOrigin: '123456'});
        expect(api.publishProject).toHaveBeenCalledWith('project-1');
        expect(result.shared).toBe(true);
        expect(getScratchOrigin()).toBeNull();
    });

    test('sharing can run through the full account session', async () => {
        const api = require('../../src/lib/community/api.js');
        const shareProject = jest.fn(async () => ({}));
        const vm = {saveProjectSb3DontZip: () => ({'project.json': '{}'})};

        const result = await publishToMistWarp({vm, title: 'Pong', share: true, shareProject});

        expect(shareProject).toHaveBeenCalledWith('project-1');
        expect(api.publishProject).not.toHaveBeenCalled();
        expect(result.shared).toBe(true);
    });

    test('a sharing failure can be retried without another commit or upload', async () => {
        const shareProject = jest.fn().mockRejectedValueOnce(new Error('offline'))
            .mockResolvedValueOnce({});
        const vm = {saveProjectSb3DontZip: jest.fn(() => ({'project.json': '{}'}))};
        const project = {
            id: 'project-1', isOwner: true, gitHead: 'abc', saveRevision: 'saved', gitBranch: 'main'
        };
        mockUploadProject.mockResolvedValue({ok: true, project});
        mockGetProject.mockResolvedValue({project});
        const saved = await publishToMistWarp({vm, title: 'Pong', share: true, shareProject});
        expect(saved).toMatchObject({id: project.id, shared: false, shareRetry: {head: 'abc', revision: 'saved'}});
        await expect(shareSavedProject({vm, saved, shareProject})).resolves.toMatchObject({
            id: project.id, shared: true
        });
        expect(shareProject.mock.calls).toEqual([[project.id], [project.id, null]]);
        expect(mockCreateMwp).toHaveBeenCalledTimes(1);
        expect(mockUploadProject).toHaveBeenCalledTimes(1);
        expect(vm.saveProjectSb3DontZip).toHaveBeenCalledTimes(1);
        expect(mockReportActionableError).not.toHaveBeenCalled();
    });

    test('sharing cannot be retried for another person, a different project or a newer upload', async () => {
        const shareProject = jest.fn();
        const vm = {};
        const project = {id: 'p1', isOwner: true, gitHead: 'abc', saveRevision: 'saved'};
        const saved = {id: 'p1', shareRetry: {head: 'abc', revision: 'saved'}};
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValueOnce({project: {...project, saveRevision: 'newer'}});
        await expect(shareSavedProject({vm, saved, shareProject})).rejects.toMatchObject({code: 'head_changed'});
        mockGetProject.mockResolvedValueOnce({project: {...project, isOwner: false}});
        await expect(shareSavedProject({vm, saved, shareProject})).rejects.toThrow();
        rememberPlatformProject({id: 'another'});
        await expect(shareSavedProject({vm, saved, shareProject})).rejects.toThrow();
        expect(shareProject).not.toHaveBeenCalled();
        expect(mockUploadProject).not.toHaveBeenCalled();
    });

    test('a project saved privately shares its latest copy with the AI answer', async () => {
        const project = {id: 'p1', isOwner: true, gitHead: 'abc', saveRevision: 'autosaved'};
        const aiDisclosure = {level: 'none', uses: []};
        const shareProject = jest.fn();
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValueOnce({project});
        await expect(shareSavedProject({
            vm: {}, saved: {id: 'p1', shared: false}, shareProject, aiDisclosure
        })).resolves.toMatchObject({id: 'p1', shared: true});
        expect(shareProject.mock.calls).toEqual([['p1', aiDisclosure]]);
    });

    test('remembers the open project\'s title and creator for remix credit', () => {
        const {getRememberedPlatformProjectState} = require('../../src/lib/community/publish.js');
        rememberPlatformProject({id: 'original', title: 'Racer', owner: 'ana', isOwner: false, canRemix: true});
        expect(getRememberedPlatformProjectState()).toEqual(expect.objectContaining({
            title: 'Racer',
            owner: 'ana',
            isOwner: false
        }));
    });

    test('exports a remix as a delta from its inherited head', async () => {
        const files = {'project.json': JSON.stringify({targets: []})};
        const vm = {saveProjectSb3DontZip: jest.fn(() => files)};
        rememberPlatformProject({id: 'original', isOwner: false, canRemix: true});
        mockGetProject
            .mockResolvedValueOnce({
                project: {
                    id: 'original',
                    isOwner: false,
                    canRemix: true,
                    projectJsonUrl: '/original.json',
                    workspaceUrl: '/original.mwp'
                }
            })
            .mockResolvedValueOnce({
                project: {
                    id: 'fork-1',
                    isOwner: true,
                    remixParent: 'original',
                    remixBaseCommit: 'base-sha',
                    workspaceUrl: '/fork.mwp',
                    gitHead: 'detached-bootstrap-sha'
                }
            });

        await publishToMistWarp({vm, title: 'Fork'});

        expect(mockRemixProject).toHaveBeenCalledWith('original', {title: 'Fork'});
        expect(mockDeleteRepo).not.toHaveBeenCalled();
        expect(mockGetProjectCommits).not.toHaveBeenCalled();
        expect(mockCreateMwp).toHaveBeenCalledWith(expect.objectContaining({
            projectId: 'fork-1',
            remixParent: 'original',
            baseCommit: 'base-sha',
            remoteHead: 'detached-bootstrap-sha',
            shallow: true
        }));
    });

    test('keeps the existing graph when an unhydrated remix is saved again', async () => {
        const files = {'project.json': JSON.stringify({targets: []})};
        const vm = {saveProjectSb3DontZip: jest.fn(() => files)};
        const project = {
            id: 'fork-1',
            isOwner: true,
            remixParent: 'original',
            remixBaseCommit: 'base-sha',
            projectJsonUrl: '/fork.json',
            workspaceUrl: '/fork.mwp',
            gitHead: 'fork-head'
        };
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValue({project});
        await publishToMistWarp({vm, title: 'Fork'});

        expect(mockGetProjectCommits).not.toHaveBeenCalled();
        expect(mockDeleteRepo).not.toHaveBeenCalled();
        expect(mockCreateMwp).toHaveBeenCalledWith(expect.objectContaining({
            remoteHead: 'fork-head', shallow: true, cloud: true
        }));
        expect(mockCreateMwp.mock.calls[0][0].additionalParents).toBeUndefined();
    });

    test('allows metadata-only updates but rejects newer work even without a new commit', async () => {
        const project = {id: 'project-1', isOwner: true, gitHead: 'opened', edited: 10, saveRevision: 'a'};
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValue({project: {...project, edited: 12}});
        mockUploadProject.mockResolvedValue({project: {...project, edited: 20, saveRevision: 'b'}});
        const vm = {saveProjectSb3DontZip: () => ({'project.json': '{}'})};
        await publishToMistWarp({vm, commitChanges: false});
        expect(mockGetProject).toHaveBeenCalledWith('project-1', {cache: false});
        expect(mockUploadProject.mock.calls[0][4]).toMatchObject({expectedRevision: 'a', expectedEdited: 12});
        mockGetProject.mockResolvedValue({project: {...project, edited: 20, saveRevision: 'c'}});
        await expect(publishToMistWarp({vm, commitChanges: false, useSavedHistory: true})).rejects
            .toMatchObject({code: 'head_changed'});
        expect(mockUploadProject).toHaveBeenCalledTimes(1);
    });

    test('undoes only the failed upload commit so the same message can be retried', async () => {
        const project = {id: 'project-1', isOwner: true, gitHead: 'opened', edited: 10};
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValue({project});
        const {isProjectHistoryHydrated} = require('../../src/lib/git/project-history.js');
        isProjectHistoryHydrated.mockReturnValueOnce(true).mockReturnValueOnce(true);
        const undo = jest.fn();
        const packageCommit = ({onRollback}) => {
            onRollback(undo);
            return {blob: new Blob(['commit']), manifest: {head: 'abc'}};
        };
        mockCreateMwp.mockImplementationOnce(packageCommit).mockImplementationOnce(packageCommit);
        mockUploadProject.mockRejectedValueOnce(new Error('offline'));
        const vm = {saveProjectSb3DontZip: () => ({'project.json': '{}'})};
        await expect(publishToMistWarp({vm, changeMessage: 'Add a level'})).rejects.toThrow('offline');
        expect(undo).toHaveBeenCalledTimes(1);
        await publishToMistWarp({vm, changeMessage: 'Add a level'});
        expect(mockUploadProject).toHaveBeenCalledTimes(2);
        expect(undo).toHaveBeenCalledTimes(1);
    });

    test('a failed recovery backup prevents any upload or lost history', async () => {
        const project = {id: 'project-1', isOwner: true, gitHead: 'tip', edited: 10};
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValue({project});
        const vm = {saveProjectSb3DontZip: () => ({'project.json': '{}'})};
        const hydration = {projectId: project.id, ready: true};
        projectSession(vm).historyHydration = hydration;
        const onHistoryBackup = jest.fn().mockRejectedValue(new Error('Could not back up'));
        await expect(publishToMistWarp({vm, commitChanges: false, useSavedHistory: true, onHistoryBackup}))
            .rejects.toThrow('Could not back up');
        expect(mockUploadProject).not.toHaveBeenCalled();
        expect(projectSession(vm).historyHydration).toBe(hydration);
    });

    test('reconnecting to saved history only sends working files and keeps the server ancestry check', async () => {
        const project = {id: 'project-1', isOwner: true, gitHead: 'tip', gitBranch: 'art', edited: 10};
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValue({project});
        const vm = {saveProjectSb3DontZip: () => ({'project.json': '{}'})};
        const {adoptImportedProjectHistory} = require('../../src/lib/git/project-history.js');
        projectSession(vm).historyHydration = {projectId: project.id, ready: true};
        const onHistoryBackup = jest.fn();
        await publishToMistWarp({vm, commitChanges: false, useSavedHistory: true, onHistoryBackup});
        const {embedRepoIntoSb3Blob} = require('../../src/lib/git/browser-git.js');
        expect(embedRepoIntoSb3Blob).toHaveBeenCalledWith(expect.any(Blob), {strict: true});
        expect(onHistoryBackup).toHaveBeenCalledWith(expect.any(Blob));
        expect(onHistoryBackup.mock.invocationCallOrder[0]).toBeLessThan(mockUploadProject.mock.invocationCallOrder[0]);
        expect(mockCreateMwp.mock.calls[0][0]).toMatchObject({
            commitChanges: false, shallow: true, remoteHead: 'tip', branch: 'art'
        });
        expect(mockUploadProject.mock.calls[0][4]).toMatchObject({replaceHistory: false, expectedHead: 'tip'});
        expect(adoptImportedProjectHistory).not.toHaveBeenCalled();
        expect(projectSession(vm).historyHydration).toBeNull();
    });

    test('cleans up the new remix and restores the source if fetching its history fails', async () => {
        const project = {id: 'original', isOwner: false, canRemix: true, gitHead: 'tip', edited: 10};
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValueOnce({project}).mockRejectedValueOnce(new Error('offline'));
        await expect(publishToMistWarp({vm: {}})).rejects.toThrow('offline');
        const {getRememberedPlatformProjectState} = require('../../src/lib/community/publish.js');
        expect(getRememberedPlatformProjectState().id).toBe('original');
        expect(require('../../src/lib/community/api.js').deleteProject).toHaveBeenCalledWith('fork-1');
    });

    test('starting history for a legacy project imports the saved snapshot without committing local edits', async () => {
        const project = {id: 'legacy', isOwner: true, saveRevision: 'old', needsHistoryBootstrap: true};
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValue({project});
        const {bootstrapProjectHistory} = require('../../src/lib/community/api.js');
        const {ensureProjectHistoryHydrated, setRemoteProjectHistory} = require('../../src/lib/git/project-history.js');
        bootstrapProjectHistory.mockResolvedValueOnce({
            head: 'base', workspaceUrl: '/history.mwp', saveRevision: 'prepared', branch: 'main'
        });
        const initialize = jest.fn();
        const vm = {};
        await startProjectHistory(vm, initialize);
        expect(initialize).not.toHaveBeenCalled();
        expect(bootstrapProjectHistory).toHaveBeenCalledWith(project.id, {expectedRevision: 'old'});
        expect(setRemoteProjectHistory).toHaveBeenCalledWith(expect.objectContaining({
            gitHead: 'base', saveRevision: 'prepared', workspaceUrl: '/history.mwp'
        }));
        expect(ensureProjectHistoryHydrated).toHaveBeenCalledWith(vm);
        expect(mockUploadProject).not.toHaveBeenCalled();
    });

    test('a new empty cloud project adopts its first local commit', async () => {
        const project = {id: 'project-1', isOwner: true};
        rememberPlatformProject(project);
        const {adoptImportedProjectHistory} = require('../../src/lib/git/project-history.js');
        const initialize = jest.fn();
        const vm = {};
        await startProjectHistory(vm, initialize);
        expect(initialize).toHaveBeenCalledTimes(1);
        expect(adoptImportedProjectHistory).toHaveBeenCalledWith(vm, null, project, false);
    });

    test('missing saved history cannot be replaced with a new first commit', async () => {
        const project = {id: 'lost', isOwner: true, gitHead: 'saved'};
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValue({project});
        const initialize = jest.fn();
        await expect(startProjectHistory({}, initialize)).rejects.toMatchObject({code: 'history_unavailable'});
        expect(initialize).not.toHaveBeenCalled();
    });

    test('a missing cloud project does not silently create and upload a different project', async () => {
        rememberPlatformProject({id: 'missing', isOwner: true});
        mockGetProject.mockRejectedValueOnce(Object.assign(new Error('Project unavailable'), {status: 404}));
        await expect(publishToMistWarp({vm: {}, updateOnly: true})).rejects.toMatchObject({status: 404});
        expect(mockCreateProject).not.toHaveBeenCalled();
        expect(mockUploadProject).not.toHaveBeenCalled();
    });

    test('prepares legacy history from the saved snapshot before applying any local edits', async () => {
        const project = {id: 'legacy', isOwner: true, edited: 10, saveRevision: 'old', needsHistoryBootstrap: true};
        rememberPlatformProject(project);
        mockGetProject.mockResolvedValue({project});
        const {bootstrapProjectHistory} = require('../../src/lib/community/api.js');
        bootstrapProjectHistory.mockResolvedValueOnce({
            head: 'base', workspaceUrl: '/history.mwp', saveRevision: 'prepared', branch: 'main', edited: 10
        });
        const vm = {saveProjectSb3DontZip: () => ({'project.json': '{}'})};
        await publishToMistWarp({vm, commitChanges: false});
        expect(bootstrapProjectHistory).toHaveBeenCalledWith(project.id, {expectedRevision: 'old'});
        expect(mockCreateMwp.mock.calls[0][0]).toMatchObject({remoteHead: 'base', shallow: true});
        expect(mockUploadProject.mock.calls[0][4]).toMatchObject({expectedHead: 'base', expectedRevision: 'prepared'});
    });

    test('does not upload an update when no files changed', async () => {
        const files = {'project.json': JSON.stringify({targets: []})};
        const vm = {saveProjectSb3DontZip: jest.fn(() => files)};
        rememberPlatformProject({id: 'project-1', isOwner: true, workspaceUrl: '/project.mwp', gitHead: 'abc'});
        mockGetProject.mockResolvedValue({
            project: {id: 'project-1', isOwner: true, workspaceUrl: '/project.mwp', gitHead: 'abc'}
        });
        const error = Object.assign(new Error('No files changed in this commit.'), {code: 'no_changes'});
        mockCreateMwp.mockRejectedValue(error);

        await expect(publishToMistWarp({vm, title: null, updateOnly: true})).rejects.toMatchObject({
            message: 'No files changed in this commit.',
            code: 'no_changes'
        });

        expect(mockCreateMwp).toHaveBeenCalledWith(expect.objectContaining({requireChanges: true}));
        expect(mockUploadProject).not.toHaveBeenCalled();
    });

    test('forwards save failures to reportActionableError', async () => {
        const vm = {saveProjectSb3DontZip: jest.fn(() => ({'project.json': '{}'}))};
        const failure = new TypeError('Cannot read properties of undefined (reading \'zip\')');
        mockCreateMwp.mockRejectedValueOnce(failure);

        await expect(publishToMistWarp({vm, title: 'Broken save'})).rejects.toBe(failure);
        expect(mockReportActionableError).toHaveBeenCalledWith(failure, {context: 'save'});
    });
});
