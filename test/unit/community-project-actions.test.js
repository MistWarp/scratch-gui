import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount, shallow} from 'enzyme';
import {MemoryRouter} from 'react-router-dom';
import {
    applyReactionResult,
    bountyProjectId,
    contributionRemixes,
    contributionPayload,
    HistoryList,
    openPullForRemix,
    PullList,
    releasePayload,
    ReviewPanel,
    reviewPayload,
    updateReviewSummary
} from '../../src/community/pages/Project.jsx';
import GitGraph from '../../src/community/components/GitGraph.jsx';
import ConfirmModal from '../../src/community/components/ui/ConfirmModal.jsx';
import api from '../../src/community/api';

jest.mock('../../src/lib/themes/custom-themes.js', () => ({
    CustomTheme: {},
    customThemeManager: {themes: {clear: jest.fn()}, loadCustomThemes: jest.fn()}
}));

describe('Project content action payloads', () => {
    test('applies reaction responses without reloading the project and its history', () => {
        expect(applyReactionResult(
            {id: 'project-1', loveCount: 3, brokenHeartCount: 1, myReaction: 'heart'},
            {hearts: 2, brokenHearts: 2, myReaction: 'brokenheart'}
        )).toMatchObject({
            id: 'project-1',
            loveCount: 2,
            brokenHeartCount: 2,
            myReaction: 'brokenheart'
        });
    });

    test('updates review aggregates without reloading the whole review list', () => {
        expect(updateReviewSummary({count: 2, average: 3}, 0, 5)).toEqual({count: 3, average: 11 / 3});
        expect(updateReviewSummary({count: 3, average: 4}, 5, 2)).toEqual({count: 3, average: 3});
        expect(updateReviewSummary({count: 1, average: 4}, 4, 0)).toEqual({count: 0, average: 0});
    });

    test('trims review, release, and contribution fields', () => {
        expect(reviewPayload(4, '  Helpful  ')).toEqual({rating: 4, message: 'Helpful'});
        expect(releasePayload({version: ' 1.2.0 ', channel: 'stable', notes: ' Fixes '})).toEqual({
            version: '1.2.0',
            channel: 'stable',
            notes: 'Fixes'
        });
        expect(contributionPayload(' fork-id ', ' Change ', ' Details ')).toEqual({
            remixProjectId: 'fork-id',
            title: 'Change',
            body: 'Details'
        });
    });

    test('finds bounties on the original project when viewing a fork', () => {
        expect(bountyProjectId({id: 'original'})).toBe('original');
        expect(bountyProjectId({id: 'fork', remixParent: 'original'})).toBe('original');
    });

    test('finds the signed-in user\'s direct remixes for contribution', () => {
        expect(contributionRemixes([
            {id: 'mine', owner: 'Sophie', remixParent: 'original'},
            {id: 'theirs', owner: 'Alex', remixParent: 'original'},
            {id: 'nested', owner: 'Sophie', remixParent: 'mine'}
        ], 'original', 'sophie')).toEqual([
            {id: 'mine', owner: 'Sophie', remixParent: 'original'}
        ]);
    });

    test('finds an existing open pull request for the selected remix', () => {
        const open = {index: 2, state: 'open', targetProjectId: 'original', sourceProjectId: 'mine'};
        expect(openPullForRemix([
            {index: 1, state: 'closed', targetProjectId: 'original', sourceProjectId: 'mine'},
            open,
            {index: 3, state: 'open', targetProjectId: 'other', sourceProjectId: 'mine'}
        ], 'original', 'mine')).toBe(open);
    });

    test('opens an in-app confirmation before restoring a version', () => {
        const commit = {sha: 'abcdef123456', message: 'Added level two'};
        const wrapper = shallow(
            <HistoryList
                canRestore
                history={{
                    branch: 'main',
                    commits: [commit],
                    graph: {nodes: [commit]}
                }}
                id="project-1"
                onChange={jest.fn()}
            />
        );

        wrapper.find(GitGraph).prop('onRestore')(commit);
        wrapper.update();

        const confirmation = wrapper.find(ConfirmModal);
        expect(confirmation.prop('title')).toBe('Restore this version?');
        expect(shallow(<div>{confirmation.prop('children')}</div>).text()).toContain('Added level two');
    });

    test('warns before restoring over saved edits and links to the project in the editor', () => {
        const commit = {sha: 'abcdef123456', message: 'Added level two'};
        const history = {head: 'tip', graph: {nodes: [commit]}, uncommitted: {files: 2}};
        const wrapper = shallow(<HistoryList
            canRestore
            history={history}
            id="project-1"
            onChange={jest.fn()}
        />);
        wrapper.find(GitGraph).prop('onRestore')(commit);
        wrapper.update();
        const confirmation = wrapper.find(ConfirmModal);
        expect(confirmation.prop('destructive')).toBe(true);
        expect(confirmation.prop('confirmLabel')).toBe('Replace changes and restore');
        const body = shallow(<div>{confirmation.prop('children')}</div>);
        expect(body.text()).toContain('Added level two');
        expect(body.text()).toContain('commit');
        expect(body.find('a').prop('href')).toContain('#mw-project-1');
        confirmation.prop('onCancel')();
        wrapper.update();
        expect(wrapper.find(ConfirmModal)).toHaveLength(0);
        wrapper.unmount();
    });

    test('restore uses the revision the user reviewed even if history refreshes during confirmation', async () => {
        const commit = {sha: 'abcdef123456', message: 'Added level two'};
        const history = {
            head: 'main-tip', branch: 'main', saveRevision: 'reviewed', commits: [commit], graph: {nodes: [commit]}
        };
        const project = jest.spyOn(api, 'getProject').mockResolvedValue({
            project: {gitHead: 'main-tip', saveRevision: 'newer'}
        });
        const tree = jest.spyOn(api, 'commitTree').mockResolvedValue({files: []});
        const build = jest.spyOn(require('../../src/lib/git/mwp.js'), 'buildSb3FromFileEntries')
            .mockResolvedValue('sb3');
        const upload = jest.spyOn(api, 'uploadProject').mockRejectedValue(
            Object.assign(new Error('Newer changes were saved'), {code: 'head_changed'}));
        const onChange = jest.fn();
        const wrapper = shallow(<HistoryList
            canRestore
            history={history}
            id="project-1"
            onChange={onChange}
        />);
        try {
            wrapper.find(GitGraph).prop('onRestore')(commit);
            wrapper.setProps({history: {...history, saveRevision: 'newer'}});
            await wrapper.find(ConfirmModal).prop('onConfirm')();
            wrapper.update();
            expect(upload).toHaveBeenCalledWith('project-1', 'sb3', null, null, expect.objectContaining({
                expectedHead: 'main-tip', restoreCommit: commit.sha, expectedRevision: 'reviewed'
            }));
            expect(wrapper.find(ConfirmModal)).toHaveLength(0);
            expect(wrapper.contains('Someone saved a newer copy. Review the latest changes before restoring.')).toBe(true);
            expect(onChange).toHaveBeenCalledTimes(1);
        } finally {
            wrapper.unmount();
            for (const mock of [project, tree, build, upload]) mock.mockRestore();
        }
    });

    test('renders commits with malformed dates', () => {
        const wrapper = mount(
            <GitGraph
                currentBranch="main"
                graph={{
                    branches: ['main'],
                    branchLogs: [{branch: 'main', oids: ['abcdef123456']}],
                    nodes: [{sha: 'abcdef123456', message: 'Undated change', date: 'invalid', parents: []}]
                }}
            />
        );

        expect(wrapper.text()).toContain('Undated change');
        expect(wrapper.find('time')).toHaveLength(0);
        wrapper.unmount();
    });

    test('reloads review ownership when the signed-in account changes', async () => {
        const reviews = jest.spyOn(api, 'reviews').mockResolvedValue({
            reviews: [],
            average: 0,
            count: 0,
            myReview: null
        });
        const wrapper = mount(
            <ReviewPanel
                id="project-1"
                user={{username: 'Sophie'}}
                login={jest.fn()}
                ownsProject={false}
            />
        );
        await act(async () => {
            await Promise.resolve();
            await Promise.resolve();
        });

        wrapper.setProps({user: {username: 'Alex'}});
        await act(async () => {
            await Promise.resolve();
            await Promise.resolve();
        });

        expect(reviews).toHaveBeenCalledTimes(2);
        wrapper.unmount();
        reviews.mockRestore();
    });

    test('hides zero playtime on reviews', async () => {
        const reviews = jest.spyOn(api, 'reviews').mockResolvedValue({
            reviews: [
                {_id: 'zero', author: 'Zero', rating: 3, playtimeMs: 0},
                {_id: 'played', author: 'Played', rating: 4, playtimeMs: 1000}
            ],
            average: 3.5,
            count: 2,
            myReview: null
        });
        const wrapper = mount(
            <MemoryRouter future={{v7_startTransition: true, v7_relativeSplatPath: true}}>
                <ReviewPanel
                    id="project-1"
                    user={null}
                    login={jest.fn()}
                    ownsProject
                />
            </MemoryRouter>
        );
        await act(async () => {
            await Promise.resolve();
            await Promise.resolve();
        });
        wrapper.update();

        expect(wrapper.text()).not.toContain('0m played');
        expect(wrapper.text()).toContain('<1m played');
        wrapper.unmount();
        reviews.mockRestore();
    });

    test('reloads pull requests when navigating to another project', async () => {
        const pulls = jest.spyOn(api, 'pulls').mockResolvedValue({
            pulls: [{index: 1, title: 'Old project pull', user: 'Alex', state: 'open'}]
        });
        const wrapper = mount(
            <MemoryRouter future={{v7_startTransition: true, v7_relativeSplatPath: true}}>
                <PullList id="project-1" />
            </MemoryRouter>
        );
        await act(async () => {
            await Promise.resolve();
            await Promise.resolve();
        });
        wrapper.update();
        expect(wrapper.text()).toContain('Old project pull');
        expect(wrapper.find('a[href="/project/project-1/pulls/1"]')).toHaveLength(1);

        wrapper.setProps({children: <PullList id="project-2" />});
        await act(async () => {
            await Promise.resolve();
            await Promise.resolve();
        });
        wrapper.update();

        expect(pulls).toHaveBeenCalledWith('project-2');
        wrapper.unmount();
        pulls.mockRestore();
    });
});
