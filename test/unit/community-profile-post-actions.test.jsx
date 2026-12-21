import React from 'react';
import {act} from 'react-dom/test-utils';
import {unstable_batchedUpdates as batchUpdates} from 'react-dom';
import {mount} from 'enzyme';
import {MemoryRouter} from 'react-router-dom';

import ProfilePosts from '../../src/community/components/ProfilePosts.jsx';
import rotur from '../../src/community/rotur.js';

jest.mock('../../src/community/UserContext.jsx', () => ({
    useUser: () => ({user: {username: 'Sophie'}, login: jest.fn()})
}));

jest.mock('../../src/community/rotur.js', () => ({
    createPost: jest.fn(),
    deletePost: jest.fn(),
    likePost: jest.fn(),
    unlikePost: jest.fn(),
    userPosts: jest.fn(),
    userReplies: jest.fn(),
    profile: jest.fn(() => Promise.resolve({}))
}));

const renderPosts = (posts, onChange = jest.fn()) => mount(
    <MemoryRouter future={{v7_startTransition: true, v7_relativeSplatPath: true}}>
        <ProfilePosts
            posts={posts}
            username="Sophie"
            viewer={{username: 'Sophie'}}
            editable
            onChange={onChange}
        />
    </MemoryRouter>
);

describe('profile post actions', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        rotur.userPosts.mockReturnValue(new Promise(() => {}));
    });

    test('fills in the counts and state of the newest posts', async () => {
        rotur.userPosts.mockResolvedValue({
            pinned: [], items: [{id: 'new', content: 'New'}, {id: 'old', content: 'Old', pounce_count: 2}], next_cursor: 'c'
        });
        const onChange = jest.fn();
        const wrapper = renderPosts([{id: 'old', content: 'Old', likes: ['bob']}, {id: 'older', content: 'Older'}], onChange);
        await act(async () => {
            await Promise.resolve();
            await Promise.resolve();
        });
        expect(rotur.userPosts).toHaveBeenCalledWith('Sophie', {limit: 50, cursor: null});
        expect(onChange).toHaveBeenCalledWith([
            {id: 'new', content: 'New'},
            {id: 'old', content: 'Old', likes: ['bob'], pounce_count: 2},
            {id: 'older', content: 'Older'}
        ]);
        wrapper.unmount();
    });

    test('does not bring back a post deleted while the page loads', async () => {
        let finish;
        rotur.userPosts.mockReturnValue(new Promise(resolve => {
            finish = resolve;
        }));
        const onChange = jest.fn();
        const wrapper = renderPosts([{id: 'a', content: 'A'}, {id: 'b', content: 'B'}], onChange);
        act(() => wrapper.find('SocialPost').at(0)
            .prop('onDelete')('a'));
        await act(async () => {
            finish({pinned: [], items: [{id: 'a', content: 'A'}, {id: 'b', content: 'B', like_count: 1}], next_cursor: null});
            await Promise.resolve();
            await Promise.resolve();
        });
        expect(onChange).toHaveBeenLastCalledWith([{id: 'b', content: 'B', like_count: 1}]);
        wrapper.unmount();
    });

    test('renders attachments on multiple non-virtualized posts', () => {
        const wrapper = renderPosts([
            {id: 'first', attachments: ['https://example.com/first.png']},
            {id: 'second', attachments: ['https://example.com/second.png']}
        ]);
        const attachments = wrapper.find('PostAttachment');
        expect(attachments).toHaveLength(2);
        attachments.forEach(attachment => {
            expect(attachment.prop('onPreviewChange')).toBeUndefined();
            attachment.find('img').simulate('load');
        });
        wrapper.unmount();
    });

    test('shows the full post composer', () => {
        const wrapper = renderPosts([]);

        expect(wrapper.find('button').filterWhere(button => button.text() === 'Media')).toHaveLength(1);
        expect(wrapper.find('button').filterWhere(button => button.text() === 'GIF')).toHaveLength(1);
        expect(wrapper.find('button').filterWhere(button => button.text() === 'Poll')).toHaveLength(1);
        expect(wrapper.find('button').filterWhere(button => button.text() === 'Schedule')).toHaveLength(1);
        wrapper.unmount();
    });

    test('poll edits survive event cleanup before batched state updates run', async () => {
        const wrapper = renderPosts([]);
        wrapper.find('button[title="Add a poll"]').simulate('click');
        const inputs = wrapper.find('input[maxLength=80]');
        const firstEvent = {target: {value: 'First choice'}};
        const secondEvent = {target: {value: 'Second choice'}};

        act(() => batchUpdates(() => {
            inputs.at(0).prop('onChange')(firstEvent);
            inputs.at(1).prop('onChange')(secondEvent);
            // React 16 releases pooled events before processing queued updates.
            firstEvent.target = null;
            secondEvent.target = null;
        }));
        wrapper.update();
        expect(wrapper.find('input[maxLength=80]').map(input => input.prop('value')))
            .toEqual(['First choice', 'Second choice']);

        rotur.createPost.mockResolvedValue({id: 'poll-post'});
        await act(async () => {
            await wrapper.find('form').prop('onSubmit')({preventDefault: jest.fn()});
        });
        expect(rotur.createPost).toHaveBeenCalledWith('', expect.objectContaining({
            poll: ['First choice', 'Second choice']
        }));
        wrapper.unmount();
    });

    test('locks rapid duplicate submissions', async () => {
        let finishCreate;
        rotur.createPost.mockReturnValue(new Promise(resolve => {
            finishCreate = resolve;
        }));
        const wrapper = renderPosts([]);
        wrapper.find('textarea').simulate('change', {target: {value: 'Hello'}});
        const submit = wrapper.find('form').prop('onSubmit');
        const event = {preventDefault: jest.fn()};

        let first;
        act(() => {
            first = submit(event);
            submit(event);
        });
        expect(rotur.createPost).toHaveBeenCalledTimes(1);

        await act(async () => {
            finishCreate({id: 'new', content: 'Hello'});
            await first;
        });
        wrapper.unmount();
    });

    test('likes and unlikes posts from the profile list', async () => {
        const onChange = jest.fn();
        rotur.likePost.mockResolvedValue({});
        const wrapper = renderPosts([{id: 'post-1', content: 'Hello', likes: []}], onChange);

        await act(async () => {
            wrapper.find('button[aria-label="Like post"]').simulate('click');
            await Promise.resolve();
        });

        expect(rotur.likePost).toHaveBeenCalledWith('post-1');
        expect(onChange.mock.calls[0][0][0].likes).toEqual(['Sophie']);
        wrapper.unmount();
    });

    test('confirms deletion and locks duplicate delete requests', async () => {
        let finishDelete;
        rotur.deletePost.mockReturnValue(new Promise(resolve => {
            finishDelete = resolve;
        }));
        const wrapper = renderPosts([{id: 'post-1', content: 'Hello', timestamp: 1}]);

        wrapper.find('button[aria-label="Post actions"]').simulate('click');
        wrapper.find('button[aria-label="Delete post"]').simulate('click');
        expect(rotur.deletePost).not.toHaveBeenCalled();
        expect(wrapper.find('ConfirmModal').text()).toContain('This permanently deletes the post');

        const confirm = wrapper.find('button').filterWhere(button => button.text() === 'Delete post')
            .prop('onClick');
        let first;
        act(() => {
            first = confirm();
            confirm();
        });
        expect(rotur.deletePost).toHaveBeenCalledTimes(1);

        await act(async () => {
            finishDelete();
            await first;
        });
        wrapper.unmount();
    });

    test('renders posts without valid timestamps', () => {
        const wrapper = renderPosts([{id: 'post-1', content: 'No date', timestamp: 'invalid'}]);

        expect(wrapper.text()).toContain('No date');
        expect(wrapper.find('time')).toHaveLength(0);
        wrapper.unmount();
    });

    test('virtualizes long post lists', () => {
        const posts = Array.from({length: 30}, (_, index) => ({
            id: `post-${index}`,
            content: `Post ${index}`,
            timestamp: index + 1
        }));
        const wrapper = renderPosts(posts);

        expect(wrapper.find('List')).toHaveLength(1);
        expect(wrapper.find('article').length).toBeLessThan(posts.length);
        wrapper.unmount();
    });

    test('labels the pinned post and keeps it first', () => {
        const wrapper = renderPosts([
            {id: 'new', content: 'Newest', timestamp: 20},
            {id: 'pin', content: 'Pinned post', timestamp: 10, pinned: true}
        ]);

        const articles = wrapper.find('article');
        expect(articles.first().text()).toContain('Pinned post');
        expect(articles.first().find('p')
            .filterWhere(node => node.text() === 'Pinned')).toHaveLength(1);
        expect(articles.last().find('p')
            .filterWhere(node => node.text() === 'Pinned')).toHaveLength(0);
        wrapper.unmount();
    });
});
