/* eslint-disable max-len */
import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';
import {MemoryRouter, Route, Routes} from 'react-router-dom';
import {getState as identityState} from '../../src/lib/rotur/identity.js';
import api from '../../src/community/api';
import ExtensionForm from '../../src/community/components/extensions/ExtensionForm.jsx';
import Extensions from '../../src/community/pages/Extensions.jsx';
import MyExtensions, {stateOf} from '../../src/community/components/extensions/MyExtensions.jsx';
import ExtensionManager from '../../src/community/pages/admin/ExtensionManager.jsx';
import Extension from '../../src/community/pages/Extension.jsx';

jest.mock('../../src/community/components/extensions/TryExtension.jsx', () => {
    const FakeWorkspace = ({version}) => <div id="try">{`Trying ${version}`}</div>;
    return FakeWorkspace;
});
jest.mock('../../src/community/components/extensions/banner-file.js', () => ({
    BANNER_TYPES: 'image/png',
    readBanner: jest.fn(file => (file.name === 'broken.png' ? Promise.reject(new Error('No')) : Promise.resolve(file)))
}));

let mockUser = null;
jest.mock('../../src/lib/rotur/identity.js', () => ({getState: jest.fn(() => ({user: {username: 'ada'}}))}));
jest.mock('../../src/community/UserContext.jsx', () => ({useUser: () => ({user: mockUser, login: jest.fn()})}));
jest.mock('../../src/community/api', () => ({
    __esModule: true,
    default: {
        admin: {
            extensions: jest.fn(),
            editStoreExtension: jest.fn(),
            storeExtensions: jest.fn(),
            transferStoreExtension: jest.fn(),
            removeStoreExtension: jest.fn(),
            restoreStoreExtension: jest.fn()
        },
        deleteExtension: jest.fn(),
        extension: jest.fn(),
        extensionProjects: jest.fn(),
        loadSession: jest.fn(() => 'session'),
        myExtensions: jest.fn(),
        removeExtensionVersion: jest.fn(),
        setExtensionBanner: jest.fn(),
        setExtensionListed: jest.fn(),
        submitExtension: jest.fn(),
        submissionDraft: jest.fn(),
        updateVersionNotes: jest.fn(),
        submitExtensionVersion: jest.fn(),
        updateExtension: jest.fn(),
        voteExtension: jest.fn()
    },
    editorUrl: ({extension}) => `/editor?extension=${encodeURIComponent(extension)}`,
    projectUrl: id => `/p/${id}`
}));

const URL_1 = 'https://api.mistwarp.org/v1/extensions/clock/1.0/clock.js';
const CLOCK = {
    id: 'clock',
    blockId: 'clock',
    name: 'Clock',
    description: 'Tells the time.',
    summary: '',
    author: 'ada',
    version: '1.0',
    url: URL_1,
    tags: ['time'],
    homepage: '',
    image: '',
    permissions: ['network', 'unknown'],
    status: 'published',
    votes: 2,
    voted: false,
    projects: 1
};
const VERSIONS = [{version: '1.0', notes: 'First', status: 'published', bytes: 100, url: URL_1, created: 1, decided: 1}];
const router = (element, path = '/') => (
    <MemoryRouter
        initialEntries={[path]}
        future={{v7_startTransition: true, v7_relativeSplatPath: true}}
    >{element}</MemoryRouter>
);
const settle = async wrapper => {
    await act(() => new Promise(resolve => setTimeout(resolve, 0)));
    wrapper.update();
};

beforeEach(() => {
    mockUser = null;
    jest.clearAllMocks();
    api.extension.mockResolvedValue({extension: CLOCK, versions: VERSIONS, own: false});
    api.extensionProjects.mockResolvedValue({projects: []});
    api.myExtensions.mockResolvedValue({extensions: [], submissions: {limit: 5, left: 3, resets: 0}});
});

const openPage = async () => {
    const wrapper = mount(router(
        <Routes>
            <Route
                path="/extensions/:id"
                element={<Extension />}
            />
        </Routes>, '/extensions/clock'
    ), {attachTo: document.body.appendChild(document.createElement('div'))});
    await settle(wrapper);
    return wrapper;
};

