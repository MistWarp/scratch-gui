import * as bundledModule0 from '../../components/mw-share-modal/share-window.jsx';

/* eslint-disable react/jsx-filename-extension, react/jsx-no-literals */
import React from 'react';
import ReactDOM from 'react-dom';
import {IntlProvider} from 'react-intl';

import WindowManager from '../../addons/window-system/window-manager';
import {windowsFillScreen} from '../../modules/editor-layout';
import {openProjectMetadataModal} from '../../reducers/modals';
import {isStudentSession} from '../rotur/student-flag.js';
import {track} from '../../community/analytics.js';

let shareWindow = null;
let container = null;
let isBusy = null;

const openMistWarpShareWindow = ({vm, initialTitle, initialError, initialMessage, action = 'save', onPublished}) => {
    if (shareWindow) {
        if (isBusy && isBusy()) {
            shareWindow.show().bringToFront();
            return;
        }
        shareWindow.close();
    }
    track('share_opened', {variant: action});

    container = document.createElement('div');
    container.style.cssText = 'height: 100%; display: flex; flex-direction: column; min-height: 0;';

    const cleanup = () => {
        if (container) {
            ReactDOM.unmountComponentAtNode(container);
        }
        if (shareWindow) {
            shareWindow.destroy(false);
        }
        shareWindow = null;
        container = null;
        isBusy = null;
    };

    shareWindow = WindowManager.createWindow({
        id: 'mw-share-window',
        title: isStudentSession() ? 'Save to my class' :
            action === 'remix' ? 'Remix to MistWarp' :
                action === 'update' ? 'Update MistWarp project' : 'Save to MistWarp',
        width: action === 'update' ? 540 : 460,
        height: action === 'update' ? (initialError ? 334 : 300) : 520,
        minWidth: 360,
        minHeight: 300,
        className: 'mw-share-window',
        onBeforeClose: () => !(isBusy && isBusy()),
        onClose: () => {
            if (container) {
                ReactDOM.unmountComponentAtNode(container);
            }
            shareWindow = null;
            container = null;
            isBusy = null;
        }
    });

    shareWindow.setContent(container);

    // Keep the window opening lifecycle asynchronous with the bundled dialog.
    ReactDOM.render(<div style={{padding: 16}}>Loading…</div>, container);
    Promise.resolve(bundledModule0)
        .then(({default: ShareWindow}) => {
            // The window may have closed before the callback runs.
            if (!shareWindow || !container) return;
            const locales = window.ReduxStore ? window.ReduxStore.getState().locales : null;
            ReactDOM.render(
                React.createElement(IntlProvider, {
                    locale: (locales && locales.locale) || 'en',
                    messages: (locales && locales.messages) || {}
                }, React.createElement(ShareWindow, {
                    vm,
                    initialTitle,
                    initialError,
                    initialMessage,
                    action,
                    student: isStudentSession(),
                    onClose: cleanup,
                    onResult: () => {
                        if (!shareWindow?.fitToViewport || shareWindow.isMaximized || windowsFillScreen()) return;
                        const headerHeight = shareWindow.element.clientHeight - container.clientHeight;
                        container.style.height = 'auto';
                        container.style.minHeight = 'max-content';
                        const height = headerHeight + container.scrollHeight;
                        container.style.height = '100%';
                        container.style.minHeight = '0';
                        shareWindow.minHeight = Math.min(height, 160);
                        shareWindow.y += (shareWindow.height - height) / 2;
                        shareWindow.height = height;
                        shareWindow.fitToViewport();
                    },
                    onRegisterBusyCheck: check => {
                        isBusy = check;
                    },
                    onReviewStorage: () => {
                        cleanup();
                        if (window.ReduxStore) {
                            window.ReduxStore.dispatch(openProjectMetadataModal('optimiser'));
                        }
                    },
                    onPublished: result => {
                        if (typeof onPublished === 'function') {
                            onPublished(result);
                        }
                    }
                })),
                container
            );
        })
        .catch(() => {
            if (!shareWindow || !container) return;
            ReactDOM.render(
                <div style={{padding: 16}}>{'Could not load save dialog. Check connection, retry.'}</div>,
                container
            );
        });

    shareWindow.center();
    shareWindow.show();
};

export default openMistWarpShareWindow;
