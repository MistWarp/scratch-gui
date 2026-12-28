import React, {useEffect, useRef, useState} from 'react';
import {cardThumbnail, thumbnailSources} from '../sized-thumbnail.js';

const CARD_WIDTH = '300px';

const fallbackTitle = title => {
    const text = title || '?';
    return text.length > 5 ? `${text.slice(0, 5)}…` : text;
};

const ProjectThumbnail = ({
    project,
    className,
    fallbackClassName,
    lazy = false,
    onError
}) => {
    const image = useRef(null);
    const [playing, setPlaying] = useState(null);
    const [unavailable, setUnavailable] = useState(null);
    const [failed, setFailed] = useState(false);
    const thumbUrl = project.thumbUrl;
    useEffect(() => setFailed(false), [thumbUrl]);
    useEffect(() => {
        const node = image.current;
        if (!node || !/[?&]animated=1(&|$)/.test(thumbUrl) || !window.matchMedia) return;
        const target = node.closest('article, a, button') || node.parentElement || node;
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
        const touch = window.matchMedia('(hover: none)');
        let visible = false;
        let hover = false;
        const update = () => setPlaying(!reduced.matches && (touch.matches ? visible : hover) ? thumbUrl : null);
        const enter = () => {
            hover = true;
            update();
        };
        const leave = () => {
            hover = false;
            update();
        };
        const observer = window.IntersectionObserver && new IntersectionObserver(entries => {
            visible = entries[entries.length - 1].intersectionRatio >= 0.75;
            update();
        }, {threshold: 0.75});
        if (observer) observer.observe(node);
        target.addEventListener('mouseenter', enter);
        target.addEventListener('mouseleave', leave);
        reduced.addEventListener('change', update);
        touch.addEventListener('change', update);
        return () => {
            if (observer) observer.disconnect();
            target.removeEventListener('mouseenter', enter);
            target.removeEventListener('mouseleave', leave);
            reduced.removeEventListener('change', update);
            touch.removeEventListener('change', update);
        };
    }, [thumbUrl, failed]);
    const play = playing === thumbUrl && unavailable !== thumbUrl;
    if (!project.thumbUrl || failed) {
        return (
            <span className={fallbackClassName}>
                {fallbackTitle(project.title)}
            </span>
        );
    }
    return (
        <img
            ref={image}
            className={className}
            loading={lazy ? 'lazy' : 'eager'}
            sizes={lazy ? `auto, ${CARD_WIDTH}` : CARD_WIDTH}
            srcSet={play ? null : thumbnailSources(thumbUrl)}
            src={play ? `${thumbUrl}&play=1` : cardThumbnail(thumbUrl)}
            alt=""
            onError={e => {
                if (play) {
                    setUnavailable(thumbUrl);
                    return;
                }
                setFailed(true);
                if (onError) onError(e);
            }}
        />
    );
};

export {fallbackTitle};
export default ProjectThumbnail;
