import React from 'react';
import {mount} from 'enzyme';
import {MemoryRouter, Link} from 'react-router-dom';

import {createTranslator} from '../../src/community/i18n.jsx';
import {
    actorFor, describeMilestones, describeNotification, describeStack, richTranslator, stripSender, targetFor
} from '../../src/community/notification-text.jsx';

jest.mock('../../src/lib/themes/custom-themes.js', () => ({
    customThemeManager: {themes: {clear: jest.fn()}, loadCustomThemes: jest.fn()}
}));

const english = createTranslator('en', {});

const render = parts => mount(
    <MemoryRouter future={{v7_startTransition: true, v7_relativeSplatPath: true}}>
        <span>{parts}</span>
    </MemoryRouter>
);

describe('notification targets', () => {
    test.each([
        [{type: 'space_comment', spaceId: 's1', commentId: 'c1'}, {to: '/spaces/s1#comment-id-c1'}],
        [{type: 'space_project', spaceId: 's1'}, {to: '/spaces/s1'}],
        [{type: 'comment', projectId: 'p1', pull: 3, commentId: 'c2'}, {to: '/project/p1/pulls/3#comment-id-c2'}],
        [{type: 'roadmap_comment', roadmapId: 'r1'}, {to: '/roadmap#idea-r1'}],
        [{type: 'profile_comment', commentId: 'c3'}, {to: '/users/viewer#comment-id-c3'}],
        [{type: 'news', newsId: 'n 1'}, {to: '/news/n%201'}],
        [{type: 'news'}, {to: '/news'}],
        [{type: 'extension_review', extensionId: 'clock', outcome: 'published'}, {to: '/extensions/clock'}],
        [{type: 'extension_review', extensionId: 'clock', outcome: 'denied'}, {to: '/extensions?tab=mine'}],
        [{type: 'extension_review', extensionId: 'clock', submission: 'a&b'}, {to: '/extensions?tab=mine&review=clock&submission=a%26b'}],
        [{type: 'mistwarp_post', post_id: 'p 9'}, {to: '/posts/p%209'}],
        [{type: 'mistwarp_post'}, {to: '/users/MistWarp'}],
        [{type: 'group_invite', group_tag: 'cats'}, null],
        [{type: 'like_milestone', milestone: 5, path: '/posts/p1'}, {to: '/posts/p1'}],
        [{type: 'follow', actor: 'alice'}, null],
        [{type: 'like', post_id: 'p 1', user: 'alice'}, {to: '/posts/p%201'}],
        [{type: 'reply', post_id: 'p1', reply_id: 'r1'}, {to: '/posts/p1'}],
        [{type: 'repost', original_post_id: 'p1', repost_id: 'p2'}, {to: '/posts/p1'}],
        [{type: 'pounce', post_id: 'p1', user: 'alice'}, {to: '/posts/p1'}]
    ])('links %o', (notification, target) => {
        expect(targetFor(notification, 'viewer')).toEqual(target);
    });
});

describe('notification actors', () => {
    test('prefers a username-shaped title over the posting app', () => {
        expect(actorFor({title: 'shima', actor: 'MistWarp'})).toBe('shima');
        expect(actorFor({title: 'MistWarp', actor: 'bob'})).toBe('bob');
        expect(actorFor({})).toBeNull();
    });

    test('drops a repeated sender prefix', () => {
        expect(stripSender('shima', 'shima commented on your project')).toBe('commented on your project');
    });
});

