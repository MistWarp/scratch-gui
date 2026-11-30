import React, {useRef} from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';
import {useEmbedFetchBridge} from '../../src/community/pages/project/use-embed-bridges.js';
import {cachedFetchBuffer} from '../../src/lib/community/cached-fetch.js';

jest.mock('../../src/lib/community/cached-fetch.js', () => ({
    cachedFetchBuffer: jest.fn(),
    isContentAddressedFile: jest.requireActual('../../src/lib/community/cached-fetch.js').isContentAddressedFile,
    preloadContent: jest.fn(() => Promise.resolve(null))
}));

const project = {
    id: '1',
    projectJsonUrl: 'https://cdn.test/project.sb3',
    assetsBase: 'https://api.test/blobs/assets',
    assetsMirrorBase: 'https://r2.test/assets'
};

const Bridge = ({frame}) => {
    const ref = useRef(frame);
    useEmbedFetchBridge(project, ref);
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
