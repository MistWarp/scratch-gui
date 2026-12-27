import JSZip from '@turbowarp/jszip';
import unpackage from '../../src/lib/unpackager.js';

const image = `${'a'.repeat(32)}.svg`;
const zipOf = async files => {
    const zip = new JSZip();
    for (const [name, data] of Object.entries(files)) zip.file(name, data);
    return zip.generateAsync({type: 'arraybuffer'});
};
const dataURI = text => `data:text/plain;base64,${btoa(text)}`;
const html = text => new Blob([text], {type: 'text/html'});
const entries = async ({data}) => Object.keys((await JSZip.loadAsync(data)).files).sort();

test.each(['', 'game/', 'app/resources/assets/'])('keeps only the project from a zip with it in "%s"', async folder => {
    const packaged = await zipOf({
        [`${folder}project.json`]: '{}',
        [`${folder}${image}`]: '<svg/>',
        [`${folder}index.html`]: '<script>alert(1)</script>',
        [`${folder}script.js`]: 'alert(1)',
        'license.txt': 'text'
    });
    const project = await unpackage(packaged);
    expect(project.type).toBe('sb3');
    expect(await entries(project)).toEqual([image, 'project.json']);
});

test('recognises Scratch 2 projects by their assets', async () => {
    expect((await unpackage(await zipOf({'project.json': '{}', '0.png': 'x'}))).type).toBe('sb2');
});

test('reads HTMLifier pages and ignores files that are not part of a project', async () => {
    const assets = Object.fromEntries([
        ['project', dataURI('{}')], [image, dataURI('<svg/>')], ['../../evil.html', dataURI('x')]
    ]);
    const page = `<script>\nconst GENERATED = 1\nconst initOptions = ${JSON.stringify({assets})}\ninit(initOptions)\n</script>`;
    expect(await entries(await unpackage(html(page)))).toEqual([image, 'project.json']);
});

test.each([
    ['zip-needed', html('<script src="script.js"></script>')],
    ['saved-while-running', html('<div class="sc-layers"></div>')],
    ['no-project', html('<p>Hello</p>')]
])('explains a page without a project: %s', async (code, page) => {
    await expect(unpackage(page)).rejects.toMatchObject({code});
});

test('explains a zip without a project', async () => {
    await expect(unpackage(await zipOf({'photo.png': 'x'}))).rejects.toMatchObject({code: 'no-project-in-zip'});
});
