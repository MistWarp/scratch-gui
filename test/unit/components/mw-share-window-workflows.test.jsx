import React from 'react';
import {shallow} from 'enzyme';

import {
    ShareWindow,
    ShareWindowSignIn,
    remixTitle
} from '../../../src/components/mw-share-modal/share-window.jsx';
import {
    getRememberedPlatformProjectState,
    getScratchOrigin,
    publishToMistWarp,
    rememberPlatformProject,
    shareSavedProject
} from '../../../src/lib/community/publish.js';
import {getProject, request} from '../../../src/lib/community/api.js';
import {getState as getIdentityState, login, shareProject, subscribe} from '../../../src/lib/rotur/identity.js';
import {embedRepoIntoSb3Blob, getRepoChanges} from '../../../src/lib/git/browser-git.js';
import {projectSession} from '../../../src/modules/project-session';
import downloadBlob from '../../../src/lib/utils/download-blob.js';

jest.mock('../../../src/lib/utils/download-blob.js', () => jest.fn());

jest.mock('../../../src/lib/community/publish.js', () => ({
    getRememberedPlatformProjectState: jest.fn(() => null),
    getScratchOrigin: jest.fn(() => null),
    rememberPlatformProject: jest.fn(),
    captureThumbnailDataUri: jest.fn(() => Promise.resolve(null)),
    prepareThumbnailBlob: jest.fn(() => Promise.resolve(null)),
    publishToMistWarp: jest.fn(),
    shareSavedProject: jest.fn()
}));
jest.mock('../../../src/lib/community/api.js', () => ({
    getProject: jest.fn(),
    request: jest.fn()
}));
jest.mock('../../../src/lib/rotur/identity.js', () => ({
    getState: jest.fn(() => ({status: 'ready', user: {username: 'me'}})),
    login: jest.fn(),
    shareProject: jest.fn(),
    subscribe: jest.fn(() => () => {})
}));
jest.mock('../../../src/community/analytics.js', () => ({track: jest.fn()}));
jest.mock('../../../src/lib/git/browser-git.js', () => ({
    embedRepoIntoSb3Blob: jest.fn(),
    getRepoChanges: jest.fn()
}));
jest.mock('../../../src/lib/git/project-history.js', () => ({
    getProjectHistoryState: jest.fn(() => ({data: null})),
    ensureProjectHistoryHydrated: jest.fn(() => Promise.resolve())
}));

const makeWindow = (action = 'update', props = {}) => shallow(
    <ShareWindow
        {...props}
        action={action}
        initialTitle="Project"
        intl={{formatMessage: message => message.defaultMessage}}
        vm={{}}
        onClose={jest.fn()}
        onPublished={jest.fn()}
        onReviewStorage={jest.fn()}
    />
);

