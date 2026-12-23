import {useCallback, useEffect, useRef, useState} from 'react';
import {projectUrl} from './api';
import {trackProjects} from './analytics.js';

const SEND_DELAY_MS = 1000;
const MAX_SHOWN = 50;

export const openedProject = (list, target, projects) => {
    const link = target.closest('a');
    const index = [...list.children].findIndex(card => card.contains(target));
    const project = projects[index];
    return link && project && link.getAttribute('href') === projectUrl(project) ? project.id : '';
};

const useProjectExposure = (surface, projects) => {
    const [list, setList] = useState(null);
    const seen = useRef(new Set());

    const cleared = !projects;

    useEffect(() => {
        seen.current = new Set();
    }, [surface, cleared]);

    useEffect(() => {
        if (!surface || !projects || !list || typeof IntersectionObserver !== 'function') return () => {};
        const cards = [...list.children];
        const waiting = new Set();
        let timer = null;
        const flush = () => {
            clearTimeout(timer);
            timer = null;
            const shown = [...waiting];
            waiting.clear();
            for (let start = 0; start < shown.length; start += MAX_SHOWN) {
                trackProjects(surface, {shown: shown.slice(start, start + MAX_SHOWN)});
            }
        };
        const observer = new IntersectionObserver(entries => {
            for (const entry of entries) {
                const project = projects[cards.indexOf(entry.target)];
                if (!entry.isIntersecting || !project || seen.current.has(project.id)) continue;
                seen.current.add(project.id);
                waiting.add(project.id);
                observer.unobserve(entry.target);
            }
            if (waiting.size && !timer) timer = setTimeout(flush, SEND_DELAY_MS);
        }, {threshold: 0.5});
        cards.forEach(card => observer.observe(card));
        return () => {
            observer.disconnect();
            flush();
        };
    }, [surface, projects, list]);

    const onClickCapture = useCallback(event => {
        if (!surface || !projects) return;
        const opened = openedProject(event.currentTarget, event.target, projects);
        if (opened) trackProjects(surface, {opened});
    }, [surface, projects]);

    return {ref: setList, onClickCapture};
};

export default useProjectExposure;
