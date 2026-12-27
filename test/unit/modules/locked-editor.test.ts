import {afterEach, beforeEach, describe, expect, jest, test} from '@jest/globals';

import JSZip from '@turbowarp/jszip';
import {
    connectPreview, createLockedEditorHost, createLockedGuest, frameOptions, guestSettings, lockedEditorAddress,
    nameWithSettings, previewSettings, ProjectReadError, readProjectInfo, readSharedSettings, STAYED_IN_PROJECT,
    writeProjectInfo,
    type HostVm, type LockedEditorHost, type LockedGuest, type ProjectFiles
} from '../../../src/modules/locked-editor';
import {approveSize, setSizeQuestion} from '../../../src/modules/project-file';

const largeZip = async (): Promise<ArrayBuffer> => {
    const zip = new JSZip();
    zip.file('project.json', '{}');
    const data = await zip.generateAsync({type: 'arraybuffer'});
    const view = new DataView(data);
    const list = view.getUint32(data.byteLength - 6, true);
    view.setUint32(list + 24, 0x7fffffff, true);
    return data;
};

const flush = async () => {
    for (let index = 0; index < 20; index++) await Promise.resolve();
};

class FakePort {
    other: FakePort | null = null;
    onmessage: ((event: {data: unknown}) => void) | null = null;
    private waiting: unknown[] = [];
    static ignorePing = false;

    postMessage (data: unknown) {
        if (FakePort.ignorePing && (data as {type?: string} | null)?.type === 'ping') return;
        const {other} = this;
        if (!other) return;
        void Promise.resolve().then(() => {
            if (other.onmessage) other.onmessage({data});
            else other.waiting.push(data);
        });
    }

    close () {
        this.other = null;
    }
}

class FakeChannel {
    port1 = new FakePort();
    port2 = new FakePort();

    constructor () {
        this.port1.other = this.port2;
        this.port2.other = this.port1;
    }
}

type Listener = (event: unknown) => void;

const makePage = () => {
    const listeners = new Set<Listener>();
    return {
        addEventListener: (_type: string, listener: Listener) => listeners.add(listener),
        removeEventListener: (_type: string, listener: Listener) => listeners.delete(listener),
        navigator: {},
        document: Object.assign(new EventTarget(), {hidden: false}),
        dispatch: (event: unknown) => {
            for (const listener of [...listeners]) listener(event);
        }
    };
};

const bytes = (value: string) => Uint8Array.from(new TextEncoder().encode(value));
const projectJson = (name = 'first') => bytes(JSON.stringify({targets: [], name}));
const hashOf = (letter: string) => letter.repeat(32);
const md5 = (data: Uint8Array) => hashOf(String.fromCharCode(data[0] ?? 48));

const user = {id: '1', loggedIn: true, name: 'mist', username: 'mist'};
const handover = {
    title: 'Game',
    extensions: ['mw:project-code'],
    sources: {'https://example.com/a.js': 'https://api.mistwarp.org/copy'},
    projectId: 'p1',
    user
};

