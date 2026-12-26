import React from 'react';
import configureStore from 'redux-mock-store';

import {shallowWithIntl} from '../helpers/intl-helpers.jsx';
import ProjectFetcherHOC from '../../src/lib/components/project-fetcher-hoc.jsx';
import {fetchProjectMeta} from '../../src/lib/components/tw-project-meta-fetcher-hoc.jsx';
import PackagerIntegrationHOC from '../../src/lib/components/tw-packager-integration-hoc.jsx';
import storage from '../../src/lib/persistence/storage';
import {LoadingState} from '../../src/reducers/project-state';
import {getEditorProject, getProject} from '../../src/lib/community/api.js';
import {cachedFetchBuffer} from '../../src/lib/community/cached-fetch.js';
import {cloneRepo} from '../../src/lib/git/browser-git.js';
import {canStudentSessionLoadUrl} from '../../src/lib/rotur/student-flag.js';
import {takeLoadHandoff} from '../../src/modules/project-session';
import withLoadProjectInterceptors from '../helpers/load-interceptors.js';

jest.mock('../../src/lib/git/browser-git.js', () => ({
    cloneRepo: jest.fn(),
    deleteRepo: jest.fn(() => Promise.resolve())
}));
jest.mock('../../src/lib/git/mwp.js', () => ({
    buildSb3FromCurrentRepo: jest.fn(),
    importMwp: jest.fn(() => Promise.resolve()),
    isMwpArchive: jest.fn(() => Promise.resolve(false))
}));
jest.mock('../../src/lib/community/api.js', () => ({
    fetchWorkspace: jest.fn(),
    getEditorProject: jest.fn(),
    getProject: jest.fn()
}));
jest.mock('../../src/lib/community/cached-fetch.js', () => ({
    cachedFetchBuffer: jest.fn()
}));
jest.mock('../../src/containers/packager.jsx', () => () => null);

const STUDENT_KEY = 'mw:classroom-student';
const SAMPLE = 'https://extensions.turbowarp.org/samples/Box2D.sb3';

const makeStore = isEmbedded => configureStore()({
    scratchGui: {
        mode: {isEmbedded},
        projectState: {},
        vm: withLoadProjectInterceptors({clear: () => {}, loadProject: () => {}, stop: () => {}, quit: () => {}})
    }
});

const makeFetcher = ({isEmbedded = false} = {}) => {
    const store = makeStore(isEmbedded);
    const WrappedComponent = ProjectFetcherHOC(() => <div />);
    const onFetchedProjectData = jest.fn();
    const onError = jest.fn();
    const vm = withLoadProjectInterceptors({loadProject: jest.fn(), quit: jest.fn()});
    const wrapper = shallowWithIntl(
        <WrappedComponent
            onError={onError}
            onFetchedProjectData={onFetchedProjectData}
            store={store}
            vm={vm}
        />,
        {context: {store}}
    );
    const instance = wrapper.dive().dive()
        .instance();
    return {instance, onFetchedProjectData, onError, vm};
};

const releaseHandoff = vm => {
    const handoff = takeLoadHandoff(vm);
    if (handoff && typeof handoff.release === 'function') handoff.release();
};

