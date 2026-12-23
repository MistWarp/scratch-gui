import React from 'react';
import {act} from 'react-dom/test-utils';
import {MemoryRouter} from 'react-router-dom';
import {mount} from 'enzyme';
import CommentThread from '../../src/community/components/CommentThread.jsx';

jest.mock('../../src/community/UserContext.jsx', () => ({useUser: () => ({user: null})}));

const comments = Array.from({length: 6}, (_, index) => ({
    id: `c${index}`, author: 'alice', content: `comment ${index}`, created: 1000 - index
}));

const Page = ({source, hash}) => (
    <MemoryRouter future={{v7_startTransition: true, v7_relativeSplatPath: true}}>
        <CommentThread
            source={source}
            firstRoots={3}
            locationHash={hash}
        />
    </MemoryRouter>
);
const settle = async wrapper => {
    for (let i = 0; i < 4; i++) {
        await act(async () => {
            await Promise.resolve();
        });
    }
    wrapper.update();
};
const follow = async (wrapper, hash) => {
    window.location.hash = hash;
    act(() => {
        wrapper.setProps({hash});
    });
    await settle(wrapper);
};

afterEach(() => {
    window.location.hash = '';
});

test('a comment link opened on a loaded page reveals and loads that comment once', async () => {
    const list = jest.fn(({anchor}) => Promise.resolve({
        comments: anchor === 'far' ? [...comments, {id: 'far', author: 'bob', content: 'far away', created: 1}] :
            [...comments],
        totalRoots: 40,
        nextOffset: 6
    }));
    const source = {list};
    const wrapper = mount(
        <Page
            source={source}
            hash=""
        />
    );
    await settle(wrapper);
    expect(wrapper.text()).toContain('comment 2');
    expect(wrapper.text()).not.toContain('comment 5');

    await follow(wrapper, '#comment-id-c5');
    expect(wrapper.text()).toContain('comment 5');
    expect(list).toHaveBeenCalledTimes(1);

    await follow(wrapper, '#comment-id-far');
    expect(wrapper.text()).toContain('far away');
    expect(list).toHaveBeenCalledTimes(2);

    await follow(wrapper, '#comment-id-gone');
    expect(list).toHaveBeenCalledTimes(3);
    wrapper.unmount();
});
