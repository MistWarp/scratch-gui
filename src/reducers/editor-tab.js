import {local} from '../modules/storage';

const ACTIVATE_TAB = 'scratch-gui/navigation/ACTIVATE_TAB';
const SHOW_BLOCKS_TAB = 'scratch-gui/navigation/SHOW_BLOCKS_TAB';
const REVEAL_IN_CODE = 'scratch-gui/navigation/REVEAL_IN_CODE';
const CONSUME_REVEAL = 'scratch-gui/navigation/CONSUME_REVEAL';
const ASSET_EDITOR_ACTIVATED = 'scratch-gui/navigation/ASSET_EDITOR_ACTIVATED';
const REQUEST_SOUND = 'scratch-gui/navigation/REQUEST_SOUND';
const REQUEST_COSTUME = 'scratch-gui/navigation/REQUEST_COSTUME';
const CONSUME_COSTUME_REQUEST = 'scratch-gui/navigation/CONSUME_COSTUME_REQUEST';
const SHOW_PALETTE_BESIDE_CODE = 'scratch-gui/navigation/SHOW_PALETTE_BESIDE_CODE';
const CONSUME_SOUND_REQUEST = 'scratch-gui/navigation/CONSUME_SOUND_REQUEST';

// Constants use numbers to make it easier to work with react-tabs
const BLOCKS_TAB_INDEX = 0;
const COSTUMES_TAB_INDEX = 1;
const SOUNDS_TAB_INDEX = 2;
const EXTENSIONS_TAB_INDEX = 3;

const BLOCKS_MODE = 'blocks';
const CODE_MODE = 'code';
const EDITOR_MODE_KEY = 'mw:editor-mode';
const PALETTE_BESIDE_CODE_KEY = 'mw:code-mode:palette-open';

const readStoredMode = () => (local.readString(EDITOR_MODE_KEY) === CODE_MODE ? CODE_MODE : BLOCKS_MODE);

const readUrlMode = () => {
    try {
        const params = new URLSearchParams(window.location.search);
        const mode = params.get('mode');
        if (mode !== CODE_MODE && mode !== BLOCKS_MODE) return null;
        params.delete('mode');
        const query = params.toString();
        window.history.replaceState(
            window.history.state,
            '',
            `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`
        );
        return mode;
    } catch (e) {
        return null;
    }
};

const readInitialMode = () => readUrlMode() || readStoredMode();

const storeEditorMode = mode => {
    local.writeString(EDITOR_MODE_KEY, mode === CODE_MODE ? CODE_MODE : BLOCKS_MODE);
};

let nonce = 0;

const initialState = {
    activeTabIndex: BLOCKS_TAB_INDEX,
    editorMode: readInitialMode(),
    reveal: null,
    requestedSound: null,
    requestedCostume: null,
    activeAssetEditor: null,
    paletteBesideCode: local.readJSON(PALETTE_BESIDE_CODE_KEY, false) === true
};