describe('rich translations', () => {
    test('places nodes where the translated sentence puts them', () => {
        const reordered = createTranslator('xx', {'{actor} loved {project}': '{project} was loved by {actor}'});
        const t = richTranslator(reordered);
        const wrapper = render(t('{actor} loved {project}', {
            actor: <b>{'alice'}</b>,
            project: <i>{'Cool Game'}</i>
        }));
        expect(wrapper.html()).toBe('<span><i>Cool Game</i> was loved by <b>alice</b></span>');
    });

    test('links the sentence around the actor without nesting links', () => {
        const t = richTranslator(english, children => <Link to="/project/p1">{children}</Link>);
        const wrapper = render(describeNotification(
            {type: 'comment', projectTitle: 'Cool Game', pull: 4},
            t,
            <Link to="/users/bob">{'bob'}</Link>
        ));
        expect(wrapper.text()).toBe('bob commented on PR #4 in Cool Game');
        expect(wrapper.find('a').map(link => [link.prop('href'), link.text()])).toEqual([
            ['/users/bob', 'bob'],
            ['/project/p1', 'commented on PR #4 in Cool Game']
        ]);
        expect(wrapper.find('a').at(1)
            .find('a')).toHaveLength(1);
    });

    test('keeps literal values intact', () => {
        const t = richTranslator(english);
        const wrapper = render(t('{actor} posted: {post}', {actor: <b>{'alice'}</b>, post: 'use {braces}'}));
        expect(wrapper.text()).toBe('alice posted: use {braces}');
    });
});

describe('notification sentences', () => {
    const describeText = (notification, actor = 'alice') => render(describeNotification(
        notification,
        richTranslator(english),
        <b>{actor}</b>
    )).text();

    test.each([
        [{type: 'space_comment', spaceTitle: 'Game Jam'}, 'alice commented on Game Jam'],
        [{type: 'love'}, 'alice loved your project'],
        [{type: 'pounce', post_id: 'p1'}, 'alice pounced your post'],
        [{type: 'post_milestone', post_id: 'p1', milestone: 250}, 'Your post passed 250 views'],
        [{type: 'claw_weekly_recap', views: 1840, pounces: 1, new_followers: 0},
            'Your week on claw: 1,840 views, 1 pounce, 0 new followers'],
        [{type: 'claw_teen_lock', body: 'A parent or carer asked us to turn this off.'},
            'A parent or carer asked us to turn this off.'],
        [{type: 'donation', amount: 1}, 'alice donated 1 credit to you'],
        [{type: 'donation', amount: 20}, 'alice donated 20 credits to you'],
        [{type: 'contribution_merged', projectTitle: 'Cool Game', pull: 2},
            'alice merged changes for Cool Game in PR #2'],
        [{type: 'project_review', projectTitle: 'Cool Game', rating: 4}, 'alice rated Cool Game 4 out of 5'],
        [{type: 'report_update', action: 'warn_user'}, 'Your report was actioned with a warning.'],
        [{type: 'report_update', action: 'unknown'}, 'Your report was reviewed.'],
        [{type: 'standing', level: 'warned', reason: 'spam'}, 'Your account standing is now warned: spam'],
        [{type: 'moderation', message: 'Please read the rules'}, 'Please read the rules'],
        [{type: 'news', title: 'Release notes'}, 'New announcement: Release notes'],
        [{type: 'mistwarp_post', post_id: 'p9'}, 'alice posted'],
        [{type: 'like_milestone', milestone: 25, contentKind: 'comment'}, 'Your comment got 25 likes'],
        [{type: 'notification', title: 'alice', body: 'alice waved at you'}, 'alice waved at you'],
        [{type: 'unknown'}, 'alice sent you a notification']
    ])('describes %o', (notification, text) => {
        expect(describeText(notification)).toBe(text);
    });
});

describe('grouped sentences', () => {
    const stack = (type, actors, targets) => render(describeStack(
        {type, actors, targets, items: [{type}]},
        richTranslator(english),
        <b>{actors[0]}</b>,
        <b>{actors[1]}</b>
    )).text();

    test('say how many people and posts are in a row', () => {
        expect(stack('like', ['alice', 'bob'], ['p1'])).toBe('alice and bob liked your post');
        expect(stack('like', ['alice', 'bob', 'cat'], ['p1', 'p2'])).toBe('alice and 2 others liked your posts');
        expect(stack('pounce', ['alice'], ['p1', 'p2', 'p3'])).toBe('alice pounced 3 of your posts');
        expect(render(describeMilestones({items: [{}, {}]}, richTranslator(english))).text())
            .toBe('2 of your posts passed new view counts');
    });
});