describe('extension page', () => {
    test('shows what it can reach and opens the reviewed file in the editor', async () => {
        const wrapper = await openPage();
        expect(wrapper.find('h1').text()).toBe('Clock');
        expect(wrapper.text()).toContain('Connects to other websites');
        expect(wrapper.find(`a[href="/editor?extension=${encodeURIComponent(URL_1)}"]`).exists()).toBe(true);
    });

    test('a vote updates the count, and authors get an update button instead', async () => {
        mockUser = {username: 'bob'};
        api.voteExtension.mockResolvedValue({votes: 3, voted: true});
        const wrapper = await openPage();
        wrapper.find('button[aria-pressed=false]').simulate('click');
        await settle(wrapper);
        expect(api.voteExtension).toHaveBeenCalledWith('clock', true);
        expect(wrapper.text()).toContain('3 votes');

        mockUser = {username: 'Ada'};
        const own = await openPage();
        expect(own.find('button[aria-pressed]').exists()).toBe(false);
        expect(own.find('a[href="/extensions?tab=publish&update=clock"]').exists()).toBe(true);
    });
});

describe('store moderation', () => {
    const choose = async (wrapper, label) => {
        wrapper.find('button[aria-haspopup="menu"]').simulate('click');
        await settle(wrapper);
        const item = [...document.querySelectorAll('[role="menuitem"]')].find(el => el.textContent === label);
        await act(async () => item.click());
        await settle(wrapper);
    };
    const confirm = async wrapper => {
        const button = [...document.querySelectorAll('[role="dialog"] button')].pop();
        await act(async () => button.click());
        await settle(wrapper);
    };

    test('only admins can open moderation, even on their own extension', async () => {
        mockUser = {username: 'ada'};
        const wrapper = await openPage();
        expect(wrapper.text()).not.toContain('Moderate');
        wrapper.unmount();
    });

    test('a moderator edits only public details and keeps the form on denial', async () => {
        mockUser = {username: 'mod', isAdmin: true};
        api.extension.mockResolvedValue({extension: CLOCK, versions: VERSIONS, own: true});
        const wrapper = await openPage();
        expect(wrapper.text()).not.toContain('New version');
        await choose(wrapper, 'Edit details');
        const form = wrapper.find('form#extension-details');
        form.find('textarea').first()
            .simulate('change', {target: {value: 'Read the time.'}});
        form.find('textarea').last()
            .simulate('change', {target: {value: ' Fix wording '}});
        api.admin.editStoreExtension.mockRejectedValueOnce(new Error('Access denied'));
        await act(async () => {
            form.simulate('submit');
        });
        await settle(wrapper);
        expect(api.admin.editStoreExtension).toHaveBeenCalledWith('clock', {
            description: 'Read the time.',
            homepage: '',
            tags: ['time'],
            currentOwner: 'ada',
            reason: 'Fix wording',
            expected: {description: CLOCK.description, homepage: '', tags: ['time'], version: '1.0'}
        });
        expect(document.querySelector('[role="dialog"]').textContent).toContain('Access denied');
        expect(api.updateExtension).not.toHaveBeenCalled();
        api.admin.editStoreExtension.mockResolvedValue({ok: true});
        api.extension.mockResolvedValue({extension: {...CLOCK, description: 'Read the time.'}, versions: VERSIONS});
        await act(async () => {
            form.simulate('submit');
        });
        await settle(wrapper);
        expect(wrapper.text()).toContain('Read the time.');
        expect(wrapper.find('#extension-details').exists()).toBe(false);
        wrapper.unmount();
    });

    test.each(['unlisted', 'removed', 'pending'])('moderators cannot edit %s details', async status => {
        mockUser = {username: 'mod', isAdmin: true};
        api.extension.mockResolvedValue({extension: {...CLOCK, status}, versions: VERSIONS, own: true});
        const wrapper = await openPage();
        wrapper.find('button[aria-haspopup="menu"]').simulate('click');
        await settle(wrapper);
        expect(document.body.textContent).not.toContain('Edit details');
        wrapper.unmount();
    });

    test('confirms both accounts before transferring and reloads the listing', async () => {
        mockUser = {username: 'mist', isAdmin: true};
        const wrapper = await openPage();
        await choose(wrapper, 'Change owner');
        wrapper.find('input').simulate('change', {target: {value: ' @bob '}});
        await confirm(wrapper);
        expect(api.admin.transferStoreExtension).not.toHaveBeenCalled();
        expect(document.querySelector('[role="dialog"]').textContent).toContain('Transfer Clock to @bob?');
        const extension = {...CLOCK, author: 'bob'};
        api.admin.transferStoreExtension.mockResolvedValue({extension});
        api.extension.mockResolvedValue({extension, versions: VERSIONS});
        await confirm(wrapper);
        expect(api.admin.transferStoreExtension).toHaveBeenCalledWith('clock', 'ada', 'bob');
        expect(wrapper.find('a[href="/users/bob"]').exists()).toBe(true);
        wrapper.unmount();
    });

    test('requires a reason, hides unavailable actions and restores removed listings', async () => {
        mockUser = {username: 'mist', isAdmin: true};
        const wrapper = await openPage();
        await choose(wrapper, 'Remove extension');
        await confirm(wrapper);
        expect(api.admin.removeStoreExtension).not.toHaveBeenCalled();
        wrapper.find('textarea').simulate('change', {target: {value: 'Unsafe code'}});
        api.admin.removeStoreExtension.mockResolvedValue({affected: 1});
        api.extension.mockResolvedValue({extension: {...CLOCK, status: 'removed'}, versions: VERSIONS});
        await confirm(wrapper);
        expect(api.admin.removeStoreExtension).toHaveBeenCalledWith('clock', 'Unsafe code');
        expect(wrapper.text()).not.toContain('Use in a new project');
        expect(wrapper.find('#try').exists()).toBe(false);
        await choose(wrapper, 'Restore extension');
        api.admin.restoreStoreExtension.mockResolvedValue({status: 'published'});
        api.extension.mockResolvedValue({extension: CLOCK, versions: VERSIONS});
        await confirm(wrapper);
        expect(api.admin.restoreStoreExtension).toHaveBeenCalledWith('clock');
        expect(wrapper.text()).toContain('Use in a new project');
        wrapper.unmount();
    });

    test('admins can find removed store listings by owner', async () => {
        api.admin.extensions.mockResolvedValue({extensions: []});
        api.admin.storeExtensions.mockResolvedValue({extensions: [{...CLOCK, status: 'removed'}]});
        const wrapper = mount(router(<ExtensionManager />));
        await settle(wrapper);
        wrapper.find('button').filterWhere(item => item.text() === 'Store')
            .simulate('click');
        await settle(wrapper);
        wrapper.find('input[type="search"]').simulate('change', {target: {value: '@Ada'}});
        expect(wrapper.find('a[href="/extensions/clock"]').text()).toContain('Removed');
        wrapper.unmount();
    });
});

