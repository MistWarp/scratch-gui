import {afterEach, beforeEach, describe, expect, jest, test} from '@jest/globals';

import {
    FRAME_FEATURES, editorParameters, lockedEditorAddress, nameWithSettings, preloadEditor, preloadOnStartup,
    prepareNextEditor, rememberOptionChanges, resetOptionChanges, takePreload
} from '../../../src/modules/locked-editor';
import {LOCKED_SANDBOX} from '../../../src/modules/player-frame';
import {local} from '../../../src/modules/storage';

describe('preparing an isolated editor', () => {
    const page = window;
    const frames = () => [...document.querySelectorAll('iframe')];
    beforeEach(() => {
        Object.defineProperty(document.body, 'moveBefore', {configurable: true, value: jest.fn()});
        page.history.replaceState({}, '', '/editor?project_url=omitted&size=640x360&extension=example#mw-project');
        local.writeString('tw:theme', 'dark');
        local.writeString('mw:unrelated', 'other');
    });

    afterEach(() => {
        takePreload('');
        Reflect.deleteProperty(document.body, 'moveBefore');
        page.history.replaceState({}, '', '/');
        local.remove('tw:theme');
        local.remove('mw:unrelated');
        local.remove('mw:classroom-student');
        Reflect.deleteProperty(page, 'EditorPreload');
    });

    test('avoids a speculative editor for desktop and class sessions', () => {
        local.writeString('mw:classroom-student', '1');
        preloadOnStartup();
        expect(frames()).toHaveLength(0);
        local.remove('mw:classroom-student');
        page.history.replaceState({}, '', '/editor?classroom=student');
        preloadOnStartup();
        expect(frames()).toHaveLength(0);
        page.history.replaceState({}, '', '/editor');
        Object.defineProperty(page, 'EditorPreload', {configurable: true, value: {}});
        preloadOnStartup();
        expect(frames()).toHaveLength(0);
        Reflect.deleteProperty(page, 'EditorPreload');
        preloadOnStartup();
        expect(frames()).toHaveLength(1);
    });

    test('settings edited in one project stay out of the next, with the original link options intact', () => {
        const address = {pathname: '/editor', search: '?fps=50&lang=it&k=private'};
        const edit = (query: string) => {
            rememberOptionChanges(address, new URLSearchParams(query));
            address.search = query;
        };
        edit('?fps=45&offscreen&lang=it&k=private');
        edit('?fps=60&size=640x320&offscreen&lang=it&k=private');
        expect(lockedEditorAddress(address)).toBe('/editor?fps=50&lang=it');
        expect(address.search).toContain('fps=60');
        address.search = '?fps=24&size=640x320&offscreen&lang=it&k=private';
        expect(lockedEditorAddress(address)).toBe('/editor?fps=24&lang=it');
        expect(resetOptionChanges(address)?.toString()).toBe('fps=24&lang=it&k=private');
        expect(resetOptionChanges(address)).toBeNull();
    });

    test('a cached editor reads only runtime settings from its fragment', () => {
        const hash = '#?size=640x360&turbo&k=private&extension=extra&room=invite&lang=fr&lang=bad/value';
        expect([...editorParameters({protocol: 'blob:', search: '', hash})]).toEqual([
            ['size', '640x360'], ['turbo', ''], ['lang', 'fr']
        ]);
        expect([...editorParameters({protocol: 'https:', search: '?extension=patching', hash})]).toEqual([
            ['extension', 'patching']
        ]);
    });

    test('starts once, without a project, user, or source address', () => {
        preloadEditor();
        preloadEditor();
        expect(frames()).toHaveLength(1);
        const [frame] = frames();
        if (!frame) throw new Error('Expected the prepared editor');
        expect(frame.getAttribute('sandbox')).toBe(LOCKED_SANDBOX);
        expect(frame.allow).toBe(FRAME_FEATURES);
        expect(frame.hidden).toBe(false);
        expect(frame.style.visibility).toBe('hidden');
        expect(frame.style.position).toBe('fixed');
        expect(frame.style.pointerEvents).toBe('none');
        expect(frame.inert).toBe(true);
        expect(frame.referrerPolicy).toBe('no-referrer');
        expect(frame.src).toBe(`${page.location.origin}/editor?size=640x360`);
        expect(frame.name).toBe(nameWithSettings({'tw:theme': 'dark'}));
        const entry = takePreload(frame.name);
        expect(entry?.loaded).toBe(false);
        frame.dispatchEvent(new Event('load'));
        expect(entry?.loaded).toBe(true);
        expect(entry?.ready).toBe(false);
        const signal = {data: {type: 'mw:locked-editor-ready'}};
        page.dispatchEvent(new MessageEvent('message', {...signal, source: page}));
        expect(entry?.ready).toBe(false);
        page.dispatchEvent(new MessageEvent('message', {...signal, source: frame.contentWindow}));
        expect(entry?.ready).toBe(true);
        entry?.stop();
        expect(takePreload(frame.name)).toBeNull();
        frame.remove();
    });

    test('a preloaded editor cannot be used after navigating to a second page', () => {
        preloadEditor();
        const [frame] = frames();
        if (!frame) throw new Error('Expected the prepared editor');
        frame.dispatchEvent(new Event('load'));
        page.dispatchEvent(new MessageEvent('message', {
            source: frame.contentWindow, data: {type: 'mw:locked-editor-ready'}
        }));
        frame.dispatchEvent(new Event('load'));
        expect(takePreload(frame.name)).toBeNull();
        expect(frames()).toHaveLength(0);
    });

    test('cancelling a file choice removes only the unused editor it started', () => {
        const cancel = preloadEditor();
        expect(frames()).toHaveLength(1);
        cancel?.();
        expect(frames()).toHaveLength(0);
        const next = preloadEditor();
        const [frame] = frames();
        if (!frame) throw new Error('Expected another prepared editor');
        cancel?.();
        expect(frames()).toEqual([frame]);
        const entry = takePreload(frame.name);
        entry?.stop();
        next?.();
        expect(frames()).toEqual([frame]);
        frame.remove();
    });

    test('a switch waits for the new editor to start before replacing the current one', async () => {
        const ready = prepareNextEditor();
        const [frame] = frames();
        if (!frame) throw new Error('Expected a prepared editor');
        page.dispatchEvent(new MessageEvent('message', {
            source: frame.contentWindow,
            data: {type: 'mw:locked-editor-ready'}
        }));
        await expect(ready).resolves.toBe(true);
        expect(frames()).toEqual([frame]);
    });

    test('a failed download cancels a switch and removes the unusable frame', async () => {
        jest.useFakeTimers();
        try {
            const ready = prepareNextEditor();
            frames()[0]?.dispatchEvent(new Event('load'));
            jest.advanceTimersByTime(3001);
            await expect(ready).resolves.toBe(false);
            expect(frames()).toHaveLength(0);
        } finally {
            jest.useRealTimers();
        }
    });

    test('a preparation failure only cancels the switch for the matching frame', async () => {
        const ready = prepareNextEditor();
        const [frame] = frames();
        if (!frame) throw new Error('Expected another editor');
        const data = {type: 'mw:editor-boot-failed'};
        page.dispatchEvent(new MessageEvent('message', {source: page, data}));
        expect(frames()).toEqual([frame]);
        page.dispatchEvent(new MessageEvent('message', {source: frame.contentWindow, data}));
        await expect(ready).resolves.toBe(false);
        expect(frames()).toHaveLength(0);
    });

    test('no cached editor while offline keeps the current project open', async () => {
        const network = jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
        try {
            await expect(prepareNextEditor()).resolves.toBe(false);
            expect(frames()).toHaveLength(0);
        } finally {
            network.mockRestore();
        }
    });

    test('discards a stale editor if its settings or address changed', () => {
        preloadEditor();
        expect(takePreload(nameWithSettings({'tw:theme': 'light'}))).toBeNull();
        expect(frames()).toHaveLength(0);
        preloadEditor();
        const [frame] = frames();
        if (!frame) throw new Error('Expected the prepared editor');
        page.history.replaceState({}, '', '/editor');
        expect(takePreload(frame.name)).toBeNull();
        expect(frames()).toHaveLength(0);
    });

    test('a browser without moveBefore waits to create the editor normally', () => {
        Reflect.deleteProperty(document.body, 'moveBefore');
        preloadEditor();
        expect(frames()).toHaveLength(0);
    });
});
