/* eslint-disable react/jsx-no-bind */
import classNames from 'classnames';
import {Check} from 'lucide-react';
import PropTypes from 'prop-types';
import React, {useCallback, useLayoutEffect, useRef, useState} from 'react';

import DropdownSurface from './dropdown-surface.jsx';
import styles from './dropdown.css';

const ITEM_SELECTOR = 'button:not(:disabled), a[href]';
const TYPEAHEAD_PAUSE = 600;

const nextItemIndex = (key, current, count) => {
    if (key === 'Home') return 0;
    if (key === 'End') return count - 1;
    if (key === 'ArrowDown') return (current + 1) % count;
    if (key === 'ArrowUp') return (current <= 0 ? count : current) - 1;
    return -1;
};

const findTyped = (items, current, typed) => {
    const repeated = typed.split('').every(letter => letter === typed[0]);
    const text = repeated ? typed[0] : typed;
    const start = repeated ? current + 1 : Math.max(current, 0);
    return items
        .map((item, index) => items[(start + index) % items.length])
        .find(item => item.textContent.trim().toLowerCase()
            .startsWith(text));
};

const labelsInside = (wrap, target) => {
    const label = target.closest && target.closest('label');
    return Boolean(label && label.control && wrap.contains(label.control));
};

const Dropdown = ({
    align, children, className, label, matchAnchor, menuClassName, renderTrigger, role, width
}) => {
    const [open, setOpen] = useState(false);
    const wrapRef = useRef(null);
    const surfaceRef = useRef(null);
    const returnFocusRef = useRef(null);
    const typedRef = useRef({at: 0, text: ''});

    const close = useCallback((restoreFocus = true) => {
        setOpen(false);
        if (restoreFocus && returnFocusRef.current) returnFocusRef.current.focus();
    }, []);
    const toggle = useCallback(() => {
        const wrap = wrapRef.current;
        const focused = wrap.ownerDocument.activeElement;
        returnFocusRef.current = wrap.contains(focused) ? focused : wrap.querySelector('button');
        typedRef.current = {at: 0, text: ''};
        setOpen(state => !state);
    }, []);
    const isInside = useCallback(target => Boolean(
        (wrapRef.current && (wrapRef.current.contains(target) || labelsInside(wrapRef.current, target))) ||
        (surfaceRef.current && surfaceRef.current.contains(target))
    ), []);

    useLayoutEffect(() => {
        if (!open) return;
        const view = wrapRef.current.ownerDocument.defaultView;
        const surface = surfaceRef.current;
        const first = surface.querySelector('[aria-selected="true"]:not(:disabled)') ||
            surface.querySelector(ITEM_SELECTOR);
        if (first) first.focus();

        const onPress = event => {
            if (!isInside(event.target)) close(false);
            else if (event.type === 'mousedown' && labelsInside(wrapRef.current, event.target)) event.preventDefault();
        };
        const onKeyDown = event => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            close();
        };
        view.addEventListener('pointerdown', onPress, true);
        view.addEventListener('mousedown', onPress, true);
        view.addEventListener('keydown', onKeyDown, true);
        return () => {
            view.removeEventListener('pointerdown', onPress, true);
            view.removeEventListener('mousedown', onPress, true);
            view.removeEventListener('keydown', onKeyDown, true);
        };
    }, [close, isInside, open]);

    const handleKeyDown = event => {
        if (event.target.closest('input, textarea')) return;
        if (event.key === 'Tab') {
            close();
            return;
        }
        const items = Array.from(surfaceRef.current.querySelectorAll(ITEM_SELECTOR));
        if (!items.length) return;
        const current = items.indexOf(surfaceRef.current.ownerDocument.activeElement);
        const next = nextItemIndex(event.key, current, items.length);
        if (next >= 0) {
            event.preventDefault();
            items[next].focus();
            return;
        }
        if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return;
        const now = Date.now();
        const continues = now - typedRef.current.at < TYPEAHEAD_PAUSE;
        if (event.key === ' ' && !(continues && typedRef.current.text)) return;
        event.preventDefault();
        const text = (continues ? typedRef.current.text : '') + event.key.toLowerCase();
        typedRef.current = {at: now, text};
        const match = findTyped(items, current, text);
        if (match) match.focus();
    };
    const handleBlur = event => {
        if (event.relatedTarget && !isInside(event.relatedTarget)) close(false);
    };

    return (
        <div
            className={classNames(styles.wrap, className)}
            ref={wrapRef}
        >
            {renderTrigger({close, open, toggle})}
            {open ? (
                <DropdownSurface
                    align={align}
                    anchorRef={wrapRef}
                    aria-label={label}
                    className={menuClassName}
                    matchAnchor={matchAnchor}
                    role={role}
                    surfaceRef={surfaceRef}
                    width={width}
                    onBlur={handleBlur}
                    onKeyDown={handleKeyDown}
                >
                    {typeof children === 'function' ? children({close}) : children}
                </DropdownSurface>
            ) : null}
        </div>
    );
};

Dropdown.propTypes = {
    align: PropTypes.oneOf(['left', 'right']),
    children: PropTypes.oneOfType([PropTypes.func, PropTypes.node]).isRequired,
    className: PropTypes.string,
    label: PropTypes.string,
    matchAnchor: PropTypes.bool,
    menuClassName: PropTypes.string,
    renderTrigger: PropTypes.func.isRequired,
    role: PropTypes.oneOf(['listbox', 'menu']),
    width: PropTypes.oneOfType([PropTypes.number, PropTypes.string])
};

Dropdown.defaultProps = {
    align: 'right',
    matchAnchor: false,
    role: 'menu'
};

const DropdownItem = ({className, danger, ...props}) => (
    <button
        type="button"
        role="menuitem"
        className={classNames(styles.item, className, {[styles.itemDanger]: danger})}
        {...props}
    />
);

DropdownItem.propTypes = {
    className: PropTypes.string,
    danger: PropTypes.bool
};

DropdownItem.defaultProps = {
    danger: false
};

const DropdownOption = ({children, selected, ...props}) => (
    <DropdownItem
        {...props}
        aria-selected={selected}
        role="option"
    >
        <span className={styles.optionContent}>{children}</span>
        <span className={styles.check}>
            {selected ? (
                <Check
                    aria-hidden="true"
                    size={14}
                />
            ) : null}
        </span>
    </DropdownItem>
);

DropdownOption.propTypes = {
    children: PropTypes.node,
    selected: PropTypes.bool
};

DropdownOption.defaultProps = {
    selected: false
};

export {DropdownItem, DropdownOption};
export default Dropdown;
