import {describe, expect, test} from '@jest/globals';
import {
    MISTWARP_CLOUD_HOST, NEW_PROJECT_META, TURBOWARP_CLOUD_HOST, cloudHostFor, cloudServerOf, keepProjectCloudServer,
    metaWithCloudServer, projectCloudServer
} from '../../../src/modules/cloud-server';
import {
    installProjectMetadata, type ProjectMeta, type ProjectMetadataHandler
} from '../../../src/modules/project-metadata';

const fakeVm = () => {
    const handlers = new Map<string, ProjectMetadataHandler>();
    const vm = {
        registerProjectMetadata: (key: string, handler: ProjectMetadataHandler) => {
            handlers.set(key, handler);
            return () => handlers.delete(key);
        },
        load: (meta: ProjectMeta) => {
            handlers.forEach((handler, key) => {
                handler.deserialize?.(meta[key], meta);
            });
        },
        save: () => {
            const meta: ProjectMeta = {semver: '3.0.0'};
            handlers.forEach((handler, key) => {
                const value = handler.serialize?.(meta[key], meta);
                if (typeof value !== 'undefined') meta[key] = value;
            });
            return meta;
        }
    };
    installProjectMetadata(vm);
    return vm;
};

describe('cloud server', () => {
    test('only a marked project with a MistWarp ID uses the MistWarp server', () => {
        expect(cloudHostFor('mistwarp', 'p18a5f3cd1e2f3Ab9xZ')).toBe(MISTWARP_CLOUD_HOST);
        expect(cloudHostFor('mistwarp', '12785898')).toBe(TURBOWARP_CLOUD_HOST);
        expect(cloudHostFor('mistwarp', 12785898)).toBe(TURBOWARP_CLOUD_HOST);
        expect(cloudHostFor('turbowarp', 'p18a5f3cd1e2f3Ab9xZ')).toBe(TURBOWARP_CLOUD_HOST);
    });

    test('anything but the exact mark means the TurboWarp server', () => {
        for (const meta of [null, undefined, 'mistwarp', {}, {cloudServer: 'wss://example.com'}, {cloudServer: true}]) {
            expect(cloudServerOf(meta)).toBe('turbowarp');
        }
        expect(cloudServerOf(NEW_PROJECT_META)).toBe('mistwarp');
    });

    test('a new project keeps its mark when it is saved and opened again', () => {
        const vm = fakeVm();
        vm.load({...NEW_PROJECT_META});
        const saved = vm.save();
        expect(cloudServerOf(saved)).toBe('mistwarp');
        vm.load(saved);
        expect(projectCloudServer(vm)).toBe('mistwarp');
    });

    test('an old project never gains the mark by being saved, even after a new one', () => {
        const vm = fakeVm();
        vm.load({...NEW_PROJECT_META});
        vm.load({semver: '3.0.0'});
        expect(cloudServerOf(vm.save())).toBe('turbowarp');
        expect(projectCloudServer(vm)).toBe('turbowarp');
    });

    test('replacing the contents of a saved project keeps the server it was saved with', () => {
        const vm = fakeVm();
        vm.load({});
        keepProjectCloudServer(vm, 'mistwarp');
        expect(cloudServerOf(vm.save())).toBe('mistwarp');
        vm.load({...NEW_PROJECT_META});
        keepProjectCloudServer(vm, 'turbowarp');
        expect(vm.save()).not.toHaveProperty('cloudServer');
    });

    test('meta rebuilt from git can be given a server without losing anything else', () => {
        expect(metaWithCloudServer({agent: 'FRACTCH'}, 'mistwarp')).toEqual({agent: 'FRACTCH', cloudServer: 'mistwarp'});
        expect(metaWithCloudServer({agent: 'x', cloudServer: 'mistwarp'}, 'turbowarp')).toEqual({agent: 'x'});
        expect(metaWithCloudServer(undefined, 'turbowarp')).toEqual({});
    });
});