describe('own extensions', () => {
    test('says where each one stands', () => {
        expect(stateOf({status: 'pending', version: ''})).toBe('pending');
        expect(stateOf({status: 'pending', newest: {status: 'reviewing'}})).toBe('checking');
        expect(stateOf({status: 'published', newest: {status: 'denied'}})).toBe('denied');
        expect(stateOf({status: 'removed', newest: {status: 'withdrawn'}})).toBe('removed');
        expect(stateOf({status: 'unlisted', newest: {status: 'published'}})).toBe('hidden');
        expect(stateOf({status: 'published', newest: {status: 'published'}})).toBe('published');
    });

    const pressMenu = async (wrapper, label) => {
        wrapper.find('button[aria-haspopup="menu"]').simulate('click');
        await settle(wrapper);
        const item = [...document.querySelectorAll('[role="menuitem"]')].find(({textContent}) => textContent === label);
        await act(async () => item.click());
        await settle(wrapper);
    };
    const dialog = () => document.querySelector('[role="dialog"]');
    const mine = async extension => {
        api.myExtensions.mockResolvedValue({extensions: [extension]});
        const wrapper = mount(router(<MyExtensions />), {attachTo: document.body.appendChild(document.createElement('div'))});
        await settle(wrapper);
        return wrapper;
    };

    test('shows the reason for a denial, and deletes after asking', async () => {
        api.deleteExtension.mockResolvedValue({ok: true, projects: 0});
        const wrapper = await mine({
            ...CLOCK, projects: 2, newest: {status: 'denied', version: '1.1', reason: 'It sends tokens away.'}
        });
        expect(wrapper.text()).toContain('It sends tokens away.');
        await pressMenu(wrapper, 'Delete');
        expect(api.deleteExtension).not.toHaveBeenCalled();
        expect(dialog().textContent).toContain('2 projects use it');
        const confirm = [...dialog().querySelectorAll('button')].pop();
        await act(async () => confirm.click());
        await settle(wrapper);
        expect(api.deleteExtension).toHaveBeenCalledWith('clock');
        expect(wrapper.text()).toContain('You haven\'t published an extension yet');
        wrapper.unmount();
    });

    test('hides one from the store and shows what happened', async () => {
        api.setExtensionListed.mockResolvedValue({status: 'unlisted'});
        const wrapper = await mine({...CLOCK, newest: {status: 'published', version: '1.0'}});
        await pressMenu(wrapper, 'Hide from the store');
        expect(api.setExtensionListed).toHaveBeenCalledWith('clock', false);
        expect(wrapper.text()).toContain('Hidden from the store');
        wrapper.unmount();
    });

    test('edits the details without a new version', async () => {
        api.updateExtension.mockResolvedValue({extension: {...CLOCK, description: 'New words here'}});
        const wrapper = await mine({...CLOCK, newest: {status: 'published', version: '1.0'}});
        await pressMenu(wrapper, 'Edit details');
        const form = dialog().querySelector('form');
        await act(async () => form.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true})));
        await settle(wrapper);
        expect(api.updateExtension).toHaveBeenCalledWith('clock', {
            description: 'Tells the time.', homepage: '', tags: ['time']
        });
        expect(dialog()).toBe(null);
        wrapper.unmount();
    });
});

