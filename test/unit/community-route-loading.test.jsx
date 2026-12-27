import React from 'react';
import {mount} from 'enzyme';
import {MemoryRouter} from 'react-router-dom';

import RouteLoading, {getSectionPage} from '../../src/community/components/RouteLoading.jsx';
import SectionNav from '../../src/community/components/SectionNav.jsx';
import ListSkeleton from '../../src/community/components/ListSkeleton.jsx';
import {CardRowSkeleton} from '../../src/community/components/GameCard.jsx';
import CardGridSkeleton from '../../src/community/components/CardGridSkeleton.jsx';

const renderAt = path => mount(
    <MemoryRouter
        initialEntries={[path]}
        future={{v7_startTransition: true, v7_relativeSplatPath: true}}
    >
        <RouteLoading />
    </MemoryRouter>
);

describe('route loading keeps the section shell', () => {
    test('maps each section route to its tab', () => {
        expect(getSectionPage('/explore', '')).toEqual({active: 'projects', lead: null});
        expect(getSectionPage('/bounties', '')).toEqual({active: 'bounties', lead: 'bounties'});
        expect(getSectionPage('/themes', '')).toEqual({active: 'themes', lead: 'themes'});
        expect(getSectionPage('/extensions', '')).toEqual({active: 'extensions', lead: 'extensions'});
        expect(getSectionPage('/roadmap', '')).toEqual({active: 'roadmap', lead: 'roadmap'});
    });

    test('maps the space kind to the right tab', () => {
        expect(getSectionPage('/spaces', '')).toEqual({active: 'studios', lead: 'studios'});
        expect(getSectionPage('/spaces', '?kind=studio')).toEqual({active: 'studios', lead: 'studios'});
        expect(getSectionPage('/spaces', '?kind=challenge')).toEqual({active: 'challenges', lead: 'challenges'});
        expect(getSectionPage('/spaces', '?kind=collection')).toEqual({active: 'collections', lead: 'collections'});
        expect(getSectionPage('/spaces', '?kind=mine')).toEqual({active: 'studios', lead: 'mine'});
    });

    test('leaves detail and unrelated routes to the generic loader', () => {
        expect(getSectionPage('/news', '')).toBeNull();
        expect(getSectionPage('/roadmap/planned', '')).toBeNull();
        expect(getSectionPage('/bounties/abc', '')).toBeNull();
        expect(getSectionPage('/themes/abc', '')).toBeNull();
        expect(getSectionPage('/groups', '')).toBeNull();
        expect(getSectionPage('/p/cool-project', '')).toBeNull();
        expect(getSectionPage('/', '')).toBeNull();
    });

    test('shows the section tabs and content loading on a section page', () => {
        const wrapper = renderAt('/bounties');

        expect(wrapper.find(SectionNav).prop('active')).toBe('bounties');
        expect(wrapper.find(ListSkeleton).prop('media')).toBeNull();
        expect(wrapper.find('[aria-busy="true"]').exists()).toBe(true);
    });

    test('shapes the placeholder like the section it stands in for', () => {
        expect(renderAt('/spaces?kind=challenge').find(CardRowSkeleton)
            .exists()).toBe(true);
        expect(renderAt('/themes').find(CardRowSkeleton)
            .exists()).toBe(true);
        expect(renderAt('/leaderboard').find(ListSkeleton)
            .prop('media')).toBe('round');
        expect(renderAt('/posts').find(ListSkeleton)
            .prop('lines')).toBe(3);
    });

    test('shows placeholder project cards while Explore itself loads', () => {
        const wrapper = renderAt('/explore');

        expect(wrapper.find(SectionNav).prop('active')).toBe('projects');
        expect(wrapper.find(CardGridSkeleton).exists()).toBe(true);
        expect(wrapper.find('[aria-busy="true"]').exists()).toBe(true);
    });

    test('keeps a neutral, announced placeholder on routes without an Explore shell', () => {
        const wrapper = renderAt('/p/cool-project');

        expect(wrapper.find(SectionNav).exists()).toBe(false);
        expect(wrapper.find('main').prop('aria-busy')).toBe('true');
        expect(wrapper.find('[role="status"]').text()).toBe('Loading page…');
    });
});
