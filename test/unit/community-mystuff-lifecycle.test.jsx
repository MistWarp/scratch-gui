import React from 'react';
import {act} from 'react-dom/test-utils';
import {MemoryRouter} from 'react-router-dom';
import {mount} from 'enzyme';

let mockCurrentUser = {username: 'alice', featuredProject: ''};

jest.mock('../../src/community/api', () => ({
    __esModule: true,
    default: {
        agreement: jest.fn(),
        acceptAgreement: jest.fn(),
        createProject: jest.fn(),
        deleteProject: jest.fn(),
        getProject: jest.fn(),
        myProjectPage: jest.fn(),
        myProjects: jest.fn(),
        perks: jest.fn(),
        prepareSparseProjectUpload: jest.fn(),
        purgeProject: jest.fn(),
        quota: jest.fn(),
        restoreProject: jest.fn(),
        stats: jest.fn(),
        trash: jest.fn(),
        uploadProject: jest.fn()
    },
    editorUrl: ({platformProject} = {}) => (platformProject ? `/editor#mw-${platformProject}` : '/editor'),
    projectUrl: project => `/project/${typeof project === 'object' ? project.id : project}`
}));

jest.mock('../../src/community/UserContext.jsx', () => ({
    useUser: () => ({user: mockCurrentUser, loading: false, login: jest.fn()})
}));

jest.mock('../../src/community/components/AiDisclosureModal.jsx', () => ({
    useShareQuestion: () => ({askThenShare: jest.fn(), shareQuestion: null})
}));

jest.mock('../../src/community/components/CollectionSaveModal.jsx', () => () => null);
jest.mock('../../src/community/components/MyStuffLibrary.jsx', () => () => null);
jest.mock('../../src/community/components/MyStuffOverview.jsx', () => ({quota}) => (
    <div data-test="overview">{quota ? `used:${quota.used}` : 'loading-quota'}</div>
));
jest.mock('../../src/community/components/MyStuffSpaces.jsx', () => () => null);
jest.mock('../../src/community/components/MyStuffStorage.jsx', () => ({
    __esModule: true,
    default: ({quota, perks}) => (
        <div data-test="storage">
            {quota ? `quota:${quota.used}` : 'quota:loading'}|{perks ? `perks:${perks.tier}` : 'perks:loading'}
        </div>
    ),
    StorageWarning: () => null,
    storageFull: () => false
}));
jest.mock('../../src/community/components/MyStuffThemes.jsx', () => () => null);
jest.mock('../../src/community/components/SharedProjects.jsx', () => () => null);
jest.mock('../../src/community/components/Markdown.jsx', () => ({children}) => <div>{children}</div>);

import mockApi from '../../src/community/api';
import MyStuff, {uploadStageLabel} from '../../src/community/pages/MyStuff.jsx';
import MyStuffProjects from '../../src/community/components/MyStuffProjects.jsx';

const flush = async (ticks = 6) => {
    for (let i = 0; i < ticks; i++) {
        await Promise.resolve();
    }
};

