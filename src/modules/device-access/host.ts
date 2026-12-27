import {createAsker, type AskForDevice} from './asker';
import {createFrameHost, withTransfer} from '../frame-link';
import {openStream, type OutgoingStream} from './outgoing-stream';
import {
    LINK_NAME, kindsOf, placeOf, readId, readKind, readLocate, readMediaRequest, readTrack,
    type DeviceKind, type ListedDevice
} from './protocol';

export interface DeviceHostOptions {
    ask: AskForDevice;
    frame: () => Window | null | undefined;
    page?: Window;
}

const MOST_STREAMS = 8;
const MOST_WATCHES = 16;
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

type FullScreenDocument = Partial<Document> & {
    webkitExitFullscreen?: () => unknown;
    webkitFullscreenElement?: Element | null;
};

const leaveFullScreen = async (page: FullScreenDocument) => {
    if (!page.fullscreenElement && !page.webkitFullscreenElement) return;
    try {
        await (page.exitFullscreen ?? page.webkitExitFullscreen)?.call(page as Document);
    } catch {
        return;
    }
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
    const asker = createAsker(async kind => {
        await leaveFullScreen(page.document);
        return ask(kind);
    });
    const opened = new Set<MediaStream>();
    const streams = new Map<number, OutgoingStream>();
    const watches = new Map<number, number>();
    const waitingForPlace = new Set<number>();
    let connection = 0;
    let lastStream = 0;
    let opening = 0;

    const isSameFrame = (startedIn: number) => link.isConnected() && connection === startedIn;

    const requireAll = async (kinds: DeviceKind[]) => {
        const startedIn = connection;
        for (const kind of kinds) {
            if (!await asker.ask(kind)) throw failure('NotAllowedError', 'Permission denied');
            if (!isSameFrame(startedIn)) throw failure('AbortError', 'The project was closed.');
        }
    };

    const openMedia = async (value: unknown) => {
        const request = readMediaRequest(value);
        const startedIn = connection;
        await requireAll(kindsOf(request));
        const running = [...streams.values()].filter(stream => !stream.isStopped()).length;
        if (running + opening >= MOST_STREAMS) throw failure('AbortError', 'Too many streams are open.');
        opening++;
        let media: MediaStream | null = null;
        try {
            media = await navigator.mediaDevices.getUserMedia(request);
            opened.add(media);
            if (!isSameFrame(startedIn)) throw failure('AbortError', 'The project was closed.');
            const id = ++lastStream;
            const stream = await openStream(id, media, link.send);
            if (!isSameFrame(startedIn)) {
                stream.stop();
                throw failure('AbortError', 'The project was closed.');
            }
            streams.set(id, stream);
            opened.delete(media);
            return withTransfer({id, stream: stream.details}, stream.transfer);
        } catch (error) {
            for (const track of media?.getTracks() ?? []) track.stop();
            if (media) opened.delete(media);
            throw error;
        } finally {
            opening--;
        }
    };

    const locate = async (value: unknown) => {
        const request = readLocate(value);
        if (!request) throw failure('NotSupportedError', 'Not available');
        const {id, options, watch} = request;
        if (watches.has(id) || waitingForPlace.has(id) || watches.size + waitingForPlace.size >= MOST_WATCHES) {
            throw failure('AbortError', 'Too many places are being watched.');
        }
        const startedIn = connection;
        waitingForPlace.add(id);
        try {
            await requireAll(['location']);
        } catch (error) {
            waitingForPlace.delete(id);
            throw error;
        }
        if (!waitingForPlace.delete(id)) return;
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
            asker.forget();
            for (const stream of streams.values()) stream.stop();
            streams.clear();
            for (const media of opened) {
                for (const track of media.getTracks()) track.stop();
            }
            opened.clear();
            for (const watch of watches.values()) navigator.geolocation.clearWatch(watch);
            watches.clear();
            waitingForPlace.clear();
        },
        events: {
            'drawn': value => streams.get(readId(value) ?? 0)?.drawn(),
            'start': value => streams.get(readId(value) ?? 0)?.start(),
            'stop-locating': stopLocating,
            'stop-track': stopTrack
        },
        handlers: {
            'ask': value => {
                const kind = readKind(value);
                return kind ? asker.ask(kind) : false;
            },
            'list-devices': () => listDevices(navigator, asker.isAllowed),
            locate,
            'media': openMedia,
            'read-clipboard': value => readClipboard(navigator, value === 'text')
        }
    });

    return {dispose: link.dispose};
};
