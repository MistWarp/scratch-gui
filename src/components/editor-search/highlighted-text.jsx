import PropTypes from 'prop-types';
import React from 'react';
import styles from './search-list.css';

const MAX_SHOWN = 400;
const LEAD = 30;
const FARTHEST_START = 200;

const excerpt = (text, matcher) => {
    if (text.length <= MAX_SHOWN) return text;
    const [first] = matcher ? matcher.ranges(text) : [];
    const start = first && first.start > FARTHEST_START ? first.start - LEAD : 0;
    return `${start ? '\u2026' : ''}${text.slice(start, start + MAX_SHOWN)}`;
};

const HighlightedText = ({matcher, text: fullText}) => {
    const text = excerpt(fullText, matcher);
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
