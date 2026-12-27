import type {StreamDetails} from './protocol';
import {receiveSound} from './worklets';

export interface IncomingStream {
    stream: MediaStream;
    draw: (picture: ImageBitmap) => void;
    end: (track: 'audio' | 'video') => void;
}

const follow = (
    first: MediaStreamTrack, label: string, onAllStopped: () => void
): {stopAll: () => void} => {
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
        track.clone = () => watch(clone());
        return track;
    };
    watch(first);
    return {
        stopAll: () => {
            for (const track of [...live]) {
                live.delete(track);
                MediaStreamTrack.prototype.stop.call(track);
                track.dispatchEvent(new Event('ended'));
            }
        }
    };
};

export const receiveStream = async (
    {audio, video}: StreamDetails, onStopped: (track: 'audio' | 'video') => void
): Promise<IncomingStream> => {
    const stream = new MediaStream();
    const followed: Partial<Record<'audio' | 'video', {stopAll: () => void}>> = {};
    let draw = (picture: ImageBitmap) => {
        picture.close();
    };
    if (audio) {
        const context = new AudioContext({sampleRate: audio.rate});
        const destination = new MediaStreamAudioDestinationNode(context, {channelCount: audio.channels});
        const node = await receiveSound(context, audio.channels, audio.port);
        node.connect(destination);
        void context.resume();
        const [track] = destination.stream.getAudioTracks();
        if (track) {
            stream.addTrack(track);
            followed.audio = follow(track, audio.label, () => {
                void context.close();
                onStopped('audio');
            });
        }
    }
    if (video) {
        const canvas = document.createElement('canvas');
        canvas.width = video.width;
        canvas.height = video.height;
        const surface = canvas.getContext('2d');
        const [track] = canvas.captureStream().getVideoTracks();
        draw = picture => {
            if (canvas.width !== picture.width) canvas.width = picture.width;
            if (canvas.height !== picture.height) canvas.height = picture.height;
            surface?.drawImage(picture, 0, 0);
            picture.close();
        };
        if (track) {
            stream.addTrack(track);
            followed.video = follow(track, video.label, () => {
                onStopped('video');
            });
        }
    }
    return {
        stream,
        draw: picture => {
            draw(picture);
        },
        end: track => followed[track]?.stopAll()
    };
};
