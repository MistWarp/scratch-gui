import {projectJsonOf} from '../lib/locked-editor.js';

const readSavedAnalysis = project => {
    const stage = project.targets.find(target => target.isStage) || {};
    const loaded = project.extensions || [];
    return {
        stageVariables: Object.values(stage.variables || {}).map(([name, , isCloud]) => ({
            name,
            isCloud: isCloud === true || String(name).startsWith('☁')
        })),
        stageComments: Object.values(stage.comments || {}).map(comment => comment.text),
        extensions: Object.values(project.extensionURLs || {}),
        usesSteamworks: loaded.includes('steamworks'),
        usesMusic: loaded.includes('music')
    };
};

// Read only the metadata needed by the settings UI. Serializing assets waits until export.
const readAnalysis = vm => {
    const stage = vm.runtime.getTargetForStage();
    const extensions = vm.extensionManager;
    return {
        stageVariables: Object.values(stage ? stage.variables : {}).map(variable => ({
            name: variable.name,
            isCloud: variable.isCloud || variable.name.startsWith('☁')
        })),
        stageComments: Object.values(stage ? stage.comments : {}).map(comment => comment.text),
        extensions: Object.values(extensions.getExtensionURLs()),
        usesSteamworks: extensions.isExtensionLoaded('steamworks'),
        usesMusic: extensions.isExtensionLoaded('music')
    };
};

export const getEditorProjectData = (vm, title) => {
    const saved = projectJsonOf(vm);
    return {
        title: `${title}.sb3`,
        uniqueId: `editor-${title}`,
        project: {analysis: saved ? readSavedAnalysis(saved) : readAnalysis(vm)}
    };
};
