const mockGetRepoStatus = jest.fn();
const mockComputeCommitGraph = jest.fn();
const mockGetRemotes = jest.fn();
const mockReadReadme = jest.fn();
const mockDeleteRepo = jest.fn();
const mockFetchWorkspace = jest.fn();
const mockGetProjectCommits = jest.fn();
const mockImportMwp = jest.fn();
const mockCheckoutMwpBranch = jest.fn();

jest.mock('../../src/lib/git/workspace.js', () => jest.requireMock('../../src/lib/git/browser-git.js'));
jest.mock('../../src/lib/git/browser-git.js', () => ({
    getRepoStatus: (...args) => mockGetRepoStatus(...args),
    computeCommitGraph: (...args) => mockComputeCommitGraph(...args),
    getRemotes: (...args) => mockGetRemotes(...args),
    readReadme: (...args) => mockReadReadme(...args),
    createRepoBackup: jest.fn(async () => mockDeleteRepo),
    deleteRepo: (...args) => mockDeleteRepo(...args)
}));
jest.mock('../../src/lib/community/api.js', () => ({
    fetchWorkspace: (...args) => mockFetchWorkspace(...args),
    getProjectCommits: (...args) => mockGetProjectCommits(...args)
}));
jest.mock('../../src/lib/git/mwp.js', () => ({
    importMwp: (...args) => mockImportMwp(...args),
    checkoutMwpBranch: (...args) => mockCheckoutMwpBranch(...args)
}));

const {
    adoptImportedProjectHistory,
    ensureProjectHistoryHydrated,
    getProjectHistoryState,
    isProjectHistoryHydrated,
    markProjectHistoryLoading,
    preloadProjectHistory,
    setRemoteProjectHistory,
    subscribeProjectHistory
} = require('../../src/lib/git/project-history.js');
const {projectSession} = require('../../src/modules/project-session');