describe('versions', () => {
    const TWO = [
        {...VERSIONS[0], version: '2.0', bytes: 300, permissions: ['network'], notes: 'Second', url: `${URL_1}?2`, created: 2},
        {...VERSIONS[0], version: '1.5', status: 'retired', created: 1.5},
        {...VERSIONS[0], permissions: ['clipboard']}
    ];

    test('say what changed, and can be tried one by one', async () => {
        api.extension.mockResolvedValue({extension: {...CLOCK, version: '2.0'}, versions: TWO, own: false});
        Element.prototype.scrollIntoView = jest.fn();
        const wrapper = await openPage();
        const text = wrapper.text();
        expect(text).toContain('Trying 2.0');
        expect(text).toContain('Can now: Connects to other websites');
        expect(text).toContain('No longer: Uses the clipboard');
        expect(text).toContain('(+200 B)');
        expect(text).not.toContain('1.5');
        expect(text).not.toContain('Take back');
        wrapper.find('button').filterWhere(node => node.text() === 'Try')
            .simulate('click');
        await settle(wrapper);
        expect(wrapper.text()).toContain('Trying 1.0');
    });

    test('authors take one back, but never the last', async () => {
        mockUser = {username: 'ada'};
        api.extension.mockResolvedValue({extension: {...CLOCK, version: '2.0'}, versions: TWO, own: true});
        const wrapper = await openPage();
        expect(wrapper.text()).toContain('Taken back');
        expect(wrapper.find('button').filterWhere(node => node.text() === 'Take back')).toHaveLength(2);
        api.extension.mockResolvedValue({extension: CLOCK, versions: VERSIONS, own: true});
        const single = await openPage();
        expect(single.find('button').filterWhere(node => node.text() === 'Take back')).toHaveLength(0);
    });

    test('a deleted extension says so', async () => {
        api.extension.mockResolvedValue({extension: {...CLOCK, status: 'deleted'}, versions: VERSIONS, own: false});
        const wrapper = await openPage();
        expect(wrapper.text()).toContain('Clock was deleted by its author');
    });
});

