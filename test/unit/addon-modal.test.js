jest.mock('../../src/addons/modal.css', () => new Proxy({}, {
    get: (target, key) => (key === '__esModule' ? false : `addon-${String(key)}`)
}));

import {createEditorModal, prompt, confirm} from '../../src/addons/modal.js';

const tab = {
    direction: 'ltr',
    scratchClass: (...names) => names.join(' '),
    scratchMessage: key => key,
    createModal (title, options) {
        return createEditorModal(this, title, options);
    }
};

afterEach(() => {
    document.body.innerHTML = '';
});

describe('addon modals', () => {
    test('draw their own overlay and header without the editor modal styles', async () => {
        const answer = prompt(tab, 'Create Folder', 'Name of folder:', 'Sprite1');
        const overlay = document.querySelector('.addon-overlay');
        expect(overlay).not.toBeNull();
        expect(overlay.parentElement).toBe(document.body);
        expect(overlay.querySelector('.addon-modal .addon-header .addon-headerTitle').innerText).toBe('Create Folder');
        const input = overlay.querySelector('input');
        input.value = 'Enemies';
        overlay.querySelectorAll('.addon-modalContent button')[1].click();
        await expect(answer).resolves.toBe('Enemies');
        expect(document.querySelector('.addon-overlay')).toBeNull();
    });

    test('close when the backdrop is clicked', async () => {
        const answer = confirm(tab, 'Delete', 'Are you sure?');
        document.querySelector('.addon-overlay').click();
        await expect(answer).resolves.toBe(false);
        expect(document.querySelector('.addon-overlay')).toBeNull();
    });
});
