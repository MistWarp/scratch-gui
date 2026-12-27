import React, {useRef} from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';
import {useEmbedFetchBridge} from '../../src/community/pages/project/use-embed-bridges.js';
import {warmProjectAssets} from '../../src/community/project-assets.js';
import {cachedFetchBuffer, fetchWithoutKeeping, preloadContent} from '../../src/lib/community/cached-fetch.js';

jest.mock('../../src/lib/community/cached-fetch.js', () => ({
    cachedFetchBuffer: jest.fn(),
    fetchWithoutKeeping: jest.fn(),
    isContentAddressedFile: jest.requireActual('../../src/lib/community/cached-fetch.js').isContentAddressedFile,
    preloadContent: jest.fn(() => Promise.resolve(null))
}));

jest.mock('../../src/community/project-assets.js', () => ({
    warmProjectAssets: jest.fn(() => ({stop: jest.fn()}))
}));

const project = {
    id: '1',
    projectJsonUrl: 'https://cdn.test/project.sb3',
    assetsBase: 'https://api.test/blobs/assets',
    assetsMirrorBase: 'https://r2.test/assets'
};

const Bridge = ({frame, current = project, options}) => {
    const ref = useRef(frame);
    useEmbedFetchBridge(current, ref, options);
    return null;
};

test('sends the player a copy of the cached project, not the cached buffer itself', async () => {
    const cached = new Uint8Array([1, 2, 3]).buffer;
    cachedFetchBuffer.mockResolvedValue(cached);
    const postMessage = jest.fn();
    const frame = {contentWindow: {postMessage}};
    const wrapper = mount(<Bridge frame={frame} />);

    await act(async () => {
        window.dispatchEvent(new MessageEvent('message', {
            source: frame.contentWindow,
            data: {type: 'mw:fetch', id: 7, url: project.projectJsonUrl}
        }));
        await Promise.resolve();
        await Promise.resolve();
    });

    expect(postMessage).toHaveBeenCalledTimes(1);
    const [message, , transfer] = postMessage.mock.calls[0];
    expect(message.type).toBe('mw:fetch-result');
    expect(message.id).toBe(7);
    expect(message.buffer).not.toBe(cached);
    expect(Array.from(new Uint8Array(message.buffer))).toEqual([1, 2, 3]);
    expect(transfer).toEqual([message.buffer]);
    wrapper.unmount();
});

const requestThroughBridge = async (frame, url) => {
    await act(async () => {
        window.dispatchEvent(new MessageEvent('message', {
            source: frame.contentWindow,
            data: {type: 'mw:fetch', id: 9, url}
        }));
        await Promise.resolve();
        await Promise.resolve();
    });
};

test('serves mirrored and API assets from the cache without revalidating them', async () => {
    cachedFetchBuffer.mockReset();
    cachedFetchBuffer.mockResolvedValue(new Uint8Array([1]).buffer);
    const postMessage = jest.fn();
    const frame = {contentWindow: {postMessage}};
    const wrapper = mount(<Bridge frame={frame} />);

    await requestThroughBridge(frame, 'https://r2.test/assets/0123456789abcdef0123456789abcdef.png');
    await requestThroughBridge(frame, 'https://api.test/blobs/assets/0123456789abcdef0123456789abcdef.png');
    await requestThroughBridge(frame, project.projectJsonUrl);
    await requestThroughBridge(frame, 'https://elsewhere.test/assets/0123456789abcdef0123456789abcdef.png');

    expect(cachedFetchBuffer.mock.calls).toEqual([
        ['https://r2.test/assets/0123456789abcdef0123456789abcdef.png', {immutable: true}],
        ['https://api.test/blobs/assets/0123456789abcdef0123456789abcdef.png', {immutable: true}],
        [project.projectJsonUrl, {immutable: false}]
    ]);
    wrapper.unmount();
});

test('refuses paths that climb out of the asset folders and only treats md5 files as immutable', async () => {
    cachedFetchBuffer.mockReset();
    cachedFetchBuffer.mockResolvedValue(new Uint8Array([1]).buffer);
    const postMessage = jest.fn();
    const frame = {contentWindow: {postMessage}};
    const wrapper = mount(<Bridge frame={frame} />);

    await requestThroughBridge(frame, 'https://r2.test/assets/../projects/p1/project.json');
    await requestThroughBridge(frame, 'https://r2.test/assets-evil/0123456789abcdef0123456789abcdef.png');
    await requestThroughBridge(frame, 'https://api.test/blobs/assets/custom-asset.bin');

    expect(cachedFetchBuffer.mock.calls).toEqual([
        ['https://api.test/blobs/assets/custom-asset.bin', {immutable: false}]
    ]);
    const refusals = postMessage.mock.calls.filter(([message]) => !message.buffer);
    expect(refusals).toHaveLength(2);
    expect(refusals.every(([message]) => message.type === 'mw:fetch-result')).toBe(true);
    wrapper.unmount();
});

