import PropTypes from 'prop-types';
import React from 'react';
import {defineMessages, FormattedMessage} from 'react-intl';
import {
    ArrowBigUp, ArrowDown, ArrowLeft, ArrowRight, ArrowRightToLine, ArrowUp,
    ChevronUp, Command, CornerDownLeft, Delete, Option, Space
} from 'lucide-react';

const arrows = defineMessages({
    ArrowUp: {id: 'makeymakey.upArrow', defaultMessage: 'up arrow'},
    ArrowDown: {id: 'makeymakey.downArrow', defaultMessage: 'down arrow'},
    ArrowLeft: {id: 'makeymakey.leftArrow', defaultMessage: 'left arrow'},
    ArrowRight: {id: 'makeymakey.rightArrow', defaultMessage: 'right arrow'}
});

const icons = new Map([
    ['ArrowUp', ArrowUp], ['ArrowDown', ArrowDown], ['ArrowLeft', ArrowLeft], ['ArrowRight', ArrowRight],
    ['Command', Command], ['Option', Option], ['Shift', ArrowBigUp], ['Control', ChevronUp],
    ['Enter', CornerDownLeft], ['Backspace', Delete], ['Delete', Delete], ['Tab', ArrowRightToLine], ['Space', Space]
]);

const KeyIcon = ({name, size = 14}) => {
    const Icon = icons.get(name);
    if (!Icon) return name;
    const render = label => (
        <Icon
            role="img"
            aria-label={label}
            size={size}
            style={{verticalAlign: 'middle', transform: name === 'Delete' ? 'scaleX(-1)' : null}}
        />
    );
    return arrows[name] ? <FormattedMessage {...arrows[name]}>{render}</FormattedMessage> : render(name);
};

KeyIcon.propTypes = {
    name: PropTypes.string.isRequired,
    size: PropTypes.number
};

const ShortcutHint = ({shortcut}) => shortcut.split('+').map((name, index) => (
    <React.Fragment key={index}>
        {index > 0 ? '+' : null}
        {name === 'Tab' || name === 'Delete' || name === 'Backspace' ? name : <KeyIcon name={name} />}
    </React.Fragment>
));

ShortcutHint.propTypes = {
    shortcut: PropTypes.string.isRequired
};

export {arrows, KeyIcon, ShortcutHint};
