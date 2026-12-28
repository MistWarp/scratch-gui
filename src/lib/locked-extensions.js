import {PROJECT_CODE} from '../modules/extension-access';
import {markAuthored} from './extension-dev/session.js';
import {readDataURL, toDataURL} from './extension-dev/syntax.js';
import log from './utils/log.js';

const idOfExtension = (vm, url) => Object.entries(vm.extensionManager.getExtensionURLs())
    .find(([, address]) => address === url)?.[0];

const createExtension = async (manager, url) => {
    const source = await readDataURL(url);
    if (manager.isExtensionURLLoaded(toDataURL(source))) return [];
    const ids = await manager.createExtension(source, {unsandboxed: true});
    for (const id of ids) markAuthored(id);
    return ids;
};

const loadExtensions = async (vm, urls, {isNew = false} = {}) => {
    const manager = vm.extensionManager;
    const added = [];
    const failed = [];
    await Promise.all(urls.map(async url => {
        try {
            if (url === PROJECT_CODE) {
                if (!manager.isExtensionLoaded('patching')) await manager.loadExtensionIdSync('patching');
            } else if (!manager.isExtensionURLLoaded(url) && !manager.isExtensionUnloaded(idOfExtension(vm, url))) {
                if (isNew && url.startsWith('data:')) {
                    added.push(...await createExtension(manager, url));
                } else {
                    await manager.loadExtensionURL(url);
                    added.push(idOfExtension(vm, url));
                }
            }
        } catch (error) {
            failed.push(url);
            log.error(`Could not load ${url}`, error);
        }
    }));
    return {added: added.filter(Boolean), failed};
};

export {idOfExtension, loadExtensions};
