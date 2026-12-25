import windowStyles from './windowed-modal.module.css';
import bindAll from 'lodash.bindall';
import PropTypes from 'prop-types';
import React from 'react';
import ReactDOM from 'react-dom';
import {connect, Provider} from 'react-redux';
import {FormattedMessage, IntlProvider} from 'react-intl';

import WindowManager from '../addons/window-system/window-manager';
import Box from '../components/box/box.jsx';
import {getScratchBlocks} from '../modules/blocks-registry';

const getTitle = ({contentLabel, messages}) => {
    if (typeof contentLabel === 'string') return contentLabel;
    const message = contentLabel && contentLabel.props;
    if (message && message.id) return (messages && messages[message.id]) || message.defaultMessage || 'Dialog';
    return 'Dialog';
};

class WindowedModal extends React.Component {
    constructor (props) {
        super(props);
        bindAll(this, [
            'addEventListeners',
            'removeEventListeners',
            'handlePopState',
            'handleWindowClose',
            'handleWindowMinimize',
            'handleWindowMove',
            'handleWindowResize',
            'scheduleBlocklyWidgetReposition'
        ]);
        this.window = null;
        this.fittedToContent = false;
        this.contentContainer = null;
        this.createdWindow = false;
        this.windowId = this.props.id || 'modal-window';
        this.blocklyWidgetRepositionRaf_ = null;
        this.addEventListeners();
    }
    
    componentDidMount () {
        if (this.props.visible === false) {
            return;
        }
        this.createWindow();


        if (this.window) {
            this.window.show();
        }

        this.resizeToContentIfNeeded();
    }
    
    componentDidUpdate (prevProps) {
        // Handle visibility changes
        if (this.props.visible !== prevProps.visible) {
            if (this.props.visible && !this.window) {
                // Modal should be visible but window doesn't exist - create it
                this.createWindow();
            } else if (!this.props.visible && this.window) {
                // Modal should be hidden but window exists - hide it
                this.window.hide();
                return;
            }
        }
        
        // Show/hide window based on visibility
        if (this.window) {
            if (this.props.visible === false) {
                this.window.hide();
            } else {
                this.window.show();
            }
        }
        
        // Update content if window exists
        if (this.window && this.contentContainer) {
            // React will handle rendering through the portal
        }

        this.resizeToContentIfNeeded();
    }

    componentWillUnmount () {
        this.removeEventListeners();
        this.disconnectContentObserver();
        if (this.blocklyWidgetRepositionRaf_) {
            window.cancelAnimationFrame(this.blocklyWidgetRepositionRaf_);
            this.blocklyWidgetRepositionRaf_ = null;
        }
        if (this.window && this.createdWindow) {
            this.window.destroy(false);
        }
    }

    scheduleBlocklyWidgetReposition () {
        if (this.blocklyWidgetRepositionRaf_) return;

        this.blocklyWidgetRepositionRaf_ = window.requestAnimationFrame(() => {
            this.blocklyWidgetRepositionRaf_ = null;
            const ScratchBlocks = getScratchBlocks();
            if (!ScratchBlocks || !ScratchBlocks.WidgetDiv) return;
            if (typeof ScratchBlocks.WidgetDiv.isVisible === 'function' && !ScratchBlocks.WidgetDiv.isVisible()) return;

            try {
                // FieldTextInput positions itself with extra alignment logic in resizeEditor_.
                // Calling it keeps the editor's left/top correct when the modal window moves.
                const owner = ScratchBlocks.WidgetDiv.owner_;
                if (owner && typeof owner.resizeEditor_ === 'function') {
                    owner.resizeEditor_();
                } else if (typeof ScratchBlocks.WidgetDiv.repositionForWindowResize === 'function') {
                    ScratchBlocks.WidgetDiv.repositionForWindowResize();
                }
            } catch (e) {
                // Never allow a reposition failure to break window dragging.
            }
        });
    }

    handleWindowMove () {
        this.scheduleBlocklyWidgetReposition();
    }

    handleWindowResize () {
        this.scheduleBlocklyWidgetReposition();
    }

    disconnectContentObserver () {
        if (this.contentResizeObserver) {
            this.contentResizeObserver.disconnect();
            this.contentResizeObserver = null;
        }
    }

    fitsContent () {
        return this.props.fitContent;
    }