describe('MyStuff regression coverage', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockCurrentUser = {username: 'alice', featuredProject: ''};
        mockApi.agreement.mockResolvedValue({agreement: {version: 1, accepted: true, text: 'Rules'}});
        mockApi.stats.mockResolvedValue({stats: {totalViews: 0}});
        mockApi.quota.mockResolvedValue({used: 100, limit: 1000});
        mockApi.perks.mockResolvedValue({current: {tier: 'Pro'}});
        mockApi.myProjectPage.mockResolvedValue({projects: [], total: 0, nextOffset: 0});
        mockApi.myProjects.mockResolvedValue({projects: []});
        mockApi.trash.mockResolvedValue({projects: []});
        mockApi.getProject.mockResolvedValue({project: null});
    });

    test('uploadStageLabel maps every stage cleanly', () => {
        expect(uploadStageLabel('reading')).toBe('Preparing project…');
        expect(uploadStageLabel('checking')).toBe('Checking assets…');
        expect(uploadStageLabel('packing')).toBe('Packing project…');
        expect(uploadStageLabel('uploading')).toBe('Uploading…');
    });

    test('switching tabs while quota and perks are in flight still populates Storage tab', async () => {
        let resolveQuota;
        let resolvePerks;
        mockApi.quota.mockImplementation(() => new Promise(resolve => {
            resolveQuota = resolve;
        }));
        mockApi.perks.mockImplementation(() => new Promise(resolve => {
            resolvePerks = resolve;
        }));

        const wrapper = mount(
            <MemoryRouter initialEntries={['/mystuff']}>
                <MyStuff />
            </MemoryRouter>
        );
        expect(mockApi.quota).toHaveBeenCalledTimes(1);

        await act(async () => {
            wrapper.find('a[href="/mystuff?section=uploads"]').simulate('click', {button: 0});
            await flush();
        });
        wrapper.update();
        expect(mockApi.perks).toHaveBeenCalledTimes(1);

        await act(async () => {
            wrapper.find('a[href="/mystuff?section=trash"]').simulate('click', {button: 0});
            await flush();
        });

        await act(async () => {
            resolveQuota({used: 420, limit: 1000});
            resolvePerks({current: {tier: 'Pro'}});
            await flush();
        });

        await act(async () => {
            wrapper.find('a[href="/mystuff?section=uploads"]').simulate('click', {button: 0});
            await flush();
        });
        wrapper.update();

        expect(wrapper.find('[data-test="storage"]').text()).toBe('quota:420|perks:Pro');
        expect(mockApi.quota).toHaveBeenCalledTimes(1);
        expect(mockApi.perks).toHaveBeenCalledTimes(1);
        wrapper.unmount();
    });

    test.each([false, true])('bulk trash stops after account switch (unmounted: %s)', async unmounted => {
        const sixProjects = Array.from({length: 6}, (_, i) => ({
            id: `p_${i}`,
            title: `Project ${i}`,
            shared: false,
            visibility: 'private',
            edited: 1000 - i,
            created: 1000 - i,
            views: 0,
            loveCount: 0,
            sizeBytes: 1024
        }));
        mockApi.myProjectPage.mockResolvedValue({projects: sixProjects, total: 6, nextOffset: 6});

        const deferredDeletes = [];
        mockApi.deleteProject.mockImplementation(id => new Promise(resolve => {
            deferredDeletes.push({id, resolve});
        }));

        const wrapper = mount(
            <MemoryRouter initialEntries={['/mystuff?section=projects']}>
                <MyStuff />
            </MemoryRouter>
        );
        await act(async () => {
            await flush();
        });
        wrapper.update();

        act(() => {
            wrapper.find('button')
                .filterWhere(b => b.text() === 'Select')
                .simulate('click');
        });
        wrapper.update();
        act(() => {
            wrapper.find('button')
                .filterWhere(b => b.text().includes('Select all'))
                .simulate('click');
        });
        wrapper.update();
        act(() => {
            wrapper.find('button')
                .filterWhere(b => b.text().includes('Move to Trash'))
                .simulate('click');
        });
        wrapper.update();

        expect(mockApi.deleteProject).toHaveBeenCalledTimes(4);
        expect(wrapper.text()).toContain('Moving to Trash…');

        mockCurrentUser = {username: 'bob', featuredProject: ''};
        await act(async () => {
            if (unmounted) wrapper.unmount();
            else wrapper.setProps({children: <MyStuff />});
            await flush();
        });

        await act(async () => {
            while (deferredDeletes.length) {
                deferredDeletes.shift().resolve({ok: true, recoverableUntil: 99999, recoveryDays: 30});
            }
            await flush(10);
        });

        expect(mockApi.deleteProject).toHaveBeenCalledTimes(4);
        if (!unmounted) wrapper.unmount();
    });

    test('bulk restore via Undo toast stops mutating remaining projects after account switch', async () => {
        const sixProjects = Array.from({length: 6}, (_, i) => ({
            id: `tr_${i}`,
            title: `Project ${i}`,
            shared: false,
            visibility: 'private',
            edited: 1000 - i,
            created: 1000 - i,
            views: 0,
            loveCount: 0,
            sizeBytes: 1024
        }));
        mockApi.myProjectPage.mockResolvedValue({projects: sixProjects, total: 6, nextOffset: 6});
        mockApi.deleteProject.mockResolvedValue({ok: true, recoverableUntil: 99999, recoveryDays: 30});

        const deferredRestores = [];
        mockApi.restoreProject.mockImplementation(id => new Promise(resolve => {
            deferredRestores.push({id, resolve});
        }));

        const wrapper = mount(
            <MemoryRouter initialEntries={['/mystuff?section=projects']}>
                <MyStuff />
            </MemoryRouter>
        );
        await act(async () => {
            await flush();
        });
        wrapper.update();

        act(() => {
            wrapper.find('button')
                .filterWhere(b => b.text() === 'Select')
                .simulate('click');
        });
        wrapper.update();
        act(() => {
            wrapper.find('button')
                .filterWhere(b => b.text().includes('Select all'))
                .simulate('click');
        });
        wrapper.update();
        await act(async () => {
            wrapper.find('button')
                .filterWhere(b => b.text().includes('Move to Trash'))
                .simulate('click');
            await flush(12);
        });
        wrapper.update();

        act(() => {
            wrapper.find('button')
                .filterWhere(b => b.text() === 'Undo')
                .simulate('click');
        });
        wrapper.update();

        expect(mockApi.restoreProject).toHaveBeenCalledTimes(4);

        mockCurrentUser = {username: 'bob', featuredProject: ''};
        await act(async () => {
            wrapper.setProps({children: <MyStuff />});
            await flush();
        });

        await act(async () => {
            while (deferredRestores.length) {
                deferredRestores.shift().resolve({ok: true});
            }
            await flush(10);
        });

        expect(mockApi.restoreProject).toHaveBeenCalledTimes(4);
        wrapper.unmount();
    });

    test('invalidates cached agreement on HTTP 428 and opens agreement modal for updated version', async () => {
        const sb3 = new File(['zip'], 'demo.sb3', {type: 'application/x.scratch.sb3'});
        mockApi.createProject
            .mockResolvedValueOnce({id: 'p_one', title: 'demo', created: 100})
            .mockResolvedValueOnce({id: 'p_two', title: 'demo', created: 200});
        mockApi.prepareSparseProjectUpload.mockResolvedValue({blob: sb3, extensions: {}, sizeBytes: 123});
        mockApi.uploadProject
            .mockResolvedValueOnce({ok: true, project: {id: 'p_one', edited: 100}})
            .mockRejectedValueOnce(Object.assign(new Error('Accept the latest agreement.'), {
                status: 428,
                code: 'agreement_required',
                data: {agreement: {version: 2, accepted: false, text: 'Updated v2 rules'}}
            }));
        mockApi.deleteProject.mockResolvedValue({ok: true});

        const wrapper = mount(
            <MemoryRouter initialEntries={['/mystuff?section=projects']}>
                <MyStuff />
            </MemoryRouter>
        );
        await act(async () => {
            await flush();
        });

        await act(async () => {
            wrapper.find('input[type="file"]').simulate('change', {target: {files: [sb3], value: ''}});
            await flush(10);
        });
        wrapper.update();
        expect(mockApi.agreement).toHaveBeenCalledTimes(1);

        await act(async () => {
            wrapper.find('input[type="file"]').simulate('change', {target: {files: [sb3], value: ''}});
            await flush(20);
        });
        wrapper.update();
        expect(mockApi.uploadProject).toHaveBeenCalledTimes(2);
        expect(document.body.textContent).toContain('Upload agreement v2');
        expect(document.body.textContent).toContain('Updated v2 rules');
        wrapper.unmount();
    });

    test('MyStuffProjects surfaces retryable error when loadAllProjects fails in narrowed view', () => {
        const onNeedAll = jest.fn();
        const projects = [{
            id: 'p_0', title: 'Alpha', shared: false, visibility: 'private', edited: 100, created: 100, views: 0, loveCount: 0
        }];
        const wrapper = mount(
            <MemoryRouter>
                <MyStuffProjects
                    projects={projects}
                    hasMore
                    moreFailed
                    show="all"
                    sort="title"
                    onCollection={jest.fn()}
                    onFeature={jest.fn()}
                    onLoadMore={jest.fn()}
                    onNeedAll={onNeedAll}
                    onRetry={jest.fn()}
                    onShare={jest.fn()}
                    onShowChange={jest.fn()}
                    onSortChange={jest.fn()}
                    onTrash={jest.fn()}
                    onUpload={jest.fn()}
                />
            </MemoryRouter>
        );
        expect(wrapper.text()).toContain('Could not load all projects.');
        expect(onNeedAll).not.toHaveBeenCalled();
        const props = wrapper.find(MyStuffProjects).props();
        const renderList = allLoading => (
            <MyStuffProjects
                {...props}
                moreFailed={false}
                allLoading={allLoading}
            />
        );
        act(() => {
            wrapper.setProps({children: renderList(true)});
        });
        expect(onNeedAll).not.toHaveBeenCalled();
        act(() => {
            wrapper.setProps({children: renderList(false)});
        });
        expect(onNeedAll).toHaveBeenCalledTimes(1);
        wrapper.unmount();
    });
});
