import {createFrameHost, withTransfer} from '../frame-link';
import {openStream, type OutgoingStream} from './outgoing-stream';
import {
    LINK_NAME, kindsOf, placeOf, readId, readKind, readLocate, readMediaRequest, readTrack,
    type DeviceKind, type ListedDevice
} from './protocol';

export type AskForDevice = (kind: DeviceKind) => Promise<boolean>;

export interface DeviceHostOptions {
    ask: AskForDevice;
    frame: () => Window | null | undefined;
    page?: Window;
}

const MOST_STREAMS = 8;
const CLIPBOARD_TYPES = ['text/plain', 'text/html', 'image/png'];

const failure = (name: string, message: string) => new DOMException(message, name);

const readClipboard = async (
    {clipboard}: Navigator, textOnly: boolean
): Promise<string | Record<string, Blob>[]> => {
    if (textOnly || typeof clipboard.read !== 'function') return clipboard.readText();
    const items = await clipboard.read();
    return Promise.all(items.map(async item => {
        const types = item.types.filter(type => CLIPBOARD_TYPES.includes(type));
        const parts = await Promise.all(types.map(async type => [type, await item.getType(type)] as const));
        return Object.fromEntries(parts);
    }));
};

const listDevices = async ({mediaDevices}: Navigator, isAllowed: (kind: DeviceKind) => boolean) => {
    const devices = await mediaDevices.enumerateDevices();
    return devices.map(({deviceId, groupId, kind, label}): ListedDevice => (
        isAllowed(kind === 'videoinput' ? 'camera' : 'microphone') ? {deviceId, groupId, kind, label} :
            {deviceId: '', groupId: '', kind, label: ''}
    ));
};

export const createDeviceHost = ({ask, frame, page = window}: DeviceHostOptions): {dispose: () => void} => {
    const {navigator} = page;
    const allowed = new Set<DeviceKind>();
    const asking = new Map<DeviceKind, Promise<boolean>>();
    const streams = new Map<number, OutgoingStream>();
    const watches = new Map<number, number>();
    const waitingForPlace = new Set<number>();
    let isDisposed = false;
    let connection = 0;
    let lastStream = 0;
    let opening = 0;

    const mayUse = (kind: DeviceKind): Promise<boolean> => {
        if (isDisposed) return Promise.resolve(false);
        if (allowed.has(kind)) return Promise.resolve(true);
        const current = asking.get(kind) ?? ask(kind)
            .then(isAllowed => {
                if (isAllowed && !isDisposed) allowed.add(kind);
                return isAllowed && !isDisposed;
            }, () => false)
            .finally(() => asking.delete(kind));
        asking.set(kind, current);
        return current;
    };

    const requireAll = async (kinds: DeviceKind[]) => {
        for (const kind of kinds) {
            if (!await mayUse(kind)) throw failure('NotAllowedError', 'Permission denied');
        }
    };

    const openMedia = async (value: unknown) => {
        const request = readMediaRequest(value);
        const startedIn = connection;
        await requireAll(kindsOf(request));
        const running = [...streams.values()].filter(stream => !stream.isStopped()).length;
        if (running + opening >= MOST_STREAMS) throw failure('AbortError', 'Too many streams are open.');
        opening++;
        try {
            const media = await navigator.mediaDevices.getUserMedia(request);
            const id = ++lastStream;
            const stream = await openStream(id, media, link.send);
            if (connection !== startedIn) {
                stream.stop();
                throw failure('AbortError', 'The project was closed.');
            }
            streams.set(id, stream);
            return withTransfer({id, stream: stream.details}, stream.transfer);
        } finally {
            opening--;
        }
    };

    const locate = async (value: unknown) => {
        const request = readLocate(value);
        if (!request) return;
        const {id, options, watch} = request;
        const startedIn = connection;
        waitingForPlace.add(id);
        await requireAll(['location']);
        if (!waitingForPlace.delete(id) || connection !== startedIn) return;
        const onPlace = (position: GeolocationPosition) => {
            if (connection === startedIn) link.send('place', {id, place: placeOf(position)});
        };
        const onNoPlace = ({code, message}: GeolocationPositionError) => {
            if (connection === startedIn) link.send('no-place', {id, code, message});
        };
        if (watch) watches.set(id, navigator.geolocation.watchPosition(onPlace, onNoPlace, options));
        else navigator.geolocation.getCurrentPosition(onPlace, onNoPlace, options);
    };

    const stopLocating = (value: unknown) => {
        const id = readId(value);
        if (id === null) return;
        waitingForPlace.delete(id);
        const watch = watches.get(id);
        if (typeof watch !== 'number') return;
        navigator.geolocation.clearWatch(watch);
        watches.delete(id);
    };

    const stopTrack = (value: unknown) => {
        const at = readTrack(value);
        const stream = at && streams.get(at.id);
        if (!stream) return;
        stream.stopTrack(at.track);
        if (stream.isStopped()) streams.delete(at.id);
    };

    const link = createFrameHost({
        frame,
        name: LINK_NAME,
        page,
        onDisconnect: () => {
            connection++;
            for (const stream of streams.values()) stream.stop();
            streams.clear();
            for (const watch of watches.values()) navigator.geolocation.clearWatch(watch);
            watches.clear();
            waitingForPlace.clear();
        },
        handlers: {
            'ask': value => {
                const kind = readKind(value);
                return kind ? mayUse(kind) : false;
            },
            'drawn': value => streams.get(readId(value) ?? 0)?.drawn(),
            'list-devices': () => listDevices(navigator, kind => allowed.has(kind)),
            locate,
            'media': openMedia,
            'read-clipboard': value => readClipboard(navigator, value === 'text'),
            'start': value => streams.get(readId(value) ?? 0)?.start(),
            'stop-locating': stopLocating,
            'stop-track': stopTrack
        }
    });

    return {
        dispose: () => {
            isDisposed = true;
            link.dispose();
        }
    };
};
