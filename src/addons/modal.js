// Based on
// https://github.com/ScratchAddons/ScratchAddons/blob/master/addon-api/content-script/modal.js

import buttonStyles from '../components/button/button.css';
import windowStyles from '../css/window.css';
import styles from './modal.css';

const CLOSE_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M18 6 6 18"/>
        <path d="m6 6 12 12"/>
    </svg>`;

const BUTTON_CLASS = `${buttonStyles.outlinedButton} ${buttonStyles.variantButton} ${buttonStyles.sizeMedium}`;

export const createEditorModal = (tab, title, {isOpen = false} = {}) => {
    const container = Object.assign(document.createElement('div'), {
        className: styles.overlay,
        dir: tab.direction
    });
    container.style.display = isOpen ? '' : 'none';
    document.body.appendChild(container);
    const modal = Object.assign(document.createElement('div'), {
        className: styles.modal
    });
    modal.addEventListener('click', e => e.stopPropagation());
    container.appendChild(modal);
    const header = Object.assign(document.createElement('div'), {
        className: styles.header
    });
    modal.appendChild(header);
    header.appendChild(
        Object.assign(document.createElement('div'), {
            className: styles.headerTitle,
            innerText: title
        })
    );
    const closeButton = Object.assign(document.createElement('button'), {
        type: 'button',
        className: styles.headerClose,
        title: 'Close',
        innerHTML: CLOSE_ICON
    });
    closeButton.setAttribute('aria-label', 'Close');
    header.appendChild(closeButton);
    const content = Object.assign(document.createElement('div'), {
        className: styles.modalContent
    });
    modal.appendChild(content);
    return {
        container: modal,
        content,
        backdrop: container,
        closeButton,
        open: () => {
            container.style.display = '';
        },
        close: () => {
            container.style.display = 'none';
        },
        remove: container.remove.bind(container)
    };
};

const createButtonRow = tab => {
    const buttonRow = Object.assign(document.createElement('div'), {
        className: windowStyles.footer
    });
    const cancelButton = Object.assign(document.createElement('button'), {
        type: 'button',
        className: `${BUTTON_CLASS} ${buttonStyles.variantSecondary}`,
        innerText: tab.scratchMessage('gui.prompt.cancel')
    });
    buttonRow.appendChild(cancelButton);
    const okButton = Object.assign(document.createElement('button'), {
        type: 'button',
        className: `${BUTTON_CLASS} ${buttonStyles.variantPrimary}`,
        innerText: tab.scratchMessage('gui.prompt.ok')
    });
    buttonRow.appendChild(okButton);
    return {buttonRow, cancelButton, okButton};
};

export const confirm = (tab, title, message, {useEditorClasses = false} = {}) => {
    const {remove, container, content, backdrop, closeButton} = tab.createModal(title, {
        isOpen: true,
        useEditorClasses: useEditorClasses,
        useSizesClass: true
    });
    const mode = tab.editorMode !== null && useEditorClasses ? 'editor' : tab.clientVersion;
    if (mode === 'editor') {
        container.classList.add(styles.dialog);
        content.classList.add(windowStyles.body);
    }
    content.appendChild(
        Object.assign(document.createElement('div'), {
            innerText: message
        })
    );
    const {buttonRow, cancelButton, okButton} = createButtonRow(tab);
    content.appendChild(buttonRow);
    okButton.focus();
    return new Promise(resolve => {
        const cancel = () => {
            remove();
            resolve(false);
        };
        const ok = () => {
            remove();
            resolve(true);
        };
        backdrop.addEventListener('click', cancel);
        closeButton.addEventListener('click', cancel);
        cancelButton.addEventListener('click', cancel);
        okButton.addEventListener('click', ok);
        container.addEventListener('keydown', e => {
            if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') ok();
            if (e.key === 'Escape') cancel();
        });
    });
};

export const prompt = (tab, title, message, defaultValue = '', {useEditorClasses = false} = {}) => {
    const {remove, container, content, backdrop, closeButton} = tab.createModal(title, {
        isOpen: true,
        useEditorClasses: useEditorClasses,
        useSizesClass: true
    });
    container.classList.add(styles.dialog);
    content.classList.add(windowStyles.body);
    content.appendChild(
        Object.assign(document.createElement('div'), {
            className: windowStyles.field,
            innerText: message
        })
    );
    const input = Object.assign(document.createElement('input'), {
        className: windowStyles.input,
        value: defaultValue
    });
    content.appendChild(input);
    input.focus();
    input.select();
    const {buttonRow, cancelButton, okButton} = createButtonRow(tab);
    content.appendChild(buttonRow);
    return new Promise(resolve => {
        const cancel = () => {
            remove();
            resolve(null);
        };
        const ok = () => {
            remove();
            resolve(input.value);
        };
        backdrop.addEventListener('click', cancel);
        closeButton.addEventListener('click', cancel);
        cancelButton.addEventListener('click', cancel);
        okButton.addEventListener('click', ok);
        container.addEventListener('keydown', e => {
            if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') ok();
            if (e.key === 'Escape') cancel();
        });
    });
};