test('downloads assets again only when the project files change', async () => {
    preloadContent.mockImplementation(() => Promise.resolve(new ArrayBuffer(1)));
    const Page = ({current}) => {
        useEmbedFetchBridge(current, useRef(null));
        return null;
    };
    const wrapper = mount(<Page current={project} />);
    const show = async current => {
        await act(async () => {
            wrapper.setProps({current});
            await Promise.resolve();
            await Promise.resolve();
        });
    };
    await show({...project, loveCount: 1});
    await show({...project, loveCount: 2});
    expect(warmProjectAssets).toHaveBeenCalledTimes(1);
    expect(warmProjectAssets.mock.calls[0][1]).toBe(project.assetsMirrorBase);
    const {stop} = warmProjectAssets.mock.results[0].value;
    expect(stop).not.toHaveBeenCalled();

    await show({...project, projectJsonUrl: 'https://cdn.test/newer.json'});
    expect(stop).toHaveBeenCalledTimes(1);
    expect(warmProjectAssets).toHaveBeenCalledTimes(2);
    wrapper.unmount();
});

test('serves the smaller copy of a sound, and the sound itself when the copy is missing', async () => {
    const wav = '0123456789abcdef0123456789abcdef';
    const copy = 'fedcba9876543210fedcba9876543210';
    const other = '00000000000000000000000000000000';
    cachedFetchBuffer.mockReset();
    cachedFetchBuffer.mockResolvedValue(new Uint8Array([1]).buffer);
    const postMessage = jest.fn();
    const frame = {contentWindow: {postMessage}};
    const current = {...project, playerSounds: {[wav]: copy}};
    const wrapper = mount(<Bridge
        frame={frame}
        current={current}
    />);

    await requestThroughBridge(frame, `https://r2.test/assets/${wav}.wav`);
    await requestThroughBridge(frame, `https://r2.test/assets/${other}.wav`);
    expect(cachedFetchBuffer.mock.calls).toEqual([
        [`https://r2.test/assets/${copy}.ogg`, {immutable: true}],
        [`https://r2.test/assets/${other}.wav`, {immutable: true}]
    ]);

    cachedFetchBuffer.mockClear();
    postMessage.mockClear();
    cachedFetchBuffer.mockRejectedValueOnce(new Error('missing'));
    await requestThroughBridge(frame, `https://r2.test/assets/${wav}.wav`);
    await act(() => new Promise(resolve => setTimeout(resolve)));
    expect(cachedFetchBuffer.mock.calls.map(([url]) => url)).toEqual([
        `https://r2.test/assets/${copy}.ogg`,
        `https://r2.test/assets/${wav}.wav`
    ]);
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage.mock.calls[0][0].buffer).toBeTruthy();
    wrapper.unmount();
});

test('fetches private files with the key and never tells the player what it is', async () => {
    cachedFetchBuffer.mockReset();
    cachedFetchBuffer.mockImplementation(() => Promise.resolve(new Uint8Array([1]).buffer));
    const postMessage = jest.fn();
    const frame = {contentWindow: {postMessage}};
    const open = 'https://api.test/project.json';
    const source = `https://api.mistwarp.org/v1/projects/1/extensions/${'a'.repeat(64)}/source`;
    const current = {...project, projectJsonUrl: `${open}?k=secret`};
    const wrapper = mount(
        <Bridge
            current={current}
            frame={frame}
        />
    );

    await act(async () => {
        window.dispatchEvent(new MessageEvent('message', {
            source: frame.contentWindow,
            data: {type: 'mw:embed-ready'}
        }));
        await Promise.resolve();
        await Promise.resolve();
    });
    await requestThroughBridge(frame, open);
    await requestThroughBridge(frame, source);
    await requestThroughBridge(frame, source.replace('/1/', '/2/'));

    expect(cachedFetchBuffer.mock.calls.map(([url]) => url)).toEqual([
        `${open}?k=secret`, `${open}?k=secret`, `${source}?k=secret`
    ]);
    const messages = postMessage.mock.calls.map(([message]) => message);
    expect(messages).toHaveLength(4);
    expect(messages[0]).toMatchObject({type: 'mw:preload-resource', url: open});
    expect(messages.slice(1).map(({buffer}) => Boolean(buffer))).toEqual([true, true, false]);
    expect(JSON.stringify(messages)).not.toContain('secret');
    wrapper.unmount();
});

test('leaves nothing behind for a page that must not keep the files', async () => {
    cachedFetchBuffer.mockReset();
    preloadContent.mockClear();
    warmProjectAssets.mockClear();
    fetchWithoutKeeping.mockImplementation(() => Promise.resolve(new Uint8Array([1]).buffer));
    const postMessage = jest.fn();
    const frame = {contentWindow: {postMessage}};
    const asset = `${project.assetsBase}/0123456789abcdef0123456789abcdef.png`;
    const wrapper = mount(
        <Bridge
            frame={frame}
            options={{keepsFiles: false}}
        />
    );
    await requestThroughBridge(frame, project.projectJsonUrl);
    await requestThroughBridge(frame, asset);
    expect(fetchWithoutKeeping.mock.calls).toEqual([[project.projectJsonUrl], [asset]]);
    expect(postMessage.mock.calls.every(([message]) => message.buffer)).toBe(true);
    expect(cachedFetchBuffer).not.toHaveBeenCalled();
    expect(preloadContent).not.toHaveBeenCalled();
    expect(warmProjectAssets).not.toHaveBeenCalled();
    wrapper.unmount();
});
