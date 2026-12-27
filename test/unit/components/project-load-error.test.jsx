import React from 'react';
import {mountWithIntl} from '../../helpers/intl-helpers.jsx';
import ProjectLoadError, {isProjectLoadError} from '../../../src/components/project-load-error/project-load-error.jsx';
import {ProjectReadError} from '../../../src/modules/locked-editor';
import {tooLarge} from '../../../src/modules/project-file/size-limits';
import {ScratchImportError} from '../../../src/modules/scratch-import';

describe('project load error', () => {
    test.each([
        ['missing', 'unshared or deleted'],
        ['busy', 'Try again in a minute'],
        ['off', 'cannot get projects from Scratch right now'],
        ['scratch', 'cannot get projects from Scratch right now']
    ])('explains a Scratch import that is refused as %s and how to open the file instead', (reason, text) => {
        const wrapper = mountWithIntl(
            <ProjectLoadError
                error={new ScratchImportError(reason, '123')}
                onRetry={jest.fn()}
            />
        );
        expect(wrapper.text()).toContain(text);
        expect(wrapper.text()).toContain('Save to your computer');
        expect(wrapper.find('a[href="https://scratch.mit.edu/projects/123/editor/"]')).toHaveLength(1);
    });

    test('offers a new project as well as trying again', () => {
        const onRetry = jest.fn();
        const wrapper = mountWithIntl(
            <ProjectLoadError
                error={new Error('Failed to fetch')}
                onRetry={onRetry}
            />
        );
        const newProject = wrapper.find('a');
        expect(newProject.text()).toBe('Start a new project');
        expect(newProject.prop('href')).toBeTruthy();
        // Opening a file needs the editor's file picker, so it only shows when provided.
        expect(wrapper.find('button')).toHaveLength(1);
        wrapper.find('button').simulate('click');
        expect(onRetry).toHaveBeenCalledTimes(1);
    });

    test('uses the editor\'s own actions when given', () => {
        const onNewProject = jest.fn();
        const onOpenFile = jest.fn();
        const wrapper = mountWithIntl(
            <ProjectLoadError
                error="Failed to fetch"
                onNewProject={onNewProject}
                onOpenFile={onOpenFile}
                onRetry={jest.fn()}
            />
        );
        wrapper.find('a').simulate('click');
        expect(onNewProject).toHaveBeenCalledTimes(1);
        wrapper.find('button').filterWhere(node => node.text() === 'Open a file')
            .simulate('click');
        expect(onOpenFile).toHaveBeenCalledTimes(1);
    });

    test('an unreadable project in the frame offers a way back to the editor', () => {
        const error = new ProjectReadError('Invalid project contents');
        expect(isProjectLoadError(error)).toBe(true);
        const wrapper = mountWithIntl(<ProjectLoadError error={error} />);
        expect(wrapper.text()).toContain('This file is damaged');
        expect(wrapper.find('a').text()).toBe('Start a new project');
    });

    test('names a missing extension instead of offering a retry', () => {
        const wrapper = mountWithIntl(
            <ProjectLoadError error={new Error('Unknown extension: p7videosharing')} />
        );
        expect(wrapper.find('code').text()).toBe('p7videosharing');
        expect(wrapper.text()).toContain('which MistWarp does not have');
        expect(wrapper.find('button')).toHaveLength(0);
        expect(wrapper.find('a').text()).toBe('Start a new project');
    });

    test('keeps an embed on the project page', () => {
        const wrapper = mountWithIntl(
            <ProjectLoadError
                isEmbedded
                error={new Error('Failed to fetch')}
                onRetry={jest.fn()}
            />
        );
        expect(wrapper.find('a')).toHaveLength(0);
        expect(wrapper.find('button').text()).toBe('Try again');
    });

    test('links an embedded large project to the editor', () => {
        const address = 'https://example.com/a project.sb3?key=1&next=2';
        history.replaceState(null, '', `/embed.html?project_url=${encodeURIComponent(address)}`);
        const wrapper = mountWithIntl(
            <ProjectLoadError
                error={tooLarge('project')}
                isEmbedded
                onRetry={jest.fn()}
            />
        );
        history.replaceState(null, '', '/');
        const link = wrapper.find('a');
        expect(wrapper.text()).toContain('very large');
        expect(link.text()).toBe('Open in the editor');
        expect(new URL(link.prop('href'), 'https://example.com').searchParams.get('project_url')).toBe(address);
        expect(wrapper.find('button')).toHaveLength(0);
    });

    test('lets a large project be tried again outside an embed', () => {
        const wrapper = mountWithIntl(
            <ProjectLoadError
                error={tooLarge('history')}
                onRetry={jest.fn()}
            />
        );
        expect(wrapper.text()).toContain('very large');
        expect(wrapper.text()).not.toContain('Open in the editor');
        expect(wrapper.find('button')).toHaveLength(1);
    });
});
