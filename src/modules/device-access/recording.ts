import {kindsOf, readMediaRequest, type DeviceKind} from './protocol';

type Record = MediaDevices['getUserMedia'];

let original: Record | null = null;

export const askBeforeRecording = (
    ask: (kind: DeviceKind) => Promise<boolean>, {navigator}: Pick<Window, 'navigator'> = window
): (() => void) => {
    const mediaDevices = navigator.mediaDevices as MediaDevices | undefined;
    if (!mediaDevices || original) return () => undefined;
    const record = mediaDevices.getUserMedia.bind(mediaDevices);
    original = record;
    mediaDevices.getUserMedia = async constraints => {
        for (const kind of kindsOf(readMediaRequest(constraints))) {
            if (!await ask(kind)) throw new DOMException('Permission denied', 'NotAllowedError');
        }
        return record(constraints);
    };
    return () => {
        Reflect.deleteProperty(mediaDevices, 'getUserMedia');
        original = null;
    };
};

export const recordForUser = (
    constraints: MediaStreamConstraints, {navigator}: Pick<Window, 'navigator'> = window
): Promise<MediaStream> => {
    if (original) return original(constraints);
    const mediaDevices = navigator.mediaDevices as MediaDevices | undefined;
    if (!mediaDevices) return Promise.reject(new DOMException('Recording is not available', 'NotSupportedError'));
    return mediaDevices.getUserMedia(constraints);
};
