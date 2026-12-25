import PropTypes from 'prop-types';
import React from 'react';
import styles from './search-list.css';

const HighlightedText = ({matcher, text}) => {
    const ranges = matcher ? matcher.ranges(text) : [];
    if (!ranges.length) return text;
    const pieces = [];
    let position = 0;
    for (const {start, end} of ranges) {
        pieces.push(text.slice(position, start), (
            <mark
                className={styles.mark}
                key={start}
            >
                {text.slice(start, end)}
            </mark>
        ));
        position = end;
    }
    pieces.push(text.slice(position));
    return <>{pieces}</>;
};

HighlightedText.propTypes = {
    matcher: PropTypes.shape({ranges: PropTypes.func}),
    text: PropTypes.string.isRequired
};

export default HighlightedText;