    resizeToContentIfNeeded () {
        if (!this.window || !this.contentContainer) return;
        if (!this.fitsContent()) return;

        window.requestAnimationFrame(() => {
            if (!this.window || !this.contentContainer) return;

            const headerHeight = this.window.headerElement ? this.window.headerElement.offsetHeight : 0;
            const contentHeight = this.contentContainer.scrollHeight;
            const desiredHeight = Math.min(
                Math.max(0, headerHeight + contentHeight),
                Math.max(0, window.innerHeight - 32)
            );

            if (!desiredHeight || !Number.isFinite(desiredHeight)) return;

            const heightChanged = this.window.height !== desiredHeight;
            this.window.height = desiredHeight;
            this.window.element.style.height = `${desiredHeight}px`;

            this.window.minHeight = desiredHeight;
            this.window.maxHeight = desiredHeight;

            if (this.window.isDragging || (this.fittedToContent && !heightChanged)) return;

            if (!this.fittedToContent && !this.window.isMaximized) {
                this.fittedToContent = true;
                this.window.y = Math.max(16, Math.round((window.innerHeight - desiredHeight) / 2));
            }
            this.window.y = Math.max(16, Math.min(this.window.y, window.innerHeight - desiredHeight - 16));
            this.window.element.style.top = `${this.window.y}px`;
        });
    }
    
    createWindow () {
        // Prevent creating duplicate windows
        if (this.window) {
            return;
        }
        
        // Check if a window with this ID already exists
        const windowId = this.props.id || 'modal-window';
        this.windowId = windowId;
        const existingWindow = WindowManager.getWindow(windowId);
        if (existingWindow) {
            this.window = existingWindow;
            this.contentContainer = this.window.contentElement;
            this.createdWindow = false;
            this.forceUpdate(); // Force re-render now that container is available
            return;
        }
        
        const {
            id,
            className = '',
            fullScreen = false
        } = this.props;
        
        // Determine window size based on content type
        let width = this.props.width || 600;
        let height = this.props.height || 500;
        const resizable = this.props.resizable !== false && !this.fitsContent();
        const maximizable = this.props.maximizable !== false && !this.fitsContent();
        const minWidth = this.props.minWidth || 400;
        const minHeight = this.props.minHeight || 300;
        const maxWidth = this.props.maxWidth || null;
        const maxHeight = this.props.maxHeight || null;
    
        if (fullScreen) {
            width = Math.min(1200, window.innerWidth - 100);
            height = Math.min(800, window.innerHeight - 100);
        }
        
        this.window = WindowManager.createWindow({
            id: id || 'modal-window',
            title: getTitle(this.props),
            width,
            height,
            minWidth,
            minHeight,
            maxWidth,
            maxHeight,
            resizable,
            maximizable,
            closable: true,
            minimizable: false,
            className: `modal-window ${className}`,
            modal: this.props.modal === true,
            alwaysOnTop: id === 'unknownPlatformModal' || id === 'securitymanagermodal',
            destroyOnMinimize: true,
            onBeforeClose: this.handleBeforeWindowClose,
            onClose: this.handleWindowClose,
            onMinimize: this.handleWindowMinimize,
            onMove: this.handleWindowMove,
            onResize: this.handleWindowResize
        });
        this.createdWindow = true;

        if (this.props.centered && this.window.center) {
            this.window.center();
        }

        // Create content container with modal styling
        this.contentContainer = document.createElement('div');
        this.contentContainer.className = `modal-window-content ${windowStyles['windowed-modal-content']}`;
        this.contentContainer.style.cssText = `
            height: 100%;
            max-height: 100%;
            display: flex;
            flex-direction: column;
            font-family: "Helvetica Neue", Helvetica, Arial, sans-serif;
            background: var(--ui-modal-background, #fff);
            color: var(--ui-modal-foreground, #000);
            overflow: hidden;
            min-height: 0;
        `;

        if (this.fitsContent()) {
            this.contentContainer.style.height = 'auto';
            this.contentContainer.style.maxHeight = 'none';
            this.contentContainer.style.overflow = 'visible';
            this.contentContainer.style.flexShrink = '0';
            if (window.ResizeObserver) {
                this.contentResizeObserver = new ResizeObserver(() => this.resizeToContentIfNeeded());
                this.contentResizeObserver.observe(this.contentContainer);
            }
        }
        
        this.window.setContent(this.contentContainer);
        this.forceUpdate(); // Force re-render now that container is available
        // Don't auto-show here, let componentDidUpdate handle visibility
    }
    
