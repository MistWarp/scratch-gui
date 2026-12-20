import releasePointerFocus from '../../../src/lib/utils/release-pointer-focus.js';

describe('releasePointerFocus', () => {
    let container;
    let button;
    let icon;
    let input;

    beforeEach(() => {
        container = document.createElement('div');
        button = document.createElement('button');
        icon = document.createElement('img');
        button.appendChild(icon);
        input = document.createElement('input');
        container.append(button, input);
        document.body.appendChild(container);
        container.addEventListener('click', releasePointerFocus);
        container.addEventListener('contextmenu', releasePointerFocus);
    });

    afterEach(() => {
        container.remove();
    });

    test('returns focus to the body after a mouse click on a button', () => {
        button.focus();
        icon.dispatchEvent(new MouseEvent('click', {bubbles: true, detail: 1}));
        expect(document.activeElement).toBe(document.body);
    });

    test('returns focus to the body after a right click on a button', () => {
        button.focus();
        icon.dispatchEvent(new MouseEvent('contextmenu', {bubbles: true}));
        expect(document.activeElement).toBe(document.body);
    });

    test('keeps focus on a button activated from the keyboard', () => {
        button.focus();
        button.dispatchEvent(new MouseEvent('click', {bubbles: true, detail: 0}));
        expect(document.activeElement).toBe(button);
    });

    test('leaves inputs focused', () => {
        input.focus();
        input.dispatchEvent(new MouseEvent('click', {bubbles: true, detail: 1}));
        expect(document.activeElement).toBe(input);
    });
});
