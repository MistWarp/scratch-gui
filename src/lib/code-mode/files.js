import {indexOfItem, itemIdFor} from '../asset-identity.js';
import {getEntries} from '../extension-dev/session.js';
import {assetTab, customAssetTab, extensionTab, sceneTab, scriptTab} from './tabs.js';
import {baseName, folderOf} from './custom-assets.js';
import {MAIN_FILE, baseName as fileBaseName, folderOfFile, regionFiles} from './file-projection.js';
import {getText} from './text-store.js';

const SCRIPT_FILE = MAIN_FILE;
const ASSETS_ROOT = 'Assets';

const customAssetDetail = name => (folderOf(name) ? `${ASSETS_ROOT}/${folderOf(name)}` : ASSETS_ROOT);

const customAssets = vm => (vm.runtime.assetManager ? vm.runtime.assetManager.assets : []);

const orderedSprites = (vm, spritesState) => {
    const sprites = vm.runtime.targets.filter(target => target.isOriginal && !target.isStage);
    if (!spritesState) return sprites;
    const order = id => {
        const info = spritesState[id];
        return info && typeof info.order === 'number' ? info.order : Number.MAX_SAFE_INTEGER;
    };
    return sprites.slice().sort((a, b) => order(a.id) - order(b.id));
};

const extensionFileName = entry => `${entry.id}.js`;

const sortFiles = names => names.slice().sort((a, b) => a.localeCompare(b, 'en', {sensitivity: 'base'}));

const scriptFiles = targetId => {
    const state = getText(targetId);
    if (!state || typeof state.doc !== 'string' || state.status !== 'ready') return null;
    const exclude = state.pendingRegions && state.pendingRegions.length ? new Set(state.pendingRegions) : null;
    return sortFiles(regionFiles(state.doc, exclude));
};

const scriptFileDetail = (target, file) => {
    const owner = target.isStage ? null : target.getName();
    const folder = folderOfFile(file);
    if (!folder) return owner;
    return owner ? `${owner}/${folder}` : folder;
};

const itemsOf = (target, kind) => {
    if (!target) return [];
    return kind === 'costume' ? target.getCostumes() : target.getSounds();
};

const resolveTab = (vm, tab, entries) => {
    if (tab.kind === 'extension') {
        const list = entries || getEntries(vm);
        const entry = list.find(item => item.id === tab.extensionId);
        return entry ? {exists: true, title: extensionFileName(entry), detail: entry.name, entry} : {exists: false};
    }
    if (tab.kind === 'newExtension' || tab.kind === 'scene') return {exists: true};
    if (tab.kind === 'removeExtensions') {
        const list = entries || getEntries(vm);
        const ids = tab.ids.filter(id => list.some(item => item.id === id));
        return ids.length ? {exists: true, ids, detail: ids.map(id => `${id}.js`).join(', ')} : {exists: false};
    }
    if (tab.kind === 'customAsset') {
        const entry = vm.runtime.assetManager ? vm.runtime.assetManager.getAsset(tab.name) : null;
        return entry ? {exists: true, entry, title: baseName(entry.name), detail: customAssetDetail(entry.name)} :
            {exists: false};
    }
    const target = vm.runtime.getTargetById(tab.targetId);
    if (!target || !target.isOriginal) return {exists: false};
    if (tab.kind === 'script') {
        if (tab.file) {
            const files = scriptFiles(target.id);
            if (files && !files.includes(tab.file)) return {exists: false};
            return {exists: true, target, title: fileBaseName(tab.file), detail: scriptFileDetail(target, tab.file)};
        }
        return {exists: true, target, title: SCRIPT_FILE, detail: target.isStage ? null : target.getName()};
    }
    const items = itemsOf(target, tab.kind);
    const index = indexOfItem(items, tab.itemId);
    if (index === -1) return {exists: false};
    return {exists: true, target, index, item: items[index], title: items[index].name, detail: target.getName()};
};