describe('MistWarp share window workflows', () => {
    beforeEach(() => {
        request.mockReset();
        embedRepoIntoSb3Blob.mockReset();
        downloadBlob.mockClear();
        publishToMistWarp.mockReset();
        shareSavedProject.mockReset();
        request.mockResolvedValue({agreement: {accepted: true, version: 1}});
        getRememberedPlatformProjectState.mockReturnValue(null);
        getScratchOrigin.mockReturnValue(null);
        getIdentityState.mockReturnValue({status: 'ready', user: {username: 'me'}});
        getRepoChanges.mockResolvedValue([{filepath: 'Stage.fractch', description: 'modified'}]);
    });

    test('an immediate second publish click cannot start another upload', async () => {
        let finishPublish;
        publishToMistWarp.mockReturnValue(new Promise(resolve => {
            finishPublish = resolve;
        }));
        const wrapper = makeWindow();
        wrapper.setState({changeMessage: 'Fixed controls'});

        const first = wrapper.instance().handlePublish();
        const second = wrapper.instance().handlePublish();
        await Promise.resolve();
        await Promise.resolve();

        expect(publishToMistWarp).toHaveBeenCalledTimes(1);
        finishPublish({remoteWarnings: [], shared: true, url: '/project/1'});
        await first;
        await second;
        wrapper.unmount();
    });

    test('a full Rotur storage says where to get more', () => {
        const wrapper = makeWindow('save');
        wrapper.setState({
            error: 'Your Rotur storage is full. Delete projects or backpack items you no longer need and empty the trash, or get more storage with a Rotur membership at rotur.dev/membership.',
            errorCode: 'storage_full'
        });

        const link = wrapper.find('a[href="https://rotur.dev/membership"]');
        expect(link).toHaveLength(1);
        expect(link.text()).toBe('Get more storage with a Rotur membership');
        expect(wrapper.text()).toContain('Your Rotur storage is full.');
        wrapper.setState({errorCode: 'save_failed'});
        expect(wrapper.find('a[href="https://rotur.dev/membership"]')).toHaveLength(0);
        wrapper.unmount();
    });

    test('payload fields lock while a publish is running', () => {
        const wrapper = makeWindow('save');
        wrapper.setState({status: 'Preparing your project'});

        expect(wrapper.find('#mw-share-title').prop('disabled')).toBe(true);
        expect(wrapper.find('input[type="file"]').prop('disabled')).toBe(true);
        wrapper.unmount();
    });

    test('agreement acceptance has an immediate duplicate-action lock', async () => {
        let finishAgreement;
        const wrapper = makeWindow();
        request.mockClear();
        request.mockReturnValue(new Promise(resolve => {
            finishAgreement = resolve;
        }));
        publishToMistWarp.mockResolvedValue({remoteWarnings: [], shared: true, url: '/project/1'});

        const first = wrapper.instance().handleAcceptAgreement();
        const second = wrapper.instance().handleAcceptAgreement();
        expect(request).toHaveBeenCalledTimes(1);

        finishAgreement({});
        await first;
        await second;
        wrapper.unmount();
    });

    test('does not publish when the guidelines cannot be loaded', async () => {
        request.mockRejectedValueOnce(new Error('offline'));
        const wrapper = makeWindow();
        wrapper.setState({changeMessage: 'Fixed controls'});

        await wrapper.instance().handlePublish();

        expect(publishToMistWarp).not.toHaveBeenCalled();
        expect(wrapper.state('error')).toMatch(/Could not load the community guidelines/);
        wrapper.unmount();
    });

    test('only creates a commit when the user has written a message', () => {
        const wrapper = makeWindow();

        expect(wrapper.text()).toContain('Commit message (optional)');
        expect(wrapper.findWhere(node => node.prop('onClick') === wrapper.instance().handleSkipSave)).toHaveLength(1);
        wrapper.find('#mw-share-change').simulate('change', {target: {value: 'New map'}});
        expect(wrapper.findWhere(node => node.prop('onClick') === wrapper.instance().handlePublish)).toHaveLength(1);
        wrapper.find('#mw-share-change').simulate('change', {target: {value: '   '}});
        expect(wrapper.findWhere(node => node.prop('onClick') === wrapper.instance().handleSkipSave)).toHaveLength(1);
        expect(wrapper.find('button').filterWhere(button => button.text() === 'Generate name')).toHaveLength(0);
        wrapper.unmount();
    });

    test('reconnects after the old ancestry error without retrying a failed commit', async () => {
        getRememberedPlatformProjectState.mockReturnValue({
            id: 'p9', gitBranch: 'art', gitHead: 'head', saveBase: {head: 'head'}, isOwner: true
        });
        publishToMistWarp.mockResolvedValue({remoteWarnings: [], shared: true, url: '/project/p9'});
        const wrapper = makeWindow('update', {
            initialError: {serverMessage: 'save does not descend from stored HEAD'},
            initialMessage: 'Background'
        });
        expect(wrapper.text()).toContain('Your history and the saved branch differ');
        expect(wrapper.text()).toContain('versions only on this device');
        expect(wrapper.text()).not.toContain('stored HEAD');
        expect(wrapper.state('changeMessage')).toBe('Background');
        const reconnect = wrapper.findWhere(node => node.prop('onClick') === wrapper.instance().handleReconnect);
        expect(reconnect).toHaveLength(1);
        await reconnect.prop('onClick')();
        expect(publishToMistWarp).toHaveBeenCalledWith(expect.objectContaining({
            commitChanges: false, useSavedHistory: true, onHistoryBackup: expect.any(Function)
        }));
        wrapper.unmount();
    });

    test('recovery offers a local download separately from saving online', () => {
        getRememberedPlatformProjectState.mockReturnValue({
            id: 'p9', gitBranch: 'main', gitHead: 'head', saveBase: {head: 'head'}, isOwner: true
        });
        const wrapper = makeWindow('update', {initialError: {code: 'history_unavailable'}});
        expect(wrapper.text()).toContain('Couldn’t load version history');
        expect(wrapper.text()).toContain('without creating a new version');
        expect(wrapper.findWhere(node => node.prop('href')?.endsWith('#mw-p9'))).toHaveLength(0);
        const actions = wrapper.findWhere(node => typeof node.prop('onClick') === 'function');
        expect(actions.map(node => node.prop('children'))).toEqual(['Cancel', 'Download only', 'Back up and save']);
        expect(publishToMistWarp).not.toHaveBeenCalled();
        wrapper.unmount();
    });

    test('a missing server archive offers a download without retrying the same failed save', () => {
        getRememberedPlatformProjectState.mockReturnValue({
            id: 'p9', gitHead: 'head', saveBase: {head: 'head'}, isOwner: true
        });
        const wrapper = makeWindow('update', {
            initialError: {code: 'invalid_workspace', serverMessage: 'stored history unavailable; retry later'}
        });
        expect(wrapper.text()).toContain('Your edits haven’t been saved online');
        const actions = wrapper.findWhere(node => typeof node.prop('onClick') === 'function');
        expect(actions.map(node => node.prop('children'))).toEqual(['Cancel', 'Download my edits']);
        wrapper.unmount();
    });

    test('newer cloud edits cannot be overwritten from recovery', async () => {
        getRememberedPlatformProjectState.mockReturnValue({
            id: 'p9', gitBranch: 'art', gitHead: 'head', saveBase: {head: 'head'}, isOwner: true
        });
        publishToMistWarp.mockRejectedValue({code: 'workspace_base_changed'});
        const wrapper = makeWindow('update', {initialMessage: 'Background'});
        await wrapper.instance().handlePublish();
        expect(wrapper.text()).toContain('A newer copy was saved');
        expect(wrapper.findWhere(node => node.prop('onClick') === wrapper.instance().handleReconnect)).toHaveLength(0);
        expect(wrapper.findWhere(node => node.prop('onClick') === wrapper.instance().handleDownloadEdits)).toHaveLength(1);
        expect(wrapper.findWhere(node => node.prop('href')?.endsWith('#mw-p9')).prop('target')).toBe('_blank');
        expect(wrapper.find('#mw-share-change')).toHaveLength(0);
        wrapper.unmount();
    });

    test('a project switch during the agreement check also blocks retries and downloads', async () => {
        let resolve;
        request.mockReturnValueOnce(new Promise(done => {
            resolve = done;
        }));
        getRememberedPlatformProjectState.mockReturnValue({id: 'first'});
        const wrapper = makeWindow('update', {initialMessage: 'Only for the first project'});
        const save = wrapper.instance().handlePublish();
        getRememberedPlatformProjectState.mockReturnValue({id: 'second'});
        resolve({agreement: {accepted: true, version: 1}});
        await save;
        await wrapper.instance().handlePublish();
        expect(wrapper.state('error')).toMatch(/workspace changed/i);
        expect(publishToMistWarp).not.toHaveBeenCalled();
        wrapper.instance().props.vm.saveProjectSb3 = jest.fn().mockResolvedValue(new Blob());
        await wrapper.instance().handleDownloadEdits();
        expect(downloadBlob).not.toHaveBeenCalled();
        wrapper.unmount();
    });

    test('the stale-save download includes the current local branches and uncommitted code', async () => {
        getRememberedPlatformProjectState.mockReturnValue({id: 'first'});
        const wrapper = makeWindow('update', {initialError: {code: 'head_changed'}});
        const vm = wrapper.instance().props.vm;
        const code = new Blob(['edits']);
        const backup = new Blob(['edits and local merge']);
        vm.saveProjectSb3 = jest.fn().mockResolvedValue(code);
        projectSession(vm).historyHydration = {projectId: 'first', ready: true};
        embedRepoIntoSb3Blob.mockResolvedValue(backup);
        await wrapper.instance().handleDownloadEdits();
        expect(embedRepoIntoSb3Blob).toHaveBeenCalledWith(code, {strict: true});
        expect(downloadBlob).toHaveBeenCalledWith('Project.sb3', backup);
        wrapper.unmount();
    });

    test('an unreadable history never prevents downloading the code', async () => {
        getRememberedPlatformProjectState.mockReturnValue({id: 'first'});
        const wrapper = makeWindow('update', {initialError: {code: 'history_unavailable'}});
        const vm = wrapper.instance().props.vm;
        const code = new Blob(['edits']);
        vm.saveProjectSb3 = jest.fn().mockResolvedValue(code);
        projectSession(vm).historyHydration = {projectId: 'first', ready: true};
        embedRepoIntoSb3Blob.mockRejectedValue(new Error('storage unavailable'));
        await wrapper.instance().handleDownloadEdits();
        expect(downloadBlob).toHaveBeenCalledWith('Project.sb3', code);
        expect(wrapper.state('notice')).toMatch(/history/i);
        wrapper.unmount();
    });

    test('Ctrl+Enter saves the retained commit draft', async () => {
        publishToMistWarp.mockResolvedValue({remoteWarnings: [], shared: true, url: '/project/p9'});
        const wrapper = makeWindow('update', {initialMessage: 'Background'});
        await wrapper.find('#mw-share-change').prop('onKeyDown')({
            key: 'Enter', ctrlKey: true, preventDefault: jest.fn()
        });
        expect(publishToMistWarp).toHaveBeenCalledWith(expect.objectContaining({
            commitChanges: true, changeMessage: 'Background'
        }));
        wrapper.unmount();
    });

    test('shows new guidelines when the server rejects an upload', async () => {
        const agreement = {version: 2, accepted: false, text: '# Updated rules'};
        const error = Object.assign(new Error('Accept the guidelines'), {
            code: 'agreement_required',
            data: {agreement}
        });
        publishToMistWarp.mockRejectedValue(error);
        const wrapper = makeWindow();
        wrapper.setState({changeMessage: 'Fixed controls'});

        await wrapper.instance().handlePublish();

        expect(wrapper.state('agreement')).toEqual(agreement);
        expect(wrapper.state('error')).toBeNull();
        wrapper.unmount();
    });

    test('offers to post a shared project to claw', () => {
        const postButton = wrapper => wrapper.findWhere(node => (
            node.prop('onClick') === wrapper.instance().handlePostToClaw
        ));
        const wrapper = makeWindow('save');
        wrapper.setState({done: {id: 'p1', url: '/project/p1', shared: true}});
        expect(postButton(wrapper)).toHaveLength(1);

        wrapper.setState({done: {id: 'p1', url: '/project/p1', shared: false}});
        expect(postButton(wrapper)).toHaveLength(0);
        wrapper.unmount();
    });

    test('a remix is named after the original and shared by default with credit', async () => {
        getRememberedPlatformProjectState.mockReturnValue({id: 'p9', title: 'Racer', owner: 'ana', isOwner: false});
        publishToMistWarp.mockResolvedValue({id: 'p10', remoteWarnings: [], shared: true, url: '/project/p10'});
        const wrapper = makeWindow('remix');

        expect(wrapper.state('title')).toBe('Project remix');
        expect(wrapper.state('share')).toBe(true);
        expect(wrapper.text()).toContain('Remix of {title} by {owner}.');
        wrapper.setState({aiLevel: ''});

        await wrapper.instance().handlePublish();

        expect(publishToMistWarp).toHaveBeenCalledWith(expect.objectContaining({
            title: 'Project remix',
            share: true,
            titleForNewOnly: true
        }));
        expect(wrapper.instance().doneMessage()).toBe('Your remix is shared. {owner} gets credit as the original creator.');
        wrapper.unmount();
    });

    test('a new project stays private unless the share box is ticked', async () => {
        publishToMistWarp.mockResolvedValue({id: 'p1', remoteWarnings: [], shared: false, url: '/project/p1'});
        const wrapper = makeWindow('save');
        expect(wrapper.state('share')).toBe(false);

        await wrapper.instance().handlePublish();
        expect(publishToMistWarp).toHaveBeenLastCalledWith(expect.objectContaining({share: false}));

        wrapper.setState({done: null});
        wrapper.instance().handleShareChange({target: {checked: true}});
        wrapper.setState({aiLevel: 'none'});
        await wrapper.instance().handlePublish();
        expect(publishToMistWarp).toHaveBeenLastCalledWith(expect.objectContaining({share: true}));
        wrapper.unmount();
    });

    test('sharing waits for an answer about AI and saves it with the project', async () => {
        publishToMistWarp.mockResolvedValue({id: 'p1', remoteWarnings: [], shared: true, url: '/project/p1'});
        const wrapper = makeWindow('save');
        wrapper.setState({share: true});

        await wrapper.instance().handlePublish();
        expect(publishToMistWarp).not.toHaveBeenCalled();
        expect(wrapper.state('error')).toContain('Say whether you used AI');

        wrapper.setState({aiLevel: 'assisted'});
        wrapper.instance().handleToggleAiUse('art');
        await wrapper.instance().handlePublish();
        expect(publishToMistWarp).toHaveBeenCalledWith(expect.objectContaining({
            aiDisclosure: {level: 'assisted', uses: ['art']}
        }));
        wrapper.unmount();
    });

    test('sharing uses the full account session', async () => {
        publishToMistWarp.mockResolvedValue({id: 'p1', remoteWarnings: [], shared: true, url: '/project/p1'});
        const wrapper = makeWindow('save');
        wrapper.setState({share: true, aiLevel: ''});

        await wrapper.instance().handlePublish();

        expect(publishToMistWarp).toHaveBeenCalledWith(expect.objectContaining({share: true, shareProject}));
        wrapper.unmount();
    });

    test('a sharing retry only shares the project saved on the first attempt', async () => {
        const saved = {id: 'p1', remoteWarnings: [], shared: false, url: '/project/p1', shareRetry: {head: 'first'}};
        publishToMistWarp.mockImplementationOnce(async () => {
            getRememberedPlatformProjectState.mockReturnValue({id: 'p1'});
            return saved;
        });
        shareSavedProject.mockResolvedValue({...saved, shared: true, shareRetry: null});
        const onResult = jest.fn();
        const wrapper = makeWindow('save', {onResult});
        wrapper.setState({share: true, aiLevel: ''});
        await wrapper.instance().handlePublish();
        expect(onResult).toHaveBeenCalledTimes(1);
        expect(wrapper.text()).toContain('Your project is saved.');
        expect(wrapper.state('error')).toBeNull();
        const retry = wrapper.findWhere(node => node.prop('onClick') === wrapper.instance().handleShareSaved);
        expect(retry).toHaveLength(1);
        await retry.prop('onClick')();
        expect(onResult).toHaveBeenCalledTimes(2);
        expect(shareSavedProject).toHaveBeenCalledWith(expect.objectContaining({saved, shareProject}));
        expect(publishToMistWarp).toHaveBeenCalledTimes(1);
        expect(wrapper.state('done')).toEqual(expect.objectContaining({id: 'p1', shared: true}));
        expect(wrapper.instance().props.onPublished).toHaveBeenCalledTimes(1);
        wrapper.unmount();
    });

    test('a private save can be shared from the saved screen after the AI question', async () => {
        const saved = {id: 'p1', remoteWarnings: [], shared: false, url: '/project/p1'};
        publishToMistWarp.mockResolvedValue(saved);
        shareSavedProject.mockResolvedValue({...saved, shared: true, shareRetry: null});
        const onResult = jest.fn();
        const wrapper = makeWindow('save', {onResult});
        await wrapper.instance().handlePublish();
        const share = () => wrapper.findWhere(node => node.prop('onClick') === wrapper.instance().handleShareSaved);
        expect(wrapper.text()).toContain('Only you can see it until you share it.');
        const label = share().childAt(0);
        expect(label.text()).toBe('Share it');
        expect(wrapper.find('[aria-labelledby="mw-share-ai"]')).toHaveLength(0);

        await share().prop('onClick')();
        expect(wrapper.find('[aria-labelledby="mw-share-ai"]')).toHaveLength(1);
        expect(wrapper.state('error')).toBeNull();
        expect(onResult).toHaveBeenCalledTimes(2);

        await share().prop('onClick')();
        expect(wrapper.text()).toContain('Say whether you used AI');
        expect(shareSavedProject).not.toHaveBeenCalled();

        wrapper.setState({aiLevel: 'assisted', aiUses: ['art'], error: null});
        await share().prop('onClick')();
        expect(shareSavedProject).toHaveBeenCalledTimes(1);
        expect(shareSavedProject).toHaveBeenCalledWith(expect.objectContaining({
            saved, shareProject, aiDisclosure: {level: 'assisted', uses: ['art']}
        }));
        expect(wrapper.text()).toContain('Your project is saved and shared.');
        expect(share()).toHaveLength(0);
        expect(publishToMistWarp).toHaveBeenCalledTimes(1);
        wrapper.unmount();
    });

    test('a failed share keeps the saved project private and can be tried again', async () => {
        const saved = {id: 'p1', remoteWarnings: [], shared: false, url: '/project/p1'};
        shareSavedProject.mockRejectedValueOnce(new Error('offline'));
        shareSavedProject.mockResolvedValueOnce({...saved, shared: true, shareRetry: null});
        const wrapper = makeWindow('save');
        wrapper.setState({done: saved, aiLevel: ''});
        await wrapper.instance().handleShareSaved();
        expect(wrapper.text()).toContain('Could not share this copy.');
        expect(wrapper.state('done')).toBe(saved);
        await wrapper.instance().handleShareSaved();
        expect(wrapper.text()).not.toContain('Could not share this copy.');
        expect(wrapper.state('done').shared).toBe(true);
        wrapper.unmount();
    });

    test('class accounts and later saves are not offered the share button', () => {
        for (const wrapper of [makeWindow('save', {student: true}), makeWindow('update')]) {
            wrapper.setState({done: {id: 'p1', url: '/project/p1', shared: false}});
            expect(wrapper.findWhere(node => (
                node.prop('onClick') === wrapper.instance().handleShareSaved
            ))).toHaveLength(0);
            wrapper.unmount();
        }
    });

    test('an interrupted first upload can retry the project it created', async () => {
        publishToMistWarp.mockImplementationOnce(async () => {
            getRememberedPlatformProjectState.mockReturnValue({id: 'p1'});
            throw Object.assign(new Error('Upload timed out'), {
                code: 'upload_processing_timeout', createdProjectId: 'p1'
            });
        });
        publishToMistWarp.mockResolvedValueOnce({id: 'p1', remoteWarnings: [], shared: false, url: '/project/p1'});
        const wrapper = makeWindow('save');
        await wrapper.instance().handlePublish();
        await wrapper.instance().handlePublish();
        expect(publishToMistWarp).toHaveBeenCalledTimes(2);
        expect(wrapper.state('done')).toMatchObject({id: 'p1'});
        wrapper.unmount();
    });

    test('a project opened from Scratch is shared by default and names its source', () => {
        getScratchOrigin.mockReturnValue('123456');
        const wrapper = makeWindow('save');

        expect(wrapper.state('share')).toBe(true);
        expect(wrapper.text()).toContain('Imported from Scratch project {id}.');
        wrapper.unmount();
    });

    test('class accounts never get the share box', () => {
        const wrapper = makeWindow('remix', {student: true});

        expect(wrapper.state('share')).toBe(false);
        expect(wrapper.find('input[type="checkbox"]')).toHaveLength(0);
        wrapper.unmount();
    });

    test('remix titles keep within the title limit and are not doubled', () => {
        expect(remixTitle('Racer remix')).toBe('Racer remix');
        expect(remixTitle('')).toBe('Untitled remix');
        expect(remixTitle('x'.repeat(100))).toHaveLength(100);
    });

    test('turns raw fetch and runtime save errors into clear messages while keeping extension guidance', async () => {
        publishToMistWarp.mockRejectedValueOnce(new TypeError('Failed to fetch'));
        const wrapper = makeWindow('save');
        await wrapper.instance().handlePublish();
        expect(wrapper.state('error')).toBe('Can\'t reach MistWarp. Check your connection.');

        publishToMistWarp.mockRejectedValueOnce(new TypeError('Cannot read properties of undefined (reading \'zip\')'));
        await wrapper.instance().handlePublish();
        expect(wrapper.state('error')).toBe(
            'Could not save your project. Try again, or use File > Save to your computer to keep a copy.'
        );

        const extError = Object.assign(
            new Error('Could not load the custom extension at https://example.com/ext.js before saving.'),
            {code: 'extension_source_unavailable', friendly: true}
        );
        publishToMistWarp.mockRejectedValueOnce(extError);
        await wrapper.instance().handlePublish();
        expect(wrapper.state('error')).toBe(extError.message);
        wrapper.unmount();

        const fromSmartSave = makeWindow('update', {initialError: new TypeError('Failed to fetch')});
        expect(fromSmartSave.state('error')).toBe('Can\'t reach MistWarp. Check your connection.');
        fromSmartSave.unmount();
    });
});

