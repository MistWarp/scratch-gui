/* eslint-disable max-len */
import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';
import {MemoryRouter, Route, Routes} from 'react-router-dom';
import api from '../../src/community/api';
import ExtensionForm from '../../src/community/components/extensions/ExtensionForm.jsx';
import MyExtensions, {stateOf} from '../../src/community/components/extensions/MyExtensions.jsx';
import Extension from '../../src/community/pages/Extension.jsx';

let mockUser = null;
jest.mock('../../src/community/UserContext.jsx', () => ({useUser: () => ({user: mockUser, login: jest.fn()})}));
jest.mock('../../src/community/api', () => ({
    __esModule: true,
    default: {
        extension: jest.fn(),
        myExtensions: jest.fn(),
        setExtensionListed: jest.fn(),
        submitExtension: jest.fn(),
        submitExtensionVersion: jest.fn(),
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
    ));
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

describe('own extensions', () => {
    test('says where each one stands', () => {
        expect(stateOf({status: 'pending', newest: {status: 'reviewing'}})).toBe('checking');
        expect(stateOf({status: 'published', newest: {status: 'denied'}})).toBe('denied');
        expect(stateOf({status: 'removed', newest: {status: 'withdrawn'}})).toBe('removed');
        expect(stateOf({status: 'unlisted', newest: {status: 'published'}})).toBe('hidden');
        expect(stateOf({status: 'published', newest: {status: 'published'}})).toBe('published');
    });

    test('shows the reason for a denial and withdraws one that was never published', async () => {
        api.myExtensions.mockResolvedValue({extensions: [{
            ...CLOCK, status: 'pending', version: '', newest: {status: 'denied', version: '1.0', reason: 'It sends tokens away.'}
        }]});
        api.setExtensionListed.mockResolvedValue({});
        const wrapper = mount(router(<MyExtensions />));
        await settle(wrapper);
        expect(wrapper.text()).toContain('It sends tokens away.');
        wrapper.find('button').simulate('click');
        await settle(wrapper);
        expect(api.setExtensionListed.mock.calls[0][0]).toBe('clock');
        expect(api.setExtensionListed.mock.calls[0][1]).toBeFalsy();
    });
});

describe('sending an extension', () => {
    const chooseFile = async wrapper => {
        const source = 'class A { getInfo() { return {id: "clock", name: "Clock"}; } }';
        wrapper.find('input[type="file"]').simulate('change', {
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

    test('nothing can be sent once the day is used up', async () => {
        api.myExtensions.mockResolvedValue({extensions: [], submissions: {limit: 5, left: 0, resets: Date.now() + 1000}});
        const wrapper = mount(router(<ExtensionForm onSent={jest.fn()} />));
        await settle(wrapper);
        expect(wrapper.find('button[type="submit"]').prop('disabled')).toBe(true);
    });
});
