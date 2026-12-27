import React from 'react';
import {act} from 'react-dom/test-utils';
import {IntlProvider} from 'react-intl';
import {mount} from 'enzyme';
import EventEmitter from 'events';
import {ExtensionLibrary, fetchLibrary} from '../../../src/containers/extension-library.jsx';
import {request} from '../../../src/lib/community/api.js';
import {canLockEditor} from '../../../src/lib/locked-editor.js';
import {PROJECT_CODE, extensionAccess} from '../../../src/modules/extension-access';

jest.mock('../../../src/containers/windowed-modal.jsx', () => ({children}) => children);
jest.mock('../../../src/lib/extension-dev/actions.js', () => ({
    openExtension: jest.fn(),
    openRemoveExtensions: jest.fn()
}));
jest.mock('../../../src/lib/locked-editor.js', () => ({
    canLockEditor: jest.fn(() => false), lockedGuest: () => null
}));
jest.mock('../../../src/lib/community/api.js', () => ({request: jest.fn()}));

const STUDENT_KEY = 'mw:classroom-student';
const address = version => `https://api.mistwarp.org/v1/extensions/clock/${version}/clock.js`;
const CLOCK = {
    id: 'clock',
    blockId: 'clock',
    name: 'Clock',
    description: 'Tells the time',
    author: 'ada',
    version: '1.1',
    url: address('1.1'),
    image: '',
    tags: [],
    permissions: ['network', 'unknown'],
    votes: 2,
    voted: false,
    projects: 3,
    updated: 1
};
const TW = {extensions: [{id: 'tw-test', name: 'TW Test', slug: 'tw-test'}]};
const MISTIUM = {extensions: [{id: 'fast', name: 'Fast', featured: true}]};

const answers = routes => {
    global.fetch = jest.fn(url => {
        const key = Object.keys(routes).find(host => String(url).includes(host));
        const body = routes[key];
        return Promise.resolve({
            ok: Boolean(body),
            status: body ? 200 : 503,
            json: () => Promise.resolve(body),
            text: () => Promise.resolve(body)
        });
    });
};

const storeAnswers = path => {
    if (path.startsWith('/extensions?')) return Promise.resolve({total: 1, extensions: [CLOCK]});
    if (path.endsWith('/vote')) return Promise.resolve({votes: 3, voted: true});
    return Promise.resolve({
        extension: CLOCK, versions: [{version: '1.1', notes: 'Faster', status: 'published', decided: 1000}]
    });
};

beforeEach(() => {
    Element.prototype.scrollIntoView = jest.fn();
    localStorage.clear();
    request.mockReset();
    request.mockImplementation(storeAnswers);
    answers({'turbowarp.org': TW, 'mistium.com': MISTIUM, '/1.1/clock.js': 'new code'});
});

afterEach(() => {
    delete global.fetch;
});

