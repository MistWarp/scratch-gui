export const LINK_NAME = 'mw:devices';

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

export interface LocateRequest {
    id: number;
    options: LocationOptions;
    watch: boolean;
}

export interface TrackAt {
    id: number;
    track: 'audio' | 'video';
}

export const PLACE_NUMBERS = [
    'latitude', 'longitude', 'accuracy', 'altitude', 'altitudeAccuracy', 'heading', 'speed'
] as const;

const BOUNDS = ['exact', 'ideal', 'max', 'min'] as const;
const MOST_CHOICES = 16;

const CONSTRAINT_NAMES = [
    'aspectRatio', 'autoGainControl', 'channelCount', 'deviceId', 'echoCancellation', 'facingMode', 'frameRate',
    'groupId', 'height', 'latency', 'noiseSuppression', 'sampleRate', 'sampleSize', 'width'
];

const LOCATION_NUMBERS = ['maximumAge', 'timeout'] as const;

type Loose = Record<string, unknown>;

const isLoose = (value: unknown): value is Loose => typeof value === 'object' && value !== null;

type Simple = boolean | number | string;

const isSimple = (value: unknown): value is Simple => ['boolean', 'number', 'string'].includes(typeof value);

const readSetting = (value: unknown): Simple | Simple[] | null => {
    if (isSimple(value)) return value;
    if (!Array.isArray(value)) return null;
    return (value as unknown[]).slice(0, MOST_CHOICES).filter(isSimple);
};

const readChoice = (value: unknown): unknown => {
    if (!isLoose(value) || Array.isArray(value)) return readSetting(value);
    const choice: Loose = {};
    for (const bound of BOUNDS) {
        const setting = readSetting(value[bound]);
        if (setting !== null) choice[bound] = setting;
    }
    return choice;
};

export const readConstraint = (value: unknown): Constraint => {
    if (!isLoose(value)) return Boolean(value);
    const constraint: Loose = {};
    for (const name of CONSTRAINT_NAMES) {
        const choice = Object.hasOwn(value, name) ? readChoice(value[name]) : null;
        if (choice !== null) constraint[name] = choice;
    }
    return constraint;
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

export const readKind = (value: unknown): DeviceKind | null => (
    (DEVICE_KINDS as readonly unknown[]).includes(value) ? value as DeviceKind : null
);

export const readId = (value: unknown): number | null => (
    isLoose(value) && Number.isSafeInteger(value.id) ? value.id as number : null
);

export const readLocate = (value: unknown): LocateRequest | null => {
    const id = readId(value);
    if (id === null || !isLoose(value)) return null;
    return {id, watch: value.watch === true, options: readLocationOptions(value.options)};
};

export const readTrack = (value: unknown): TrackAt | null => {
    const id = readId(value);
    if (id === null || !isLoose(value) || (value.track !== 'audio' && value.track !== 'video')) return null;
    return {id, track: value.track};
};

export const kindsOf = ({audio, video}: MediaRequest): DeviceKind[] => [
    ...(audio ? ['microphone' as const] : []),
    ...(video ? ['camera' as const] : [])
];

export const placeOf = ({coords, timestamp}: GeolocationPosition): Place => ({
    timestamp,
    coords: Object.fromEntries(PLACE_NUMBERS.map(name => [name, coords[name]])) as Place['coords']
});
