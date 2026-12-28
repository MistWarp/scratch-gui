import {beforeEach, expect, jest, test} from '@jest/globals';
import {
    getInputShapes, inputShapesId, setInputShapes, installInputShapes, exportShapes, importShapes
} from '../../../src/modules/input-shapes';

const round = {text: false, color: false, number: false};
const legacy = (settings: object) => {
    localStorage.setItem('tw:addons', JSON.stringify({_: 5, [inputShapesId]: settings}));
};

beforeEach(() => {
    localStorage.clear();
});

test('round by default, even if a disabled addon has individual preferences', () => {
    expect(getInputShapes()).toEqual(round);
    legacy({enabled: false, number: true});
    expect(getInputShapes()).toEqual(round);
    expect(exportShapes()).toEqual({enabled: false, settings: {text: true, color: true, number: true}});
});

test('uses old defaults only for an enabled addon', () => {
    legacy({enabled: true, color: 'invalid'});
    expect(getInputShapes()).toEqual({...round, color: true, text: true});
    setInputShapes(round);
    expect(getInputShapes()).toEqual(round);
    expect(exportShapes().enabled).toBe(false);
});

test('individual choices survive export, import and invalid enabled fields', () => {
    const saved = {enabled: true, settings: {...round, number: true}};
    importShapes(saved);
    importShapes({enabled: 'false'});
    expect(exportShapes()).toEqual(saved);
    expect(getInputShapes()).toEqual(saved.settings);
});

test('updates existing and future fields in place and restores their own shapes', () => {
    class Field {
        rendered = true;
        shape = 2;
        render = jest.fn();
        constructor (readonly type: string) {}
        jsonInit (json: object) {
            if ('shape' in json && typeof json.shape === 'number') this.shape = json.shape;
        }
        getOutputShape () {
            return this.shape;
        }
        setOutputShape (next: number | null) {
            this.shape = next ?? 0;
        }
    }
    const text = new Field('text');
    const number = new Field('math_integer');
    const option = new Field('colour_picker');
    const other = new Field('event_whenflagclicked');
    const main = {
        getAllBlocks: () => [text, number, other],
        getFlyout: () => ({getWorkspace: () => ({getAllBlocks: () => [option]})})
    };
    installInputShapes({BlockSvg: Field, getMainWorkspace: () => main, OUTPUT_SHAPE_SQUARE: 3});
    for (const field of [text, number, other, option]) field.jsonInit({shape: 1});
    setInputShapes({...round, text: true, color: true});
    expect([text.shape, number.shape, option.shape, other.shape]).toEqual([3, 1, 3, 1]);
    const future = new Field('argument_editor_string_number');
    future.jsonInit({});
    expect(future.shape).toBe(3);
    setInputShapes(round);
    expect([text.shape, option.shape]).toEqual([1, 1]);
    expect(text.render).toHaveBeenCalledTimes(2);
    expect(number.render).not.toHaveBeenCalled();
});