const reducer = function (state, action) {
    if (typeof state === 'undefined') state = initialState;
    switch (action.type) {
    case ACTIVATE_TAB:
        if (state.editorMode === CODE_MODE) {
            if (action.activeTabIndex === COSTUMES_TAB_INDEX || action.activeTabIndex === SOUNDS_TAB_INDEX) {
                return Object.assign({}, state, {
                    reveal: {
                        kind: action.activeTabIndex === COSTUMES_TAB_INDEX ? 'currentCostume' : 'currentSound',
                        nonce: ++nonce
                    }
                });
            }
            return state;
        }
        return Object.assign({}, state, {
            activeTabIndex: action.activeTabIndex
        });
    case SHOW_BLOCKS_TAB:
        return Object.assign({}, state, {
            editorMode: BLOCKS_MODE,
            activeTabIndex: typeof action.activeTabIndex === 'number' ? action.activeTabIndex : state.activeTabIndex,
            reveal: null,
            requestedSound: null,
            requestedCostume: null
        });
    case REVEAL_IN_CODE:
        return Object.assign({}, state, {
            editorMode: CODE_MODE,
            reveal: Object.assign({}, action.request, {nonce: ++nonce}),
            requestedSound: null,
            requestedCostume: null
        });
    case CONSUME_REVEAL:
        if (!state.reveal || state.reveal.nonce !== action.nonce) return state;
        return Object.assign({}, state, {reveal: null});
    case ASSET_EDITOR_ACTIVATED:
        return Object.assign({}, state, {activeAssetEditor: action.editor || null});
    case SHOW_PALETTE_BESIDE_CODE:
        return Object.assign({}, state, {paletteBesideCode: action.visible});
    case REQUEST_SOUND:
        if (state.editorMode === CODE_MODE) {
            return Object.assign({}, state, {
                reveal: {kind: 'sound', targetId: action.targetId, index: action.index, nonce: ++nonce}
            });
        }
        return Object.assign({}, state, {
            activeTabIndex: SOUNDS_TAB_INDEX,
            requestedSound: {targetId: action.targetId, index: action.index, nonce: ++nonce}
        });
    case CONSUME_SOUND_REQUEST:
        if (!state.requestedSound || state.requestedSound.nonce !== action.nonce) return state;
        return Object.assign({}, state, {requestedSound: null});
    case REQUEST_COSTUME:
        if (state.editorMode === CODE_MODE) {
            return Object.assign({}, state, {
                reveal: {kind: 'costume', targetId: action.targetId, index: action.index, nonce: ++nonce}
            });
        }
        return Object.assign({}, state, {
            activeTabIndex: COSTUMES_TAB_INDEX,
            requestedCostume: {targetId: action.targetId, index: action.index, nonce: ++nonce}
        });
    case CONSUME_COSTUME_REQUEST:
        if (!state.requestedCostume || state.requestedCostume.nonce !== action.nonce) return state;
        return Object.assign({}, state, {requestedCostume: null});
    default:
        return state;
    }
};

const activateTab = function (tab) {
    return {
        type: ACTIVATE_TAB,
        activeTabIndex: tab
    };
};

const showBlocksTab = tab => ({
    type: SHOW_BLOCKS_TAB,
    activeTabIndex: tab
});

const revealInCode = request => ({
    type: REVEAL_IN_CODE,
    request: request || {kind: 'enter'}
});

const consumeReveal = id => ({
    type: CONSUME_REVEAL,
    nonce: id
});

const requestSound = (targetId, index) => ({
    type: REQUEST_SOUND,
    targetId,
    index
});

const consumeSoundRequest = id => ({
    type: CONSUME_SOUND_REQUEST,
    nonce: id
});

const requestCostume = (targetId, index) => ({
    type: REQUEST_COSTUME,
    targetId,
    index
});

const consumeCostumeRequest = id => ({
    type: CONSUME_COSTUME_REQUEST,
    nonce: id
});

const assetEditorActivated = editor => ({
    type: ASSET_EDITOR_ACTIVATED,
    editor: editor || null
});

const showPaletteBesideCode = visible => {
    local.writeJSON(PALETTE_BESIDE_CODE_KEY, visible);
    return {type: SHOW_PALETTE_BESIDE_CODE, visible};
};


export {
    reducer as default,
    initialState as editorTabInitialState,
    activateTab,
    showBlocksTab,
    revealInCode,
    consumeReveal,
    requestSound,
    consumeSoundRequest,
    requestCostume,
    consumeCostumeRequest,
    assetEditorActivated,
    showPaletteBesideCode,
    storeEditorMode,
    ACTIVATE_TAB,
    SHOW_BLOCKS_TAB,
    REVEAL_IN_CODE,
    ASSET_EDITOR_ACTIVATED,
    BLOCKS_MODE,
    CODE_MODE,
    BLOCKS_TAB_INDEX,
    EXTENSIONS_TAB_INDEX,
    COSTUMES_TAB_INDEX,
    SOUNDS_TAB_INDEX
};
