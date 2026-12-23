import PropTypes from 'prop-types';
import React from 'react';
import {Crown} from 'lucide-react';
import logo from '../../assets/mistwarp-logo.png';
import styles from './TierMascot.module.css';

const TierMascot = ({className, dancing, tier}) => (
    <div className={`${styles.mascot} ${dancing ? styles.dancing : ''} ${className}`} aria-hidden="true">
        <div key={tier} className={styles.hop}>
            {tier === 'Pro' ? <Crown className={styles.crown} size={52} /> : null}
            <img src={logo} alt="" />
        </div>
    </div>
);

TierMascot.propTypes = {
    className: PropTypes.string,
    dancing: PropTypes.bool,
    tier: PropTypes.string.isRequired
};

TierMascot.defaultProps = {
    className: '',
    dancing: false
};

export default TierMascot;
