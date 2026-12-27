import type {AudioDetails, StreamDetails, VideoDetails} from './protocol';
import {receiveSound} from './worklets';

type TrackName = 'audio' | 'video';

interface FollowedTrack {
    isLive: () => boolean;
    stopAll: () => void;
}

export interface IncomingStream {
    copy: () => MediaStream;
    draw: (picture: ImageBitmap) => void;
    end: (track: TrackName) => void;
    isLive: () => boolean;
    isStopped: () => boolean;
    stream: MediaStream;
}

const follow = (first: MediaStreamTrack, label: string, onAllStopped: () => void): FollowedTrack => {
    const live = new Set<MediaStreamTrack>();
    const watch = (track: MediaStreamTrack) => {
        const stop = track.stop.bind(track);
        const clone = track.clone.bind(track);
        live.add(track);
        Object.defineProperty(track, 'label', {configurable: true, value: label});
        track.stop = () => {
            stop();
            if (live.delete(track) && live.size === 0) onAllStopped();
        };
        track.clone = () => {
            const copy = clone();
            return copy.readyState === 'live' ? watch(copy) : copy;
        };
        return track;
    };
    watch(first);
    return {
        isLive: () => live.size > 0,
        stopAll: () => {
            for (const track of [...live]) {
                live.delete(track);
                MediaStreamTrack.prototype.stop.call(track);
                track.dispatchEvent(new Event('ended'));
            }
        }
    };
};

const makeStream = (tracks: MediaStreamTrack[]): MediaStream => {
    const stream = new MediaStream(tracks);
    stream.clone = () => makeStream(stream.getTracks().map(track => track.clone()));
    return stream;
};

const keepPlaying = (context: AudioContext) => {
    const resume = () => {
        if (context.state === 'suspended') context.resume().catch(() => undefined);
        else stop();
    };
    const stop = () => {
        for (const type of ['pointerdown', 'pointerup', 'keydown']) window.removeEventListener(type, resume, true);
    };
    for (const type of ['pointerdown', 'pointerup', 'keydown']) window.addEventListener(type, resume, true);
    resume();
};

const openSound = async ({channels, label, port, rate}: AudioDetails, onStopped: () => void) => {
    const context = new AudioContext({sampleRate: rate});
    const destination = new MediaStreamAudioDestinationNode(context, {channelCount: channels});
    const node = await receiveSound(context, channels, port);
    node.connect(destination);
    keepPlaying(context);
    const [track] = destination.stream.getAudioTracks();
    if (!track) throw new Error('No sound');
    const close = () => {
        void context.close();
    };
    const followed = follow(track, label, () => {
        close();
        onStopped();
    });
    return {close, followed, track};
};

const openPicture = ({height, label, width}: VideoDetails, onStopped: () => void) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const surface = canvas.getContext('2d');
    const [track] = canvas.captureStream().getVideoTracks();
    if (!track) throw new Error('No picture');
    return {
        track,
        followed: follow(track, label, onStopped),
        draw: (picture: ImageBitmap) => {
            if (canvas.width !== picture.width) canvas.width = picture.width;
            if (canvas.height !== picture.height) canvas.height = picture.height;
            surface?.drawImage(picture, 0, 0);
            picture.close();
        }
    };
};

export const receiveStream = async (
    {audio, video}: StreamDetails, onStopped: (track: TrackName) => void
): Promise<IncomingStream> => {
    const sound = audio && await openSound(audio, () => {
        onStopped('audio');
    });
    const picture = video && openPicture(video, () => {
        onStopped('video');
    });
    const parts = [sound, picture].filter(part => typeof part !== 'undefined');
    const stream = makeStream(parts.map(({track}) => track));
    return {
        stream,
        copy: () => makeStream(parts.map(({track}) => Object.assign(track.clone(), {enabled: true}))),
        draw: bitmap => {
            if (picture) picture.draw(bitmap);
            else bitmap.close();
        },
        end: track => {
            if (track === 'video') {
                picture?.followed.stopAll();
            } else if (sound?.followed.isLive()) {
                sound.followed.stopAll();
                sound.close();
            }
        },
        isLive: () => parts.every(({followed, track}) => followed.isLive() && track.readyState === 'live'),
        isStopped: () => !parts.some(({followed}) => followed.isLive())
    };
};