describe('sending an extension', () => {
    const chooseFile = async wrapper => {
        const source = 'class A { getInfo() { return {id: "clock", name: "Clock"}; } }';
        wrapper.find('input[type="file"]').at(0)
            .simulate('change', {
                target: {files: [{name: 'clock.js', size: source.length, text: () => Promise.resolve(source)}]}
            });
        await settle(wrapper);
    };

    test('fills in what the file says and sends it', async () => {
        const onSent = jest.fn();
        api.submitExtension.mockResolvedValue({});
        const wrapper = mount(router(<ExtensionForm onSent={onSent} />));
        await settle(wrapper);
        expect(wrapper.text()).toContain('3 of 5 submissions left today');
        await chooseFile(wrapper);
        wrapper.find('textarea').at(0)
            .simulate('change', {target: {value: 'Tells the time.'}});
        wrapper.find('form').simulate('submit');
        await settle(wrapper);
        expect(api.submitExtension.mock.calls[0][0]).toMatchObject({
            blockId: 'clock', name: 'Clock', version: '1.0', tags: [], description: 'Tells the time.'
        });
        expect(onSent).toHaveBeenCalled();
    });

    test('an update suggests the next version and shows a refusal', async () => {
        api.submitExtensionVersion.mockRejectedValue(new Error('The last version you sent is still being reviewed.'));
        const wrapper = mount(router(
            <ExtensionForm
                extension={CLOCK}
                onSent={jest.fn()}
            />
        ));
        await chooseFile(wrapper);
        wrapper.find('form').simulate('submit');
        await settle(wrapper);
        expect(api.submitExtensionVersion.mock.calls[0]).toMatchObject(['clock', {version: '1.1'}]);
        expect(wrapper.text()).toContain('still being reviewed');
    });

    test('sends the banner after the extension, and says when only the banner failed', async () => {
        const onSent = jest.fn();
        api.submitExtension.mockResolvedValue({extension: {id: 'clock-2'}});
        api.setExtensionBanner.mockRejectedValue(new Error('Too large'));
        global.URL.createObjectURL = () => 'blob:banner';
        global.URL.revokeObjectURL = () => {};
        const wrapper = mount(router(<ExtensionForm onSent={onSent} />));
        await settle(wrapper);
        const pick = name => wrapper.find('input[type="file"]').at(1)
            .simulate('change', {target: {files: [{name}]}});
        pick('broken.png');
        await settle(wrapper);
        expect(wrapper.text()).toContain('That image could not be opened.');
        pick('banner.png');
        await settle(wrapper);
        wrapper.find('input[type="file"]').at(0)
            .simulate('change', {target: {files: [{name: 'clock.js', size: 9, text: () => Promise.resolve('let a = 1;')}]}});
        await settle(wrapper);
        wrapper.find('form').simulate('submit');
        await settle(wrapper);
        expect(api.setExtensionBanner).toHaveBeenCalledWith('clock-2', {name: 'banner.png'});
        expect(onSent).toHaveBeenCalledWith({bannerFailed: true});
    });

    test.each([
        ['ada', 'session', 1],
        ['ada', 'refreshed', 1],
        ['bob', 'other', 0],
        [null, null, 0]
    ])('only uploads the banner for the submitting account after navigation (%s, %s)', async (username, session, uploads) => {
        global.URL.createObjectURL = () => 'blob:banner';
        global.URL.revokeObjectURL = () => {};
        const onSent = jest.fn();
        const wrapper = mount(router(
            <ExtensionForm
                extension={{...CLOCK, draft: {source: 'code()'}}}
                onSent={onSent}
            />
        ));
        await settle(wrapper);
        wrapper.find('input[type="file"]').at(1)
            .simulate('change', {target: {files: [{name: 'banner.png'}]}});
        await settle(wrapper);
        api.submitExtensionVersion.mockResolvedValue({extension: CLOCK});
        api.setExtensionBanner.mockResolvedValue({});
        api.loadSession.mockReturnValue('session');
        wrapper.find('form').simulate('submit');
        wrapper.unmount();
        api.loadSession.mockReturnValue(session);
        identityState.mockReturnValueOnce({user: username ? {username} : null});
        await act(() => new Promise(resolve => setTimeout(resolve, 0)));
        expect(api.setExtensionBanner).toHaveBeenCalledTimes(uploads);
        expect(onSent).not.toHaveBeenCalled();
    });

    test('nothing can be sent once the day is used up', async () => {
        api.myExtensions.mockResolvedValue({extensions: [], submissions: {limit: 5, left: 0, resets: Date.now() + 1000}});
        const wrapper = mount(router(<ExtensionForm onSent={jest.fn()} />));
        await settle(wrapper);
        expect(wrapper.find('button[type="submit"]').prop('disabled')).toBe(true);
    });
});

