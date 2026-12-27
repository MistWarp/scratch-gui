import {createFrameGuest} from '../frame-link';
import {receiveStream, type IncomingStream} from './incoming-stream';
import {
    LINK_NAME, readLocationOptions, readMediaRequest,
    type DeviceKind, type ListedDevice, type MediaRequest, type Place, type StreamDetails, type TrackAt
} from './protocol';

export interface FramedDevices {
    ask: (kind: DeviceKind) => Promise<boolean>;
}

interface Locating {
    onPlace: PositionCallback;
    onNoPlace?: PositionErrorCallback | null;
    watch: boolean;
}

const REPLACED = new Set<object>();

const PERMISSIONS: Record<string, DeviceKind> = {
    camera: 'camera',
    geolocation: 'location',
    microphone: 'microphone'
};

const positionOf = ({coords, timestamp}: Place): GeolocationPosition => {
    const plain = {coords, timestamp};
    return {
        ...plain,
        coords: {...coords, toJSON: () => coords},
        toJSON: () => plain
    } as GeolocationPosition;
};

const positionError = (code: number, message: string): GeolocationPositionError => ({
    code, message, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3
});

export const installFramedDevices = (page: Window = window): FramedDevices => {
    const {navigator} = page;
    const streams = new Map<number, IncomingStream>();
    const reusable = new Map<string, IncomingStream>();
    const locating = new Map<number, Locating>();
    const allowed = new Set<DeviceKind>();
    let lastPlace = 0;

    const link = createFrameGuest({
        name: LINK_NAME,
        page,
        onDisconnect: () => {
            allowed.clear();
            for (const stream of streams.values()) {
                stream.end('audio');
                stream.end('video');
            }
            streams.clear();
            reusable.clear();
        },
        events: {
            'ended': value => {
                const {id, track} = value as TrackAt;
                const stream = streams.get(id);
                stream?.end(track);
                if (stream?.isStopped()) streams.delete(id);
            },
            'no-place': value => {
                const {id, code, message} = value as {code: number; id: number; message: string};
                const request = locating.get(id);
                if (!request?.watch) locating.delete(id);
                request?.onNoPlace?.(positionError(code, message));
            },
            'picture': value => {
                const {id, picture} = value as {id: number; picture: ImageBitmap};
                streams.get(id)?.draw(picture);
                link.send('drawn', {id});
            },
            'place': value => {
                const {id, place} = value as {id: number; place: Place};
                const request = locating.get(id);
                if (!request?.watch) locating.delete(id);
                allowed.add('location');
                request?.onPlace(positionOf(place));
            }
        }
    });

    const ask = async (kind: DeviceKind) => {
        const isAllowed = await link.request('ask', kind).catch(() => false) === true;
        if (isAllowed) allowed.add(kind);
        return isAllowed;
    };

    const openMedia = async (request: MediaRequest) => {
        const key = JSON.stringify(request);
        const current = reusable.get(key);
        if (current?.isLive()) return current.copy();
        const {id, stream} = await link.request('media', request) as {id: number; stream: StreamDetails};
        const stopTrack = (track: 'audio' | 'video') => {
            link.send('stop-track', {id, track});
            if (streams.get(id)?.isStopped()) streams.delete(id);
        };
        try {
            const incoming = await receiveStream(stream, stopTrack);
            streams.set(id, incoming);
            reusable.set(key, incoming);
            link.send('start', {id});
            return incoming.stream;
        } catch {
            stopTrack('audio');
            stopTrack('video');
            throw new DOMException('Could not start the stream', 'AbortError');
        }
    };

    const locate = (
        watch: boolean, onPlace: PositionCallback, onNoPlace?: PositionErrorCallback | null, options?: PositionOptions
    ): number => {
        const id = ++lastPlace;
        locating.set(id, {onPlace, onNoPlace, watch});
        link.request('locate', {id, watch, options: readLocationOptions(options)}).catch(() => {
            locating.delete(id);
            onNoPlace?.(positionError(1, 'Permission denied'));
        });
        return id;
    };

    const replace = (target: object | undefined, methods: Record<string, unknown>) => {
        if (!target) return;
        REPLACED.add(target);
        for (const [name, value] of Object.entries(methods)) {
            Object.defineProperty(target, name, {configurable: true, writable: true, value});
        }
    };

    replace(navigator.mediaDevices, {
        enumerateDevices: async () => {
            const devices = await link.request('list-devices') as ListedDevice[];
            return devices.map(device => ({...device, toJSON: () => device}));
        },
        getUserMedia: async (constraints?: MediaStreamConstraints) => {
            const media = readMediaRequest(constraints);
            if (!media.audio && !media.video) throw new TypeError('At least one of audio and video must be requested');
            const stream = await openMedia(media);
            if (media.audio) allowed.add('microphone');
            if (media.video) allowed.add('camera');
            return stream;
        }
    });
    replace(navigator.geolocation, {
        clearWatch: (id: number) => {
            if (locating.delete(id)) link.send('stop-locating', {id});
        },
        getCurrentPosition: (...args: Parameters<Geolocation['getCurrentPosition']>) => {
            locate(false, ...args);
        },
        watchPosition: (...args: Parameters<Geolocation['watchPosition']>) => locate(true, ...args)
    });
    replace(navigator.clipboard, {
        read: async () => {
            const items = await link.request('read-clipboard', 'items');
            const parts = typeof items === 'string' ? [{'text/plain': new Blob([items], {type: 'text/plain'})}] :
                items as Record<string, Blob>[];
            return parts.filter(part => Object.keys(part).length > 0).map(part => new ClipboardItem(part));
        },
        readText: () => link.request('read-clipboard', 'text')
    });

    const permissions = navigator.permissions as Permissions | undefined;
    const query = permissions?.query.bind(permissions);
    replace(permissions, {
        query: (descriptor: PermissionDescriptor) => {
            const kind = PERMISSIONS[descriptor.name];
            const isClipboard = (descriptor.name as string) === 'clipboard-read';
            if (!kind && !isClipboard) return query?.(descriptor);
            const isAllowed = kind ? allowed.has(kind) : isClipboard;
            return Promise.resolve(Object.assign(new EventTarget(), {
                name: descriptor.name, onchange: null, state: isAllowed ? 'granted' : 'prompt'
            }));
        }
    });

    link.connect();
    return {ask};
};