const describeTab = (vm, tab) => {
    if (tab.kind === 'scene') return {kind: tab.kind};
    if (tab.kind === 'extension') return {kind: tab.kind, extensionId: tab.extensionId};
    if (tab.kind === 'customAsset') return {kind: tab.kind, name: tab.name};
    const target = tab.targetId ? vm.runtime.getTargetById(tab.targetId) : null;
    if (!target) return null;
    const sprite = target.isStage ? null : target.getName();
    if (tab.kind === 'script') return {kind: tab.kind, sprite, file: tab.file || null};
    const item = itemsOf(target, tab.kind)[indexOfItem(itemsOf(target, tab.kind), tab.itemId)];
    return item ? {kind: tab.kind, sprite, name: item.name} : null;
};

const locateTab = (vm, saved) => {
    if (saved.kind === 'scene') return sceneTab();
    if (saved.kind === 'extension') return extensionTab(String(saved.extensionId));
    if (saved.kind === 'customAsset') return customAssetTab(String(saved.name));
    if (!['script', 'costume', 'sound'].includes(saved.kind)) return null;
    const target = vm.runtime.targets.find(item => item.isOriginal &&
        (saved.sprite === null ? item.isStage : !item.isStage && item.getName() === saved.sprite));
    if (!target) return null;
    if (saved.kind === 'script') return scriptTab(target.id, typeof saved.file === 'string' ? saved.file : null);
    const item = itemsOf(target, saved.kind).find(entry => entry.name === saved.name);
    return item ? assetTab(saved.kind, target.id, itemIdFor(item)) : null;
};

const listFiles = (vm, spritesState, entries) => {
    const files = [];
    const stage = vm.runtime.getTargetForStage();
    const targets = (stage ? [stage] : []).concat(orderedSprites(vm, spritesState));
    for (const target of targets) {
        const owner = target.getName();
        files.push({tab: scriptTab(target.id), title: SCRIPT_FILE, detail: owner, kind: 'script'});
        for (const file of scriptFiles(target.id) || []) {
            files.push({
                tab: scriptTab(target.id, file),
                title: fileBaseName(file),
                detail: folderOfFile(file) ? `${owner}/${folderOfFile(file)}` : owner,
                kind: 'script'
            });
        }
        for (const costume of target.getCostumes()) {
            files.push({
                tab: assetTab('costume', target.id, itemIdFor(costume)),
                title: costume.name,
                detail: owner,
                kind: 'costume'
            });
        }
        for (const sound of target.getSounds()) {
            files.push({
                tab: assetTab('sound', target.id, itemIdFor(sound)),
                title: sound.name,
                detail: owner,
                kind: 'sound'
            });
        }
    }
    for (const entry of customAssets(vm)) {
        files.push({
            tab: customAssetTab(entry.name),
            title: baseName(entry.name),
            detail: customAssetDetail(entry.name),
            kind: 'customAsset'
        });
    }
    for (const entry of entries || getEntries(vm)) {
        files.push({
            tab: extensionTab(entry.id),
            title: extensionFileName(entry),
            detail: entry.name,
            kind: 'extension'
        });
    }
    return files;
};

const matchFiles = (files, query) => {
    const text = String(query || '').trim()
        .toLowerCase();
    if (!text) return files;
    const scored = [];
    for (const file of files) {
        const haystack = `${file.detail || ''}/${file.title}`.toLowerCase();
        const title = file.title.toLowerCase();
        let score = -1;
        if (title.startsWith(text)) score = 0;
        else if (title.includes(text)) score = 1;
        else if (haystack.includes(text)) score = 2;
        else {
            let position = 0;
            for (const ch of text) {
                position = haystack.indexOf(ch, position);
                if (position === -1) break;
                position++;
            }
            if (position !== -1) score = 3;
        }
        if (score !== -1) scored.push({file, score});
    }
    return scored.sort((a, b) => a.score - b.score).map(item => item.file);
};

export {
    describeTab,
    locateTab,
    SCRIPT_FILE,
    extensionFileName,
    itemsOf,
    listFiles,
    matchFiles,
    orderedSprites,
    resolveTab,
    scriptFiles,
    sortFiles
};
