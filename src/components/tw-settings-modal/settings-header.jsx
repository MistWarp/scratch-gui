import PropTypes from 'prop-types';
import React from 'react';

import styles from './settings-modal.css';

const Header = ({children}) => (
    <h2 className={styles.header}>
        {children}
    </h2>
);
Header.propTypes = {
    children: PropTypes.node
};

export default Header;
