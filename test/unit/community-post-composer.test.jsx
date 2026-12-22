import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';

import PostComposer, {localDateTimeValue} from '../../src/community/components/PostComposer.jsx';
import rotur from '../../src/community/rotur.js';
import api from '../../src/community/api';

jest.mock('../../src/community/rotur.js', () => ({createPost: jest.fn(), replyToPost: jest.fn()}));
jest.mock('../../src/community/components/GifPicker.jsx', () => () => null);
jest.mock('../../src/community/api', () => {
    const actual = jest.requireActual('../../src/community/api');
    return {
        ...actual,
        __esModule: true,
        default: {
            ...actual.default,
            getProject: jest.fn(),
            loadSession: jest.fn(),
            perks: jest.fn(),
            postAsMistWarp: jest.fn()
        }
    };
});

const user = {username: 'me'};
const DRAFT = 'mw-community-draft:post:me:profile';

describe('PostComposer', () => {
    beforeEach(() => {
        sessionStorage.clear();
        api.postAsMistWarp.mockReset();
        rotur.createPost.mockReset();
        rotur.replyToPost.mockReset();
    });

    test('keeps the draft for the tab and clears it once posted', async () => {
        sessionStorage.setItem(DRAFT, 'From before');
        rotur.createPost.mockResolvedValue({id: 'p1'});
        const onPosted = jest.fn();
        const wrapper = mount(<PostComposer
            user={user}
            profileOnly
            onPosted={onPosted}
        />);
        expect(wrapper.find('textarea').prop('value')).toBe('From before');

        wrapper.find('textarea').simulate('change', {target: {value: 'Hello there'}});
        expect(sessionStorage.getItem(DRAFT)).toBe('Hello there');

        await act(async () => {
            wrapper.find('form').simulate('submit');
            await Promise.resolve();
        });
        wrapper.update();
        expect(onPosted).toHaveBeenCalledWith({id: 'p1', user: 'me'});
        expect(sessionStorage.getItem(DRAFT)).toBeNull();
        expect(wrapper.find('textarea').prop('value')).toBe('');
        wrapper.unmount();
    });

    test('explains why a poll cannot be posted yet and labels its options', () => {
        const wrapper = mount(<PostComposer
            user={user}
            onPosted={() => {}}
        />);
        wrapper.find('button[title="Add a poll"]').simulate('click');

        expect(wrapper.text()).toContain('Add at least 2 options');
        expect(wrapper.find('input[aria-label="Option 1"]')).toHaveLength(1);
        wrapper.find('input[aria-label="Option 1"]').simulate('change', {target: {value: 'Yes'}});
        wrapper.find('input[aria-label="Option 2"]').simulate('change', {target: {value: 'No'}});
        expect(wrapper.text()).not.toContain('Add at least 2 options');
        wrapper.unmount();
    });

    test('confirms a scheduled post and does not allow past times', async () => {
        rotur.createPost.mockResolvedValue({id: 'p2', scheduled: true});
        const onPosted = jest.fn();
        const wrapper = mount(<PostComposer
            user={user}
            onPosted={onPosted}
        />);
        wrapper.find('textarea').simulate('change', {target: {value: 'Later'}});
        wrapper.find('button[title="Schedule post"]').simulate('click');
        const input = wrapper.find('input[type="datetime-local"]');
        expect(input.prop('min') <= input.prop('value')).toBe(true);
        expect(input.prop('min')).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/);

        await act(async () => {
            wrapper.find('form').simulate('submit');
            await Promise.resolve();
        });
        wrapper.update();
        expect(onPosted).not.toHaveBeenCalled();
        expect(wrapper.find('[role="status"]').text()).toContain('Scheduled for');
        wrapper.unmount();
    });

    test('posts to the main feed unless profile only is switched on', async () => {
        rotur.createPost.mockResolvedValue({id: 'p3'});
        const wrapper = mount(<PostComposer
            user={user}
            onPosted={() => {}}
        />);
        expect(wrapper.find('textarea').prop('placeholder')).toBe('Post something');
        wrapper.find('textarea').simulate('change', {target: {value: 'To everyone'}});
        await act(async () => {
            wrapper.find('form').simulate('submit');
            await Promise.resolve();
        });
        expect(rotur.createPost).toHaveBeenLastCalledWith('To everyone', {profileOnly: false});

        wrapper.update();
        const toggle = wrapper.find('button[title="Only show this post on your profile"]');
        expect(toggle.prop('aria-pressed')).toBe(false);
        toggle.simulate('click');
        expect(wrapper.find('button[title="Only show this post on your profile"]').prop('aria-pressed')).toBe(true);
        expect(wrapper.find('textarea').prop('placeholder')).toBe('Post something to your profile');
        expect(wrapper.text()).toContain('Posts to your profile only');
        wrapper.find('textarea').simulate('change', {target: {value: 'Just here'}});
        await act(async () => {
            wrapper.find('form').simulate('submit');
            await Promise.resolve();
        });
        expect(rotur.createPost).toHaveBeenLastCalledWith('Just here', {profileOnly: true});
        wrapper.unmount();
    });

    test('shares a project with its made_with reference', async () => {
        api.getProject.mockResolvedValue({project: {id: 'p1', title: 'Cool game', owner: 'me', shared: true}});
        rotur.createPost.mockResolvedValue({id: 'p4'});
        const madeWith = {
            app: 'MistWarp', kind: 'project', ref: 'p1', url: 'https://mistwarp.org/project/p1', title: 'Cool game'
        };
        const wrapper = mount(<PostComposer
            user={user}
            bare
            initialContent="https://mistwarp.org/project/p1"
            madeWith={madeWith}
            onPosted={() => {}}
        />);
        await act(async () => {
            await Promise.resolve();
        });
        wrapper.update();
        expect(wrapper.find('textarea').prop('value')).toBe('https://mistwarp.org/project/p1');
        expect(wrapper.find('PostProjectCard').prop('project')).toEqual({id: 'p1'});
        expect(wrapper.find('a[href="https://rotur.dev/account/profile/privacy#visibility"]').text())
            .toBe('Who can see my posts?');
        await act(async () => {
            wrapper.find('form').simulate('submit');
            await Promise.resolve();
        });
        expect(rotur.createPost).toHaveBeenCalledWith('https://mistwarp.org/project/p1', {profileOnly: false, madeWith});

        wrapper.find('textarea').simulate('change', {target: {value: 'Again'}});
        wrapper.find('button[aria-label="Remove the project card"]').simulate('click');
        await act(async () => {
            wrapper.find('form').simulate('submit');
            await Promise.resolve();
        });
        expect(rotur.createPost).toHaveBeenLastCalledWith('Again', {profileOnly: false});
        wrapper.unmount();
    });

    const write = (wrapper, value) => wrapper.find('textarea').simulate('change', {target: {value}});
    const addToThread = wrapper => wrapper.find('button[title="Add to thread"]').simulate('click');
    const submit = async wrapper => {
        await act(async () => {
            wrapper.find('form').simulate('submit');
            for (let i = 0; i < 6; i++) await Promise.resolve();
        });
        wrapper.update();
    };

    test('quotes a post', async () => {
        rotur.createPost.mockResolvedValue({id: 'q1'});
        const onPosted = jest.fn();
        const wrapper = mount(<PostComposer
            user={user}
            quote={{id: 'p1', user: 'alice', content: 'The original'}}
            onPosted={onPosted}
        />);
        expect(wrapper.find('blockquote').text()).toContain('The original');
        write(wrapper, 'Look at this');
        await submit(wrapper);
        expect(rotur.createPost).toHaveBeenCalledWith('Look at this', {profileOnly: false, quoteOf: 'p1'});
        expect(onPosted).toHaveBeenCalledWith({id: 'q1', user: 'me'});
        wrapper.unmount();
    });

    test('replies without the options a reply cannot have', async () => {
        rotur.replyToPost.mockResolvedValue({id: 'r1'});
        const wrapper = mount(<PostComposer
            user={user}
            replyTo={{id: 'p1'}}
            onPosted={() => {}}
        />);
        expect(wrapper.find('button[title="Schedule post"]').exists()).toBe(false);
        expect(wrapper.find('button[title="Only show this post on your profile"]').exists()).toBe(false);
        write(wrapper, 'Nice');
        await submit(wrapper);
        expect(rotur.replyToPost).toHaveBeenCalledWith('p1', 'Nice', {});
        expect(rotur.createPost).not.toHaveBeenCalled();
        wrapper.unmount();
    });

    test('posts as MistWarp through MistWarp, with a poll but none of the personal options', async () => {
        api.postAsMistWarp.mockResolvedValue({ok: true, post: {id: 'm1'}});
        const onPosted = jest.fn();
        const wrapper = mount(<PostComposer
            user={user}
            postAs="MistWarp"
            onPosted={onPosted}
        />);
        expect(wrapper.find('textarea').prop('placeholder')).toBe('Post something as @MistWarp');
        expect(wrapper.text()).toContain('Posts as @MistWarp');
        expect(wrapper.find('button[title="Schedule post"]').exists()).toBe(false);
        expect(wrapper.find('button[title="Add to thread"]').exists()).toBe(false);
        expect(wrapper.find('button[title="Only show this post on your profile"]').exists()).toBe(false);
        write(wrapper, ' Vote now ');
        wrapper.find('button[title="Add a poll"]').simulate('click');
        wrapper.find('input[aria-label="Option 1"]').simulate('change', {target: {value: 'Yes '}});
        wrapper.find('input[aria-label="Option 2"]').simulate('change', {target: {value: 'No'}});
        await submit(wrapper);
        expect(api.postAsMistWarp).toHaveBeenCalledWith(
            {content: 'Vote now', attachments: [], poll: ['Yes', 'No']},
            {idempotencyKey: expect.stringMatching(/^[0-9a-f]{16}-[0-9a-z]+$/)}
        );
        expect(rotur.createPost).not.toHaveBeenCalled();
        expect(onPosted).toHaveBeenCalledWith({id: 'm1', user: 'MistWarp'});
        expect(sessionStorage.getItem('mw-community-draft:post:me:as:mistwarp')).toBeNull();
        wrapper.unmount();
    });

    test('retries a post as MistWarp with the same key, and uses the org plan limits', async () => {
        api.postAsMistWarp.mockRejectedValueOnce(new Error('Rotur can\'t be reached right now. Try again soon.'));
        api.postAsMistWarp.mockResolvedValueOnce({ok: true, post: {id: 'm2'}});
        const wrapper = mount(<PostComposer
            user={{username: 'me', subscription: ''}}
            postAs="MistWarp"
            postAsTier="Pro"
            onPosted={() => {}}
        />);
        expect(wrapper.find('textarea').prop('maxLength')).toBe(800);
        expect(wrapper.find('input[type="file"]').prop('multiple')).toBe(true);
        write(wrapper, 'Launch day');
        await submit(wrapper);
        expect(wrapper.text()).toContain('Try again soon');
        await submit(wrapper);
        const [first, second] = api.postAsMistWarp.mock.calls.map(call => call[1].idempotencyKey);
        expect(second).toBe(first);
        write(wrapper, 'Launch day!');
        api.postAsMistWarp.mockResolvedValueOnce({ok: true, post: {id: 'm3'}});
        await submit(wrapper);
        expect(api.postAsMistWarp.mock.calls[2][1].idempotencyKey).not.toBe(first);
        wrapper.unmount();
    });

    test('posts a thread in order, each part answering the one before', async () => {
        rotur.createPost.mockResolvedValue({id: 't1'});
        rotur.replyToPost.mockResolvedValueOnce({id: 't2'}).mockResolvedValueOnce({id: 't3'});
        const onPosted = jest.fn();
        const wrapper = mount(<PostComposer
            user={user}
            onPosted={onPosted}
        />);
        expect(wrapper.find('button[title="Add to thread"]').prop('disabled')).toBe(true);
        write(wrapper, 'One');
        addToThread(wrapper);
        write(wrapper, 'Two');
        addToThread(wrapper);
        write(wrapper, 'Three');
        expect(wrapper.find('li').map(node => node.text())).toEqual(['One', 'Two']);
        await submit(wrapper);
        expect(rotur.createPost).toHaveBeenCalledWith('One', {profileOnly: false});
        expect(rotur.replyToPost.mock.calls).toEqual([['t1', 'Two', {}], ['t2', 'Three', {}]]);
        expect(onPosted).toHaveBeenCalledTimes(1);
        expect(onPosted).toHaveBeenCalledWith({id: 't1', user: 'me'});
        wrapper.unmount();
    });

    test('keeps the unsent part of a thread and carries on from where it stopped', async () => {
        rotur.createPost.mockResolvedValue({id: 't1'});
        rotur.replyToPost.mockRejectedValueOnce(new Error('Slow down')).mockResolvedValueOnce({id: 't2'});
        const onPosted = jest.fn();
        const wrapper = mount(<PostComposer
            user={user}
            onPosted={onPosted}
        />);
        write(wrapper, 'One');
        addToThread(wrapper);
        write(wrapper, 'Two');
        await submit(wrapper);
        expect(onPosted).not.toHaveBeenCalled();
        expect(wrapper.text()).toContain('Part of the thread is up.');
        expect(wrapper.text()).toContain('Slow down');
        expect(wrapper.find('textarea').prop('value')).toBe('Two');

        wrapper.unmount();
        const reopened = mount(<PostComposer
            user={user}
            onPosted={onPosted}
        />);
        expect(reopened.find('textarea').prop('value')).toBe('Two');
        await submit(reopened);
        expect(rotur.createPost).toHaveBeenCalledTimes(1);
        expect(rotur.replyToPost).toHaveBeenLastCalledWith('t1', 'Two', {});
        expect(onPosted).toHaveBeenCalledWith({id: 't1', user: 'me'});
        expect(sessionStorage).toHaveLength(0);
        reopened.unmount();
    });

    test('keeps each part of an unsent thread apart', () => {
        const wrapper = mount(<PostComposer
            user={user}
            onPosted={() => {}}
        />);
        write(wrapper, 'One');
        addToThread(wrapper);
        write(wrapper, 'Two');
        wrapper.unmount();
        const reopened = mount(<PostComposer
            user={user}
            onPosted={() => {}}
        />);
        expect(reopened.find('textarea').prop('value')).toBe('One');
        expect(reopened.find('li').map(node => node.text())).toEqual(['Two']);
        reopened.unmount();
    });

    test('takes the post length limit from the account perks', async () => {
        api.loadSession.mockReturnValue('session');
        api.perks.mockResolvedValue({current: {rotur: {clawPostLength: 420}}});
        const wrapper = mount(<PostComposer
            user={{username: 'perky', subscription: 'Max'}}
            onPosted={() => {}}
        />);
        expect(wrapper.find('textarea').prop('maxLength')).toBe(1000);
        await act(async () => {
            await Promise.resolve();
            await Promise.resolve();
            await Promise.resolve();
        });
        wrapper.update();
        expect(wrapper.find('textarea').prop('maxLength')).toBe(420);
        expect(wrapper.text()).toContain('0/420');
        api.loadSession.mockReset();
        wrapper.unmount();
    });

    test('formats times for datetime-local inputs in local time', () => {
        const time = new Date(2026, 0, 2, 3, 4, 59).getTime();
        expect(localDateTimeValue(time)).toBe('2026-01-02T03:04');
    });
});