    renderContent () {
        if (!this.contentContainer) return null;
        
        const {
            children,
            headerImage,
            contentLabel,
            onHelp,
            isRtl,
            showHeader = false,
            locale,
            messages
        } = this.props;
        
        const modalContent = React.createElement(
            Box,
            {
                dir: isRtl ? 'rtl' : 'ltr',
                direction: 'column',
                grow: 1,
                style: {
                    height: '100%',
                    overflow: 'hidden'
                }
            },
            // Header (only if showHeader is true)
            showHeader && React.createElement(
                'div',
                {
                    style: {
                        display: 'flex',
                        alignItems: 'center',
                        padding: '1rem',
                        borderBottom: '1px solid var(--ui-tertiary, #ccc)',
                        background: 'var(--ui-secondary, #f8f8f8)',
                        flexShrink: 0
                    }
                },
                // Help button
                onHelp && React.createElement(
                    'button',
                    {
                        onClick: onHelp,
                        style: {
                            marginRight: '1rem',
                            padding: '0.5rem',
                            background: 'transparent',
                            border: 'none',
                            cursor: 'pointer'
                        }
                    },
                    React.createElement(FormattedMessage, {
                        defaultMessage: 'Help',
                        description: 'Help button in modal',
                        id: 'gui.modal.help'
                    })
                ),
                // Header image
                headerImage && React.createElement('img', {
                    src: headerImage,
                    style: {marginRight: '1rem', maxHeight: '24px'},
                    draggable: false
                }),
                // Title
                React.createElement(
                    'div',
                    {
                        style: {
                            flex: 1,
                            fontSize: '1.1rem',
                            fontWeight: 'bold'
                        }
                    },
                    typeof contentLabel === 'string' ? contentLabel : contentLabel
                )
            ),
            // Content
            React.createElement(
                'div',
                {
                    className: windowStyles['windowed-modal-body'],
                    style: {
                        flex: 1,
                        overflow: 'hidden',
                        minHeight: 0,
                        height: '100%',
                        maxHeight: '100%',
                        padding: '0',
                        position: 'relative',
                        display: 'flex',
                        flexDirection: 'column'
                    }
                },
                children
            )
        );
        
        // Wrap the content with both Redux Provider and IntlProvider to provide full context
        const wrappedContent = React.createElement(
            Provider,
            {
                store: this.props.store
            },
            React.createElement(
                IntlProvider,
                {
                    locale: locale || 'en',
                    messages: messages || {}
                },
                modalContent
            )
        );
        
        // Use React portal to render content into the window container
        return ReactDOM.createPortal(wrappedContent, this.contentContainer);
    }
    
    handleBeforeWindowClose = () => {
        if (!this.props.onRequestClose) return true;
        this.props.onRequestClose();
        return false;
    };

    handleWindowClose = () => {
        this.disconnectContentObserver();
        this.window = null;
        this.fittedToContent = false;
        this.contentContainer = null;
        this.createdWindow = false;

        if (this.props.onRequestClose) {
            this.props.onRequestClose();
        }
    };
    
    handleWindowMinimize = () => {
        this.disconnectContentObserver();
        this.window = null;
        this.fittedToContent = false;
        this.contentContainer = null;
        this.createdWindow = false;

        if (this.props.onRequestClose) {
            this.props.onRequestClose();
        }
    };
    
    addEventListeners () {
        window.addEventListener('popstate', this.handlePopState);
    }
    
    removeEventListeners () {
        window.removeEventListener('popstate', this.handlePopState);
    }
    
    handlePopState () {
        // Whenever someone navigates, we want to be closed
        if (this.props.onRequestClose) {
            this.props.onRequestClose();
        }
    }
    
    get id () {
        return `modal-${this.props.id}`;
    }
    
    render () {
        // Always try to render content if we have a container
        if (this.contentContainer) {
            return this.renderContent();
        }
        return null;
    }
}

WindowedModal.propTypes = {
    modal: PropTypes.bool,
    id: PropTypes.string.isRequired,
    isRtl: PropTypes.bool,
    onRequestClose: PropTypes.func,
    children: PropTypes.node,
    className: PropTypes.string,
    centered: PropTypes.bool,
    contentLabel: PropTypes.oneOfType([
        PropTypes.string,
        PropTypes.object
    ]).isRequired,
    fitContent: PropTypes.bool,
    fullScreen: PropTypes.bool,
    headerImage: PropTypes.string,
    onHelp: PropTypes.func,
    showHeader: PropTypes.bool,
    visible: PropTypes.bool,
    locale: PropTypes.string,
    messages: PropTypes.object,
    store: PropTypes.object.isRequired,
    width: PropTypes.number,
    height: PropTypes.number,
    resizable: PropTypes.bool,
    maximizable: PropTypes.bool,
    minWidth: PropTypes.number,
    minHeight: PropTypes.number,
    maxWidth: PropTypes.number,
    maxHeight: PropTypes.number
};

const mapStateToProps = state => ({
    isRtl: state.locales.isRtl,
    locale: state.locales.locale,
    messages: state.locales.messages
});

const ConnectedWindowedModal = connect(
    mapStateToProps
)(WindowedModal);

// Wrapper component to access store from context
const WindowedModalWithStore = (props, context) => (
    <ConnectedWindowedModal
        {...props}
        store={context.store}
    />
);

WindowedModalWithStore.contextTypes = {
    store: PropTypes.object
};

export default WindowedModalWithStore;
