import {
    changedFields,
    formFromProject,
    normalizeCollaborators,
    projectPatch
} from '../../src/community/pages/manage/manage-form.js';
import {
    SECTIONS,
    manageProjectPath,
    normalizeProjectSectionParam,
    projectNavigationState,
    sectionsForRole
} from '../../src/community/pages/manage/manage-navigation.js';
import {projectTransferConfirmation, transferKind} from '../../src/community/pages/manage/project-transfer.js';
import {moveProjectToTrash} from '../../src/community/project-trash.js';
import api from '../../src/community/api';

jest.mock('../../src/lib/themes/custom-themes.js', () => ({
    customThemeManager: {themes: {clear: jest.fn()}, loadCustomThemes: jest.fn()}
}));

describe('ManageProject navigation', () => {
    test('includes every implemented management page', () => {
        expect(SECTIONS.map(section => section.key)).toEqual([
            'overview',
            'page',
            'publishing',
            'products',
            'collaboration',
            'activity',
            'ownership'
        ]);
    });

    test('normalizes the exact team snapshot sent to the server', () => {
        expect(normalizeCollaborators([
            {username: '  Sophie  ', role: 'maintainer'},
            {username: '   ', role: 'tester'}
        ])).toEqual([
            {username: 'Sophie', role: 'maintainer', share: 0}
        ]);
    });

    test('states the ownership loss before a project transfer', () => {
        expect(projectTransferConfirmation({title: 'Orbit'}, 'Alex')).toEqual({
            title: 'Transfer project?',
            body: 'Transfer "Orbit" to @Alex? You will lose owner access.',
            action: 'Transfer to @Alex'
        });
        expect(projectTransferConfirmation({title: 'Orbit', ownerType: 'org'}, 'Alex').body)
            .toBe('Transfer "Orbit" to @Alex? The organisation will no longer own it.');
    });

    test('moving a project into or out of an organisation is not a hand-off', () => {
        expect(projectTransferConfirmation({title: 'Orbit'}, 'studio', 'org')).toEqual({
            title: 'Move project to an organisation?',
            body: 'Move "Orbit" to @studio? Members who can publish for the organisation will manage it.',
            action: 'Move to @studio'
        });
        expect(projectTransferConfirmation({title: 'Orbit'}, 'ada', 'self').action).toBe('Move to your account');
        const orgs = [{username: 'Studio'}];
        expect(transferKind({project: {ownerType: ''}, nextOwner: 'studio', viewerName: 'ada', orgs})).toBe('org');
        expect(transferKind({project: {ownerType: 'org'}, nextOwner: 'Ada', viewerName: 'ada', orgs})).toBe('self');
        expect(transferKind({project: {ownerType: ''}, nextOwner: 'ada', viewerName: 'ada', orgs})).toBe('person');
        expect(transferKind({project: {ownerType: 'org'}, nextOwner: 'bob', viewerName: 'ada', orgs})).toBe('person');
    });

    test('normalizes old routes and preserves subtab routes', () => {
        expect(normalizeProjectSectionParam('settings')).toBe('page');
        expect(normalizeProjectSectionParam('preview')).toBe('publishing');
        expect(normalizeProjectSectionParam('sales')).toBe('products');
        expect(normalizeProjectSectionParam('buyers')).toBe('products');
        expect(normalizeProjectSectionParam('products')).toBe('products');
        expect(normalizeProjectSectionParam('bounties')).toBe('bounties');
        expect(normalizeProjectSectionParam('unknown')).toBe('');
    });

    test('opens the right tab and points at the part an old link named', () => {
        expect(projectNavigationState('sales')).toEqual({section: 'products', focus: ''});
        expect(projectNavigationState('bounties')).toEqual({section: 'collaboration', focus: 'bounties'});
        expect(projectNavigationState('diagnostics')).toEqual({section: 'activity', focus: 'diagnostics'});
        expect(projectNavigationState(null)).toEqual({section: 'overview', focus: ''});
    });

    test('keeps owner tabs away from maintainers', () => {
        const keys = sectionsForRole('maintainer').map(section => section.key);
        expect(keys).not.toContain('collaboration');
        expect(keys).not.toContain('ownership');
        expect(sectionsForRole('owner')).toHaveLength(SECTIONS.length);
    });

    test('links to a tab', () => {
        expect(manageProjectPath('p1')).toBe('/mystuff/project/p1');
        expect(manageProjectPath('p1', 'overview')).toBe('/mystuff/project/p1');
        expect(manageProjectPath('p1', 'bounties')).toBe('/mystuff/project/p1?section=bounties');
    });
});

describe('ManageProject saving', () => {
    const project = {id: 'p1', title: 'Orbit', tags: ['games'], sharedAt: 1, visibility: 'public', shared: true};

    test('sends nothing when nothing changed', () => {
        const saved = formFromProject(project);
        expect(changedFields(saved, formFromProject(project))).toEqual([]);
        expect(projectPatch(saved, formFromProject(project))).toEqual({});
    });

    test('sends only the fields that changed', () => {
        const saved = formFromProject(project);
        const form = {...saved, title: ' Orbit 2 ', tagsText: 'games #Space', visibility: 'private', commentsOff: true};
        expect(changedFields(saved, form)).toEqual(['title', 'tagsText', 'visibility', 'commentsOff']);
        expect(projectPatch(saved, form)).toEqual({title: 'Orbit 2', tags: ['games', 'space'], commentsOff: true});
    });

    test('ignores blank teammates and credits', () => {
        const saved = formFromProject(project);
        const form = {
            ...saved,
            team: [{username: ' ', role: 'editor', share: 0}],
            credits: [{who: '', role: '', url: ''}]
        };
        expect(changedFields(saved, form)).toEqual([]);
    });

    test('clears branding when it is back to the default', () => {
        const saved = formFromProject({...project, branding: {accentColor: '#ff0000', tagline: 'Hi'}});
        expect(projectPatch(saved, {...saved, brandingAccent: '#855cd6', brandingTagline: ''})).toEqual({branding: {}});
        expect(projectPatch(saved, {...saved, brandingTagline: 'Hey'}))
            .toEqual({branding: {accentColor: '#ff0000', tagline: 'Hey'}});
    });

    test('an unanswered AI question is only sent once answered', () => {
        const saved = formFromProject({id: 'p1', title: 'Draft'});
        expect(saved.ai.level).toBeNull();
        expect(projectPatch(saved, {...saved, ai: {level: '', uses: []}})).toEqual({aiDisclosure: {level: '', uses: []}});
        expect(projectPatch(saved, {...saved, ai: {level: 'none', uses: ['art']}}))
            .toEqual({aiDisclosure: {level: 'none', uses: []}});
    });
});

describe('moving a project to Trash', () => {
    afterEach(() => jest.restoreAllMocks());

    test('unshares a shared project first', async () => {
        const calls = [];
        jest.spyOn(api, 'setVisibility').mockImplementation(async (id, value) => calls.push([id, value]));
        jest.spyOn(api, 'deleteProject').mockImplementation(async id => calls.push([id]));
        await moveProjectToTrash({id: 'p1', shared: true, visibility: 'public'});
        await moveProjectToTrash({id: 'p2', shared: false, visibility: 'private'});
        expect(calls).toEqual([['p1', 'private'], ['p1'], ['p2']]);
    });
});
