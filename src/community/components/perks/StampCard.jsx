import PropTypes from 'prop-types';
import React, {useEffect, useRef, useState} from 'react';
import {Coins} from 'lucide-react';
import styles from './StampCard.module.css';

const StampCard = ({days}) => {
    const card = useRef(null);
    const [seen, setSeen] = useState(typeof IntersectionObserver === 'undefined');
    useEffect(() => {
        if (seen) return;
        const observer = new IntersectionObserver(entries => {
            if (entries.some(entry => entry.isIntersecting)) setSeen(true);
        }, {threshold: 0.4});
        observer.observe(card.current);
        return () => observer.disconnect();
    }, [seen]);
    return (
        <div ref={card} className={`${styles.card} ${seen ? styles.stamping : ''}`} aria-hidden="true">
            {Array.from({length: days}, (_, index) => (
                <i key={index} style={{'--index': index}}><Coins size={26} /></i>
            ))}
        </div>
    );
};

StampCard.propTypes = {
    days: PropTypes.number.isRequired
};

export default StampCard;
