import type {StreamDetails} from './protocol';
import {sendSound} from './worklets';

export interface OutgoingStream {
    details: StreamDetails;
    transfer: Transferable[];
    start: () => void;
    drawn: () => void;
    isStopped: () => boolean;
    stopTrack: (track: 'audio' | 'video') => void;
    stop: () => void;
}

interface Part<Details> {
    details: Details;
    start?: () => void;
    drawn?: () => void;
    stop: () => void;
}

type Send = (type: string, value: unknown, transfer?: Transferable[]) => void;

const openSound = async (
    track: MediaStreamTrack, stream: MediaStream
): Promise<Part<NonNullable<StreamDetails['audio']>>> => {
    const context = new AudioContext();
    const channels = Math.min(2, track.getSettings().channelCount ?? 1);
    const channel = new MessageChannel();
    const source = context.createMediaStreamSource(new MediaStream([track]));
    try {
        await sendSound(context, source, channels, channel.port1);
        void context.resume();
    } catch (error) {
        void context.close();
        throw error;
    }
    return {
        details: {channels, label: track.label, port: channel.port2, rate: context.sampleRate},
        stop: () => {
            track.stop();
            stream.removeTrack(track);
            void context.close();
        }
    };
};

const openPicture = async (
    id: number, track: MediaStreamTrack, stream: MediaStream, send: Send
): Promise<Part<NonNullable<StreamDetails['video']>>> => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = new MediaStream([track]);
    await video.play();
    let isStopped = false;
    let isDrawn = true;
    let isStarted = false;
    const next = () => {
        if (isStopped) return;
        if (typeof video.requestVideoFrameCallback === 'function') video.requestVideoFrameCallback(sendPicture);
        else requestAnimationFrame(sendPicture);
    };
    const sendPicture = () => {
        if (isStopped) return;
        if (!isDrawn) {
            next();
            return;
        }
        isDrawn = false;
        createImageBitmap(video).then(picture => {
            if (isStopped) picture.close();
            else send('picture', {id, picture}, [picture]);
            next();
        }, () => {
            isDrawn = true;
            next();
        });
    };
    return {
        details: {height: video.videoHeight, label: track.label, width: video.videoWidth},
        start: () => {
            if (isStarted) return;
            isStarted = true;
            next();
        },
        drawn: () => {
            isDrawn = true;
        },
        stop: () => {
            isStopped = true;
            track.stop();
            stream.removeTrack(track);
            video.srcObject = null;
        }
    };
};

export const openStream = async (id: number, stream: MediaStream, send: Send): Promise<OutgoingStream> => {
    const parts: {audio?: Part<NonNullable<StreamDetails['audio']>>;
        video?: Part<NonNullable<StreamDetails['video']>>;} = {};
    const stopTrack = (track: 'audio' | 'video') => {
        parts[track]?.stop();
        Reflect.deleteProperty(parts, track);
    };
    const stop = () => {
        stopTrack('audio');
        stopTrack('video');
        for (const track of stream.getTracks()) track.stop();
    };
    const [sound] = stream.getAudioTracks();
    const [picture] = stream.getVideoTracks();
    try {
        if (sound) parts.audio = await openSound(sound, stream);
        if (picture) parts.video = await openPicture(id, picture, stream, send);
    } catch (error) {
        stop();
        throw error;
    }
    for (const [name, track] of [['audio', sound], ['video', picture]] as const) {
        track?.addEventListener('ended', () => {
            stopTrack(name);
            send('ended', {id, track: name});
        });
    }
    return {
        details: {audio: parts.audio?.details, video: parts.video?.details},
        transfer: parts.audio ? [parts.audio.details.port] : [],
        start: () => parts.video?.start?.(),
        drawn: () => parts.video?.drawn?.(),
        isStopped: () => !parts.audio && !parts.video,
        stopTrack,
        stop
    };
};
