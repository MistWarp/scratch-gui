import PropTypes from 'prop-types';
import React from 'react';
import {Puzzle} from 'lucide-react';
import styles from './extension-cover.css';

const COLORS = ['#3d7be0', '#d2508f', '#4b8a3f', '#b23a3a', '#7a55cf', '#c25a1c', '#1f8a80', '#36408a'];

const coverColor = name => {
    let sum = 0;
    for (const letter of name) sum = ((sum * 31) + letter.codePointAt(0)) % 9973;
    return COLORS[sum % COLORS.length];
};

const ExtensionCover = ({name}) => (
    <span
        aria-hidden="true"
        className={styles.cover}
        style={{backgroundColor: coverColor(name)}}
    >
        <Puzzle className={styles.icon} />
        <span className={styles.name}>{name}</span>
    </span>
);

ExtensionCover.propTypes = {
    name: PropTypes.string.isRequired
};

export {coverColor};
export default ExtensionCover;
