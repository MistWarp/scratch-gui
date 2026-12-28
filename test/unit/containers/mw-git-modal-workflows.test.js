import {loadClonedProject, TWGitModal} from '../../../src/containers/mw-git-modal.jsx';
import {detachWorkspace} from '../../../src/lib/workspace-state.js';
import {projectSession} from '../../../src/modules/project-session';
import RestorePointAPI from '../../../src/lib/api/restore-points.js';
import {
    checkoutBranchAndRestore,
    cloneRepo,
    getFs,
    getRepoChanges,
    mergeBranchesPreview,
    push,
    repoHasFractch
} from '../../../src/lib/git/browser-git.js';
import {inspectHistoryCommit, inspectHistoryWorktree} from '../../../src/lib/git/mwp.js';
import {buildSb3FromFractchTree} from '../../../src/lib/git/fractch-tree.js';

jest.mock('../../../src/lib/workspace-state.js', () => ({
    ...jest.requireActual('../../../src/lib/workspace-state.js'),
    detachWorkspace: jest.fn()
}));
jest.mock('../../../src/lib/git/mwp.js', () => ({
    inspectHistoryCommit: jest.fn(),
    inspectHistoryWorktree: jest.fn()
}));
jest.mock('../../../src/lib/api/restore-points.js', () => ({
    createSafetyRestorePoint: jest.fn()
}));
jest.mock('../../../src/lib/git/workspace.js', () => jest.requireMock('../../../src/lib/git/browser-git.js'));
jest.mock('../../../src/lib/git/browser-git.js', () => ({
    REPO_DIR: '/repo',
    checkoutBranchAndRestore: jest.fn(),
    cloneRepo: jest.fn(),
    createRepoBackup: jest.fn(async () => jest.fn()),
    mergeBranchesPreview: jest.fn(),
    deleteRepo: jest.fn(),
    getDefaultAuthor: jest.fn(() => ({name: 'User', email: 'user@example.com'})),
    getFs: jest.fn(),
    getRepoChanges: jest.fn(),
    push: jest.fn(),
    repoHasFractch: jest.fn()
}));
jest.mock('../../../src/lib/git/fractch-tree.js', () => ({
    buildSb3FromFractchTree: jest.fn()
}));

describe('git modal project loading', () => {
    let vm;

    beforeEach(() => {
        vm = {
            loadProject: jest.fn(() => Promise.resolve()),
            quit: jest.fn(),
            renderer: {
                draw: jest.fn()
            }
        };
        repoHasFractch.mockResolvedValue(true);
        getFs.mockReturnValue({promises: {}});
        buildSb3FromFractchTree.mockResolvedValue(new Uint8Array([1, 2, 3]));
        RestorePointAPI.createSafetyRestorePoint.mockReset();
        RestorePointAPI.createSafetyRestorePoint.mockResolvedValue();
    });

    test('restore point storage failure leaves the current code untouched', async () => {
        RestorePointAPI.createSafetyRestorePoint.mockRejectedValue(new Error('storage unavailable'));

        await expect(loadClonedProject(vm, 'Current project')).rejects.toThrow('storage unavailable');

        expect(vm.quit).not.toHaveBeenCalled();
        expect(vm.loadProject).not.toHaveBeenCalled();
    });

    test('renderer failure does not report a valid cloned project as failed', async () => {
        vm.renderer.draw.mockImplementation(() => {
            throw new Error('renderer unavailable');
        });

        projectSession(vm).openedFrom = 'project:7';
        let openedFrom;
        vm.loadProject.mockImplementation(() => {
            openedFrom = projectSession(vm).openedFrom;
            return Promise.resolve();
        });
        await expect(loadClonedProject(vm, 'Current project')).resolves.toBeUndefined();
        expect(vm.loadProject).toHaveBeenCalledTimes(1);
        expect(openedFrom).toBeNull();
    });
});

