import PropTypes from 'prop-types';
import React from 'react';
import VM from 'scratch-vm';

import {closeSoundRecorder} from '../../reducers/modals.js';
import IsolatedPanel from './isolated-panel.jsx';
import {getGuiComponents} from './gui-components';

const AssetLibraryWindows = ({
    backdropLibraryVisible,
    costumeLibraryVisible,
    soundLibraryVisible,
    soundRecorderVisible,
    spriteLibraryVisible,
    vm,
    onActivateBlocksTab,
    onClosePanel,
    onRequestCloseBackdropLibrary,
    onRequestCloseCostumeLibrary,
    onRequestCloseSoundLibrary,
    onRequestCloseSpriteLibrary
}) => {
    const {CostumeLibrary, BackdropLibrary, SoundLibrary, SpriteLibrary, RecordModal} = getGuiComponents();
    return (
        <React.Fragment>
            {costumeLibraryVisible ? (
                <CostumeLibrary
                    vm={vm}
                    onRequestClose={onRequestCloseCostumeLibrary}
                />
            ) : null}
            {backdropLibraryVisible ? (
                <BackdropLibrary
                    vm={vm}
                    onRequestClose={onRequestCloseBackdropLibrary}
                />
            ) : null}
            {soundLibraryVisible ? (
                <SoundLibrary
                    vm={vm}
                    onRequestClose={onRequestCloseSoundLibrary}
                />
            ) : null}
            {spriteLibraryVisible ? (
                <SpriteLibrary
                    vm={vm}
                    onActivateBlocksTab={onActivateBlocksTab}
                    onRequestClose={onRequestCloseSpriteLibrary}
                />
            ) : null}
            {soundRecorderVisible ? (
                <IsolatedPanel
                    name="Record sound"
                    closeAction={closeSoundRecorder}
                    onClosePanel={onClosePanel}
                >
                    <RecordModal />
                </IsolatedPanel>
            ) : null}
        </React.Fragment>
    );
};

AssetLibraryWindows.propTypes = {
    backdropLibraryVisible: PropTypes.bool,
    costumeLibraryVisible: PropTypes.bool,
    soundLibraryVisible: PropTypes.bool,
    soundRecorderVisible: PropTypes.bool,
    spriteLibraryVisible: PropTypes.bool,
    vm: PropTypes.instanceOf(VM).isRequired,
    onActivateBlocksTab: PropTypes.func.isRequired,
    onClosePanel: PropTypes.func,
    onRequestCloseBackdropLibrary: PropTypes.func,
    onRequestCloseCostumeLibrary: PropTypes.func,
    onRequestCloseSoundLibrary: PropTypes.func,
    onRequestCloseSpriteLibrary: PropTypes.func
};

export default AssetLibraryWindows;
