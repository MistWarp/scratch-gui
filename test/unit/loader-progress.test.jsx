import React from 'react';
import {act} from 'react-dom/test-utils';
import {mountWithIntl} from '../helpers/intl-helpers.jsx';
import {LoaderComponent} from '../../src/components/loader/loader.jsx';

const makeLoader = isRemote => {
    const intl = {
        formatMessage: (message, values = {}) => message.defaultMessage
            .replace('{complete}', values.complete)
            .replace('{total}', values.total)
    };
    const loader = new LoaderComponent({
        intl,
        isRemote,
        vm: {
            on: jest.fn(),
            off: jest.fn(),
            runtime: {on: jest.fn(), off: jest.fn(), resetProgress: jest.fn()}
        }
    });
    loader.barInnerEl = {style: {}};
    loader.messageEl = {textContent: ''};
    loader.detailEl = {textContent: ''};
    loader.setStage = stage => {
        loader.state.stage = stage;
    };
    return loader;
};

describe('loader asset phases', () => {
    test('labels network and CPU-side work separately without moving backward', () => {
        const loader = makeLoader(true);

        loader.handleAssetProgress(4, 104, {
            phase: 'download',
            completed: 4,
            total: 4,
            overallCompleted: 4,
            overallTotal: 104
        });
        expect(loader.messageEl.textContent).toBe('Downloading files (4/4) …');
        const afterDownload = Number.parseFloat(loader.barInnerEl.style.width);

        loader.handleEditorProgress({stage: 'download', loaded: 5, total: 30});
        expect(loader.messageEl.textContent).toBe('Downloading files (5/30) …');
        expect(Number.parseFloat(loader.barInnerEl.style.width)).toBe(afterDownload);

        loader.handleAssetProgress(54, 104, {
            phase: 'prepare',
            completed: 50,
            total: 100,
            overallCompleted: 54,
            overallTotal: 104
        });
        expect(loader.messageEl.textContent).toBe('Preparing assets (50/100) …');
        expect(Number.parseFloat(loader.barInnerEl.style.width)).toBeGreaterThanOrEqual(afterDownload);
    });
});

describe('project opening', () => {
    test('follows the frame once the page has loaded the project, without moving backward', () => {
        const {props: {intl, vm}} = makeLoader(false);
        const stop = jest.fn();
        let progress;
        const editor = {onProgress: listener => {
            progress = listener;
            return stop;
        }};
        const wrapper = mountWithIntl(<LoaderComponent
            intl={intl}
            vm={vm}
        />);
        const loader = wrapper.instance();
        loader.handleLoadProgress({stage: 'building'});
        const before = Number.parseFloat(loader.barInnerEl.style.width);
        wrapper.setProps({editor});
        expect(vm.off).toHaveBeenCalledTimes(2);
        act(() => progress({stage: 'unzipping', loaded: 1, total: 2}));
        expect(loader.messageEl.textContent).toContain('Unzipping');
        expect(Number.parseFloat(loader.barInnerEl.style.width)).toBe(before);
        wrapper.unmount();
        expect(stop).toHaveBeenCalledTimes(1);
    });

    test.each([true, false])('honors showAnimation=%s when opening another project', showAnimation => {
        const loader = makeLoader(false);
        loader.settings = {...loader.settings, showAnimation};
        const contents = loader.render().props.children;
        expect(Boolean(contents.props.children[0])).toBe(showAnimation);
        if (showAnimation) expect(contents.props.children[0].props['aria-hidden']).toBe('true');
    });

    test('adds status to the first screen without interrupting the animation', () => {
        const splash = document.createElement('div');
        splash.className = 'splash-screen';
        splash.innerHTML = '<div class="splash-spinner"></div><div id="project-loading"></div>';
        document.body.appendChild(splash);
        const spinner = splash.firstChild;
        const vm = makeLoader(true).props.vm;
        const stop = jest.fn();
        let progress;
        const editor = {onProgress: listener => {
            progress = listener;
            return stop;
        }};
        const wrapper = mountWithIntl(<LoaderComponent
            isFullScreen
            isRemote
            editor={editor}
            intl={makeLoader(true).props.intl}
            vm={vm}
        />);
        try {
            const message = () => splash.querySelector('[role="status"]').textContent;
            const width = () => Number.parseFloat(wrapper.instance().barInnerEl.style.width);
            expect(splash.hidden).toBe(false);
            expect(document.documentElement.hasAttribute('data-splash')).toBe(true);
            expect(splash.textContent.match(/loading project/gi)).toHaveLength(1);
            expect(message()).toBe('');
            expect(vm.on).not.toHaveBeenCalled();
            act(() => progress({stage: 'unzipping', loaded: 5, total: 10}));
            expect(message()).toContain('Unzipping');
            const early = width();
            expect(early).toBeGreaterThan(0);
            act(() => progress({stage: 'download', loaded: 4, total: 4}));
            expect(message()).toContain('Downloading files (4/4)');
            const downloading = width();
            expect(downloading).toBeGreaterThan(early);
            act(() => progress({stage: 'prepare', loaded: 1, total: 4}));
            expect(message()).toContain('Preparing assets (1/4)');
            expect(width()).toBeGreaterThan(downloading);
            act(() => progress({stage: 'prepare', loaded: 4, total: 4}));
            expect(message()).toContain('Preparing project');
            const bar = wrapper.instance().barInnerEl;
            expect(bar.compareDocumentPosition(splash.querySelector('[role="status"]')) &
                Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
            act(() => progress({stage: 'installing', loaded: 1, total: 1}));
            expect(width()).toBeLessThan(100);
            expect(splash.firstChild).toBe(spinner);
        } finally {
            wrapper.unmount();
            splash.remove();
        }
        expect(splash.hidden).toBe(true);
        expect(document.documentElement.hasAttribute('data-splash')).toBe(false);
        expect(stop).toHaveBeenCalledTimes(1);
    });

    test('does not fill the bar when the engine still has to reveal the project', () => {
        const loader = makeLoader(false);
        loader.handleLoadProgress({stage: 'installing', loaded: 1, total: 1});
        loader.handleProjectLoaded();
        expect(loader.overallProgress).toBeLessThan(100);
        expect(loader.props.vm.runtime.resetProgress).toHaveBeenCalled();
    });
});
