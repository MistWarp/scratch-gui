import {execFileSync} from 'child_process';
import path from 'path';

const run = script => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `
    import {splitUnreachableMembers} from './scripts/split-closure.mjs';
    const evaluate = ({main, rest}, read) => {
        const goog = new Function(main + ';return goog;')();
        const before = read(goog);
        new Function('goog', rest)(goog);
        return {before, after: read(goog)};
    };
    ${script}
`], {cwd: path.resolve(__dirname, '../..'), encoding: 'utf8', maxBuffer: 1 << 26}));

test('keeps everything the remaining code can reach', () => {
    expect(run(`
        const source = [
            'var goog=goog||{};goog.inherits=function(a,b){a.parent=b};goog.a={};',
            'goog.a.Base=function(){};goog.a.Base.prototype.x=function(){return goog.a.help()};',
            'goog.a.help=function(){return goog.names[0]};goog.names=["used"];goog.names.LATER=1;',
            'goog.a.Used=function(){};goog.inherits(goog.a.Used,goog.a.Base);',
            'goog.a.Unused=function(){};goog.inherits(goog.a.Unused,goog.a.Used);goog.a.Unused.prototype.y=1;',
            'goog.effect=goog.a.help();goog.keep=goog.effect;',
            'var used=new goog.a.Used;'
        ].join('');
        const result = splitUnreachableMembers(source);
        console.log(JSON.stringify({rest: result.rest, ...evaluate(result, goog => [
            typeof goog.a.Used, goog.a.Used.parent === goog.a.Base, goog.effect, goog.names.LATER,
            typeof goog.a.Unused, Boolean(goog.a.Unused && goog.a.Unused.parent === goog.a.Used)
        ])}));
    `)).toEqual({
        rest: expect.not.stringContaining('goog.a.Used='),
        before: ['function', true, 'used', 1, 'undefined', false],
        after: ['function', true, 'used', 1, 'function', true]
    });
});

test('namespaces used as a whole keep every member', () => {
    expect(run(`
        const source = 'var goog=goog||{};goog.keys={};goog.keys.A=1;goog.keys.B=2;goog.alone=3;' +
            'var all=Object.keys(goog.keys);';
        console.log(JSON.stringify(splitUnreachableMembers(source).rest));
    `)).toBe('goog.alone=3;');
});

test('scratch-blocks gets the same library back once the rest is added', () => {
    const {missing, added, main, rest} = run(`
        import fs from 'node:fs';
        import {writeScratchBlocks} from './scripts/vite-blocks.mjs';
        writeScratchBlocks(process.cwd());
        const files = writeScratchBlocks(process.cwd()).slice(0, 4);
        const source = files.map(file => fs.readFileSync(file, 'utf8')).join('\\n');
        const result = splitUnreachableMembers(source);
        const members = text => new Set([...text.matchAll(/(?:^|[;}\\n])(goog(?:\\.[A-Za-z_$][\\w$]*)+)=/g)]
            .map(match => match[1]));
        const kept = members(result.main);
        const later = members(result.rest);
        console.log(JSON.stringify({
            missing: [...members(source)].filter(name => !kept.has(name) && !later.has(name)),
            added: [...later].filter(name => name.startsWith('goog.ui.tree')).length,
            main: result.main.length,
            rest: result.rest.length
        }));
    `);
    expect(missing).toEqual([]);
    expect(added).toBeGreaterThan(10);
    expect(rest).toBeGreaterThan(80000);
    expect(main).toBeGreaterThan(900000);
});
