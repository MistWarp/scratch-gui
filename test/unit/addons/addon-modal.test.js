import {confirm, createEditorModal, prompt} from '../../../src/addons/modal.js';

const tab = {
    direction: 'ltr',
    editorMode: 'editor',
    clientVersion: 'scratch-www',
    scratchClass: () => '',
    scratchMessage: id => id
};
tab.createModal = (title, options) => createEditorModal(tab, title, options);

const button = text => [...document.querySelectorAll('button')].find(i => i.innerText === text);

const press = (element, key) => element.dispatchEvent(new window.KeyboardEvent('keydown', {key, bubbles: true}));

describe('addon dialogs', () => {
    afterEach(() => {
        document.body.innerHTML = '';
    });

    test('a prompt opens without editor class names and returns what was typed', async () => {
        const result = prompt(tab, 'New folder', 'Name', 'old');
        const input = document.querySelector('input');
        expect(input.value).toBe('old');
        input.value = 'new';
        button('gui.prompt.ok').click();
        await expect(result).resolves.toBe('new');
        expect(document.body.children).toHaveLength(0);
    });

    test('a prompt can be closed from the header', async () => {
        const result = prompt(tab, 'New folder', 'Name');
        document.querySelector('button[aria-label="Close"]').click();
        await expect(result).resolves.toBeNull();
        expect(document.body.children).toHaveLength(0);
    });

    test('Enter in the text field accepts, and Enter on Cancel does not', async () => {
        const accepted = prompt(tab, 'New folder', 'Name', 'one');
        press(document.querySelector('input'), 'Enter');
        await expect(accepted).resolves.toBe('one');

        const cancelled = confirm(tab, 'Delete', 'Sure?', {useEditorClasses: true});
        press(button('gui.prompt.cancel'), 'Enter');
        button('gui.prompt.cancel').click();
        await expect(cancelled).resolves.toBe(false);
    });
});
