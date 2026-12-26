import PropTypes from 'prop-types';
import React, {useEffect, useState} from 'react';
import {Dice1, Dice2, Dice3, Dice4, Dice5, Dice6} from 'lucide-react';
import styles from './RollingDice.module.css';

const FACES = [Dice1, Dice2, Dice3, Dice4, Dice5, Dice6];
const FACE_MS = 70;
const FACE_CHANGES = 6;

const nextFace = (face, random = Math.random) => (face + 1 + Math.floor(random() * (FACES.length - 1))) % FACES.length;

const prefersStill = () => typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const RollingDice = ({rolling, size}) => {
    const [face, setFace] = useState(4);
    useEffect(() => {
        if (!rolling || prefersStill()) return () => {};
        let changes = 0;
        const timer = setInterval(() => {
            changes += 1;
            setFace(nextFace);
            if (changes === FACE_CHANGES) clearInterval(timer);
        }, FACE_MS);
        return () => clearInterval(timer);
    }, [rolling]);
    const Face = FACES[face];
    return (
        <span
            aria-hidden="true"
            className={rolling ? styles.rolling : styles.dice}
        >
            <Face size={size} />
        </span>
    );
};

RollingDice.propTypes = {
    rolling: PropTypes.bool,
    size: PropTypes.number
};

RollingDice.defaultProps = {
    rolling: false,
    size: 18
};

export {nextFace};
export default RollingDice;
