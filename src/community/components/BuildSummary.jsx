import React from 'react';
import PropTypes from 'prop-types';
import {buildKindOf} from '../../modules/build-kind';
import {useCommunityIntl} from '../i18n.jsx';
import styles from './AiUseSummary.module.css';

const BuildSummary = ({project}) => {
    const {text} = useCommunityIntl();
    return (
        <div className={styles.summary}>
            <p>{buildKindOf(project) === 'code' ?
                text('Made mostly with a code tool or script instead of the block editor.') :
                text('Runs mostly on JavaScript instead of blocks.')}</p>
            <p>{text('MistWarp works this out from the project file. It doesn\'t mean AI was used.')}</p>
        </div>
    );
};

BuildSummary.propTypes = {
    project: PropTypes.shape({builtWith: PropTypes.string}).isRequired
};

export default BuildSummary;
