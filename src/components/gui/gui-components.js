import Blocks from '../../containers/blocks.jsx';
import TargetPane from '../../containers/target-pane.jsx';
import MenuBar from '../menu-bar/menu-bar.jsx';
import CostumeLibrary from '../../containers/costume-library.jsx';
import SoundLibrary from '../../containers/sound-library.jsx';
import SpriteLibrary from '../../containers/sprite-library.jsx';
import BackdropLibrary from '../../containers/backdrop-library.jsx';
import Watermark from '../../containers/watermark.jsx';
import Backpack from '../../containers/backpack.jsx';
import BrowserModal from '../browser-modal/browser-modal.jsx';
import DragLayer from '../../containers/drag-layer.jsx';
import CollaborationContainer from '../../containers/collaboration-container.jsx';
import CollabLoader from '../collab-loader/collab-loader.jsx';
import TelemetryModal from '../telemetry-modal/telemetry-modal.jsx';
import TWRestorePointManager from '../../containers/tw-restore-point-manager.jsx';
import TWDebugger from '../../containers/tw-debugger.jsx';
import TWVariableManager from '../../containers/tw-variable-manager.jsx';
import ExtensionDevListener from '../../containers/extension-dev-listener.jsx';
import MWHelpModal from '../../containers/mw-help-modal.jsx';
import MWProjectThemeModal from '../../containers/mw-project-theme-modal.jsx';
import MWProductsModal from '../../containers/mw-products-modal.jsx';
import MWGameItemsModal from '../../containers/mw-game-items-modal.jsx';
import {loadFonts} from 'scratch-render-fonts';
import {laterComponent, preloadLater, retryableLazy} from '../../lib/lazy-with-retry.js';
import {completeScratchBlocks} from '../../lib/scratch-blocks-rest.js';
import {whenScratchBlocks} from '../../modules/blocks-registry';

const CostumeTab = laterComponent(() => Promise.all([
    import('../../containers/costume-tab.jsx'),
    loadFonts().catch(() => null)
]).then(([tab]) => tab));
const SoundTab = laterComponent(() => import('../../containers/sound-tab.jsx'));
const RecordModal = laterComponent(() => import('../../containers/record-modal.jsx'));

// Rarely used windows that only mount while open load on demand, so they stay out of the startup bundle.
// Each one must render inside a React.Suspense boundary.
const ConnectionModal = retryableLazy(() => import('../../containers/connection-modal.jsx'));
const TWUsernameModal = retryableLazy(() => import('../../containers/tw-username-modal.jsx'));
const TWSettingsModal = retryableLazy(() => import('../../containers/tw-settings-modal.jsx'));
const TWCustomExtensionModal = retryableLazy(() => import('../../containers/tw-custom-extension-modal.jsx'));
const TWFontsModal = retryableLazy(() => import('../../containers/tw-fonts-modal.jsx'));
const MWAssetsModal = retryableLazy(() => import('../../containers/mw-assets-modal.jsx'));
const MWProjectMetadataModal = retryableLazy(() => import('../../containers/mw-project-metadata-modal.jsx'));
const TWUnknownPlatformModal = retryableLazy(() => import('../../containers/tw-unknown-platform-modal.jsx'));
const TWGitModal = retryableLazy(() => import('../../containers/mw-git-modal.jsx'));
const ExtensionLibrary = retryableLazy(() => import('../../containers/extension-library.jsx'));
const CodeWorkbench = retryableLazy(() => import('../../containers/code-workbench.jsx'));

const components = {
    Blocks,
    CostumeTab,
    SoundTab,
    TargetPane,
    MenuBar,
    CostumeLibrary,
    SoundLibrary,
    SpriteLibrary,
    BackdropLibrary,
    Watermark,
    Backpack,
    BrowserModal,
    DragLayer,
    ConnectionModal,
    CollaborationContainer,
    CollabLoader,
    TelemetryModal,
    TWUsernameModal,
    TWSettingsModal,
    TWCustomExtensionModal,
    TWRestorePointManager,
    TWFontsModal,
    MWAssetsModal,
    MWProjectMetadataModal,
    TWDebugger,
    TWVariableManager,
    TWUnknownPlatformModal,
    TWGitModal,
    ExtensionDevListener,
    MWHelpModal,
    MWProjectThemeModal,
    MWProductsModal,
    MWGameItemsModal,
    ExtensionLibrary,
    RecordModal,
    CodeWorkbench
};

const lazyComponents = [
    ConnectionModal,
    TWUsernameModal,
    TWSettingsModal,
    TWCustomExtensionModal,
    TWFontsModal,
    MWAssetsModal,
    MWProjectMetadataModal,
    TWUnknownPlatformModal,
    TWGitModal,
    ExtensionLibrary,
    CodeWorkbench
];

const getGuiComponents = () => components;

// Fetches the on-demand windows in the background so the first open does not wait for the network.
const preloadLazyGuiComponents = () => Promise.all([
    preloadLater(),
    whenScratchBlocks().then(completeScratchBlocks),
    ...lazyComponents.map(component => component.preload())
]);

export {getGuiComponents, preloadLazyGuiComponents};
