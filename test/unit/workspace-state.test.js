import {withForeignProject} from '../../src/lib/workspace-state.js';
import {getRememberedPlatformProjectState, rememberPlatformProject} from '../../src/lib/community/publish.js';
import {projectSession} from '../../src/modules/project-session';

const openProject = vm => [projectSession(vm).openedFrom, getRememberedPlatformProjectState()?.id || null];

test('a project from elsewhere does not load as the open one, and a failure puts that back', async () => {
    const vm = {};
    const open = () => {
        projectSession(vm).openedFrom = 'project:7';
        rememberPlatformProject({id: 'mine'});
    };
    open();
    let seen;
    await withForeignProject(vm, () => {
        seen = openProject(vm);
    });
    expect(seen).toEqual([null, null]);
    open();
    await expect(withForeignProject(vm, () => Promise.reject(new Error('broken')))).rejects.toThrow('broken');
    expect(openProject(vm)).toEqual(['project:7', 'mine']);
});
