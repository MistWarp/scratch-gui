import {buildSizeReport, savedContents, LIMITS} from '../../../src/containers/mw-project-metadata-modal.jsx';

const asset = (id, format, size) => ({
    assetId: id,
    dataFormat: format,
    data: new Uint8Array(size)
});

test('reads project sizes directly from the VM', () => {
    const costume = asset('costume', 'png', 10);
    const sound = asset('sound', 'wav', 6);
    const custom = asset('custom', 'bin', 4);
    const font = asset('font', 'ttf', 3);
    const vm = {
        runtime: {
            targets: [{
                id: 'sprite',
                isOriginal: true,
                isStage: false,
                getName: () => 'Sprite',
                getCostumes: () => [{name: 'Costume', asset: costume}],
                getSounds: () => [{name: 'Sound', asset: sound}],
                blocks: {_blocks: {one: {}, two: {}}},
                variables: {
                    rom: {id: 'rom', name: 'ROM', value: ['abcd', 'ef']}
                }
            }],
            assetManager: {assets: [{name: 'rom.bin', asset: custom}]},
            fontManager: {fonts: [{family: 'Font', asset: font}]}
        },
        extensionManager: {_loadedExtensions: new Map([['pen', {}]])}
    };

    const report = buildSizeReport(vm);

    expect(report.localEstimate).toBe(32);
    expect(report.localAssetSize).toBe(23);
    expect(report.variableDataSize).toBe(9);
    expect(report.contents).toEqual({
        sprites: 1,
        costumes: 1,
        sounds: 1,
        blocks: 2,
        extensions: ['pen']
    });
    expect(report.categories.map(category => [category.name, category.size])).toEqual([
        ['Costumes', 10],
        ['Variables and lists', 9],
        ['Sounds', 6],
        ['Custom assets', 4],
        ['Fonts', 3]
    ]);
    expect(report.largest[0].label).toBe('Sprite: Costume');
    expect(LIMITS.storedJson).toBe(20 * 1024 * 1024);
});

test('uses subscription project limits when building the size report', () => {
    const largeCostume = asset('large', 'png', 12 * 1024 * 1024);
    const vm = {
        runtime: {
            targets: [{
                id: 'stage',
                isOriginal: true,
                isStage: true,
                getName: () => 'Stage',
                getCostumes: () => [{name: 'Backdrop', asset: largeCostume}],
                getSounds: () => [],
                blocks: {_blocks: {}},
                variables: {}
            }],
            assetManager: {assets: []},
            fontManager: {fonts: []}
        },
        extensionManager: {_loadedExtensions: new Map()}
    };

    expect(buildSizeReport(vm).overAssetLimit).toBe(true);
    expect(buildSizeReport(vm, {...LIMITS, asset: 25 * 1024 * 1024}).overAssetLimit).toBe(false);
});

test('uses the validated project files for the contents and sizes of a project in a frame', () => {
    const files = [asset('cat', 'svg', 10), asset('sound', 'wav', 5), asset('font', 'ttf', 6), asset('tile', 'png', 7)];
    const data = savedContents({
        targets: [
            {isStage: true, name: 'Stage'},
            {
                name: 'Cat',
                costumes: [{name: 'Cat 1', md5ext: 'cat.svg'}, {name: 'Cat 2', md5ext: 'cat.svg'}],
                sounds: [{name: 'Meow', md5ext: 'sound.wav'}],
                blocks: {a: {}, b: {}},
                lists: {id: ['ROM', ['one', 'x']]}
            }
        ],
        customAssets: [{name: 'Tile', md5ext: 'tile.png'}],
        customFonts: [{family: 'Font', md5ext: 'font.ttf'}],
        extensions: ['pen']
    }, files);
    const report = buildSizeReport(null, LIMITS, data);
    expect(report.contents).toEqual({sprites: 1, costumes: 2, sounds: 1, blocks: 2, extensions: ['pen']});
    expect(report.localAssetSize).toBe(28);
    expect(report.variableDataSize).toBe(7);
    expect(report.largest[0].label).toBe('Cat: Cat 1');
});