describe('project sources for class accounts', () => {
    let originalLoad;
    let originalAddStore;

    beforeEach(() => {
        jest.clearAllMocks();
        localStorage.clear();
        originalLoad = storage.load;
        originalAddStore = storage.addMistWarpAssetStore;
        storage.load = jest.fn(() => Promise.resolve({data: 'default project'}));
        storage.addMistWarpAssetStore = jest.fn();
        cachedFetchBuffer.mockImplementation(url => Promise.resolve(`buffer:${url}`));
        cloneRepo.mockResolvedValue({fs: {}, dir: '/repo'});
        global.fetch = jest.fn(() => Promise.reject(new Error('network')));
    });

    afterEach(() => {
        storage.load = originalLoad;
        storage.addMistWarpAssetStore = originalAddStore;
        localStorage.clear();
        window.history.replaceState({}, '', '/');
        delete global.fetch;
    });

    test('a student ignores a clone URL and opens the default project', async () => {
        localStorage.setItem(STUDENT_KEY, '1');
        window.history.replaceState({}, '', '/editor?clone=https://github.com/user/repo.git');
        const {instance, onFetchedProjectData, vm} = makeFetcher();
        await instance.fetchProject('0', LoadingState.FETCHING_WITH_ID);
        expect(cloneRepo).not.toHaveBeenCalled();
        expect(onFetchedProjectData).toHaveBeenCalledWith('default project', LoadingState.FETCHING_WITH_ID);
        takeLoadHandoff(vm).release();
    });

    test('a student ignores a project URL on another host', async () => {
        localStorage.setItem(STUDENT_KEY, '1');
        window.history.replaceState({}, '', '/editor?project_url=https://tracker.example/project.sb3');
        const {instance, onFetchedProjectData, vm} = makeFetcher();
        await instance.fetchProject('0', LoadingState.FETCHING_WITH_ID);
        expect(cachedFetchBuffer).not.toHaveBeenCalled();
        expect(onFetchedProjectData).toHaveBeenCalledWith('default project', LoadingState.FETCHING_WITH_ID);
        takeLoadHandoff(vm).release();
    });

    test('a student can still open extension gallery samples', async () => {
        localStorage.setItem(STUDENT_KEY, '1');
        window.history.replaceState({}, '', `/editor?project_url=${SAMPLE}`);
        const {instance, onFetchedProjectData, vm} = makeFetcher();
        await instance.fetchProject('0', LoadingState.FETCHING_WITH_ID);
        expect(cachedFetchBuffer).toHaveBeenCalledWith(SAMPLE);
        expect(onFetchedProjectData).toHaveBeenCalledWith(`buffer:${SAMPLE}`, LoadingState.FETCHING_WITH_ID);
        takeLoadHandoff(vm).release();
    });

    test('a student embed loads project data and assets from MistWarp, not the URL', async () => {
        localStorage.setItem(STUDENT_KEY, '1');
        getEditorProject.mockResolvedValue({project: {
            id: 'p1', title: 'Class project', projectJsonUrl: 'https://api.mistwarp.org/p1.json'
        }});
        window.history.replaceState({}, '', '/embed?platform_project=p1' +
            '&project_url=https://tracker.example/p1.json&mw_assets=https://tracker.example/assets/' +
            '&mw_te=["hash"]');
        const {instance, onFetchedProjectData, vm} = makeFetcher({isEmbedded: true});
        await instance.fetchProject('0', LoadingState.FETCHING_WITH_ID);
        expect(getEditorProject).toHaveBeenCalledWith('p1');
        expect(cachedFetchBuffer).toHaveBeenCalledWith('https://api.mistwarp.org/p1.json');
        expect(cachedFetchBuffer).not.toHaveBeenCalledWith('https://tracker.example/p1.json');
        expect(storage.addMistWarpAssetStore).not.toHaveBeenCalledWith('https://tracker.example/assets/');
        expect(onFetchedProjectData).toHaveBeenCalledTimes(1);
        takeLoadHandoff(vm).release();
    });

    describe('in the locked player', () => {
        const page = Object.getOwnPropertyDescriptor(window, 'parent');
        const pageOrigin = window.origin;
        const openLocked = async (search, framed) => {
            localStorage.setItem(STUDENT_KEY, '1');
            window.history.replaceState({}, '', `/embed?platform_project=p1&project_url=https://cdn.example/p1.json${search}`);
            Object.defineProperty(window, 'origin', {configurable: true, writable: true, value: 'null'});
            Object.defineProperty(window, 'parent', {configurable: true, value: framed ? {postMessage: jest.fn()} : window});
            const {instance, vm} = makeFetcher({isEmbedded: true});
            const loading = instance.fetchProject('0', LoadingState.FETCHING_WITH_ID);
            return {loading, vm};
        };

        afterEach(() => {
            Object.defineProperty(window, 'origin', {configurable: true, writable: true, value: pageOrigin});
            Object.defineProperty(window, 'parent', page);
        });

        test('a class account plays the project its page chose', async () => {
            await openLocked('&mw_bridge=1&mw_assets=https://cdn.example/assets', true);
            await new Promise(resolve => setTimeout(resolve));
            expect(getEditorProject).not.toHaveBeenCalled();
            expect(getProject).not.toHaveBeenCalled();
            expect(storage.addMistWarpAssetStore).toHaveBeenCalledWith('https://cdn.example/assets', null);
        });

        test('opened directly it plays what MistWarp has, not the address in the link', async () => {
            getProject.mockResolvedValue({project: {
                id: 'p1', title: 'Shared', projectJsonUrl: 'https://api.mistwarp.org/p1.json'
            }});
            const {loading, vm} = await openLocked('', false);
            await loading;
            expect(getEditorProject).not.toHaveBeenCalled();
            expect(cachedFetchBuffer).toHaveBeenCalledWith('https://api.mistwarp.org/p1.json');
            expect(cachedFetchBuffer).not.toHaveBeenCalledWith('https://cdn.example/p1.json');
            releaseHandoff(vm);
        });
    });

    test('an embed passes the asset mirror from the URL to storage', async () => {
        window.history.replaceState({}, '', '/embed?platform_project=p1' +
            '&project_url=https://api.mistwarp.org/p1.json&mw_assets=https://api.mistwarp.org/assets' +
            '&mw_assets_mirror=https://assets.mistwarp.org/assets');
        const {instance, vm} = makeFetcher({isEmbedded: true});
        await instance.fetchProject('0', LoadingState.FETCHING_WITH_ID);
        expect(storage.addMistWarpAssetStore).toHaveBeenCalledWith(
            'https://api.mistwarp.org/assets',
            'https://assets.mistwarp.org/assets'
        );
        releaseHandoff(vm);
    });

    test('only an embed plays the smaller copies of sounds', async () => {
        const setPlayerSounds = jest.spyOn(storage, 'setPlayerSounds').mockImplementation(() => null);
        const wav = 'a'.repeat(32);
        const ogg = 'b'.repeat(32);
        getEditorProject.mockResolvedValue({project: {
            id: 'p1', title: 'Song', projectJsonUrl: 'https://api.mistwarp.org/p1.json'
        }});
        const open = async props => {
            window.history.replaceState({}, '', '/embed?platform_project=p1' +
                '&project_url=https://api.mistwarp.org/p1.json&mw_assets=https://api.mistwarp.org/assets' +
                `&mw_sounds=${wav}-${ogg}`);
            const {instance, vm} = makeFetcher(props);
            await instance.fetchProject('0', LoadingState.FETCHING_WITH_ID);
            releaseHandoff(vm);
        };
        await open({});
        expect(setPlayerSounds).not.toHaveBeenCalled();
        await open({isEmbedded: true});
        expect(setPlayerSounds.mock.calls).toEqual([[new Map([[`${wav}.wav`, `${ogg}.ogg`]])]]);
        setPlayerSounds.mockRestore();
    });

    test('an embed that asks MistWarp for the project gets the copies from the answer', async () => {
        const setPlayerSounds = jest.spyOn(storage, 'setPlayerSounds').mockImplementation(() => null);
        getEditorProject.mockResolvedValue({project: {
            id: 'p1',
            title: 'Song',
            projectJsonUrl: 'https://api.mistwarp.org/p1.json',
            assetsBase: 'https://api.mistwarp.org/assets',
            playerSounds: {['a'.repeat(32)]: 'b'.repeat(32)}
        }});
        const open = async props => {
            window.history.replaceState({}, '', '/embed?platform_project=p1');
            const {instance, vm} = makeFetcher(props);
            await instance.fetchProject('0', LoadingState.FETCHING_WITH_ID);
            releaseHandoff(vm);
        };
        await open({});
        expect(setPlayerSounds).not.toHaveBeenCalled();
        await open({isEmbedded: true});
        expect(setPlayerSounds).toHaveBeenCalledTimes(1);
        expect(setPlayerSounds.mock.calls[0][0].size).toBe(1);
        setPlayerSounds.mockRestore();
    });

    test('an asset mirror that is not a web address is ignored', async () => {
        window.history.replaceState({}, '', '/embed?platform_project=p1' +
            '&project_url=https://api.mistwarp.org/p1.json&mw_assets=https://api.mistwarp.org/assets' +
            '&mw_assets_mirror=javascript:alert(1)');
        const {instance, vm} = makeFetcher({isEmbedded: true});
        await instance.fetchProject('0', LoadingState.FETCHING_WITH_ID);
        expect(storage.addMistWarpAssetStore).toHaveBeenCalledWith('https://api.mistwarp.org/assets', null);
        releaseHandoff(vm);
    });

    test('a student ignores an asset mirror in the URL', async () => {
        localStorage.setItem(STUDENT_KEY, '1');
        getEditorProject.mockResolvedValue({project: {
            id: 'p1', title: 'Class project', projectJsonUrl: 'https://api.mistwarp.org/p1.json'
        }});
        window.history.replaceState({}, '', '/embed?platform_project=p1' +
            '&project_url=https://tracker.example/p1.json&mw_assets=https://tracker.example/assets/' +
            '&mw_assets_mirror=https://tracker.example/mirror/');
        const {instance, vm} = makeFetcher({isEmbedded: true});
        await instance.fetchProject('0', LoadingState.FETCHING_WITH_ID);
        const mirrors = storage.addMistWarpAssetStore.mock.calls.map(call => call[1]);
        expect(mirrors).not.toContain('https://tracker.example/mirror/');
        takeLoadHandoff(vm).release();
    });

    test('a student cannot open Scratch projects by number', async () => {
        localStorage.setItem(STUDENT_KEY, '1');
        await expect(fetchProjectMeta('123')).rejects.toThrow('class accounts');
        const {instance, onFetchedProjectData} = makeFetcher();
        await instance.fetchProject('123', LoadingState.FETCHING_WITH_ID);
        expect(global.fetch).not.toHaveBeenCalled();
        expect(storage.load).not.toHaveBeenCalled();
        expect(onFetchedProjectData).not.toHaveBeenCalled();
    });

    test('a project token in the address does not let a student open a Scratch project', async () => {
        localStorage.setItem(STUDENT_KEY, '1');
        window.history.replaceState({}, '', '/editor?token=abc#123');
        const {instance, onFetchedProjectData} = makeFetcher();
        await instance.fetchProject('123', LoadingState.FETCHING_WITH_ID);
        expect(global.fetch).not.toHaveBeenCalled();
        expect(storage.load).not.toHaveBeenCalled();
        expect(onFetchedProjectData).not.toHaveBeenCalled();
    });

    test('a project that was never saved opens blank only for its team', async () => {
        getEditorProject.mockResolvedValueOnce({project: {id: 'p2', title: 'Empty', projectJsonUrl: '', myRole: 'tester'}});
        window.history.replaceState({}, '', '/editor#mw-p2');
        const stranger = makeFetcher();
        await stranger.instance.fetchProject('0', LoadingState.FETCHING_WITH_ID);
        expect(stranger.onFetchedProjectData).not.toHaveBeenCalled();
        getEditorProject.mockResolvedValueOnce({project: {id: 'p2', title: 'Empty', projectJsonUrl: '', myRole: 'owner', isOwner: true}});
        const owner = makeFetcher();
        await owner.instance.fetchProject('0', LoadingState.FETCHING_WITH_ID);
        expect(owner.onFetchedProjectData).toHaveBeenCalledTimes(1);
        expect(JSON.parse(owner.onFetchedProjectData.mock.calls[0][0]).targets[1].name).toBe('Sprite1');
        takeLoadHandoff(owner.vm).release();
    });

    test('everyone else keeps clone and project URLs', async () => {
        window.history.replaceState({}, '', '/editor?project_url=https://example.com/project.sb3');
        const first = makeFetcher();
        await first.instance.fetchProject('0', LoadingState.FETCHING_WITH_ID);
        expect(cachedFetchBuffer).toHaveBeenCalledWith('https://example.com/project.sb3');
        takeLoadHandoff(first.vm).release();
        window.history.replaceState({}, '', '/editor?clone=https://github.com/user/repo.git');
        const second = makeFetcher();
        await second.instance.fetchProject('0', LoadingState.FETCHING_WITH_ID);
        expect(cloneRepo).toHaveBeenCalledWith(expect.objectContaining({url: 'https://github.com/user/repo.git'}));
    });
});