describe('MistWarp save window sign-in', () => {
    const intl = {formatMessage: message => message.defaultMessage};
    const makeSignIn = (action = 'remix') => shallow(
        <ShareWindowSignIn
            action={action}
            intl={intl}
            vm={{}}
            onClose={jest.fn()}
            onPublished={jest.fn()}
            onReviewStorage={jest.fn()}
        />
    );

    beforeEach(() => {
        login.mockReset();
        getProject.mockReset();
        rememberPlatformProject.mockReset();
        subscribe.mockReset();
        subscribe.mockReturnValue(() => {});
        getRememberedPlatformProjectState.mockReturnValue({id: 'p9', title: 'Racer', owner: 'ana', isOwner: false});
    });

    test('signed-in people go straight to the save form', () => {
        getIdentityState.mockReturnValue({status: 'ready', user: {username: 'me'}});
        const wrapper = makeSignIn();

        expect(wrapper.find(ShareWindow)).toHaveLength(1);
        expect(wrapper.find(ShareWindow).prop('action')).toBe('remix');
        wrapper.unmount();
    });

    test('signed-out people sign in first, then save with the action for their account', async () => {
        getIdentityState.mockReturnValue({status: 'idle', user: null});
        getProject.mockResolvedValue({project: {id: 'p9', title: 'Racer', owner: 'me', isOwner: true}});
        const wrapper = makeSignIn();

        expect(wrapper.find(ShareWindow)).toHaveLength(0);
        expect(wrapper.text()).toContain('Sign in to save your remix.');

        const onIdentity = subscribe.mock.calls[0][0];
        onIdentity({status: 'ready', user: {username: 'me'}});
        await new Promise(resolve => setTimeout(resolve, 0));
        wrapper.update();

        expect(rememberPlatformProject).toHaveBeenCalledWith(expect.objectContaining({isOwner: true}));
        expect(wrapper.find(ShareWindow).prop('action')).toBe('update');
        wrapper.unmount();
    });

    test('a lost project means the window saves a new project after sign-in', async () => {
        getIdentityState.mockReturnValue({status: 'idle', user: null});
        getRememberedPlatformProjectState.mockReturnValue(null);
        const wrapper = makeSignIn('remix');

        subscribe.mock.calls[0][0]({status: 'ready', user: {username: 'me'}});
        await new Promise(resolve => setTimeout(resolve, 0));
        wrapper.update();

        expect(getProject).not.toHaveBeenCalled();
        expect(wrapper.find(ShareWindow).prop('action')).toBe('save');
        wrapper.unmount();
    });

    test('a closed sign-in window shows an error and keeps the prompt', async () => {
        getIdentityState.mockReturnValue({status: 'idle', user: null});
        login.mockRejectedValue(new Error(''));
        const wrapper = makeSignIn('save');

        await wrapper.instance().handleSignIn();

        expect(wrapper.state('error')).toBe('Sign-in did not finish. Try again.');
        expect(wrapper.find(ShareWindow)).toHaveLength(0);
        wrapper.unmount();
    });
});
