export const HELLO = 'mw:devices';

export const DEVICE_KINDS = ['microphone', 'camera', 'location'] as const;

export type DeviceKind = typeof DEVICE_KINDS[number];

export type Constraint = boolean | Record<string, unknown>;

export interface MediaRequest {
    audio: Constraint;
    video: Constraint;
}

export interface Place {
    timestamp: number;
    coords: Record<typeof PLACE_NUMBERS[number], number | null>;
}

export interface ListedDevice {
    deviceId: string;
    groupId: string;
    kind: MediaDeviceKind;
    label: string;
}

export interface LocationOptions {
    enableHighAccuracy?: boolean;
    maximumAge?: number;
    timeout?: number;
}

export type GuestRequest = {type: 'ask'; id: number; kind: DeviceKind} |
    {type: 'media'; id: number; request: MediaRequest} |
    {type: 'stop-track'; id: number; track: 'audio' | 'video'} |
    {type: 'drawn'; id: number} |
    {type: 'locate'; id: number; watch: boolean; options: LocationOptions} |
    {type: 'stop-locating'; id: number} |
    {type: 'read-clipboard'; id: number; textOnly: boolean} |
    {type: 'list-devices'; id: number};

export interface AudioDetails {
    channels: number;
    label: string;
    port: MessagePort;
    rate: number;
}

export interface VideoDetails {
    height: number;
    label: string;
    width: number;
}

export interface StreamDetails {
    audio?: AudioDetails;
    video?: VideoDetails;
}

export type HostReply = {type: 'ready'} |
    {type: 'answer'; id: number; value: unknown} |
    {type: 'refused'; id: number; name: string; message: string} |
    {type: 'stream'; id: number; stream: StreamDetails} |
    {type: 'picture'; id: number; picture: ImageBitmap} |
    {type: 'ended'; id: number; track: 'audio' | 'video'} |
    {type: 'place'; id: number; place: Place} |
    {type: 'no-place'; id: number; code: number; message: string};

export const PLACE_NUMBERS = [
    'latitude', 'longitude', 'accuracy', 'altitude', 'altitudeAccuracy', 'heading', 'speed'
] as const;

const CONSTRAINT_NAMES = new Set([
    'aspectRatio', 'autoGainControl', 'channelCount', 'deviceId', 'echoCancellation', 'facingMode', 'frameRate',
    'groupId', 'height', 'latency', 'noiseSuppression', 'sampleRate', 'sampleSize', 'width'
]);

const LOCATION_NUMBERS = ['maximumAge', 'timeout'] as const;

type Loose = Record<string, unknown>;

const isLoose = (value: unknown): value is Loose => typeof value === 'object' && value !== null;

const plain = (value: unknown): unknown => {
    try {
        return JSON.parse(JSON.stringify(value)) as unknown;
    } catch {
        return null;
    }
};

export const readConstraint = (value: unknown): Constraint => {
    if (!isLoose(value)) return Boolean(value);
    const copy = plain(value);
    if (!isLoose(copy)) return true;
    return Object.fromEntries(Object.entries(copy).filter(([name]) => CONSTRAINT_NAMES.has(name)));
};

export const readMediaRequest = (value: unknown): MediaRequest => {
    const request = isLoose(value) ? value : {};
    return {audio: readConstraint(request.audio), video: readConstraint(request.video)};
};

export const readLocationOptions = (value: unknown): LocationOptions => {
    const given = isLoose(value) ? value : {};
    const options: LocationOptions = {enableHighAccuracy: given.enableHighAccuracy === true};
    for (const name of LOCATION_NUMBERS) {
        const number = given[name];
        if (typeof number === 'number' && number >= 0) options[name] = number;
    }
    return options;
};

const isKind = (value: unknown): value is DeviceKind => (DEVICE_KINDS as readonly unknown[]).includes(value);

export const readGuestRequest = (data: unknown): GuestRequest | null => {
    if (!isLoose(data) || !Number.isSafeInteger(data.id)) return null;
    const id = data.id as number;
    switch (data.type) {
    case 'ask':
        return isKind(data.kind) ? {type: 'ask', id, kind: data.kind} : null;
    case 'media':
        return {type: 'media', id, request: readMediaRequest(data.request)};
    case 'stop-track':
        return data.track === 'audio' || data.track === 'video' ? {type: 'stop-track', id, track: data.track} : null;
    case 'drawn':
    case 'stop-locating':
    case 'list-devices':
        return {type: data.type, id};
    case 'locate':
        return {type: 'locate', id, watch: data.watch === true, options: readLocationOptions(data.options)};
    case 'read-clipboard':
        return {type: 'read-clipboard', id, textOnly: data.textOnly === true};
    default:
        return null;
    }
};

export const kindsOf = ({audio, video}: MediaRequest): DeviceKind[] => [
    ...(audio ? ['microphone' as const] : []),
    ...(video ? ['camera' as const] : [])
];

export const placeOf = ({coords, timestamp}: GeolocationPosition): Place => ({
    timestamp,
    coords: Object.fromEntries(PLACE_NUMBERS.map(name => [name, coords[name]])) as Place['coords']
});