describe('other remote URLs in a student session', () => {
    afterEach(() => {
        localStorage.clear();
    });

    test('only device and same-origin URLs load for a student', () => {
        localStorage.setItem(STUDENT_KEY, '1');
        expect(canStudentSessionLoadUrl('https://images.example/wallpaper.png')).toBe(false);
        expect(canStudentSessionLoadUrl('//images.example/wallpaper.png')).toBe(false);
        expect(canStudentSessionLoadUrl('data:image/png;base64,AAAA')).toBe(true);
        expect(canStudentSessionLoadUrl('blob:http://localhost/1')).toBe(true);
        expect(canStudentSessionLoadUrl('/static/sound.mp3')).toBe(true);
        localStorage.clear();
        expect(canStudentSessionLoadUrl('https://images.example/wallpaper.png')).toBe(true);
    });

    test('a student gets no packager', () => {
        const Packager = PackagerIntegrationHOC(() => null).WrappedComponent;
        localStorage.setItem(STUDENT_KEY, '1');
        const student = new Packager({canOpenPackager: true, confirm: jest.fn()});
        student.setState = jest.fn();
        expect(student.render().props.children[0].props.onClickPackager).toBeNull();
        student.handleClickPackager();
        expect(student.setState).not.toHaveBeenCalled();
        localStorage.clear();
        const other = new Packager({canOpenPackager: true, confirm: jest.fn()});
        expect(other.render().props.children[0].props.onClickPackager).toBe(other.handleClickPackager);
    });
});
