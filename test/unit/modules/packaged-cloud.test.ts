import {describe, expect, test} from '@jest/globals';
import {
    NEW_PROJECT_META, installCloudIdentity, packagedCloud, projectCloudId, withoutCloudId, withoutSavedCloudId
} from '../../../src/modules/cloud-server';
import {type ProjectMeta, type ProjectMetadataHandler} from '../../../src/modules/project-metadata';

const makeVm = () => {
    let handler: ProjectMetadataHandler = {};
    const vm = {
        registerProjectMetadata: (_key: string, given: ProjectMetadataHandler) => {
            handler = given;
            return () => void 0;
        }
    };
    installCloudIdentity(vm);
    return {
        vm,
        load: (meta: ProjectMeta) => {
            handler.deserialize?.(meta.cloudId, meta);
        },
        save: (meta: ProjectMeta) => {
            const saved = {...meta};
            const value = handler.serialize?.(saved.cloudId, saved);
            return value === void 0 ? saved : {...saved, cloudId: value};
        }
    };
};

describe('the ID a project carries until it is published', () => {
    test('stays the same through saving and opening, and differs between projects', () => {
        const first = makeVm();
        first.load({...NEW_PROJECT_META});
        const saved = first.save({...NEW_PROJECT_META});
        expect(saved.cloudId).toMatch(/^[a-z0-9]{20}$/);
        const again = makeVm();
        again.load(saved);
        expect(projectCloudId(again.vm)).toBe(saved.cloudId);
        again.load({...NEW_PROJECT_META});
        expect(projectCloudId(again.vm)).not.toBe(saved.cloudId);
    });

    test('is not added to projects on TurboWarp or to published files', () => {
        const {vm, load, save} = makeVm();
        load({semver: '3.0.0'});
        expect(save({semver: '3.0.0'})).toEqual({semver: '3.0.0'});
        const saved = save({...NEW_PROJECT_META});
        expect(withoutCloudId(vm, () => save(saved))).toEqual(NEW_PROJECT_META);
        expect(save({...NEW_PROJECT_META}).cloudId).toBe(saved.cloudId);
    });

    test('is removed from a file that is uploaded', () => {
        const json = JSON.stringify({targets: [], meta: {...NEW_PROJECT_META, cloudId: 'a'.repeat(20)}});
        expect(JSON.parse(withoutSavedCloudId(json))).toEqual({targets: [], meta: NEW_PROJECT_META});
        expect(withoutSavedCloudId('{ "meta": {} }')).toBe('{ "meta": {} }');
    });

    test('a damaged ID is replaced', () => {
        const {vm, load} = makeVm();
        load({...NEW_PROJECT_META, cloudId: 'packaged"\n'});
        expect(projectCloudId(vm)).toMatch(/^[a-z0-9]{20}$/);
    });
});

describe('who a packaged copy shares values with', () => {
    const cloudId = 'a'.repeat(20);
    const project = {id: 'p1', isOwner: true, visibility: 'public'};
    const initial = (changes: Partial<Parameters<typeof packagedCloud>[0]>) => (
        packagedCloud({server: 'mistwarp', project, cloudId, ...changes}).initial
    );

    test('the owner of a published project shares with its page on either server', () => {
        expect(initial({})).toBe('p1');
        expect(initial({server: 'turbowarp'})).toBe('p1');
        expect(initial({project: {...project, visibility: 'private'}})).toBe('p1');
    });

    test('an unlisted project stays separate unless its owner chooses otherwise', () => {
        const unlisted = {...project, visibility: 'unlisted'};
        expect(initial({project: unlisted})).toBe('packaged-p1');
        expect(initial({project: unlisted, server: 'turbowarp'})).toBe('');
        expect(packagedCloud({server: 'mistwarp', project: unlisted, cloudId}).site).toBe('p1');
    });

    test('someone else\'s project and unpublished projects never share with a page', () => {
        for (const other of [null, {...project, isOwner: false}]) {
            const cloud = packagedCloud({server: 'mistwarp', project: other, cloudId});
            expect(cloud).toMatchObject({site: null, initial: `packaged-${cloudId}`});
        }
    });

    test('an older unpublished project keeps its ID', () => {
        expect(initial({server: 'turbowarp', project: null})).toBe('');
    });
});
