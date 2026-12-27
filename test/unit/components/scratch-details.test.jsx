import React from 'react';
import {mountWithIntl} from '../../helpers/intl-helpers.jsx';
import AuthorInfo from '../../../src/components/menu-bar/author-info.jsx';
import Description from '../../../src/components/tw-description/description.jsx';
import {projectSession} from '../../../src/modules/project-session';
import reducer, {scratchDetailsOf, setScratchDetails} from '../../../src/reducers/tw.js';

describe('the details of a Scratch project', () => {
    test('shows what the author wrote as plain text', () => {
        const written = '<img src=x> see https://example.com @someone #tag';
        const page = mountWithIntl(<Description
            credits="Thanks"
            instructions={written}
            projectId="123"
        />);
        expect(page.text()).toContain(written);
        expect(page.text()).toContain('Thanks');
        expect(page.find('img')).toHaveLength(0);
        expect(page.find('a').map(link => link.prop('href'))).toEqual(['https://scratch.mit.edu/projects/123/']);
    });

    test('names the project and its author without a picture', () => {
        const page = mountWithIntl(<AuthorInfo
            projectId="123"
            projectTitle="Cat"
            username="someone"
        />);
        expect(page.find('h1').text()).toBe('Cat');
        expect(page.text()).toContain('by someone');
        expect(page.find('a').map(link => link.prop('href'))).toEqual([
            'https://scratch.mit.edu/projects/123/', 'https://scratch.mit.edu/users/someone/'
        ]);
        expect(page.find('img')).toHaveLength(0);
    });

    test('belong only to the project that is open', () => {
        const details = {projectId: '123', author: 'someone'};
        const empty = reducer(void 0, {type: 'start'});
        const tw = reducer(empty, setScratchDetails(details));
        const vm = {};
        projectSession(vm).openedFrom = 'project:123';
        const open = projectId => scratchDetailsOf({scratchGui: {tw, vm, projectState: {projectId}}});
        expect(open('123')).toBe(details);
        expect(open('0')).toBeNull();
        projectSession(vm).openedFrom = null;
        expect(open('123')).toBeNull();
        expect(scratchDetailsOf({scratchGui: {tw: empty, vm, projectState: {projectId: '123'}}})).toBeNull();
    });
});
