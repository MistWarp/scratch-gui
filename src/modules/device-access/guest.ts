import {receiveStream, type IncomingStream} from './incoming-stream';
import {
    HELLO, readLocationOptions, readMediaRequest,
    type DeviceKind, type GuestRequest, type HostReply, type ListedDevice, type Place
} from './protocol';

export interface FramedDevices {
    ask: (kind: DeviceKind) => Promise<boolean>;
}

interface Waiting {
    resolve: (value: unknown) => void;
    reject: (error: DOMException) => void;
}

interface Locating {
    onPlace: PositionCallback;
    onNoPlace?: PositionErrorCallback | null;
    watch: boolean;
}

const CONNECT_TIMEOUT = 5000;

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
    const waiting = new Map<number, Waiting>();
    const streams = new Map<number, IncomingStream>();
    const locating = new Map<number, Locating>();
    const allowed = new Set<DeviceKind>();
    let lastId = 0;
    let connection: Promise<MessagePort> | null = null;

    const receive = (message: HostReply, port: MessagePort) => {
        const send = (request: GuestRequest) => {
            port.postMessage(request);
        };
        switch (message.type) {
        case 'answer':
            waiting.get(message.id)?.resolve(message.value);
            waiting.delete(message.id);
            return;
        case 'refused': {
            const error = new DOMException(message.message, message.name);
            waiting.get(message.id)?.reject(error);
            waiting.delete(message.id);
            locating.get(message.id)?.onNoPlace?.(positionError(1, message.message));
            locating.delete(message.id);
            return;
        }
        case 'stream': {
            const {id} = message;
            const request = waiting.get(id);
            waiting.delete(id);
            receiveStream(message.stream, track => {
                send({type: 'stop-track', id, track});
            }).then(incoming => {
                streams.set(id, incoming);
                send({type: 'drawn', id});
                request?.resolve(incoming.stream);
            }, () => {
                send({type: 'stop-track', id, track: 'audio'});
                send({type: 'stop-track', id, track: 'video'});
                request?.reject(new DOMException('Could not start the stream', 'AbortError'));
            });
            return;
        }
        case 'picture':
            streams.get(message.id)?.draw(message.picture);
            send({type: 'drawn', id: message.id});
            return;
        case 'ended':
            streams.get(message.id)?.end(message.track);
            return;
        case 'place': {
            const request = locating.get(message.id);
            if (!request?.watch) locating.delete(message.id);
            allowed.add('location');
            request?.onPlace(positionOf(message.place));
            return;
        }
        case 'no-place': {
            const request = locating.get(message.id);
            if (!request?.watch) locating.delete(message.id);
            request?.onNoPlace?.(positionError(message.code, message.message));
        }
        }
    };

    const connect = () => {
        connection ??= new Promise<MessagePort>((resolve, reject) => {
            const {port1, port2} = new MessageChannel();
            const timer = setTimeout(() => {
                connection = null;
                port1.close();
                reject(new DOMException('Permission denied', 'NotAllowedError'));
            }, CONNECT_TIMEOUT);
            port1.onmessage = ({data}: MessageEvent<HostReply>) => {
                if (data.type === 'ready') {
                    clearTimeout(timer);
                    resolve(port1);
                } else {
                    receive(data, port1);
                }
            };
            page.parent.postMessage({type: HELLO}, '*', [port2]);
        });
        return connection;
    };

    const request = async (create: (id: number) => GuestRequest): Promise<unknown> => {
        const port = await connect();
        const id = ++lastId;
        return new Promise((resolve, reject) => {
            waiting.set(id, {resolve, reject});
            port.postMessage(create(id));
        });
    };

    const ask = async (kind: DeviceKind) => {
        const isAllowed = await request(id => ({type: 'ask', id, kind})).catch(() => false) === true;
        if (isAllowed) allowed.add(kind);
        return isAllowed;
    };

    const locate = (
        watch: boolean, onPlace: PositionCallback, onNoPlace?: PositionErrorCallback | null, options?: PositionOptions
    ): number => {
        const id = ++lastId;
        locating.set(id, {onPlace, onNoPlace, watch});
        connect().then(port => {
            if (!locating.has(id)) return;
            port.postMessage({type: 'locate', id, watch, options: readLocationOptions(options)});
        }, () => {
            locating.delete(id);
            onNoPlace?.(positionError(1, 'Permission denied'));
        });
        return id;
    };

    const replace = (target: object | undefined, methods: Record<string, unknown>) => {
        if (!target) return;
        for (const [name, value] of Object.entries(methods)) {
            Object.defineProperty(target, name, {configurable: true, writable: true, value});
        }
    };

    replace(navigator.mediaDevices, {
        enumerateDevices: async () => {
            const devices = await request(id => ({type: 'list-devices', id})) as ListedDevice[];
            return devices.map(device => ({...device, toJSON: () => device}));
        },
        getUserMedia: async (constraints?: MediaStreamConstraints) => {
            const media = readMediaRequest(constraints);
            if (!media.audio && !media.video) throw new TypeError('At least one of audio and video must be requested');
            const stream = await request(id => ({type: 'media', id, request: media}));
            if (media.audio) allowed.add('microphone');
            if (media.video) allowed.add('camera');
            return stream;
        }
    });
    replace(navigator.geolocation, {
        clearWatch: (id: number) => {
            if (!locating.delete(id)) return;
            void connect().then(port => {
                port.postMessage({type: 'stop-locating', id});
            }, () => undefined);
        },
        getCurrentPosition: (...args: Parameters<Geolocation['getCurrentPosition']>) => {
            locate(false, ...args);
        },
        watchPosition: (...args: Parameters<Geolocation['watchPosition']>) => locate(true, ...args)
    });
    replace(navigator.clipboard, {
        read: async () => {
            const items = await request(id => ({type: 'read-clipboard', id, textOnly: false}));
            const parts = typeof items === 'string' ? [{'text/plain': new Blob([items], {type: 'text/plain'})}] :
                items as Record<string, Blob>[];
            return parts.filter(part => Object.keys(part).length > 0).map(part => new ClipboardItem(part));
        },
        readText: () => request(id => ({type: 'read-clipboard', id, textOnly: true}))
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

    return {ask};
};
