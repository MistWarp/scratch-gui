import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';

import LoadingSpinner from '../tw-loading-spinner/spinner.jsx';
import styles from './gui.css';
import {getGuiComponents} from './gui-components';

const CodeWorkbenchSlot = ({canShowBlocks, isHidden, spritePaneVisible}) => {
    const {CodeWorkbench} = getGuiComponents();
    return (
        <div
            className={classNames(styles.codeWorkbenchSlot, {
                [styles.mobileEditorContentHidden]: isHidden
            })}
        >
            <React.Suspense fallback={<LoadingSpinner />}>
                <CodeWorkbench
                    canShowBlocks={canShowBlocks}
                    spritePaneVisible={spritePaneVisible}
                />
            </React.Suspense>
        </div>
    );
};

CodeWorkbenchSlot.propTypes = {
    canShowBlocks: PropTypes.bool,
    isHidden: PropTypes.bool,
    spritePaneVisible: PropTypes.bool
};

export default CodeWorkbenchSlot;
