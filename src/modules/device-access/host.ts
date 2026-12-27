import {openStream, type OutgoingStream} from './outgoing-stream';
import {
    HELLO, kindsOf, placeOf, readGuestRequest,
    type DeviceKind, type GuestRequest, type HostReply, type ListedDevice, type MediaRequest
} from './protocol';

export type AskForDevice = (kind: DeviceKind) => Promise<boolean>;

export interface DeviceHostOptions {
    ask: AskForDevice;
    frame: () => Window | null | undefined;
    page?: Window;
}

const MOST_STREAMS = 8;
const MOST_REQUESTS = 32;
const CLIPBOARD_TYPES = ['text/plain', 'text/html', 'image/png'];

const failure = (name: string, message: string) => new DOMException(message, name);

const refusedByUser = () => failure('NotAllowedError', 'Permission denied');

const readClipboard = async ({clipboard}: Navigator, textOnly: boolean): Promise<string | Record<string, Blob>[]> => {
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
    let port: MessagePort | null = null;
    let isDisposed = false;
    let requests = 0;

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
            if (!await mayUse(kind)) throw refusedByUser();
        }
    };

    const closeAll = () => {
        for (const stream of streams.values()) stream.stop();
        streams.clear();
        for (const watch of watches.values()) navigator.geolocation.clearWatch(watch);
        watches.clear();
        port?.close();
        port = null;
    };

    const openMedia = async (id: number, request: MediaRequest, send: typeof reply, from: MessagePort) => {
        await requireAll(kindsOf(request));
        if (streams.size >= MOST_STREAMS) throw failure('AbortError', 'Too many streams are open.');
        const media = await navigator.mediaDevices.getUserMedia(request);
        const stream = await openStream(id, media, send);
        if (port !== from || streams.has(id)) {
            stream.stop();
            return;
        }
        streams.set(id, stream);
        send({type: 'stream', id, stream: stream.details}, stream.transfer);
        stream.start();
    };

    const locate = async (id: number, {watch, options}: {watch: boolean; options: PositionOptions}) => {
        await requireAll(['location']);
        const from = port;
        const onPlace = (position: GeolocationPosition) => {
            if (port === from) reply({type: 'place', id, place: placeOf(position)});
        };
        const onNoPlace = ({code, message}: GeolocationPositionError) => {
            if (port === from) reply({type: 'no-place', id, code, message});
        };
        if (watch) watches.set(id, navigator.geolocation.watchPosition(onPlace, onNoPlace, options));
        else navigator.geolocation.getCurrentPosition(onPlace, onNoPlace, options);
    };

    const reply = (message: HostReply, transfer: Transferable[] = []) => port?.postMessage(message, transfer);

    const answer = async (request: GuestRequest, from: MessagePort): Promise<unknown> => {
        switch (request.type) {
        case 'ask':
            return mayUse(request.kind);
        case 'read-clipboard':
            return readClipboard(navigator, request.textOnly);
        case 'list-devices':
            return listDevices(navigator, kind => allowed.has(kind));
        case 'media':
            await openMedia(request.id, request.request, reply, from);
            return undefined;
        case 'locate':
            await locate(request.id, request);
            return undefined;
        default:
            return undefined;
        }
    };

    const receive = async (data: unknown, from: MessagePort) => {
        const request = readGuestRequest(data);
        if (!request) return;
        const {id} = request;
        if (request.type === 'drawn') {
            streams.get(id)?.drawn();
            return;
        }
        if (request.type === 'stop-track') {
            streams.get(id)?.stopTrack(request.track);
            return;
        }
        if (request.type === 'stop-locating') {
            const watch = watches.get(id);
            if (typeof watch === 'number') navigator.geolocation.clearWatch(watch);
            watches.delete(id);
            return;
        }
        if (requests >= MOST_REQUESTS) {
            reply({type: 'refused', id, name: 'AbortError', message: 'Too many requests at once.'});
            return;
        }
        requests++;
        try {
            const value = await answer(request, from);
            if (port === from && request.type !== 'media' && request.type !== 'locate') {
                reply({type: 'answer', id, value});
            }
        } catch (error) {
            const {name, message} = error instanceof Error || error instanceof DOMException ? error :
                failure('AbortError', String(error));
            if (port === from) reply({type: 'refused', id, name, message});
        } finally {
            requests--;
        }
    };

    const onMessage = (event: MessageEvent<{type?: unknown} | null>) => {
        const [given] = event.ports;
        if (!given || event.data?.type !== HELLO || !event.source || event.source !== frame()) return;
        closeAll();
        port = given;
        given.onmessage = ({data}: MessageEvent<unknown>) => {
            if (port === given) void receive(data, given);
        };
        reply({type: 'ready'});
    };
    page.addEventListener('message', onMessage);

    return {
        dispose: () => {
            isDisposed = true;
            page.removeEventListener('message', onMessage);
            closeAll();
        }
    };
};
