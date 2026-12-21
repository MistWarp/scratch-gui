import PropTypes from 'prop-types';
import React, {useEffect, useRef, useState} from 'react';
import {useCommunityIntl} from '../i18n.jsx';
import styles from './ClampedText.module.css';

const ClampedText = ({children}) => {
    const {text} = useCommunityIntl();
    const box = useRef(null);
    const [open, setOpen] = useState(false);
    const [overflows, setOverflows] = useState(false);
    useEffect(() => {
        const measure = () => {
            const node = box.current;
            if (node && !open) setOverflows(node.scrollHeight > node.clientHeight + 4);
        };
        measure();
        if (typeof ResizeObserver === 'function') {
            const observer = new ResizeObserver(measure);
            observer.observe(box.current);
            Array.from(box.current.children).forEach(child => observer.observe(child));
            return () => observer.disconnect();
        }
        window.addEventListener('resize', measure);
        return () => window.removeEventListener('resize', measure);
    }, [open, children]);
    return (
        <div>
            <div ref={box} className={open ? styles.open : styles.clamped}>{children}</div>
            {overflows ? (
                <button
                    type="button"
                    className={styles.toggle}
                    aria-expanded={open}
                    onClick={() => setOpen(value => !value)}
                >{open ? text('Show less') : text('Show more')}</button>
            ) : null}
        </div>
    );
};

ClampedText.propTypes = {
    children: PropTypes.node
};

export default ClampedText;
