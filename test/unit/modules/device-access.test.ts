import {afterEach, beforeEach, describe, expect, jest, test} from '@jest/globals';

import {
    askBeforeRecording, createDeviceHost, installFramedDevices, recordForUser, type DeviceKind
} from '../../../src/modules/device-access';

const flush = async () => {
    for (let index = 0; index < 60; index++) await Promise.resolve();
};

class FakePort {
    other: FakePort | null = null;
    onmessage: ((event: {data: unknown}) => void) | null = null;
    waiting: unknown[] = [];

    postMessage (data: unknown) {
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

const position = {timestamp: 5, coords: {latitude: 1, longitude: 2, accuracy: 3}};

const makeOutside = () => {
    const listeners = new Set<(event: unknown) => void>();
    const outside = {
        addEventListener: (_type: string, listener: (event: unknown) => void) => listeners.add(listener),
        removeEventListener: (_type: string, listener: (event: unknown) => void) => listeners.delete(listener),
        navigator: {
            clipboard: {readText: jest.fn(() => Promise.resolve('copied'))},
            geolocation: {
                clearWatch: jest.fn(),
                getCurrentPosition: jest.fn((onPlace: (place: unknown) => void) => {
                    onPlace(position);
                }),
                watchPosition: jest.fn((onPlace: (place: unknown) => void) => {
                    onPlace(position);
                    return 77;
                })
            },
            mediaDevices: {
                enumerateDevices: jest.fn(() => Promise.resolve([
                    {deviceId: 'cam', groupId: 'g', kind: 'videoinput', label: 'My camera'},
                    {deviceId: 'mic', groupId: 'g', kind: 'audioinput', label: 'My microphone'}
                ])),
                getUserMedia: jest.fn<MediaDevices['getUserMedia']>(() => Promise.reject(
                    new DOMException('None found', 'NotFoundError')
                ))
            }
        }
    };
    const receive = (event: unknown) => {
        for (const listener of listeners) listener(event);
    };
    return {outside, receive};
};

describe('device access', () => {
    const realChannel = globalThis.MessageChannel;
    let answers: Partial<Record<DeviceKind, boolean>>;
    let ask: jest.Mock<(kind: DeviceKind) => Promise<boolean>>;
    let setup: ReturnType<typeof makeOutside>;
    let frame: {
        navigator: Navigator;
        parent: {postMessage: (data: unknown, origin: string, ports: unknown[]) => void};
        source: object;
    };
    let host: {dispose: () => void};

    beforeEach(() => {
        globalThis.MessageChannel = FakeChannel as unknown as typeof MessageChannel;
        answers = {};
        ask = jest.fn((kind: DeviceKind) => Promise.resolve(answers[kind] === true));
        setup = makeOutside();
        const source = {};
        frame = {
            source,
            navigator: {
                clipboard: {},
                geolocation: {},
                mediaDevices: {},
                permissions: {query: () => Promise.resolve({state: 'denied'})}
            } as unknown as Navigator,
            parent: {postMessage: (data, _origin, ports) => {
                setup.receive({data, ports, source});
            }}
        };
        host = createDeviceHost({
            ask,
            frame: () => source as Window,
            page: setup.outside as unknown as Window
        });
    });

    afterEach(() => {
        host.dispose();
        globalThis.MessageChannel = realChannel;
        jest.useRealTimers();
    });

    const install = () => installFramedDevices(frame as unknown as Window);

    test('nothing reaches the camera until the person allows it', async () => {
        install();
        await expect(frame.navigator.mediaDevices.getUserMedia({video: true})).rejects
            .toMatchObject({name: 'NotAllowedError'});
        expect(ask).toHaveBeenCalledWith('camera');
        expect(setup.outside.navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
    });

    test('asks for each kind of recording and refuses when only one is allowed', async () => {
        answers = {microphone: true};
        install();
        await expect(frame.navigator.mediaDevices.getUserMedia({audio: true, video: true})).rejects
            .toMatchObject({name: 'NotAllowedError'});
        expect(ask.mock.calls).toEqual([['microphone'], ['camera']]);
        expect(setup.outside.navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
    });

    test('only known constraints reach the browser, and its errors come back', async () => {
        answers = {camera: true};
        install();
        const constraints = {video: {
            width: 320, chromeMediaSource: 'desktop', mandatory: {chromeMediaSource: 'desktop'}, mediaSource: 'screen'
        }} as MediaStreamConstraints;
        await expect(frame.navigator.mediaDevices.getUserMedia(constraints)).rejects
            .toMatchObject({name: 'NotFoundError', message: 'None found'});
        expect(setup.outside.navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({
            audio: false, video: {width: 320}
        });
    });

    test('asks once for the same thing while a question is open and after it is allowed', async () => {
        answers = {camera: true};
        const devices = install();
        await expect(Promise.all([devices.ask('camera'), devices.ask('camera')])).resolves.toEqual([true, true]);
        await expect(devices.ask('camera')).resolves.toBe(true);
        expect(ask).toHaveBeenCalledTimes(1);
    });

    test('reads the clipboard without a question', async () => {
        install();
        await expect(frame.navigator.clipboard.readText()).resolves.toBe('copied');
        expect(ask).not.toHaveBeenCalled();
    });

    test('gives a place after asking, and stops watching when told', async () => {
        answers = {location: true};
        install();
        const {geolocation} = frame.navigator;
        const place = await new Promise<GeolocationPosition>(resolve => {
            geolocation.getCurrentPosition(resolve);
        });
        expect(place.coords.latitude).toBe(1);
        const onPlace = jest.fn();
        const watch = geolocation.watchPosition(onPlace);
        await flush();
        expect(onPlace).toHaveBeenCalledTimes(1);
        geolocation.clearWatch(watch);
        await flush();
        expect(setup.outside.navigator.geolocation.clearWatch).toHaveBeenCalledWith(77);
    });

    test('a refused place is reported as a denied permission', async () => {
        install();
        const error = await new Promise<GeolocationPositionError>(resolve => {
            frame.navigator.geolocation.getCurrentPosition(() => undefined, resolve);
        });
        expect(error.code).toBe(error.PERMISSION_DENIED);
        expect(setup.outside.navigator.geolocation.getCurrentPosition).not.toHaveBeenCalled();
    });

    test('device names stay hidden until that device is allowed', async () => {
        answers = {camera: true};
        const devices = install();
        const names = async () => (await frame.navigator.mediaDevices.enumerateDevices()).map(({label}) => label);
        await expect(names()).resolves.toEqual(['', '']);
        await devices.ask('camera');
        await expect(names()).resolves.toEqual(['My camera', '']);
    });

    test('permission checks inside the frame show what was allowed', async () => {
        answers = {microphone: true};
        const devices = install();
        const state = async (name: string) => (
            await frame.navigator.permissions.query({name: name as PermissionName})
        ).state;
        await expect(state('microphone')).resolves.toBe('prompt');
        await expect(devices.ask('microphone')).resolves.toBe(true);
        await expect(state('microphone')).resolves.toBe('granted');
        await expect(state('midi')).resolves.toBe('denied');
    });

    test('ignores requests from anywhere but its own frame', async () => {
        const channel = new FakeChannel();
        setup.receive({data: {type: 'mw:devices'}, ports: [channel.port2], source: {}});
        channel.port1.postMessage({type: 'read-clipboard', id: 1, value: 'text'});
        await flush();
        expect(ask).not.toHaveBeenCalled();
    });

    test('ignores malformed requests', async () => {
        const channel = new FakeChannel();
        setup.receive({data: {type: 'mw:devices'}, ports: [channel.port2], source: frame.source});
        for (const message of [
            null, 'ask', {type: 'ask', id: 1, value: 'account'}, {type: 'ask', id: 'x', value: 'camera'},
            {type: 'token', id: 2}, {type: 'stop-track', value: {id: 3, track: 'other'}}, {type: 'constructor', id: 4}
        ]) channel.port1.postMessage(message);
        await flush();
        expect(ask).not.toHaveBeenCalled();
    });

    test('an answer that arrives after the project closed allows nothing', async () => {
        let allow: (isAllowed: boolean) => void = () => undefined;
        ask.mockImplementation(() => new Promise(resolve => {
            allow = resolve;
        }));
        install();
        const read = jest.fn();
        frame.navigator.geolocation.getCurrentPosition(read, read);
        await flush();
        host.dispose();
        allow(true);
        await flush();
        expect(setup.outside.navigator.geolocation.getCurrentPosition).not.toHaveBeenCalled();
        expect(read).not.toHaveBeenCalled();
    });

    test('gives up when the page outside does not answer', async () => {
        host.dispose();
        jest.useFakeTimers();
        const devices = install();
        const asked = devices.ask('camera');
        await jest.advanceTimersByTimeAsync(6000);
        await expect(asked).resolves.toBe(false);
    });
});

describe('recording outside a frame', () => {
    const makePage = () => {
        const stream = {} as MediaStream;
        const getUserMedia = jest.fn<MediaDevices['getUserMedia']>(() => Promise.resolve(stream));
        return {getUserMedia, page: {navigator: {mediaDevices: {getUserMedia}}} as unknown as Window, stream};
    };

    test('project code waits for the question, and a person recording a sound does not', async () => {
        const {getUserMedia, page, stream} = makePage();
        const ask = jest.fn((kind: DeviceKind) => Promise.resolve(kind === 'camera'));
        const stop = askBeforeRecording(ask, page);
        await expect(page.navigator.mediaDevices.getUserMedia({audio: true})).rejects
            .toMatchObject({name: 'NotAllowedError'});
        expect(getUserMedia).not.toHaveBeenCalled();
        await expect(page.navigator.mediaDevices.getUserMedia({video: true})).resolves.toBe(stream);
        await expect(recordForUser({audio: true}, page)).resolves.toBe(stream);
        expect(ask.mock.calls).toEqual([['microphone'], ['camera']]);
        stop();
    });

    test('recording works without a question to ask', async () => {
        const {page, stream} = makePage();
        await expect(recordForUser({audio: true}, page)).resolves.toBe(stream);
    });
});