describe('owner review history', () => {
    const attempts = [
        {version: '1.1', status: 'withdrawn', created: 3, submission: 'third'},
        {version: '1.1', status: 'denied', reason: 'Explain the request.', created: 2, submission: 'second'},
        {...VERSIONS[0], submission: 'first'}
    ];
    const view = async (path = '/extensions?tab=mine&review=clock&submission=second') => {
        api.extension.mockResolvedValue({extension: CLOCK, own: true, versions: attempts});
        const wrapper = mount(router(<Extensions />, path), {attachTo: document.body.appendChild(document.createElement('div'))});
        await settle(wrapper);
        return wrapper;
    };
    beforeEach(() => {
        mockUser = {username: 'Ada'};
    });
    test('links feedback to the matching attempt and refreshes pending actions', async () => {
        const wrapper = await view();
        expect(wrapper.find('li[aria-current=true]').text()).toContain('Explain the request.');
        expect(wrapper.find('a[href*="revision="]')).toHaveLength(3);
        api.extension.mockResolvedValue({extension: CLOCK,
            own: true,
            versions: [
                {...attempts[0], status: 'queued', retryAt: 10000}, attempts[1]
            ]});
        wrapper.find('button').filterWhere(button => button.text() === 'Refresh')
            .simulate('click');
        await settle(wrapper);
        expect(wrapper.text()).toContain('Retry scheduled');
        expect(wrapper.find('a[href*="revision="]')).toHaveLength(0);
        wrapper.find('button').filterWhere(button => button.text() === 'Withdraw')
            .simulate('click');
        api.removeExtensionVersion.mockResolvedValue({});
        await act(async () => [...document.querySelectorAll('[role="dialog"] button')].pop().click());
        await settle(wrapper);
        expect(api.removeExtensionVersion).toHaveBeenCalledWith('clock', '1.1', 'third', true);
        wrapper.unmount();
    });
    test.each(['', '&revision=old'])('suggests a version above retired releases after a rollback (%s)', async revision => {
        api.submissionDraft.mockResolvedValue({draft: {source: 'old()', reason: 'Outdated'}});
        api.extension.mockResolvedValue({
            extension: {...CLOCK, version: '1.9'},
            own: true,
            versions: [
                {version: '1.9', status: 'published'},
                {version: '1.10', status: 'retired'},
                {version: '2.0', status: 'denied'}
            ]
        });
        const wrapper = mount(router(<Extensions />, `/extensions?tab=publish&update=clock${revision}`));
        await settle(wrapper);
        expect(wrapper.find('input[inputMode="decimal"]').prop('value')).toBe('1.11');
        wrapper.unmount();
    });
    test('only the author can manage reviews, even when the API shows admin history', async () => {
        mockUser = {username: 'mist', isAdmin: true};
        const wrapper = await view();
        expect(wrapper.text()).toContain('Only the owner');
        expect(wrapper.text()).not.toContain('Explain the request.');
        expect(wrapper.find('a[href*="revision="]')).toHaveLength(0);
        expect(wrapper.text()).not.toContain('Edit release notes');
        wrapper.unmount();
    });
    test('edits notes by submission without changing published code', async () => {
        const wrapper = await view();
        api.updateVersionNotes.mockResolvedValue({notes: 'Corrected'});
        wrapper.find('button').filterWhere(button => button.text() === 'Edit release notes')
            .simulate('click');
        wrapper.find('textarea').simulate('change', {target: {value: 'Corrected'}});
        await act(async () => [...document.querySelectorAll('[role="dialog"] button')].pop().click());
        await settle(wrapper);
        expect(api.updateVersionNotes).toHaveBeenCalledWith('clock', 'first', 'Corrected');
        expect(wrapper.text()).toContain('Corrected');
        expect(api.submitExtensionVersion).not.toHaveBeenCalled();
        wrapper.unmount();
    });
    test('resubmits a private draft with a fixed block ID and clears it on account change', async () => {
        api.submissionDraft.mockResolvedValue({draft: {source: 'private()', reason: 'Fix this', version: '1.2', name: 'Clock 2'}});
        const wrapper = await view('/extensions?tab=publish&update=clock&revision=second');
        expect(api.submissionDraft).toHaveBeenCalledWith('clock', 'second');
        expect(wrapper.text()).toContain('Fix this');
        expect(wrapper.find('textarea').last()
            .prop('value')).toBe('private()');
        wrapper.find('textarea').last()
            .simulate('change', {target: {value: 'revised()'}});
        api.submitExtensionVersion.mockRejectedValue(new Error('Try again'));
        wrapper.find('form').simulate('submit');
        await settle(wrapper);
        expect(api.submitExtensionVersion).toHaveBeenCalledWith('clock', expect.objectContaining({
            name: 'Clock 2', blockId: 'clock', source: 'revised()', version: '1.2'
        }));
        expect(api.submitExtensionVersion.mock.calls[0][1]).not.toHaveProperty('reason');
        mockUser = {username: 'bob'};
        wrapper.setProps({children: <Extensions />});
        expect(wrapper.find('textarea')).toHaveLength(0);
        await settle(wrapper);
        expect(wrapper.text()).not.toContain('Fix this');
        wrapper.unmount();
    });
});
