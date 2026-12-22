import {createContext, Fragment, h, render} from 'preact';
import {useContext, useEffect, useLayoutEffect, useMemo, useRef} from 'preact/hooks';
import type {Presence} from '@rotur/ui/status';
import {RoturUIProvider, type RoturUIConfig} from '@rotur/ui';
import {
    Avatar, LoopingVideo, ProfileCard, type AvatarProps, type LoopingVideoProps, type ProfileData
} from '@rotur/ui/profile';
import '@rotur/ui/ui.css?global';

export interface CardPreview {
    profile: ProfileData;
    background?: string;
    poster?: string;
    profileOverlay?: string;
    profileOverlayStill?: string;
    paused?: boolean;
    sample?: boolean;
}

export interface MountedCard {
    update: (preview: CardPreview) => void;
    unmount: () => void;
}

interface Playback {
    paused: boolean;
    poster: string;
    sample: boolean;
}

const PlaybackContext = createContext<Playback>({paused: false, poster: '', sample: false});

const PreviewVideo = ({src, className, style}: LoopingVideoProps) => {
    const {paused, poster} = useContext(PlaybackContext);
    const video = useRef<HTMLVideoElement>(null);

    useEffect(() => {
        const element = video.current;
        if (!element) return;
        if (paused) element.pause();
        else element.play().catch(() => null);
    }, [paused, src]);

    const pausedPreload = poster ? 'none' : 'metadata';
    return h('video', {
        'ref': video,
        src,
        'poster': poster || undefined,
        className,
        style,
        'autoPlay': !paused,
        'muted': true,
        'loop': true,
        'playsInline': true,
        'preload': paused ? pausedPreload : 'auto',
        'aria-hidden': 'true'
    });
};

const PreviewAvatar = (props: AvatarProps) => {
    const {sample} = useContext(PlaybackContext);
    return sample ?
        h('span', {
            className: props.className,
            style: {display: 'block', borderRadius: '50%', background: 'var(--color-surface-hover)'}
        }) :
        h(Avatar, props);
};

const CONFIG: Partial<RoturUIConfig> = {components: {Avatar: PreviewAvatar, Video: PreviewVideo}};
const SECTIONS = ['bio', 'joinedDate'];

const Preview = ({
    profile, background = '', poster = '', profileOverlay = '', profileOverlayStill = '', paused = false, sample = false
}: CardPreview) => {
    const worn = useMemo<ProfileData>(() => ({
        ...profile,
        background,
        profile_video: '',
        profile_overlay: '',
        profile_overlay_thumb: ''
    }), [profile, background]);
    const playback = useMemo<Playback>(() => ({paused, poster, sample}), [paused, poster, sample]);
    const overlay = (paused && profileOverlayStill) || profileOverlay || profileOverlayStill;
    return h(PlaybackContext.Provider, {value: playback},
        h(RoturUIProvider, {
            config: CONFIG,
            children: h(ProfileCard, {
                username: worn.username,
                profile: worn,
                bannerSrc: worn.banner || null,
                profileOverlay: overlay || null,
                profileOverlayThumb: overlay || null,
                sections: SECTIONS
            })
        }));
};

export const mountCardPreview = (element: Element, preview: CardPreview): MountedCard => {
    const update = (next: CardPreview): void => {
        render(h(Preview, next), element);
    };
    update(preview);
    return {
        update,
        unmount: () => {
            render(null, element);
        }
    };
};

export interface ProfileCardOptions {
    profile: ProfileData;
    poster?: string;
    presence?: Presence;
    statusText?: string;
    avatarOverlay?: string;
    body: HTMLElement;
}

export interface MountedProfile {
    update: (options: ProfileCardOptions) => void;
    unmount: () => void;
}

const PosterContext = createContext('');
const VIDEO = {opacity: 1, brightness: 0.62};
const BODY = ['body'];

const CardVideo = (props: LoopingVideoProps) => {
    const poster = useContext(PosterContext);
    return h(Fragment, null,
        poster ? h('img', {src: poster, alt: '', className: props.className, style: props.style}) : null,
        h(LoopingVideo, props));
};

const PROFILE_CONFIG: Partial<RoturUIConfig> = {components: {Video: CardVideo}};

const Body = ({element}: {element: HTMLElement}) => {
    const host = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        host.current?.appendChild(element);
    }, [element]);
    return h('div', {ref: host});
};

const Profile = ({
    body, profile, poster = '', presence, statusText = '', avatarOverlay = ''
}: ProfileCardOptions) => h(PosterContext.Provider, {value: poster},
    h(RoturUIProvider, {
        config: PROFILE_CONFIG,
        children: h(ProfileCard, {
            username: profile.username,
            profile,
            width: '100%',
            bannerSrc: profile.banner || null,
            overlay: avatarOverlay || undefined,
            presence,
            statusText,
            sections: BODY,
            extraSections: {body: h(Body, {element: body})},
            renderName: (variant, className) => (variant === 'display' ?
                h('h1', {
                    className, style: {margin: 0, color: 'var(--color-text)'}
                }, profile.display_name || profile.username) :
                h('span', {className}, `@${profile.username}`)),
            video: VIDEO
        })
    }));

export const mountProfileCard = (element: Element, options: ProfileCardOptions): MountedProfile => {
    const update = (next: ProfileCardOptions): void => {
        render(h(Profile, next), element);
    };
    update(options);
    return {
        update,
        unmount: () => {
            render(null, element);
        }
    };
};
