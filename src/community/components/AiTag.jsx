import React from 'react';
import classNames from 'classnames';
import PropTypes from 'prop-types';
import {aiLevelOf} from '../../modules/ai-disclosure';
import {useCommunityIntl} from '../i18n.jsx';
import styles from './AiTag.module.css';

const AiTag = ({project, className}) => {
    const {text} = useCommunityIntl();
    const level = aiLevelOf(project);
    if (level !== 'assisted' && level !== 'generated') return null;
    return (
        <span className={classNames(styles.tag, className)}>
            {level === 'generated' ? text('AI-made') : text('AI-assisted')}
        </span>
    );
};

AiTag.propTypes = {
    className: PropTypes.string,
    project: PropTypes.shape({
        aiDisclosure: PropTypes.shape({level: PropTypes.string}),
        aiLevel: PropTypes.string
    }).isRequired
};

export default AiTag;
