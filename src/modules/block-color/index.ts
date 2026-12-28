interface ColorField {
    hue_: number;
    saturation_: number;
    brightness_: number;
    getValue: () => string;
    setValue: (value: string, fromSlider?: boolean) => void;
}

interface Editor {
    FieldColourSlider: {new (...args: never[]): ColorField; prototype: ColorField};
    DropDownDiv: {
        getContentDiv: () => HTMLElement;
        showPositionedByBlock: (owner: unknown, ...args: unknown[]) => unknown;
    };
    Msg: {COLOUR_HUE_LABEL: string};
}

type GetLabel = () => string;
const installed = new WeakMap<Editor, GetLabel>();
const controls = new WeakMap<ColorField, {text: HTMLInputElement; swatch: HTMLInputElement}>();

const normalize = (input: string) => {
    const digits = input.trim().replace(/^#/, '')
        .toLowerCase();
    if (!/^(?:[a-f0-9]{3}|[a-f0-9]{6})$/.test(digits)) return null;
    return `#${digits.length === 3 ? digits.replace(/./g, '$&$&') : digits}`;
};

const updateChannels = (field: ColorField, color: string) => {
    const rgb = parseInt(color.slice(1), 16);
    const red = rgb >> 16;
    const green = (rgb >> 8) & 255;
    const blue = rgb & 255;
    const max = Math.max(red, green, blue);
    const delta = max - Math.min(red, green, blue);
    let hue = 0;
    if (delta) {
        if (max === red) hue = (green - blue) / delta;
        else if (max === green) hue = 2 + ((blue - red) / delta);
        else hue = 4 + ((red - green) / delta);
    }
    field.hue_ = ((hue * 60) + 360) % 360;
    field.saturation_ = max ? delta / max : 0;
    field.brightness_ = max;
};

const sync = (field: ColorField) => {
    const inputs = controls.get(field);
    if (!inputs) return;
    const color = field.getValue();
    inputs.text.value = color;
    inputs.swatch.value = color;
    inputs.text.removeAttribute('aria-invalid');
};

const addInputs = (field: ColorField, editor: Editor, className: string) => {
    const content = editor.DropDownDiv.getContentDiv();
    const row = document.createElement('div');
    row.className = className;
    const swatch = document.createElement('input');
    swatch.type = 'color';
    swatch.setAttribute('aria-label', editor.Msg.COLOUR_HUE_LABEL);
    const text = document.createElement('input');
    text.type = 'text';
    text.dir = 'ltr';
    text.spellcheck = false;
    text.autocomplete = 'off';
    text.setAttribute('aria-label', installed.get(editor)?.() ?? 'Hex');
    text.placeholder = '#rrggbb';
    controls.set(field, {text, swatch});
    sync(field);
    const commit = () => {
        const color = normalize(text.value);
        if (color && color !== field.getValue()) field.setValue(color);
        else sync(field);
    };
    text.addEventListener('input', () => {
        text.setAttribute('aria-invalid', String(!normalize(text.value)));
    });
    text.addEventListener('keydown', event => {
        if (event.isComposing || !['Enter', 'Escape'].includes(event.key)) return;
        event.stopPropagation();
        event.preventDefault();
        if (event.key === 'Escape') sync(field);
        else if (normalize(text.value)) commit();
        else text.select();
    });
    text.addEventListener('blur', commit);
    swatch.addEventListener('change', () => {
        field.setValue(swatch.value);
    });
    row.append(swatch, text);
    content.insertBefore(row, content.querySelector('.scratchEyedropper'));
};

export const installBlockColor = (editor: Editor, label: () => string, className: string): void => {
    const ready = installed.has(editor);
    installed.set(editor, label);
    if (ready) return;
    const dropdown = editor.DropDownDiv;
    const show = dropdown.showPositionedByBlock;
    dropdown.showPositionedByBlock = function (owner, ...args) {
        if (owner instanceof editor.FieldColourSlider) addInputs(owner, editor, className);
        return show.call(this, owner, ...args);
    };
    const proto = editor.FieldColourSlider.prototype;
    const setValue = proto.setValue;
    proto.setValue = function (color, fromSlider) {
        if (!fromSlider && controls.has(this) && /^#[a-f0-9]{6}$/i.test(color)) updateChannels(this, color);
        setValue.call(this, color, fromSlider);
        sync(this);
    };
};
