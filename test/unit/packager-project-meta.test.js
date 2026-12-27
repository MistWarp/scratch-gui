import JSZip from '@turbowarp/jszip';
import {downloadProject} from '../../src/packager/packager/download-project';

const stage = {isStage: true, name: 'Stage', variables: {}, lists: {}, broadcasts: {}, blocks: {}, comments: {}, costumes: [], sounds: []};

const load = async json => {
    const zip = new JSZip();
    zip.file('project.json', JSON.stringify(json));
    return downloadProject(await zip.generateAsync({type: 'arraybuffer'}));
};

test('a loaded project keeps the cloud server it was saved with', async () => {
    const meta = {semver: '3.0.0', cloudServer: 'mistwarp', cloudId: 'abcdefghij0123456789'};
    const {analysis} = await load({targets: [stage], monitors: [], extensions: [], meta});
    expect(analysis.meta).toMatchObject({cloudServer: 'mistwarp', cloudId: meta.cloudId});
});

test('a project without metadata still loads', async () => {
    const {analysis} = await load({targets: [stage], monitors: [], extensions: []});
    expect(analysis.meta).toEqual({});
});