describe('project history preload', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        setRemoteProjectHistory(null);
        markProjectHistoryLoading();
    });

    test('uses imported history instead of fetching the old saved workspace', async () => {
        const vm = {};
        const manifest = {head: 'imported', branch: 'custom'};
        const project = {id: 'saved', gitHead: 'old', workspaceUrl: '/old.mwp'};
        adoptImportedProjectHistory(vm, manifest, project);
        await expect(ensureProjectHistoryHydrated(vm)).resolves.toBe(manifest);
        expect(mockFetchWorkspace).not.toHaveBeenCalled();
        expect(projectSession(vm).historyHydration.replaceHistory).toBe(true);
    });

    test('detaches remote history for a new workspace', async () => {
        const vm = {};
        const project = {id: 'saved', gitHead: 'old', workspaceUrl: '/old.mwp'};
        adoptImportedProjectHistory(vm, {head: 'imported'}, project);
        adoptImportedProjectHistory(vm, null, null);
        await expect(ensureProjectHistoryHydrated(vm)).resolves.toBeNull();
        expect(mockFetchWorkspace).not.toHaveBeenCalled();
        expect(projectSession(vm).historyHydration).toBeNull();
    });

    test('loads the graph and connections before a history surface opens', async () => {
        const status = {
            initialized: true,
            currentBranch: 'main',
            branches: ['main'],
            commits: [{oid: 'abc'}],
            changes: []
        };
        const graph = {branches: ['main'], nodes: [{oid: 'abc'}], branchLogs: []};
        mockGetRepoStatus.mockResolvedValue(status);
        mockComputeCommitGraph.mockResolvedValue(graph);
        mockGetRemotes.mockResolvedValue([{name: 'origin', url: 'https://example.com/repo.git'}]);
        mockReadReadme.mockResolvedValue('# Project');

        const data = await preloadProjectHistory({}, {force: true});

        expect(data).toEqual({
            status,
            graph,
            remotes: [{name: 'origin', url: 'https://example.com/repo.git'}],
            readme: '# Project'
        });
        expect(getProjectHistoryState()).toEqual({phase: 'ready', data, error: null});
    });

    test('does not create history while preloading an ordinary project', async () => {
        const uninitialized = {
            initialized: false,
            currentBranch: null,
            branches: [],
            commits: [],
            changes: []
        };
        mockGetRepoStatus.mockResolvedValue(uninitialized);

        const data = await preloadProjectHistory({}, {force: true});

        expect(data).toEqual({
            status: uninitialized,
            graph: {branches: [], nodes: [], branchLogs: []},
            remotes: [],
            readme: ''
        });
        expect(mockGetRepoStatus).toHaveBeenCalledTimes(1);
        expect(mockComputeCommitGraph).not.toHaveBeenCalled();
        expect(mockGetRemotes).not.toHaveBeenCalled();
        expect(mockReadReadme).not.toHaveBeenCalled();
    });

    test('notifies consumers as loading becomes ready', async () => {
        mockGetRepoStatus.mockResolvedValue({initialized: true, commits: [{oid: 'initial'}]});
        mockComputeCommitGraph.mockResolvedValue({branches: ['main'], nodes: [], branchLogs: []});
        mockGetRemotes.mockResolvedValue([]);
        mockReadReadme.mockResolvedValue('');
        const phases = [];
        const unsubscribe = subscribeProjectHistory(next => phases.push(next.phase));

        await preloadProjectHistory({}, {force: true});
        unsubscribe();

        expect(phases).toEqual(['loading', 'ready']);
    });

    test('loads remote commit metadata without hydrating the workspace', async () => {
        const project = {
            id: 'project-1',
            gitHead: 'a'.repeat(40),
            gitBranch: 'main',
            workspaceUrl: 'https://example.com/workspace.mwp',
            projectJsonUrl: 'https://example.com/project.json?k=view-key'
        };
        mockGetProjectCommits.mockResolvedValue({
            head: project.gitHead,
            branch: 'main',
            commits: [{sha: project.gitHead, message: 'Latest', author: 'Mist', date: 1000}],
            graph: {
                branches: ['main'],
                branchLogs: [{branch: 'main', oids: [project.gitHead]}],
                nodes: [{sha: project.gitHead, message: 'Latest', author: 'Mist', date: 1000, parents: []}]
            }
        });
        setRemoteProjectHistory(project);

        const data = await preloadProjectHistory({}, {force: true});

        expect(data.remote).toBe(true);
        expect(data.status.commits[0].oid).toBe(project.gitHead);
        expect(data.graph.nodes[0].oid).toBe(project.gitHead);
        expect(mockGetProjectCommits).toHaveBeenCalledWith(project.id, project.projectJsonUrl);
        expect(mockFetchWorkspace).not.toHaveBeenCalled();
        expect(mockImportMwp).not.toHaveBeenCalled();
    });

    test('deduplicates workspace hydration and preserves the advertised remote head', async () => {
        const head = 'b'.repeat(40);
        const project = {
            id: 'project-2',
            gitHead: head,
            gitBranch: 'main',
            workspaceUrl: 'https://example.com/workspace.mwp'
        };
        const vm = {};
        let finishImport;
        mockFetchWorkspace.mockResolvedValue('workspace');
        mockImportMwp.mockReturnValue(new Promise(resolve => {
            finishImport = resolve;
        }));
        mockCheckoutMwpBranch.mockResolvedValue();
        setRemoteProjectHistory(project);

        const first = ensureProjectHistoryHydrated(vm);
        const second = ensureProjectHistoryHydrated(vm);
        expect(first).toBe(second);
        expect(mockFetchWorkspace).toHaveBeenCalledTimes(1);
        finishImport({head, branch: 'main'});

        await expect(first).resolves.toEqual({head, branch: 'main'});
        await expect(ensureProjectHistoryHydrated(vm)).resolves.toEqual({head, branch: 'main'});
        expect(mockImportMwp).toHaveBeenCalledTimes(1);
        expect(mockCheckoutMwpBranch).toHaveBeenCalledWith('main');
        expect(projectSession(vm).historyHydration).toMatchObject({ready: true, manifest: {head, branch: 'main'}});
    });

    test('a saved new project stays hydrated once the server reports its workspace', () => {
        const vm = {};
        adoptImportedProjectHistory(vm, {head: 'e'.repeat(40)}, {id: 'project-4', gitHead: 'e'.repeat(40)});
        setRemoteProjectHistory({
            id: 'project-4',
            gitHead: 'e'.repeat(40),
            workspaceUrl: 'https://example.com/v1/projects/project-4/workspace.mwp'
        });
        expect(isProjectHistoryHydrated(vm)).toBe(true);
        setRemoteProjectHistory({id: 'project-4', gitHead: 'f'.repeat(40)});
        expect(isProjectHistoryHydrated(vm)).toBe(false);
    });

    test('never imports a slow workspace over a more recent project or save', async () => {
        const vm = {};
        const project = {id: 'project-1', gitHead: 'a', saveRevision: '1', workspaceUrl: '/a.mwp'};
        let finish;
        mockFetchWorkspace.mockReturnValueOnce(new Promise(resolve => {
            finish = resolve;
        }));
        setRemoteProjectHistory(project);
        const loading = ensureProjectHistoryHydrated(vm);
        const active = {head: 'a', branch: 'main'};
        adoptImportedProjectHistory(vm, active, {...project, saveRevision: '2'}, false);
        finish('stale');
        await expect(loading).rejects.toMatchObject({code: 'history_changed'});
        expect(mockImportMwp).not.toHaveBeenCalled();
        expect(mockDeleteRepo).not.toHaveBeenCalled();
        expect(await ensureProjectHistoryHydrated(vm)).toBe(active);
    });

    test('asks for a reload when the saved workspace moved past the open project', async () => {
        const project = {
            id: 'project-3',
            gitHead: 'c'.repeat(40),
            gitBranch: 'main',
            workspaceUrl: 'https://example.com/workspace.mwp'
        };
        const vm = {};
        mockFetchWorkspace.mockResolvedValue('workspace');
        mockImportMwp.mockResolvedValue({head: 'd'.repeat(40), branch: 'main'});
        setRemoteProjectHistory(project);

        await expect(ensureProjectHistoryHydrated(vm)).rejects.toMatchObject({
            code: 'head_changed',
            message: expect.stringContaining('Reload the project')
        });
        expect(mockDeleteRepo).toHaveBeenCalled();
        expect(projectSession(vm).historyHydration).toBeNull();
    });
});