describe('git modal dismissal', () => {
    test('uses the signed-in Rotur username as the author name', () => {
        const modal = new TWGitModal({
            onClose: jest.fn(),
            roturUsername: 'Sophie',
            vm: {}
        });

        expect(modal.state.authorName).toBe('Sophie');
        expect(modal.state.authorEmail).toBe('user@example.com');
    });

    test('cannot close while an operation is running', () => {
        const onClose = jest.fn();
        const modal = new TWGitModal({
            onClose,
            vm: {}
        });

        modal.state.busy = true;
        modal.handleClose();
        expect(onClose).not.toHaveBeenCalled();

        modal.state.busy = false;
        modal.handleClose();
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});

describe('history selection and live diffs', () => {
    const makeModal = () => {
        const modal = new TWGitModal({vm: {}});
        Object.assign(modal.state, {
            initialized: true,
            currentBranch: 'main',
            graphBranchLogs: [{branch: 'main', oids: ['current']}],
            graphNodes: [{oid: 'newer-on-feature'}, {oid: 'current'}]
        });
        modal.selectHistory = jest.fn();
        modal.setStateIfMounted = data => Object.assign(modal.state, data);
        return modal;
    };

    test('the current branch tip opens first even if another branch has a newer commit', () => {
        const modal = makeModal();
        modal.ensureHistorySelection();
        expect(modal.selectHistory).toHaveBeenCalledWith(expect.objectContaining({oid: 'current'}));
        modal.state.historySelection = {kind: 'commit', oid: 'newer-on-feature'};
        modal._historyToken = {};
        modal.ensureHistorySelection();
        expect(modal.selectHistory).toHaveBeenCalledTimes(1);
    });

    test('cloning detaches the previous save destination before reading the new history', async () => {
        const modal = makeModal();
        modal._isMounted = true;
        modal.props.vm.addLoadProjectInterceptor = jest.fn(() => jest.fn());
        modal.props.openSimpleDialog = jest.fn(({onOk}) => onOk());
        modal.state.cloneUrl = 'https://example.org/toy.git';
        modal.loadProjectFromClonedRepo = jest.fn();
        modal.refresh = jest.fn();
        await expect(modal.handleClone()).resolves.toBe(true);
        expect(cloneRepo).toHaveBeenCalled();
        expect(detachWorkspace).toHaveBeenCalledWith(modal.props.vm);
        expect(modal.refresh).toHaveBeenCalledTimes(1);
        expect(detachWorkspace.mock.invocationCallOrder[0]).toBeLessThan(modal.refresh.mock.invocationCallOrder[0]);
    });

    test('a clean switch verifies the worktree and keeps one backup without a dialog', async () => {
        const modal = makeModal();
        modal._isMounted = true;
        modal.props.vm.addLoadProjectInterceptor = jest.fn(() => jest.fn());
        modal.props.openSimpleDialog = jest.fn();
        modal.state.changes = [];
        modal.refresh = jest.fn();
        RestorePointAPI.createSafetyRestorePoint.mockClear();
        getRepoChanges.mockResolvedValueOnce([]);
        await expect(modal.handleCheckoutBranch({currentTarget: {value: 'dusk'}})).resolves.toBe(true);
        expect(modal.props.openSimpleDialog).not.toHaveBeenCalled();
        expect(RestorePointAPI.createSafetyRestorePoint).toHaveBeenCalledTimes(1);
        expect(checkoutBranchAndRestore).toHaveBeenCalledWith({vm: modal.props.vm, ref: 'dusk'});
    });

    test('edits since the last poll require confirmation before switching branches', async () => {
        const modal = makeModal();
        modal._isMounted = true;
        modal.state.changes = [];
        modal.props.openSimpleDialog = jest.fn(({onCancel}) => onCancel());
        getRepoChanges.mockResolvedValueOnce([{filepath: 'cat.fractch'}]);
        checkoutBranchAndRestore.mockClear();
        await expect(modal.handleCheckoutBranch({currentTarget: {value: 'dusk'}})).resolves.toBe(false);
        expect(modal.props.openSimpleDialog).toHaveBeenCalledTimes(1);
        expect(checkoutBranchAndRestore).not.toHaveBeenCalled();
    });

    test('the merge preview compares incoming changes against the common branch point', async () => {
        const modal = makeModal();
        modal.state.mergeSourceBranch = 'dusk';
        const changes = {diff: 'Changed blocks'};
        mergeBranchesPreview.mockResolvedValueOnce({baseOid: 'base', theirsOid: 'tip', conflicts: []});
        inspectHistoryCommit.mockResolvedValueOnce(changes);
        await modal.handlePreviewMerge();
        expect(inspectHistoryCommit).toHaveBeenCalledWith({oid: 'tip', baseOid: 'base'});
        expect(modal.state.mergePreview.changes).toBe(changes);
    });

    test('push sends only the active branch to the selected connection', async () => {
        const modal = makeModal();
        modal.state.remotes = [
            {name: 'origin', url: 'https://git.rotur.dev/sam/firefly.git'},
            {name: 'second', url: 'https://github.com/sam/firefly.git'}
        ];
        await modal.handlePush({currentTarget: {dataset: {name: 'missing'}}});
        expect(push).not.toHaveBeenCalled();
        await modal.handlePush({currentTarget: {dataset: {name: 'second'}}});
        expect(push).toHaveBeenCalledTimes(1);
        expect(push).toHaveBeenCalledWith(expect.objectContaining({remote: 'second', ref: 'main'}));
        expect(modal.state.pushed).toBe('second');
        expect(modal.state.busy).toBe(false);
    });

    test('a second edit to the same file refreshes the selected diff', async () => {
        const modal = makeModal();
        modal.state.historySelection = {kind: 'worktree'};
        modal.state.historyDetail = {status: 'ready', data: {diff: 'first'}};
        modal.state.changes = [{filepath: 'stage.fractch', description: 'modified'}];
        getRepoChanges.mockResolvedValue(modal.state.changes);
        inspectHistoryWorktree.mockResolvedValue({diff: 'second'});
        await modal.runPoll();
        expect(modal.state.historyDetail.data.diff).toBe('second');
    });
});
