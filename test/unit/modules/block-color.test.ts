import {expect, test} from '@jest/globals';
import {installBlockColor} from '../../../src/modules/block-color';

const setup = () => {
    class Field {
        hue_ = 0;
        saturation_ = 0;
        brightness_ = 0;
        slider = false;
        value = '#000000';
        getValue () {
            return this.value;
        }
        setValue (color: string, _fromSlider?: boolean) {
            this.slider = Boolean(_fromSlider);
            this.value = color;
        }
    }
    const div = document.createElement('div');
    const dropdown = {
        getContentDiv: () => div,
        showPositionedByBlock: (owner: unknown) => (owner ? div.childElementCount : -1)
    };
    const editor = {FieldColourSlider: Field, DropDownDiv: dropdown, Msg: {COLOUR_HUE_LABEL: 'Color'}};
    installBlockColor(editor, () => 'Hex', 'row');
    installBlockColor(editor, () => 'Hex color', 'row');
    expect(dropdown.showPositionedByBlock({})).toBe(0);
    const field = new Field();
    expect(dropdown.showPositionedByBlock(field)).toBe(1);
    const text = div.querySelector('input[type=text]');
    const swatch = div.querySelector('input[type=color]');
    if (!(text instanceof HTMLInputElement && swatch instanceof HTMLInputElement)) throw new Error('Missing inputs');
    expect(text.getAttribute('aria-label')).toBe('Hex color');
    return {field, text, swatch};
};

test.each<[string, string, number, number, number]>([
    ['#F00', '#ff0000', 0, 1, 255],
    [' 00Ff00 ', '#00ff00', 120, 1, 255],
    ['00f', '#0000ff', 240, 1, 255],
    ['#FF00ff', '#ff00ff', 300, 1, 255],
    ['888', '#888888', 0, 0, 136]
])('applies %s and updates sliders and swatch', (value, color, hue, saturation, brightness) => {
    const {field, text, swatch} = setup();
    text.value = value;
    text.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter'}));
    expect([field.getValue(), text.value, swatch.value]).toEqual([color, color, color]);
    expect([field.hue_, field.saturation_, field.brightness_]).toEqual([hue, saturation, brightness]);
});

test('invalid input and escape preserve the current color', () => {
    const {field, text} = setup();
    text.value = '12345';
    text.dispatchEvent(new Event('input'));
    expect(text.getAttribute('aria-invalid')).toBe('true');
    text.dispatchEvent(new Event('blur'));
    expect(text.value).toBe('#000000');
    text.value = '#aaa';
    text.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'}));
    expect(text.value).toBe(field.getValue());
    expect(text.hasAttribute('aria-invalid')).toBe(false);
});

test('swatch, text blur and external values stay synchronized', () => {
    const {field, text, swatch} = setup();
    swatch.value = '#f0ffff';
    swatch.dispatchEvent(new Event('change'));
    expect(text.value).toBe('#f0ffff');
    text.value = '112233';
    text.dispatchEvent(new Event('blur'));
    expect(field.getValue()).toBe('#112233');
    field.setValue('#123456');
    expect(text.value).toBe('#123456');
    expect(swatch.value).toBe(text.value);
});

test('undo and redo update slider channels without resetting hue on a gray slider drag', () => {
    const {field, swatch} = setup();
    field.setValue('#ff0000');
    field.setValue('#0000ff');
    expect(field.hue_).toBe(240);
    expect(swatch.value).toBe('#0000ff');
    field.setValue('#ff0000');
    expect(field.hue_).toBe(0);
    field.hue_ = 80;
    field.setValue('#777777', true);
    expect(field.hue_).toBe(80);
});