describe('locked editor', () => {
    let vm: jest.Mocked<HostVm>;
    let interceptor: Parameters<HostVm['addLoadProjectInterceptor']>[0];
    let host: LockedEditorHost;
    const prepareFrame = jest.fn<() => Promise<boolean>>();
    const onProjectInfo = jest.fn();
    let outside: ReturnType<typeof makePage>;
    let framePort: FakePort;
    let frame: HTMLIFrameElement;
    let framePage: ReturnType<typeof makePage> & {parent: unknown; postMessage: (...args: unknown[]) => void};
    let active: boolean;
    let zipped: ArrayBuffer;
    let finishImport: () => void;
    let readSource: jest.MockedFunction<(address: string) => Promise<string | null>>;
    const original = globalThis.MessageChannel;

    const bootGuest = (): LockedGuest => createLockedGuest(framePage as unknown as Window);

    const openProject = async () => {
        host.start(handover, {});
        host.attach(frame);
        const guest = bootGuest();
        await flush();
        await guest.project;
        guest.opened();
        await flush();
        return guest;
    };

    beforeEach(() => {
        globalThis.MessageChannel = FakeChannel as unknown as typeof MessageChannel;
        active = true;
        zipped = new ArrayBuffer(9);
        outside = makePage();
        const inner = makePage();
        framePage = {
            ...inner,
            parent: null,
            postMessage: (data: unknown, _origin: unknown, ports: unknown) => {
                [framePort] = ports as [FakePort];
                inner.dispatch({data, ports, source: framePage.parent});
            }
        };
        framePage.parent = {
            postMessage: (data: unknown) => {
                outside.dispatch({data, source: framePage});
            }
        };
        frame = Object.assign(new EventTarget(), {
            contentWindow: framePage,
            src: 'https://editor.mistwarp.org/editor'
        }) as unknown as HTMLIFrameElement;
        readSource = jest.fn((address: string) => Promise.resolve(`code of ${address}`));
        const fakeVm: unknown = {
            addSprite: jest.fn(() => new Promise(resolve => {
                finishImport = () => {
                    resolve('added');
                };
            })),
            addLoadProjectInterceptor: jest.fn((next: typeof interceptor) => {
                interceptor = next;
                return () => undefined;
            }),
            loadProject: jest.fn((input: ArrayBuffer, options: Record<string, unknown>) => interceptor(input, options,
                () => Promise.resolve())),
            emitLoadProgress: jest.fn(),
            runtime: {emitProjectChanged: jest.fn(), handleProjectLoaded: jest.fn()},
            saveProjectSb3: jest.fn(() => Promise.resolve(new ArrayBuffer(3))),
            saveProjectSb3DontZip: jest.fn((): ProjectFiles => ({
                'project.json': projectJson(), [`${hashOf('a')}.svg`]: bytes('a-original')
            })),
            stopAll: jest.fn()
        };
        vm = fakeVm as jest.Mocked<HostVm>;
        prepareFrame.mockReset().mockResolvedValue(true);
        onProjectInfo.mockClear();
        host = createLockedEditorHost({
            vm,
            prepareFrame,
            onProjectInfo,
            md5,
            host: outside as unknown as Window,
            isUserActive: () => active,
            readSource,
            timeout: 50,
            zip: () => Promise.resolve(zipped)
        });
    });

    afterEach(() => {
        host.close();
        FakePort.ignorePing = false;
        globalThis.MessageChannel = original;
    });

    test('a preview opens one extension without an account, and answers for a missing one', async () => {
        const onPhase = jest.fn();
        const stop = connectPreview(frame, 'https://example.com/a.js', onPhase, outside as unknown as Window);
        const guest = bootGuest();
        await flush();
        const {extensions, user: nobody} = await guest.project;
        expect(extensions).toEqual(['https://example.com/a.js']);
        expect(nobody).toMatchObject({loggedIn: false, name: '', username: ''});
        guest.opened();
        await flush();
        expect(onPhase).toHaveBeenLastCalledWith('open', '');
        guest.failed(new Error('No blocks'));
        await flush();
        expect(onPhase).toHaveBeenLastCalledWith('failed', expect.stringContaining('No blocks'));
        stop();
    });

    test('a preview that reloads itself counts as failed, and other windows are ignored', async () => {
        const onPhase = jest.fn();
        const stop = connectPreview(frame, 'https://example.com/a.js', onPhase, outside as unknown as Window);
        outside.dispatch({data: {type: 'mw:locked-editor-ready'}, source: {}});
        bootGuest();
        await flush();
        expect(onPhase).not.toHaveBeenCalled();
        bootGuest();
        await flush();
        expect(onPhase).toHaveBeenCalledWith('failed', '');
        stop();
    });

    test('a preview gets the look and language of the site and nothing else', () => {
        const stored: Record<string, string> = {
            'mw:rotur-token': 'secret', 'tw:addons': '{}', 'tw:language': 'de', 'tw:theme': 'dark'
        };
        const settings = previewSettings({readString: key => stored[key] ?? null});
        expect(settings).toMatchObject({'tw:language': 'de', 'tw:theme': 'dark'});
        expect(settings).not.toHaveProperty(['mw:rotur-token']);
        expect(settings).not.toHaveProperty(['tw:addons']);
    });

    test('hands the project over and runs commands inside', async () => {
        host.start(handover, {});
        expect(vm.stopAll).toHaveBeenCalled();
        host.attach(frame);
        const guest = bootGuest();
        const onRun = jest.fn();
        guest.onRun(onRun);
        const opened = await guest.project;
        expect(opened).toMatchObject({title: 'Game', extensions: ['mw:project-code'], projectId: 'p1', user});
        expect(host.getState().phase).toBe('starting');
        guest.opened();
        await flush();
        expect(host.getState().phase).toBe('open');
        expect(host.run('shortcut', 'undo')).toBe(true);
        await flush();
        expect(onRun).toHaveBeenCalledWith('shortcut', 'undo');
    });

    test('does nothing for a project that is not locked', async () => {
        expect(host.isLocked()).toBe(false);
        expect(host.run('shortcut', 'undo')).toBe(false);
        await host.refresh();
        expect(host.files()).toBeNull();
        expect(host.picture()).toBeNull();
    });

    describe('opening directly in the frame', () => {
        const next = jest.fn<() => Promise<unknown>>();
        const start = async (input: unknown) => {
            const loading = interceptor(input, {}, next);
            await flush();
            host.start(handover, {});
            const detach = host.attach(frame);
            const guest = bootGuest();
            await guest.project;
            return {loading, guest, detach};
        };

        beforeEach(() => {
            next.mockClear();
            host.isolate();
        });

        afterEach(() => {
            expect(next).not.toHaveBeenCalled();
            expect(vm.saveProjectSb3).not.toHaveBeenCalled();
            expect(vm.saveProjectSb3DontZip).not.toHaveBeenCalled();
        });

        test('the page gets the runtime settings from the file, including unlimited clones', async () => {
            const {loading, guest} = await start(projectJson());
            const settings = {
                framerate: 60,
                interpolation: true,
                highQualityPen: true,
                runtimeOptions: {
                    maxClones: Infinity,
                    fencing: false,
                    miscLimits: false,
                    caseSensitiveLists: true,
                    realLayerIndexes: true
                },
                compilerOptions: {enabled: false, warpTimer: true}
            };
            guest.opened(writeProjectInfo({options: settings, width: 480, height: 360, theme: null}));
            await loading;
            expect(onProjectInfo).toHaveBeenCalledWith(expect.objectContaining({options: settings}));
        });

        test('unrecognized, negative or malformed frame settings never become runtime options', () => {
            const info = JSON.stringify({options: {
                framerate: -2,
                interpolation: 'on',
                compilerOptions: {enabled: 0},
                runtimeOptions: {maxClones: -10, fencing: 'false', x: true}
            }});
            expect(readProjectInfo(info, null).options).toEqual(readProjectInfo('', null).options);
        });

        test('uses the original cloud identity even when an extension supplies different details', async () => {
            const {guest, loading} = await start(projectJson());
            const meta = {cloudId: 'a'.repeat(20), author: {username: 'Original'}};
            const later = {cloudId: 'b'.repeat(20), author: {username: 'Changed'}};
            guest.metadata(JSON.stringify(meta));
            guest.metadata(JSON.stringify(later));
            await flush();
            expect(onProjectInfo).not.toHaveBeenCalled();
            guest.opened(JSON.stringify({meta: later, width: 640, height: 360}));
            await loading;
            expect(onProjectInfo).toHaveBeenCalledWith(expect.objectContaining({meta, width: 640, height: 360}));
            expect(onProjectInfo).toHaveBeenCalledTimes(1);
        });

        test('never takes missing author or cloud details from the opened message', async () => {
            const {guest, loading} = await start(projectJson());
            guest.opened(JSON.stringify({meta: {cloudId: 'later'}}));
            await loading;
            expect(onProjectInfo).toHaveBeenCalledWith(expect.objectContaining({meta: {}}));
        });

        test('keeps the open project running when a new frame cannot start', async () => {
            const {guest, loading} = await start(projectJson());
            guest.opened();
            await loading;
            const {generation} = host.getState();
            expect(prepareFrame).not.toHaveBeenCalled();
            prepareFrame.mockResolvedValue(false);
            await expect(interceptor(projectJson('second'), {}, next)).rejects.toThrow('not responding');
            expect(host.getState()).toMatchObject({generation, phase: 'open', busy: false});
            expect(host.run('shortcut', 'greenFlag')).toBe(true);
        });

        test('a second document load disconnects even if the new page never reports ready', async () => {
            const {guest, loading} = await start(projectJson());
            frame.dispatchEvent(new Event('load'));
            guest.opened();
            await loading;
            expect(host.getState().phase).toBe('open');
            frame.dispatchEvent(new Event('load'));
            expect(host.getState().phase).toBe('stopped');
            guest.opened();
            await flush();
            expect(host.getState().phase).toBe('stopped');
        });

        test('a frame already waiting for a project connects just once on approval', async () => {
            const guest = bootGuest();
            host.attach(frame, true);
            const received = jest.fn();
            void guest.project.then(received);
            await flush();
            expect(received).not.toHaveBeenCalled();
            const loading = interceptor(projectJson(), {}, next);
            await flush();
            expect(received).not.toHaveBeenCalled();
            host.start(handover, {});
            await guest.project;
            guest.opened();
            await loading;
            expect(received).toHaveBeenCalledTimes(1);
            expect(host.getState().phase).toBe('open');
        });

        test('a connected editor can prepare storage while waiting for approved sources', async () => {
            let provide: (text: string) => void = () => undefined;
            readSource.mockReturnValueOnce(new Promise(resolve => {
                provide = resolve;
            }));
            host.attach(frame);
            const guest = bootGuest();
            const served = jest.fn();
            const received = jest.fn();
            void guest.connected.then(served);
            void guest.project.then(received);
            const loading = interceptor(projectJson(), {}, next);
            await flush();
            expect(served).not.toHaveBeenCalled();
            host.start(handover, {});
            await guest.connected;
            expect(served).toHaveBeenCalledTimes(1);
            expect(received).not.toHaveBeenCalled();
            provide('extension');
            await guest.project;
            guest.opened();
            await loading;
            expect(received).toHaveBeenCalledTimes(1);
        });

        test.each([false, true])('a page without an editor offers another try, preloaded %s', async loaded => {
            jest.useFakeTimers();
            try {
                host.attach(frame, false, loaded);
                const input = projectJson();
                const loading = interceptor(input, {}, next);
                await flush();
                host.start(handover, {});
                if (!loaded) frame.dispatchEvent(new Event('load'));
                await Promise.all([
                    expect(loading).rejects.toThrow('not responding'),
                    jest.advanceTimersByTimeAsync(4000)
                ]);
                expect(host.getState().phase).toBe('stopped');
                host.reopen();
                host.attach(frame);
                frame.dispatchEvent(new Event('load'));
                const guest = bootGuest();
                expect(new Uint8Array((await guest.project).project)).toEqual(input);
                await jest.advanceTimersByTimeAsync(4000);
                expect(host.getState().phase).toBe('starting');
                guest.opened();
                await flush();
                expect(host.getState().phase).toBe('open');
            } finally {
                jest.useRealTimers();
            }
        });

        test('the starter page can wait for a slow editor download before opening the project', async () => {
            jest.useFakeTimers();
            try {
                frame.src = 'blob:https://editor.mistwarp.org/editor';
                host.attach(frame, false, true);
                const loading = interceptor(projectJson(), {}, next);
                await flush();
                host.start(handover, {});
                await jest.advanceTimersByTimeAsync(90000);
                expect(host.getState().phase).toBe('starting');
                const guest = bootGuest();
                await guest.project;
                guest.opened();
                await loading;
                expect(host.getState().phase).toBe('open');
            } finally {
                jest.useRealTimers();
            }
        });

        test.each(['ready', 'unavailable'])('retry forgets a detached %s frame before a fetch', async first => {
            const detach = host.attach(frame, first === 'ready', true);
            if (first === 'unavailable') {
                outside.dispatch({source: framePage, data: {type: 'mw:editor-boot-failed'}});
            }
            detach();
            expect(host.getState().phase).toBe('off');
            const nextFrame = Object.assign(new EventTarget(), {contentWindow: framePage, src: frame.src});
            host.attach(nextFrame as unknown as HTMLIFrameElement);
            const guest = bootGuest();
            nextFrame.dispatchEvent(new Event('load'));
            const loading = interceptor(projectJson(), {}, next);
            await flush();
            host.start(handover, {});
            await flush();
            expect(host.getState().phase).toBe('starting');
            await guest.project;
            guest.opened();
            await loading;
            expect(host.getState().phase).toBe('open');
        });

        test.each([false, true])('an unavailable editor stops promptly, before the project starts %s', async early => {
            const unavailable = {source: framePage, data: {type: 'mw:editor-boot-failed'}};
            host.attach(frame);
            outside.dispatch({...unavailable, source: outside});
            if (early) outside.dispatch(unavailable);
            const input = projectJson();
            const loading = interceptor(input, {}, next);
            await flush();
            host.start(handover, {});
            if (!early) {
                expect(host.getState().phase).toBe('starting');
                outside.dispatch(unavailable);
            }
            await expect(loading).rejects.toThrow('not responding');
            expect(host.getState().phase).toBe('stopped');
            expect(vm.runtime.handleProjectLoaded).not.toHaveBeenCalled();
            host.reopen();
            host.attach(frame);
            const guest = bootGuest();
            expect(new Uint8Array((await guest.project).project)).toEqual(input);
            guest.opened();
            await flush();
            outside.dispatch(unavailable);
            expect(host.getState().phase).toBe('open');
        });

        test('only forwards bounded progress in order until the frame opens', async () => {
            const report = jest.fn();
            const unsubscribe = host.onProgress(report);
            const {guest, loading} = await start(projectJson());
            const publish = (progress: unknown) => {
                framePort.postMessage({type: 'progress', progress});
            };
            const count = {stage: 'download', loaded: 1, total: 5};
            publish(null);
            publish({...count, stage: 'other'});
            publish({...count, loaded: -1});
            publish({...count, loaded: 6});
            publish({...count, total: 1.5});
            publish({...count, total: Infinity});
            publish({...count, total: 10000001});
            publish({...count, total: 0, loaded: 0});
            publish({...count, total: '5'});
            publish({...count, stage: 'parsing', total: Number.MAX_SAFE_INTEGER});
            await flush();
            expect(report).not.toHaveBeenCalled();
            guest.progress('building');
            publish({...count, message: 'unused'});
            publish({...count, loaded: 0});
            publish({...count, loaded: 2, total: 4});
            publish(count);
            publish({...count, stage: 'parsing'});
            await flush();
            expect(report.mock.calls).toEqual([[{stage: 'building', loaded: 0, total: 0}], [count]]);
            const later = jest.fn();
            const stop = host.onProgress(later);
            expect(later).toHaveBeenCalledWith(count);
            unsubscribe();
            guest.progress('prepare', 4, 6);
            await flush();
            expect(later).toHaveBeenLastCalledWith({stage: 'prepare', loaded: 4, total: 6});
            expect(report).toHaveBeenCalledTimes(2);
            guest.opened();
            await loading;
            publish({stage: 'installing', loaded: 1, total: 1});
            await flush();
            expect(later).toHaveBeenCalledTimes(2);
            stop();
        });

        test('continues when Scratch 2 discovers more files as it loads', async () => {
            jest.useFakeTimers();
            try {
                const {guest, loading} = await start(projectJson());
                const report = jest.fn();
                host.onProgress(report);
                guest.assetProgress(0, 1);
                jest.advanceTimersByTime(100);
                guest.assetProgress(0, 6);
                jest.advanceTimersByTime(280000);
                guest.assetProgress(3, 6);
                await flush();
                expect(report.mock.calls).toEqual([
                    [{stage: 'download', loaded: 0, total: 1}],
                    [{stage: 'download', loaded: 0, total: 6}],
                    [{stage: 'download', loaded: 3, total: 6}]
                ]);
                jest.advanceTimersByTime(50000);
                expect(host.getState().phase).toBe('starting');
                guest.opened();
                await loading;
            } finally {
                jest.useRealTimers();
            }
        });

        test('one finished font does not complete the project download', async () => {
            jest.useFakeTimers();
            try {
                const {guest, loading} = await start(projectJson());
                const report = jest.fn();
                host.onProgress(report);
                guest.assetProgress(0, 1);
                guest.assetProgress(1, 1);
                jest.advanceTimersByTime(100);
                guest.assetProgress(1, 12, {phase: 'download', completed: 1, total: 6});
                guest.assetProgress(6, 12, {phase: 'download', completed: 6, total: 6});
                await flush();
                expect(report.mock.calls).toEqual([
                    [{stage: 'download', loaded: 0, total: 1}],
                    [{stage: 'download', loaded: 1, total: 6}],
                    [{stage: 'download', loaded: 6, total: 6}]
                ]);
                guest.opened();
                await loading;
            } finally {
                jest.useRealTimers();
            }
        });

        test('even increasing progress has a deadline, and a retry starts from scratch', async () => {
            jest.useFakeTimers();
            try {
                const {guest, loading} = await start(projectJson());
                for (let step = 1; step <= 4; step++) {
                    jest.advanceTimersByTime(200000);
                    guest.progress('download', step, 6);
                    await flush();
                    expect(host.getState().phase).toBe('starting');
                }
                jest.advanceTimersByTime(100001);
                await expect(loading).rejects.toThrow('not responding');
                expect(host.getState().phase).toBe('stopped');
                host.reopen();
                host.attach(frame);
                const retry = bootGuest();
                await retry.project;
                const report = jest.fn();
                const stop = host.onProgress(report);
                expect(report).not.toHaveBeenCalled();
                retry.progress('parsing', 0, 16);
                await flush();
                expect(report).toHaveBeenCalledWith({stage: 'parsing', loaded: 0, total: 16});
                retry.opened();
                await flush();
                expect(host.getState().phase).toBe('open');
                stop();
            } finally {
                jest.useRealTimers();
            }
        });

        test('a busy frame gets time to finish and a stalled one stops', async () => {
            jest.useFakeTimers();
            try {
                const {guest, loading} = await start(projectJson());
                jest.advanceTimersByTime(280000);
                guest.progress('building');
                await flush();
                jest.advanceTimersByTime(260000);
                expect(host.getState().phase).toBe('starting');
                jest.advanceTimersByTime(41000);
                await expect(loading).rejects.toThrow('not responding');
                expect(host.getState().phase).toBe('stopped');
                host.reopen();
                expect(host.getState().phase).toBe('starting');
                jest.advanceTimersByTime(310000);
                expect(host.getState().phase).toBe('stopped');
            } finally {
                jest.useRealTimers();
            }
        });

        test('keeps the original only for recovery until a full copy replaces it', async () => {
            const input = projectJson();
            const asset = bytes('a-original');
            const name = `${hashOf('a')}.svg`;
            const assetData = {[name]: asset.slice().buffer};
            const loading = interceptor(input, frameOptions({sources: {}, assetData}), next);
            await flush();
            host.start(handover, {});
            host.attach(frame);
            const guest = bootGuest();
            const message = await guest.project;
            expect(new Uint8Array(message.project)).toEqual(input);
            expect(message.assetData).toEqual(assetData);
            guest.opened();
            await loading;
            expect(message.project.byteLength).toBe(0);
            expect(message.assetData).toBeUndefined();
            expect(host.originalFile()).toBe(input.buffer);
            const files = {'project.json': projectJson('edit'), [name]: asset};
            guest.onCollect(() => Promise.resolve({files, picture: null}));
            await host.refresh();
            expect(host.originalFile()).toBeNull();
            host.close();
            host.reopen();
            host.attach(frame);
            const reopened = bootGuest();
            const nextMessage = await reopened.project;
            expect(nextMessage.project).toBe(zipped);
            expect(nextMessage.assetData).toBeUndefined();
            reopened.opened();
            await flush();
        });

        test('edits are copied for recovery without marking a save as done', async () => {
            jest.useFakeTimers();
            try {
                const {guest, loading} = await start(projectJson());
                guest.opened();
                await loading;
                const refreshed = jest.fn();
                const files = {'project.json': projectJson('latest')};
                const collect = jest.fn(() => Promise.resolve({files, picture: null}));
                host.onRefreshed(refreshed);
                guest.onCollect(collect);
                guest.changed();
                guest.changed();
                await flush();
                expect(collect).not.toHaveBeenCalled();
                await jest.advanceTimersByTimeAsync(1600);
                expect(collect).not.toHaveBeenCalled();
                await jest.advanceTimersByTimeAsync(200);
                await flush();
                expect(collect).toHaveBeenCalledTimes(1);
                expect(refreshed).not.toHaveBeenCalled();
                host.close();
                expect(host.files()).toEqual(files);
                host.reopen();
                host.attach(frame);
                const reopened = bootGuest();
                expect((await reopened.project).project).toBe(zipped);
                reopened.opened();
                await flush();
                expect(host.getState().phase).toBe('open');
            } finally {
                jest.useRealTimers();
            }
        });

        test('recovery waits for a pause in editing and backs off after a slow copy, without delaying Save', async () => {
            jest.useFakeTimers();
            try {
                const {guest, loading} = await start(projectJson());
                guest.opened();
                await loading;
                const files = {'project.json': projectJson('edited')};
                const copy = jest.fn(() => {
                    jest.setSystemTime(Date.now() + 500);
                    return Promise.resolve({files, picture: null});
                });
                guest.onCollect(copy);
                for (let i = 0; i < 10; i++) {
                    guest.changed();
                    await jest.advanceTimersByTimeAsync(300);
                }
                expect(copy).not.toHaveBeenCalled();
                await jest.advanceTimersByTimeAsync(1500);
                expect(copy).toHaveBeenCalledTimes(1);
                expect(host.hasLatestCopy()).toBe(true);
                guest.changed();
                await jest.advanceTimersByTimeAsync(5000);
                expect(copy).toHaveBeenCalledTimes(1);
                expect(host.hasLatestCopy()).toBe(false);
                await host.refresh();
                expect(host.hasLatestCopy()).toBe(true);
                expect(copy).toHaveBeenCalledTimes(2);
                await jest.advanceTimersByTimeAsync(30000);
                expect(copy).toHaveBeenCalledTimes(2);
            } finally {
                jest.useRealTimers();
            }
        });

        test('only missed replies while visible offer recovery, and a late reply keeps the running project', async () => {
            jest.useFakeTimers();
            try {
                const {guest, loading} = await start(projectJson());
                guest.opened();
                await loading;
                const {generation} = host.getState();
                await jest.advanceTimersByTimeAsync(60000);
                expect(host.getState().recoveryTime).toBeNull();
                FakePort.ignorePing = true;
                await jest.advanceTimersByTimeAsync(9000);
                outside.document.hidden = true;
                outside.document.dispatchEvent(new Event('visibilitychange'));
                await jest.advanceTimersByTimeAsync(180000);
                expect(host.getState().recoveryTime).toBeNull();
                outside.document.hidden = false;
                outside.document.dispatchEvent(new Event('visibilitychange'));
                await jest.advanceTimersByTimeAsync(9000);
                expect(host.getState().recoveryTime).toBeNull();
                await jest.advanceTimersByTimeAsync(60000);
                expect(host.getState()).toMatchObject({generation, phase: 'open', recoveryTime: expect.any(Number)});
                guest.changed();
                await flush();
                expect(host.getState()).toMatchObject({generation, phase: 'open', recoveryTime: null});
                host.reopen();
                expect(host.getState().generation).toBe(generation);
                host.close();
                expect(host.getState().recoveryTime).toBeNull();
            } finally {
                jest.useRealTimers();
            }
        });

        test('a stalled editor can reopen twice using the same saved edits', async () => {
            jest.useFakeTimers();
            try {
                const {guest, loading} = await start(projectJson());
                guest.opened();
                await loading;
                const files = {'project.json': projectJson('recovered')};
                guest.onCollect(() => Promise.resolve({files, picture: null}));
                await host.refresh();
                const time = Date.now();
                FakePort.ignorePing = true;
                for (let i = 0; i < 2; i++) {
                    await jest.advanceTimersByTimeAsync(15000);
                    expect(host.getState()).toMatchObject({phase: 'open', recoveryTime: time});
                    host.reopen();
                    await expect(host.refresh()).rejects.toThrow('not responding');
                    await expect(host.prepareSave()).rejects.toThrow('not responding');
                    host.attach(frame);
                    const reopened = bootGuest();
                    expect((await reopened.project).project).toBe(zipped);
                    reopened.opened();
                    await flush();
                    expect(host.files()).toEqual(files);
                    expect(host.getState()).toMatchObject({phase: 'open', recoveryTime: null, reopened: true});
                }
                host.close();
            } finally {
                jest.useRealTimers();
            }
        });

        test('only an explicit save may use an older copy, with a fresh answer each time', async () => {
            const {guest, loading} = await start(projectJson());
            guest.opened();
            await loading;
            const files = {'project.json': projectJson('last saved')};
            guest.onCollect(() => Promise.resolve({files, picture: null}));
            await host.refresh();
            host.close();
            const ask = jest.fn(() => Promise.resolve(false));
            host.onUnreadable(ask);
            await expect(host.refresh()).rejects.toThrow('not responding');
            expect(ask).not.toHaveBeenCalled();
            await expect(host.prepareSave()).rejects.toMatchObject({code: STAYED_IN_PROJECT});
            expect(ask).toHaveBeenCalledWith(host.copyTime());
            expect(host.backupsSaved()).toBe(0);
            ask.mockResolvedValue(true);
            await expect(host.prepareSave()).resolves.toBe('backup');
            expect(host.files()).toEqual(files);
            expect(host.backupsSaved()).toBe(1);
            await expect(host.refresh()).rejects.toThrow('not responding');
            ask.mockResolvedValue(false);
            await expect(host.prepareSave()).rejects.toMatchObject({code: STAYED_IN_PROJECT});
            expect(ask).toHaveBeenCalledTimes(3);
        });

        test('a save begun just before a stall asks promptly and keeps the late copy after cancel', async () => {
            jest.useFakeTimers();
            try {
                const {guest, loading} = await start(projectJson());
                guest.opened();
                await loading;
                FakePort.ignorePing = true;
                await jest.advanceTimersByTimeAsync(14990);
                let send: () => void = () => undefined;
                const files = {'project.json': projectJson('late')};
                guest.onCollect(() => new Promise(resolve => {
                    send = () => {
                        resolve({files, picture: null});
                    };
                }));
                const ask = jest.fn(() => Promise.resolve(false));
                host.onUnreadable(ask);
                const saving = host.prepareSave();
                await Promise.all([
                    expect(saving).rejects.toMatchObject({code: STAYED_IN_PROJECT}),
                    jest.advanceTimersByTimeAsync(11)
                ]);
                expect(ask).toHaveBeenCalledTimes(1);
                send();
                await flush();
                expect(host.files()).toEqual(files);
                expect(host.getState()).toMatchObject({phase: 'open', recoveryTime: null});
                host.close();
            } finally {
                jest.useRealTimers();
            }
        });

        test('a project responding during the question supplies the latest edits', async () => {
            jest.useFakeTimers();
            try {
                const {guest, loading} = await start(projectJson());
                guest.opened();
                await loading;
                const files = {'project.json': projectJson('newest')};
                guest.onCollect(() => Promise.resolve({files, picture: null}));
                FakePort.ignorePing = true;
                await jest.advanceTimersByTimeAsync(15000);
                host.onUnreadable(async () => {
                    guest.changed();
                    await flush();
                    return true;
                });
                await expect(host.prepareSave()).resolves.toBe('current');
                expect(host.files()).toEqual(files);
                expect(host.getState()).toMatchObject({phase: 'open', reopened: false, recoveryTime: null});
                host.close();
            } finally {
                jest.useRealTimers();
            }
        });

        test('saving before the first copy asks before reopening the original', async () => {
            const input = projectJson();
            const {guest, loading} = await start(input);
            guest.opened();
            await loading;
            host.close();
            host.onUnreadable(() => Promise.resolve(false));
            await expect(host.prepareSave()).rejects.toMatchObject({code: STAYED_IN_PROJECT});
            expect(host.getState().phase).toBe('stopped');
            host.onUnreadable(() => Promise.resolve(true));
            const saving = host.prepareSave();
            await flush();
            expect(host.getState().phase).toBe('starting');
            host.attach(frame);
            const reopened = bootGuest();
            expect(new Uint8Array((await reopened.project).project)).toEqual(input);
            const files = {'project.json': projectJson('from original')};
            reopened.onCollect(() => Promise.resolve({files, picture: null}));
            reopened.opened();
            await expect(saving).resolves.toBe('current');
            expect(host.files()).toEqual(files);
        });

        test('a backup answer cannot carry across a project switch', async () => {
            const {guest, loading} = await start(projectJson());
            guest.opened();
            await loading;
            host.close();
            let answer: (yes: boolean) => void = () => undefined;
            host.onUnreadable(() => new Promise(resolve => {
                answer = resolve;
            }));
            const saving = host.prepareSave();
            await flush();
            const replacement = await start(projectJson('new project'));
            replacement.guest.opened();
            await replacement.loading;
            answer(true);
            await expect(saving).rejects.toMatchObject({code: STAYED_IN_PROJECT});
            expect(host.getState()).toMatchObject({phase: 'open', reopened: false});
        });

        test('the project identity changes on replacement and survives a frame restart', async () => {
            const {guest, loading} = await start(projectJson());
            guest.opened();
            await loading;
            const first = host.projectIdentity();
            host.close();
            host.reopen();
            host.attach(frame);
            const restarted = bootGuest();
            await restarted.project;
            restarted.opened();
            await flush();
            expect(host.projectIdentity()).toBe(first);
            const second = await start(projectJson('next'));
            second.guest.opened();
            await second.loading;
            expect(host.projectIdentity()).not.toBe(first);
        });

        test('a waiting frame sees nothing until the page has chosen the project and connected its services', async () => {
            host.attach(frame);
            const guest = bootGuest();
            const received = jest.fn();
            void guest.project.then(received);
            const input = projectJson();
            const loading = interceptor(input, {}, next);
            await flush();
            expect(received).not.toHaveBeenCalled();
            expect(vm.emitLoadProgress).toHaveBeenCalledWith('building');
            const assets = {base: 'https://assets.example.com'};
            host.start({...handover, assets}, {});
            const message = await guest.project;
            const sources = {'https://example.com/a.js': 'code of https://api.mistwarp.org/copy'};
            expect(message).toMatchObject({...handover, assets, sources});
            expect(guest.sourceOf('https://example.com/a.js')).toBe('code of https://api.mistwarp.org/copy');
            expect(JSON.stringify(message)).not.toContain('"https://api.mistwarp.org');
            expect(new Uint8Array(message.project)).toEqual(input);
            expect(received).toHaveBeenCalledTimes(1);
            expect(vm.runtime.handleProjectLoaded).not.toHaveBeenCalled();
            guest.opened();
            await loading;
            expect(vm.runtime.handleProjectLoaded).toHaveBeenCalledTimes(1);
            expect(host.getState()).toMatchObject({phase: 'open', busy: false, direct: true, reopened: false});
            expect(() => host.files()).toThrow('not responding');
            await expect(host.release()).rejects.toThrow('own editor');
        });

        test.each([
            ['text', '{"targets":[]}'],
            ['a project object', {targets: []}],
            ['a partial byte view', bytes('x{"targets":[]}yy').subarray(1, -2)]
        ])('accepts %s without sending any unrelated bytes', async (_, input) => {
            const {guest, loading} = await start(input);
            expect(new TextDecoder().decode((await guest.project).project)).toBe('{"targets":[]}');
            guest.opened();
            await loading;
        });

        test('only the page can approve a large file, and cancelling keeps the previous frame', async () => {
            const {guest, loading} = await start(projectJson());
            guest.opened();
            await loading;
            const ask = jest.fn(() => Promise.resolve(false));
            const remove = setSizeQuestion(ask);
            try {
                const large = await largeZip();
                await expect(interceptor(large, {}, next)).rejects.toMatchObject({declined: true});
                expect(host.getState().phase).toBe('open');
                expect(ask).toHaveBeenCalledTimes(1);
                approveSize(large);
                const second = await start(large);
                expect((await second.guest.project).project).toEqual(large);
                second.guest.opened();
                await second.loading;
                expect(ask).toHaveBeenCalledTimes(1);
            } finally {
                remove();
            }
        });

        test('declining a second project leaves the first free to finish opening', async () => {
            const {guest, loading} = await start(projectJson());
            const remove = setSizeQuestion(() => Promise.resolve(false));
            try {
                await expect(interceptor(await largeZip(), {}, next)).rejects.toMatchObject({declined: true});
                expect(host.getState().phase).toBe('starting');
                guest.opened();
                await loading;
                expect(vm.runtime.handleProjectLoaded).toHaveBeenCalledTimes(1);
            } finally {
                remove();
            }
        });

        test('concurrent reads use the asset list that each request sent to the frame', async () => {
            const {guest, loading} = await start(projectJson());
            guest.opened();
            await loading;
            const costume = `${hashOf('a')}.svg`;
            const withCostume = {'project.json': projectJson(), [costume]: bytes('a-costume')};
            const withoutCostume = {'project.json': projectJson('removed')};
            const copies: ProjectFiles[] = [withCostume, withoutCostume, withCostume];
            guest.onCollect(() => Promise.resolve({files: copies.shift() ?? {}, picture: null}));
            await host.refresh();
            await Promise.all([host.refresh(), host.refresh()]);
            expect(host.files()).toEqual(withCostume);
        });

        test('only a live session asks for the matching snapshot and validated files', async () => {
            const {loading, guest} = await start(projectJson());
            guest.opened();
            await loading;
            const files = {'project.json': projectJson('shared')};
            const collect = jest.fn((live: boolean) => Promise.resolve({
                files, picture: null, snapshot: live ? 'live project' : undefined
            }));
            guest.onCollect(collect);
            await host.refresh();
            expect(collect).toHaveBeenCalledWith(false);
            await expect(host.captureSession()).resolves.toEqual({files, snapshot: 'live project'});
            expect(collect).toHaveBeenLastCalledWith(true);
            guest.onCollect(() => Promise.resolve({files, picture: null}));
            await expect(host.captureSession()).rejects.toThrow();
            guest.onCollect(() => Promise.resolve({files: {}, picture: null, snapshot: 'live project'}));
            await expect(host.captureSession()).rejects.toThrow();
        });

        test('a rejected load reaches the page without waiting for the frame to finish opening', async () => {
            const {guest, loading} = await start(projectJson());
            const error = new Error('This project could not be read');
            await Promise.all([
                expect(loading).rejects.toBeInstanceOf(ProjectReadError),
                expect(guest.load(() => Promise.reject(error))).rejects.toBe(error)
            ]);
            expect(host.getState()).toMatchObject({phase: 'stopped', busy: false, readError: {message: error.message}});
            host.reopen();
            expect(host.getState().readError).toBeNull();
            host.close();
        });

        test('a crash before the first save offers an original backup only after consent', async () => {
            const input = projectJson();
            const {guest, loading} = await start(input);
            guest.opened();
            await loading;
            host.close();
            expect(host.restoreOriginal()).toBeNull();
            host.onUnreadable(() => Promise.resolve(false));
            await expect(host.settle()).rejects.toMatchObject({code: STAYED_IN_PROJECT});
            expect(host.restoreOriginal()).toBeNull();
            host.onUnreadable(() => Promise.resolve(true));
            await host.settle();
            const restore = host.restoreOriginal();
            expect(restore).toBeInstanceOf(Function);
            const restoring = restore?.();
            await flush();
            host.start(handover, {});
            host.attach(frame);
            const reopened = bootGuest();
            expect(new Uint8Array((await reopened.project).project)).toEqual(input);
            reopened.opened();
            await restoring;
            expect(host.restoreOriginal()).toBeNull();
        });

        test('a load error and a detached frame reject the waiting caller', async () => {
            const first = await start(projectJson());
            first.guest.failed(new Error('Could not read the file'));
            await expect(first.loading).rejects.toThrow('Could not read the file');
            expect(host.getState()).toMatchObject({phase: 'stopped', busy: false});
            const second = await start(projectJson());
            second.detach();
            await expect(second.loading).rejects.toThrow('not responding');
            expect(vm.runtime.handleProjectLoaded).not.toHaveBeenCalled();
        });

        test('a stale frame cannot complete the next load or write into it', async () => {
            const first = await start(projectJson());
            const [, second] = await Promise.all([
                expect(first.loading).rejects.toThrow(),
                start(projectJson('second'))
            ]);
            first.guest.opened();
            first.guest.changed();
            first.detach();
            await flush();
            expect(host.getState().phase).toBe('starting');
            expect(vm.runtime.emitProjectChanged).not.toHaveBeenCalled();
            second.guest.opened();
            await second.loading;
            expect(vm.runtime.handleProjectLoaded).toHaveBeenCalledTimes(1);
        });

        test('reopens the original until a validated copy with edits replaces it', async () => {
            const input = projectJson('original');
            const first = await start(input);
            first.guest.opened();
            await first.loading;
            host.close();
            host.reopen();
            host.attach(frame);
            const reopened = bootGuest();
            expect(new Uint8Array((await reopened.project).project)).toEqual(input);
            reopened.opened();
            expect(host.getState().reopened).toBe(true);
            await flush();
            const saved = {'project.json': projectJson('edited')};
            reopened.onCollect(() => Promise.resolve({files: saved, picture: null}));
            await host.refresh();
            host.setMirrored(true);
            host.setMirrored(false);
            host.close();
            expect(host.files()).toEqual(saved);
            host.reopen();
            host.attach(frame);
            const latest = bootGuest();
            expect((await latest.project).project).toBe(zipped);
            latest.opened();
            await flush();
            expect(host.getState().phase).toBe('open');
        });
    });

    test('saves what the project looks like inside', async () => {
        const guest = await openProject();
        const picture = 'data:image/png;base64,AAAA';
        guest.onCollect(() => Promise.resolve({
            files: {
                'project.json': projectJson('edited'),
                [`${hashOf('a')}.svg`]: bytes('tampered'),
                [`${hashOf('b')}.png`]: bytes('b-new')
            },
            picture
        }));
        await host.refresh();
        const files = host.files();
        expect(files?.['project.json']).toEqual(projectJson('edited'));
        expect(files?.[`${hashOf('a')}.svg`]).toEqual(bytes('a-original'));
        expect(files?.[`${hashOf('b')}.png`]).toEqual(bytes('b-new'));
        expect(host.picture()).toBe(picture);
    });

    test.each(['webmanifest', 'safetensors', 'my file'])('keeps a file ending in .%s', async extension => {
        const guest = await openProject();
        const name = `${hashOf('d')}.${extension}`;
        guest.onCollect(() => Promise.resolve({
            files: {'project.json': projectJson(), [name]: bytes('data')}, picture: null
        }));
        await host.refresh();
        expect(host.files()?.[name]).toEqual(bytes('data'));
    });

    test.each([
        ['a file that does not match its name', {'project.json': projectJson(), [`${hashOf('c')}.png`]: bytes('zzz')}],
        ['a file with a path in its name', {'project.json': projectJson(), '../x.png': bytes('x')}],
        ['a path after the hash', {'project.json': projectJson(), [`${hashOf('x')}.png/../y`]: bytes('x')}],
        ['a project that cannot be read', {'project.json': bytes('nonsense')}],
        ['no project at all', {}]
    ])('refuses %s', async (_name, files) => {
        const guest = await openProject();
        guest.onCollect(() => Promise.resolve({files, picture: null}));
        await expect(host.refresh()).rejects.toThrow();
        expect(host.files()).toBeNull();
    });

    test('keeps a file saved under a few names, but not under many', async () => {
        const guest = await openProject();
        const listed = (extensions: string[]): ProjectFiles => ({
            'project.json': projectJson(),
            ...Object.fromEntries(extensions.map(extension => [`${hashOf('e')}.${extension}`, bytes('e-same')]))
        });
        guest.onCollect(() => Promise.resolve({files: listed(['a', 'b', 'c', 'd']), picture: null}));
        await host.refresh();
        await host.refresh();
        expect(host.files()).toEqual(listed(['a', 'b', 'c', 'd']));
        guest.onCollect(() => Promise.resolve({files: listed(['a', 'b', 'c', 'd', 'e']), picture: null}));
        await expect(host.refresh()).rejects.toThrow('the same file too many times');
    });

    test('ignores a picture that is not a PNG', async () => {
        const guest = await openProject();
        guest.onCollect(() => Promise.resolve({
            files: {'project.json': projectJson()}, picture: 'data:image/svg+xml;base64,AAAA'
        }));
        await host.refresh();
        expect(host.picture()).toBeNull();
    });

    test('says so when the project does not answer or fails to save', async () => {
        const guest = await openProject();
        guest.onCollect(() => new Promise(() => undefined));
        await expect(host.refresh()).rejects.toThrow('not responding');
        guest.onCollect(() => Promise.reject(new Error('broken')));
        await expect(host.refresh()).rejects.toThrow('broken');
    });

    test('a project that will not hand itself back asks before an older copy is used', async () => {
        const guest = await openProject();
        const ask = jest.fn(() => Promise.resolve(false));
        host.onUnreadable(ask);
        guest.onCollect(() => Promise.resolve({files: {'project.json': projectJson('edited')}, picture: null}));
        await host.settle();
        expect(ask).not.toHaveBeenCalled();
        guest.onCollect(() => new Promise(() => undefined));
        await expect(host.settle()).rejects.toMatchObject({code: STAYED_IN_PROJECT});
        expect(ask).toHaveBeenCalledWith(expect.any(Number));
        expect(host.getState().phase).toBe('open');
        ask.mockResolvedValue(true);
        await host.settle();
        expect(host.getState().phase).toBe('stopped');
        await host.settle();
        expect(ask).toHaveBeenCalledTimes(2);
        expect(host.files()?.['project.json']).toEqual(projectJson('edited'));
    });

    test('takes only known commands, after a click, and not in a burst', async () => {
        const guest = await openProject();
        const onCommand = jest.fn();
        host.onCommand(onCommand);
        active = false;
        guest.command('save');
        await flush();
        expect(onCommand).not.toHaveBeenCalled();
        active = true;
        guest.command('publish' as 'save');
        guest.command('save');
        guest.command('newProject');
        await flush();
        expect(onCommand.mock.calls).toEqual([['save']]);
    });

    test('opens no windows while a question or a backup is waiting', async () => {
        const guest = await openProject();
        const onCommand = jest.fn();
        host.onCommand(onCommand);
        const resume = host.pause();
        guest.command('settings');
        await flush();
        resume();
        let answer: (value: boolean) => void = () => undefined;
        host.onUnreadable(() => new Promise(resolve => {
            answer = resolve;
        }));
        guest.onCollect(() => Promise.reject(new Error('no')));
        const settling = host.settle();
        await flush();
        guest.command('settings');
        await flush();
        expect(onCommand).not.toHaveBeenCalled();
        answer(false);
        await expect(settling).rejects.toMatchObject({code: STAYED_IN_PROJECT});
        guest.command('settings');
        await flush();
        expect(onCommand).toHaveBeenCalledTimes(1);
    });

    test('cleans up the state it is told about', async () => {
        const guest = await openProject();
        guest.setState({
            blockCount: 'x'.repeat(5000),
            canUndo: 'yes' as unknown as boolean,
            problems: -4,
            errors: Array.from({length: 300}, (_, id) => ({id, sprite: 'S', error: 'E'})),
            fullScreen: true
        });
        await flush();
        const state = host.getState().guest;
        expect(state.blockCount).toHaveLength(300);
        expect(state).toMatchObject({canUndo: false, problems: 0, fullScreen: true});
        expect(state.errors).toHaveLength(100);
    });

    test('a frame that loads again is cut off, and can be opened again with the saved copy', async () => {
        const guest = await openProject();
        guest.onCollect(() => Promise.resolve({files: {'project.json': projectJson('edited')}, picture: null}));
        await host.refresh();
        bootGuest();
        expect(host.getState().phase).toBe('stopped');
        guest.changed();
        await flush();
        expect(vm.runtime.emitProjectChanged).not.toHaveBeenCalled();
        host.reopen();
        host.attach(frame);
        const next = bootGuest();
        expect((await next.project).project.byteLength).toBe(9);
    });

    test('ignores messages from any other window', async () => {
        host.start(handover, {});
        host.attach(frame);
        outside.dispatch({data: {type: 'mw:locked-editor-ready'}, source: {postMessage: jest.fn()}});
        await flush();
        expect(host.getState().phase).toBe('starting');
    });

    test('the project loads the saved copies of its extensions', async () => {
        const guest = await openProject();
        expect(guest.sourceOf('https://example.com/a.js')).toBe('code of https://api.mistwarp.org/copy');
        expect(guest.sourceOf('https://example.com/b.js')).toBeNull();
        expect(guest.sourceOf('constructor')).toBeNull();
        expect(JSON.stringify(await guest.project)).not.toContain('"https://api.mistwarp.org');
    });

    test('a saved copy that cannot be read is left out', async () => {
        readSource.mockRejectedValue(new Error('offline'));
        const guest = await openProject();
        expect(guest.sourceOf('https://example.com/a.js')).toBeNull();
        expect(host.getState().phase).toBe('open');
    });

    test('extensions added later arrive with their saved copies', async () => {
        const guest = await openProject();
        const listener = jest.fn();
        guest.onExtensions(listener);
        host.addExtensions({extensions: ['b.js', 'c.js'], sources: {'b.js': 'https://api.mistwarp.org/b'}});
        await flush();
        expect(listener.mock.calls).toEqual([[['b.js', 'c.js']]]);
        expect(guest.sourceOf('b.js')).toBe('code of https://api.mistwarp.org/b');
        expect(guest.sourceOf('c.js')).toBeNull();
    });

    test('nothing is copied while a sprite is still being added', async () => {
        const imported = vm.addSprite?.('sprite');
        expect(host.getState().busy).toBe(true);
        host.start(handover, {});
        expect(host.getState().phase).toBe('off');
        finishImport();
        await expect(imported).resolves.toBe('added');
        expect(host.getState().busy).toBe(false);
        host.start(handover, {});
        expect(host.getState().phase).toBe('starting');
    });

    test('leaving while the project opens loads it in the page again', async () => {
        host.start(handover, {});
        await host.release();
        expect(vm.loadProject).toHaveBeenCalledWith(zipped, {
            mwKeepsNewExtensions: true, mwSameProject: true, mwPreserveProjectSource: true, skipGitImport: true
        });
        expect(host.getState()).toMatchObject({phase: 'off', held: true});
    });

    test('Rotur calls go to the outer host, which decides', async () => {
        const call = jest.fn(() => Promise.resolve({ok: true}));
        const game = jest.fn(() => Promise.resolve('loaded'));
        const ensureConsent = jest.fn(() => Promise.resolve(false));
        vm.runtime.roturHost = {call, ensureConsent, grantedScopes: () => ['profile']};
        vm.runtime.mistwarpGameHost = {call: game};
        const guest = await openProject();
        await expect(guest.askConsent(['credits:send'])).resolves.toBe(false);
        expect(ensureConsent).toHaveBeenCalledWith(['credits:send']);
        await expect(guest.callRotur('status.get', ['mist'])).resolves.toEqual({ok: true});
        expect(guest.grantedScopes()).toEqual(['profile']);
        await expect(guest.callGame('data.load', [])).resolves.toBe('loaded');
        void guest.callGame('marketplace.configure', [{}]);
        await flush();
        expect(game).toHaveBeenCalledTimes(1);
        call.mockRejectedValueOnce(new Error('You cancelled this Rotur action'));
        await expect(guest.callRotur('status.set', [])).rejects.toThrow('You cancelled');
    });

    test('Rotur arguments cross as text, so one value cannot be repeated for free', async () => {
        const call = jest.fn(() => Promise.resolve(null));
        vm.runtime.roturHost = {call, ensureConsent: call, grantedScopes: () => []};
        vm.runtime.mistwarpGameHost = {call};
        let port: FakePort | undefined;
        framePage.postMessage = (_data, _origin, ports) => {
            [port] = ports as FakePort[];
        };
        host.start(handover, {});
        host.attach(frame);
        outside.dispatch({data: {type: 'mw:locked-editor-ready'}, source: framePage});
        await flush();
        const ask = async (args: unknown) => {
            port?.postMessage({type: 'rotur', request: {id: 1, action: 'call', method: 'status.get', args}});
            await flush();
        };
        for (const args of [[['mist']], {length: 1}, '{"length":1}', '[', null]) await ask(args);
        expect(call).not.toHaveBeenCalled();
        await ask('[["mist"],{"deep":[1]}]');
        expect(call).toHaveBeenCalledWith('status.get', [['mist'], {deep: [1]}]);
    });

    test('says so when Rotur arguments cannot be sent', async () => {
        const call = jest.fn(() => Promise.resolve(null));
        vm.runtime.roturHost = {call, ensureConsent: call, grantedScopes: () => []};
        vm.runtime.mistwarpGameHost = {call};
        const guest = await openProject();
        const loop: unknown[] = [];
        loop.push(loop);
        await expect(guest.callRotur('status.get', loop)).rejects.toThrow('circular');
        expect(call).not.toHaveBeenCalled();
    });

    test('limits how many Rotur requests wait at once', async () => {
        const call = jest.fn(() => new Promise<unknown>(() => undefined));
        vm.runtime.roturHost = {call, ensureConsent: call, grantedScopes: () => []};
        vm.runtime.mistwarpGameHost = {call};
        const guest = await openProject();
        const asked = Array.from({length: 17}, () => guest.callRotur('status.get', []));
        await expect(asked[16]).rejects.toThrow('Too many');
        expect(call).toHaveBeenCalledTimes(16);
    });

    test('opening another project removes the frame first', async () => {
        await openProject();
        await interceptor(null, {}, () => {
            expect(host.isLocked()).toBe(false);
            expect(host.getState().busy).toBe(true);
            return Promise.resolve();
        });
        expect(host.getState()).toMatchObject({phase: 'off', busy: false});
    });

    test('release brings the edits back into the outer editor and holds the lock off', async () => {
        const guest = await openProject();
        guest.onCollect(() => Promise.resolve({files: {'project.json': projectJson('edited')}, picture: null}));
        const resume = await host.release();
        expect(vm.loadProject).toHaveBeenCalledWith(expect.anything(), {
            mwSameProject: true, mwPreserveProjectSource: true, skipGitImport: true
        });
        expect(host.getState()).toMatchObject({phase: 'off', held: true});
        host.start(handover, {});
        expect(host.isLocked()).toBe(false);
        resume();
        expect(host.getState().held).toBe(false);
    });

    describe('a project that hands back a very large copy', () => {
        const releaseLarge = async (reply: boolean, input: ArrayBuffer | null, options = {}) => {
            const ask = jest.fn(() => Promise.resolve(reply));
            const stop = setSizeQuestion(ask);
            if (input) await interceptor(input, options, () => Promise.resolve());
            const guest = await openProject();
            guest.onCollect(() => Promise.resolve({files: {'project.json': projectJson('edited')}, picture: null}));
            zipped = await largeZip();
            const result = await host.release().then(() => 'released', String);
            stop();
            return {ask, result};
        };

        test('is only loaded into the page after a question', async () => {
            const {ask, result} = await releaseLarge(false, new ArrayBuffer(3));
            expect(ask).toHaveBeenCalledTimes(1);
            expect(result).toContain('very large');
            expect(vm.loadProject).not.toHaveBeenCalled();
            expect(host.getState()).toMatchObject({phase: 'open', held: false});
        });

        test('loads after a yes', async () => {
            expect((await releaseLarge(true, new ArrayBuffer(3))).result).toBe('released');
            expect(vm.loadProject).toHaveBeenCalledTimes(1);
        });

        test('loads what the project holds after the answer, not before it', async () => {
            const guest = await openProject();
            let name = 'before';
            guest.onCollect(() => Promise.resolve({files: {'project.json': projectJson(name)}, picture: null}));
            zipped = await largeZip();
            const stop = setSizeQuestion(() => {
                name = 'after';
                return Promise.resolve(true);
            });
            let files: ProjectFiles | null = null;
            vm.loadProject.mockImplementationOnce((input, options) => {
                files = host.files();
                return interceptor(input, options, () => Promise.resolve());
            });
            await host.release();
            stop();
            expect(files).toEqual({'project.json': projectJson('after')});
        });

        test('stays allowed when the same project loads again', async () => {
            const input = new ArrayBuffer(3);
            approveSize(input);
            await interceptor(input, {}, () => Promise.resolve());
            const {ask} = await releaseLarge(false, new ArrayBuffer(3), {mwSameProject: true});
            expect(ask).not.toHaveBeenCalled();
        });

        test.each([true, false])('keeps its answer when it is put back after another project, allowed %p', async allowed => {
            const input = new ArrayBuffer(3);
            if (allowed) approveSize(input);
            await interceptor(input, {}, () => Promise.resolve());
            const putBack = host.keepSizeAnswer();
            const other = new ArrayBuffer(3);
            if (!allowed) approveSize(other);
            await interceptor(other, {}, () => Promise.resolve());
            await interceptor(new ArrayBuffer(3), {}, () => Promise.resolve());
            putBack();
            const {ask} = await releaseLarge(false, null);
            expect(ask).toHaveBeenCalledTimes(allowed ? 0 : 1);
        });

        test('is asked about when another project was the allowed one', async () => {
            const input = new ArrayBuffer(3);
            approveSize(input);
            await interceptor(input, {}, () => Promise.resolve());
            const {ask} = await releaseLarge(false, new ArrayBuffer(3));
            expect(ask).toHaveBeenCalledTimes(1);
        });

        test('is not asked about again when the project was opened as a large one', async () => {
            const input = new ArrayBuffer(3);
            approveSize(input);
            const {ask, result} = await releaseLarge(false, input);
            expect(ask).not.toHaveBeenCalled();
            expect(result).toBe('released');
        });
    });

    test('edits survive when the outer editor cannot take them back', async () => {
        const guest = await openProject();
        guest.onCollect(() => Promise.resolve({files: {'project.json': projectJson('edited')}, picture: null}));
        vm.loadProject.mockImplementationOnce((input, options) => interceptor(input, options, () => (
            Promise.reject(new Error('broken'))
        )));
        await expect(host.release()).rejects.toThrow('broken');
        expect(host.getState()).toMatchObject({phase: 'stopped', held: false, busy: false});
        expect(host.files()?.['project.json']).toEqual(projectJson('edited'));
        host.reopen();
        host.attach(frame);
        expect((await bootGuest().project).project.byteLength).toBe(9);
    });

    test('release leaves another project alone when it opens first', async () => {
        const guest = await openProject();
        let handBack: () => void = () => undefined;
        guest.onCollect(() => new Promise(resolve => {
            handBack = () => {
                resolve({files: {'project.json': projectJson('edited')}, picture: null});
            };
        }));
        const releasing = host.release();
        await flush();
        handBack();
        for (let index = 0; index < 3; index++) await Promise.resolve();
        await interceptor(null, {}, () => Promise.resolve());
        const resume = await releasing.catch(() => () => undefined);
        resume();
        expect(vm.loadProject).not.toHaveBeenCalled();
        expect(host.getState()).toMatchObject({phase: 'off', held: false});
        expect(host.files()).toBeNull();
    });

    describe('while the page follows a live session', () => {
        const closeFrame = async () => {
            bootGuest();
            await flush();
            expect(host.getState().phase).toBe('stopped');
        };

        test('a frame that stops leaves the copy of the page as the latest one', async () => {
            const guest = await openProject();
            const ask = jest.fn(() => Promise.resolve(false));
            host.onUnreadable(ask);
            host.setMirrored(true);
            guest.onCollect(() => Promise.resolve({files: {'project.json': projectJson('early')}, picture: null}));
            await host.refresh();
            expect(host.files()).not.toBeNull();
            await closeFrame();
            expect(host.files()).toBeNull();
            await host.settle();
            expect(ask).not.toHaveBeenCalled();
            vm.saveProjectSb3.mockClear();
            host.reopen({extensions: ['other'], sources: {}});
            expect(vm.saveProjectSb3).toHaveBeenCalledTimes(1);
            host.attach(frame);
            const {extensions} = await bootGuest().project;
            expect(extensions).toEqual(['other']);
        });

        test('a frame that opens again without the session is the latest copy from then on', async () => {
            await openProject();
            host.setMirrored(true);
            await closeFrame();
            host.reopen();
            host.attach(frame);
            const guest = bootGuest();
            await guest.project;
            guest.opened();
            await flush();
            guest.onCollect(() => Promise.resolve({files: {'project.json': projectJson('alone')}, picture: null}));
            await host.release();
            expect(vm.loadProject).toHaveBeenCalledTimes(1);
        });

        test('leaving the session drops the older save and keeps the frame in charge', async () => {
            const guest = await openProject();
            host.setMirrored(true);
            guest.onCollect(() => Promise.resolve({files: {'project.json': projectJson('early')}, picture: null}));
            await host.refresh();
            host.setMirrored(false);
            expect(host.files()).toBeNull();
            await host.release();
            expect(vm.loadProject).toHaveBeenCalledTimes(1);
        });

        test('a frame that does not answer is not needed', async () => {
            const guest = await openProject();
            host.setMirrored(true);
            guest.onCollect(() => Promise.reject(new Error('broken')));
            await host.settle();
            expect(host.files()).toBeNull();
            await host.release();
            expect(vm.loadProject).not.toHaveBeenCalled();
            expect(host.getState()).toMatchObject({phase: 'off', held: true});
        });

        test('a frame that is still opening can start over with the newest project', async () => {
            host.start(handover, {});
            host.attach(frame);
            const {generation} = host.getState();
            await flush();
            vm.saveProjectSb3.mockClear();
            host.restart();
            expect(host.getState()).toMatchObject({phase: 'starting', generation: generation + 1});
            expect(vm.saveProjectSb3).toHaveBeenCalledTimes(1);
            host.attach(frame);
            bootGuest().opened();
            await flush();
            host.restart();
            expect(host.getState()).toMatchObject({phase: 'open', generation: generation + 1});
        });
    });

    test('a project opened while release loads is not replaced by the old copy', async () => {
        const guest = await openProject();
        guest.onCollect(() => Promise.resolve({files: {'project.json': projectJson('edited')}, picture: null}));
        vm.loadProject.mockImplementationOnce((input, options) => interceptor(input, options, async () => {
            await interceptor(null, {}, () => Promise.resolve());
            throw new Error('Project load cancelled');
        }));
        await expect(host.release()).rejects.toThrow('cancelled');
        expect(host.getState()).toMatchObject({phase: 'off', held: false, busy: false});
        expect(host.files()).toBeNull();
    });

    test('a frame taken off the page is stopped, not left half open', async () => {
        host.start(handover, {});
        const detach = host.attach(frame);
        const guest = bootGuest();
        await guest.project;
        guest.opened();
        await flush();
        detach();
        expect(host.getState().phase).toBe('stopped');
        host.reopen();
        host.attach(frame);
        bootGuest();
        expect(host.getState().phase).toBe('starting');
    });

    test('changes wait while a backup is made', async () => {
        const guest = await openProject();
        const resume = host.pause();
        expect(host.getState().paused).toBe(true);
        guest.changed();
        await flush();
        expect(vm.runtime.emitProjectChanged).not.toHaveBeenCalled();
        resume();
        resume();
        expect(host.getState().paused).toBe(false);
        expect(vm.runtime.emitProjectChanged).toHaveBeenCalledTimes(1);
        const resumeAgain = host.pause();
        guest.changed();
        await flush();
        await interceptor(null, {}, () => Promise.resolve());
        resumeAgain();
        expect(vm.runtime.emitProjectChanged).toHaveBeenCalledTimes(1);
    });

    test('nothing sees the editor unlocked before the next project is loading', async () => {
        await openProject();
        const seen: string[] = [];
        host.subscribe(() => {
            const {busy, phase} = host.getState();
            seen.push(`${phase} ${busy ? 'busy' : 'idle'}`);
        });
        await interceptor(null, {}, () => Promise.resolve());
        expect(seen).toEqual(['off busy', 'off idle']);
    });

    test('says when the project was saved under another id, and when a copy was read', async () => {
        const guest = await openProject();
        const refreshed = jest.fn();
        host.onRefreshed(refreshed);
        host.setProjectId('p2');
        await flush();
        expect(guest.projectId()).toBe('p2');
        guest.onCollect(() => Promise.resolve({files: {'project.json': projectJson()}, picture: null}));
        await host.refresh();
        expect(refreshed).toHaveBeenCalledTimes(1);
    });

    test('sends only the settings that changed', async () => {
        host.start(handover, {'tw:theme': 'a', 'tw:language': 'en'});
        host.attach(frame);
        const guest = bootGuest();
        const onSetting = jest.fn();
        guest.onSetting(onSetting);
        await guest.project;
        guest.opened();
        await flush();
        host.syncSettings({'tw:theme': 'b'});
        await flush();
        expect(onSetting.mock.calls).toEqual([['tw:theme', 'b'], ['tw:language', null]]);
    });
});

