import * as fakeIndexedDB from 'fake-indexeddb';
import {keepProjectDatabases} from '../modules/project-data';

const params = new URLSearchParams(location.search);
const projectId = params.get('platform_project');
const kept = window.parent !== window && Boolean(projectId) && params.get('mw_storage') === '1' &&
    params.get('mw_data') === '1' && window.indexedDB === fakeIndexedDB.default;

const page = {
    send: message => window.parent.postMessage({...message, storageProject: projectId}, '*'),
    subscribe: listener => {
        const onMessage = event => {
            if (event.source === window.parent && event.data) listener(event.data);
        };
        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
    }
};

const restoreProjectData = async () => {
    if (!kept) return;
    const {saveNow} = await keepProjectDatabases({
        factory: fakeIndexedDB.default,
        databaseClass: fakeIndexedDB.IDBDatabase,
        page,
        warn: message => console.warn(message)
    });
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') saveNow();
    });
};

export default restoreProjectData;