describe('loading the lists', () => {
    const ids = async () => (await fetchLibrary()).items.map(item => item.extensionId);

    test('lists TurboWarp and the store without asking the old gallery', async () => {
        expect(await ids()).toEqual(['tw-test', 'clock']);
        expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    test('falls back to the old gallery when the store is down', async () => {
        request.mockRejectedValue(new Error('down'));
        expect(await ids()).toEqual(['tw-test', 'fast']);
    });

    test('class accounts never see the store', async () => {
        localStorage.setItem(STUDENT_KEY, '1');
        expect(await ids()).toEqual(['tw-test', 'fast']);
        expect(request).not.toHaveBeenCalled();
    });

    test('keeps TurboWarp extensions when everything else fails', async () => {
        request.mockRejectedValue(new Error('down'));
        answers({'turbowarp.org': TW});
        expect(await ids()).toEqual(['tw-test']);
    });

    test('says whether every list arrived', async () => {
        expect((await fetchLibrary()).complete).toBe(true);
        request.mockRejectedValue(new Error('down'));
        expect((await fetchLibrary()).complete).toBe(false);
        answers({});
        expect(await fetchLibrary()).toEqual({complete: false, items: []});
    });

    test('hands over each list as soon as it arrives', async () => {
        const parts = [];
        await fetchLibrary('en', part => parts.push(part.map(item => item.extensionId)));
        expect(parts.sort()).toEqual([['clock'], ['tw-test']]);
    });
});

const makeVm = entries => {
    const runtime = new EventEmitter();
    runtime._blockInfo = [];
    runtime.targets = [];
    const extensionManager = {
        isCoreExtension: () => false,
        isExtensionLoaded: id => entries.some(entry => entry.id === id),
        projectCodeAllowed: false,
        setProjectCodeAllowed: jest.fn(allowed => {
            extensionManager.projectCodeAllowed = allowed;
        }),
        getExtensionEntries: () => [...entries],
        getExtensionURLs: () => Object.fromEntries(entries.map(entry => [entry.id, entry.url])),
        getExtensionMode: () => 'unsandboxed',
        getExtensionSource: () => Promise.resolve('old code'),
        loadExtensionURL: jest.fn(url => {
            entries.push(url === address('1.1') ? {id: 'clock', url, kind: 'url', status: 'loaded', name: 'Clock'} :
                {id: url, url: null, kind: 'builtin', status: 'loaded', name: url});
            return Promise.resolve();
        }),
        reloadExtension: jest.fn(async (id, source, {confirm, url}) => {
            const agreed = await confirm({removed: ['clock_now'], changed: [], details: {}});
            if (!agreed) throw new Error('The reload was cancelled.');
            entries.find(entry => entry.id === id).url = url;
            return {ids: [id], removed: [], added: [], changed: []};
        })
    };
    return {extensionManager, runtime};
};

const settle = async wrapper => {
    await act(() => new Promise(resolve => setTimeout(resolve, 5)));
    wrapper.update();
};

const translated = locale => new IntlProvider({locale, messages: {}}, {}).getChildContext().intl;

const openWindow = async (vm, props = {}, options = {}) => {
    const handlers = {dispatch: jest.fn(), onOpenCustomExtensionModal: jest.fn(), onRequestClose: jest.fn()};
    const intl = translated('en');
    const wrapper = mount(
        <IntlProvider
            key="en"
            locale="en"
        >
            <ExtensionLibrary
                intl={intl}
                vm={vm}
                {...handlers}
                {...props}
            />
        </IntlProvider>,
        options
    );
    await settle(wrapper);
    return {wrapper, handlers};
};

const button = (wrapper, label) => wrapper.find('button')
    .filterWhere(node => node.text() === label || node.prop('aria-label') === label)
    .first();
const press = async (wrapper, label) => {
    button(wrapper, label).simulate('click');
    await settle(wrapper);
};
const search = async (wrapper, value) => {
    wrapper.find('input').simulate('change', {target: {value}});
    await settle(wrapper);
};
const option = (wrapper, name, group = '') => wrapper.find(`ul[id^="extension-group-${group}"] li[role="option"]`)
    .filterWhere(node => node.find('strong').text() === name)
    .first();
const choose = async (wrapper, name, group) => {
    option(wrapper, name, group).simulate('click');
    await settle(wrapper);
};
const type = async (wrapper, key) => {
    wrapper.find('input').simulate('keydown', {key});
    await settle(wrapper);
};
const shown = wrapper => wrapper.find('h2').last()
    .text();
const breakBlocks = vm => {
    vm.runtime.targets = [{
        isOriginal: true,
        getName: () => 'Cat',
        blocks: {_blocks: {a: {opcode: 'clock_now'}, b: {opcode: 'clock_now'}}}
    }];
};
const gate = () => {
    let open;
    const opened = new Promise(resolve => {
        open = resolve;
    });
    return {open, opened};
};
const OLD_CLOCK = () => ({id: 'clock', url: address('1.0'), kind: 'url', status: 'loaded', name: 'Clock'});

describe('the extension window', () => {
    test('adds the chosen extension and lists it under the project', async () => {
        const vm = makeVm([]);
        const {wrapper} = await openWindow(vm);
        expect(shown(wrapper)).toBe('Music');
        await choose(wrapper, 'Clock');
        await press(wrapper, 'Add to project');
        expect(vm.extensionManager.loadExtensionURL).toHaveBeenCalledWith(address('1.1'));
        expect(button(wrapper, 'Add to project').exists()).toBe(false);
        expect(option(wrapper, 'Clock', 'project').exists()).toBe(true);
        expect(wrapper.find('[aria-label="Clock is in this project"]')).toHaveLength(2);
        expect(shown(wrapper)).toBe('Clock');
    });

    describe('Patching', () => {
        const PATCHING = () => ({id: 'patching', url: null, kind: 'builtin', status: 'loaded', name: 'Patching'});
        const add = async (entries, props) => {
            const vm = makeVm(entries);
            const opened = await openWindow(vm, props);
            await search(opened.wrapper, 'patching');
            await press(opened.wrapper, 'Add to project');
            return {vm, ...opened};
        };

        test('turns JavaScript on, also when it is loaded but off', async () => {
            const {vm, wrapper} = await add([PATCHING()]);
            expect(vm.extensionManager.setProjectCodeAllowed).toHaveBeenCalledWith(true);
            expect(vm.extensionManager.loadExtensionURL).not.toHaveBeenCalled();
            expect(button(wrapper, 'Add to project').exists()).toBe(false);
        });

        test('stays off and waits for the notice in a live session', async () => {
            const {vm} = await add([], {collaborating: true});
            expect(vm.extensionManager.setProjectCodeAllowed).not.toHaveBeenCalled();
            expect(extensionAccess(vm).isWithheld(PROJECT_CODE)).toBe(true);
            expect(vm.extensionManager.loadExtensionURL).toHaveBeenCalledWith('patching');
        });

        test('is left to the locked editor where there is one, and closes the window', async () => {
            canLockEditor.mockReturnValueOnce(true);
            const {handlers, vm} = await add([]);
            expect(extensionAccess(vm).isWithheld(PROJECT_CODE)).toBe(true);
            expect(vm.extensionManager.setProjectCodeAllowed).not.toHaveBeenCalled();
            expect(vm.extensionManager.loadExtensionURL).not.toHaveBeenCalled();
            expect(handlers.onRequestClose).toHaveBeenCalled();
        });
    });

    test('a store extension that runs project code is left to the locked editor', async () => {
        const url = address('1.1');
        request.mockImplementation(path => (path.startsWith('/extensions?') ? storeAnswers(path) : Promise.resolve({
            extension: CLOCK, versions: [{version: '1.1', permissions: ['runs-code'], status: 'published'}]
        })));
        canLockEditor.mockReturnValueOnce(true);
        const vm = makeVm([]);
        const {handlers, wrapper} = await openWindow(vm);
        await choose(wrapper, 'Clock');
        await press(wrapper, 'Add to project');
        expect(extensionAccess(vm).withheld()).toEqual([{url, name: 'Clock', fromLink: false, isNew: true}]);
        expect(vm.extensionManager.loadExtensionURL).not.toHaveBeenCalled();
        expect(handlers.onRequestClose).toHaveBeenCalled();
    });

    test('the arrow keys and Enter are enough to find and add one', async () => {
        const vm = makeVm([]);
        const {wrapper, handlers} = await openWindow(vm);
        const options = wrapper.find('#extension-group-scratch li').length;
        for (let index = 0; index < options; index++) await type(wrapper, 'ArrowDown');
        expect(wrapper.find('#extension-group-scratch li').length).toBeGreaterThan(options);
        const active = wrapper.find('input').prop('aria-activedescendant');
        expect(wrapper.find('li[aria-selected=true]').prop('id')).toBe(active);
        await search(wrapper, 'clock');
        expect(shown(wrapper)).toBe('Clock');
        wrapper.getDOMNode().ownerDocument.defaultView.Element.prototype.getClientRects = () => [1];
        await type(wrapper, 'Enter');
        expect(vm.extensionManager.loadExtensionURL).toHaveBeenCalledWith(address('1.1'));
        await type(wrapper, 'Enter');
        expect(handlers.onRequestClose).toHaveBeenCalled();
    });

    test('the grid adds with one press, opens details and is remembered', async () => {
        const vm = makeVm([]);
        const place = document.body.appendChild(document.createElement('div'));
        const {wrapper} = await openWindow(vm, {}, {attachTo: place});
        await press(wrapper, 'Show as a grid');
        expect(wrapper.find('li[role="option"]').exists()).toBe(false);
        await press(wrapper, 'Add Clock');
        expect(vm.extensionManager.loadExtensionURL).toHaveBeenCalledWith(address('1.1'));
        expect(button(wrapper, 'Add Clock').exists()).toBe(false);
        expect(document.activeElement.textContent).toBe('Clock');
        await search(wrapper, 'pen');
        expect(wrapper.find('[data-extension-card]').first()
            .text()).toBe('Pen');
        await type(wrapper, 'Enter');
        expect(shown(wrapper)).toBe('Pen');
        wrapper.unmount();
        const again = await openWindow(makeVm([]));
        expect(button(again.wrapper, 'Show as a list').exists()).toBe(true);
    });

    test('keyboard focus moves to the action that replaces the pressed one', async () => {
        const place = document.body.appendChild(document.createElement('div'));
        const {wrapper} = await openWindow(makeVm([]), {}, {attachTo: place});
        const add = button(wrapper, 'Add to project');
        add.getDOMNode().focus();
        await press(wrapper, 'Add to project');
        expect(document.activeElement.textContent).toBe('Show blocks');
        wrapper.unmount();
        place.remove();
    });

    test('keys pressed on a list item go on from the search field', async () => {
        const place = document.body.appendChild(document.createElement('div'));
        const {wrapper} = await openWindow(makeVm([]), {}, {attachTo: place});
        const item = option(wrapper, 'Music');
        item.getDOMNode().focus();
        item.simulate('keydown', {key: 'ArrowDown'});
        await settle(wrapper);
        expect(shown(wrapper)).toBe('Pen');
        expect(document.activeElement).toBe(wrapper.find('input').getDOMNode());
        wrapper.unmount();
        place.remove();
    });

    test('says why an extension could not be added', async () => {
        const vm = makeVm([]);
        vm.extensionManager.loadExtensionURL.mockRejectedValue(new Error('load failed'));
        const {wrapper} = await openWindow(vm);
        await choose(wrapper, 'Pen');
        await press(wrapper, 'Add to project');
        expect(vm.extensionManager.loadExtensionURL).toHaveBeenCalledWith('pen');
        expect(wrapper.find('[role="alert"]').text()).toContain('Pen couldn\'t be added: load failed');
        expect(button(wrapper, 'Add to project').prop('disabled')).toBe(false);
    });

    test('a failure after the window closed shows an alert in the editor', async () => {
        const vm = makeVm([]);
        const {open, opened} = gate();
        vm.extensionManager.loadExtensionURL.mockImplementation(() => opened.then(() => {
            throw new Error('load failed');
        }));
        const {wrapper, handlers} = await openWindow(vm);
        await press(wrapper, 'Add to project');
        wrapper.unmount();
        open();
        await opened;
        await new Promise(resolve => setTimeout(resolve, 5));
        expect(handlers.dispatch).toHaveBeenCalledWith(expect.objectContaining({alertId: 'extensionLoadError'}));
    });

    test('the preview shows access and versions, and takes a vote while the extension loads', async () => {
        const vm = makeVm([]);
        const {open, opened} = gate();
        vm.extensionManager.loadExtensionURL.mockReturnValue(opened);
        const {wrapper} = await openWindow(vm, {username: 'bob'});
        await search(wrapper, 'clock');
        await act(() => new Promise(resolve => setTimeout(resolve, 200)));
        wrapper.update();
        expect(wrapper.text()).toContain('Connects to other websites');
        expect(wrapper.text()).toContain('Faster');
        await press(wrapper, 'Add to project');
        await press(wrapper, 'Vote for Clock, 2 votes');
        expect(request).toHaveBeenLastCalledWith('/extensions/clock/vote', {method: 'POST', body: {vote: true}});
        expect(button(wrapper, 'Vote for Clock, 3 votes').prop('aria-pressed')).toBe(true);
        expect(button(wrapper, 'Adding…').exists()).toBe(true);
        open();
        await settle(wrapper);
    });

    test('an update moves the project to the new address', async () => {
        const entries = [OLD_CLOCK()];
        const vm = makeVm(entries);
        const {wrapper} = await openWindow(vm);
        await choose(wrapper, 'Clock', 'project');
        await press(wrapper, 'Update to 1.1');
        expect(vm.extensionManager.reloadExtension.mock.calls[0].slice(0, 2)).toEqual(['clock', 'new code']);
        expect(entries[0].url).toBe(address('1.1'));
        expect(button(wrapper, 'Update to 1.1').exists()).toBe(false);
    });

    test('an update that breaks blocks asks first', async () => {
        const entries = [OLD_CLOCK()];
        const vm = makeVm(entries);
        breakBlocks(vm);
        const {wrapper} = await openWindow(vm);
        await choose(wrapper, 'Clock', 'project');
        await press(wrapper, 'Update to 1.1');
        expect(wrapper.find('[role="alert"]').text()).toContain('changes or drops 2 blocks this project uses: clock.now');
        await press(wrapper, 'Keep this version');
        expect(entries[0].url).toBe(address('1.0'));
        expect(wrapper.find('[role="alert"]').exists()).toBe(false);
        await press(wrapper, 'Update to 1.1');
        await press(wrapper, 'Update anyway');
        expect(entries[0].url).toBe(address('1.1'));
    });

    test('closing the window or opening another project answers no', async () => {
        for (const leave of [
            async ({wrapper}) => wrapper.unmount(),
            async ({vm, wrapper}) => {
                vm.runtime.emit('PROJECT_LOADED');
                await settle(wrapper);
                expect(button(wrapper, 'Update to 1.1').prop('disabled')).toBe(false);
            }
        ]) {
            const vm = makeVm([OLD_CLOCK()]);
            breakBlocks(vm);
            const {wrapper, handlers} = await openWindow(vm);
            await choose(wrapper, 'Clock', 'project');
            await press(wrapper, 'Update to 1.1');
            expect(wrapper.find('[role="alert"]').exists()).toBe(true);
            await leave({vm, wrapper});
            await expect(vm.extensionManager.reloadExtension.mock.results[0].value).rejects.toThrow('cancelled');
            expect(handlers.dispatch).not.toHaveBeenCalled();
        }
    });

    test('collaborators cannot update or remove extensions', async () => {
        const {wrapper} = await openWindow(makeVm([OLD_CLOCK()]), {collaborating: true});
        await choose(wrapper, 'Clock', 'project');
        expect(button(wrapper, 'Show blocks').exists()).toBe(true);
        expect(button(wrapper, 'Update to 1.1').exists()).toBe(false);
        expect(button(wrapper, 'Remove Clock').exists()).toBe(false);
    });

    test('a list that failed is tried again, and only complete lists are remembered', async () => {
        answers({'mistium.com': MISTIUM});
        const {wrapper} = await openWindow(makeVm([]), {intl: translated('de')});
        expect(wrapper.find('[role="alert"]').text()).toContain('Some extensions didn\'t load.');
        expect(option(wrapper, 'Clock').exists()).toBe(true);
        answers({'turbowarp.org': TW});
        await press(wrapper, 'Try again');
        expect(wrapper.find('[role="alert"]').exists()).toBe(false);
        expect(option(wrapper, 'TW Test').exists()).toBe(true);
    });

    test('class accounts cannot load their own extension, and lose store extensions listed before', async () => {
        const first = await openWindow(makeVm([]));
        expect(option(first.wrapper, 'Clock').exists()).toBe(true);
        localStorage.setItem(STUDENT_KEY, '1');
        const {wrapper} = await openWindow(makeVm([OLD_CLOCK()]));
        expect(option(wrapper, 'Pen').exists()).toBe(true);
        expect(option(wrapper, 'Clock', 'community').exists()).toBe(false);
        expect(wrapper.text()).not.toContain('Load from link or file');
        await choose(wrapper, 'Clock', 'project');
        expect(button(wrapper, 'Update to 1.1').exists()).toBe(false);
    });

    test('a search without results still offers loading your own extension', async () => {
        const {wrapper, handlers} = await openWindow(makeVm([]));
        await search(wrapper, 'no extension has this name');
        expect(wrapper.text()).toContain('No extensions match "no extension has this name".');
        await press(wrapper, 'Load from link or file');
        expect(handlers.onOpenCustomExtensionModal).toHaveBeenCalled();
    });
});