describe('what the locked editor is given', () => {
    test('only editor settings are shared', () => {
        const values: Record<string, string> = {
            'tw:theme': '1', 'mw:menu-bar:x': '2', 'mw:session': 'token', 'mw:code-mode:layouts': '{}', 'rotur': 'secret', 'tw:username': 'mist'
        };
        const store = {keys: () => Object.keys(values), readString: (key: string) => values[key] ?? null};
        expect(readSharedSettings(store)).toEqual({'tw:theme': '1', 'mw:menu-bar:x': '2'});
    });

    test('settings are read only inside a locked frame', () => {
        const page = (origin: string, name: string, framed = true) => {
            const made = {name, origin, location: {protocol: 'https:'}, parent: {}} as unknown as Window;
            if (!framed) Object.assign(made, {parent: made});
            return made;
        };
        const name = nameWithSettings({a: '1'});
        expect(guestSettings(page('null', name))).toEqual({a: '1'});
        expect(guestSettings(page('null', 'mw-locked-editor:{'))).toEqual({});
        expect(guestSettings(page('null', 'other'))).toBeNull();
        expect(guestSettings(page('https://editor.mistwarp.org', name))).toBeNull();
        expect(guestSettings(page('null', name, false))).toBeNull();
    });

    test('the address leaves out the project and anything private', () => {
        expect(lockedEditorAddress({pathname: '/editor.html', search: '?project_url=x&fps=60&code=secret'}))
            .toBe('/editor.html?fps=60');
        expect(lockedEditorAddress({pathname: '/', search: ''})).toBe('/');
    });
});
