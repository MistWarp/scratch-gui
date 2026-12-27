import {embedUrl} from '../../src/community/api';

test('project embeds use the shared cached platform loader', () => {
    const url = new URL(embedUrl({
        id: 'project-1',
        projectJsonUrl: 'https://api.example/project.json',
        assetsBase: 'https://api.example/assets'
    }), window.location.origin);
    expect(url.searchParams.get('platform_project')).toBe('project-1');
    expect(url.searchParams.get('project_url')).toBe('https://api.example/project.json');
    expect(url.searchParams.get('mw_assets')).toBe('https://api.example/assets');
    expect(url.searchParams.get('mw_bridge')).toBe('1');
});

test('project embeds never carry a trusted extension list in the URL', () => {
    const url = new URL(embedUrl({
        id: 'project-1',
        projectJsonUrl: 'https://api.example/project.json',
        assetsBase: 'https://api.example/assets',
        trustedExtensions: ['hash-1']
    }), window.location.origin);
    expect(url.searchParams.has('mw_te')).toBe(false);
});

test('project embeds pass the asset mirror when the API offers one', () => {
    const withMirror = new URL(embedUrl({
        id: 'project-1',
        projectJsonUrl: 'https://api.example/project.json',
        assetsBase: 'https://api.example/assets',
        assetsMirrorBase: 'https://cdn.example/assets'
    }), window.location.origin);
    expect(withMirror.searchParams.get('mw_assets_mirror')).toBe('https://cdn.example/assets');

    const withoutMirror = new URL(embedUrl({
        id: 'project-1',
        projectJsonUrl: 'https://api.example/project.json',
        assetsBase: 'https://api.example/assets'
    }), window.location.origin);
    expect(withoutMirror.searchParams.has('mw_assets_mirror')).toBe(false);
});

test('the player never gets the key of a private project, unless it has no page to ask', () => {
    const project = {
        id: 'project-1',
        projectJsonUrl: 'https://api.example/project.json?k=secret',
        assetsBase: 'https://api.example/assets'
    };
    for (const isolated of [true, false]) {
        const address = embedUrl(project, {isolated});
        expect(address).not.toContain('secret');
        const url = new URL(address, window.location.origin);
        expect(url.searchParams.get('project_url')).toBe('https://api.example/project.json');
    }
    const alone = new URL(embedUrl(project, {bridge: false}), window.location.origin);
    expect(alone.searchParams.get('project_url')).toBe(project.projectJsonUrl);
});
