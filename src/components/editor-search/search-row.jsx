/* eslint-disable react/jsx-no-bind */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, {useEffect, useRef} from 'react';
import {
    CircleHelp,
    Image as CostumeIcon,
    List as ListIcon,
    Megaphone,
    Play,
    Puzzle,
    SquareTerminal,
    Variable,
    Volume2
} from 'lucide-react';

import BlockPreview from './block-preview.jsx';
import HighlightedText from './highlighted-text.jsx';
import styles from './search-list.css';

const KIND_ICONS = {
    script: Play,
    procedure: Puzzle,
    broadcast: Megaphone,
    variable: Variable,
    list: ListIcon,
    sprite: CostumeIcon,
    costume: CostumeIcon,
    sound: Volume2,
    command: SquareTerminal,
    help: CircleHelp
};

const RowIcon = ({row}) => {
    const image = row.getImage ? row.getImage() : null;
    if (image) {
        return (
            <img
                alt=""
                className={styles.thumbnail}
                src={image}
            />
        );
    }
    const Icon = row.icon || KIND_ICONS[row.kind];
    return (
        <span
            className={classNames(styles.icon, {[styles.iconColoured]: row.colour, [styles.iconBlock]: !Icon})}
            style={row.colour ? {backgroundColor: row.colour} : null}
        >
            {Icon ? <Icon size={14} /> : null}
        </span>
    );
};

const rowShape = PropTypes.shape({
    id: PropTypes.string.isRequired,
    kind: PropTypes.string.isRequired,
    title: PropTypes.string.isRequired,
    detail: PropTypes.string,
    colour: PropTypes.string,
    icon: PropTypes.elementType,
    block: PropTypes.object,
    getImage: PropTypes.func,
    shortcut: PropTypes.string
});

RowIcon.propTypes = {row: rowShape.isRequired};

const SearchRow = ({children, elementId, isActive, matcher, row, onHover, onOpen}) => {
    const ref = useRef(null);
    useEffect(() => {
        if (isActive && ref.current.scrollIntoView) ref.current.scrollIntoView({block: 'nearest'});
    }, [isActive]);
    const handleMouseDown = event => {
        event.preventDefault();
        if (event.button === 0) onOpen(row, event);
    };
    return (
        <li
            aria-label={row.block ? row.title : null}
            aria-selected={isActive}
            className={classNames(styles.row, {[styles.rowActive]: isActive, [styles.rowOfBlock]: row.block})}
            id={elementId}
            ref={ref}
            role="option"
            onMouseDown={handleMouseDown}
            onMouseMove={onHover ? () => onHover(row) : null}
        >
            {row.block ? <BlockPreview block={row.block} /> : (
                <>
                    <RowIcon row={row} />
                    <span className={styles.title}>
                        <HighlightedText
                            matcher={matcher}
                            text={row.title}
                        />
                    </span>
                    {row.detail ? <span className={styles.detail}>{row.detail}</span> : null}
                </>
            )}
            {children}
            {row.shortcut ? <kbd className={styles.key}>{row.shortcut}</kbd> : null}
        </li>
    );
};

SearchRow.propTypes = {
    children: PropTypes.node,
    elementId: PropTypes.string.isRequired,
    isActive: PropTypes.bool.isRequired,
    matcher: PropTypes.shape({ranges: PropTypes.func}),
    onHover: PropTypes.func,
    onOpen: PropTypes.func.isRequired,
    row: rowShape.isRequired
};

export {rowShape};
export default SearchRow;
