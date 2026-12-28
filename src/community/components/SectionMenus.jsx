import PropTypes from 'prop-types';
import React, {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {Link, useLocation} from 'react-router-dom';
import {ArrowUpRight, ChevronDown} from 'lucide-react';
import {useCommunityIntl} from '../i18n.jsx';
import {menuSections as SECTIONS, currentPage, currentSection} from '../site-sections.js';
import useEscape from '../use-escape.js';
import RollingDice from './RollingDice.jsx';
import SectionLink from './SectionLink.jsx';
import SectionPreview from './SectionPreview.jsx';
import styles from './SectionMenus.module.css';

const OPEN_DELAY = 90;
const CLOSE_DELAY = 180;
const LIST_WIDTH = 334;
const PREVIEW_WIDTH = 232;
const EDGE = 8;

const placePanel = ({left, width}, panelWidth, nav) => {
    const start = nav.getBoundingClientRect().left;
    const wanted = getComputedStyle(nav).direction === 'rtl' ? left + width - panelWidth : left;
    const furthest = document.documentElement.clientWidth - EDGE - panelWidth - start;
    return Math.max(EDGE - start, Math.min(wanted, furthest));
};

const SectionMenus = ({ariaLabel}) => {
    const {text} = useCommunityIntl();
    const {pathname, search} = useLocation();
    const page = currentPage(pathname, search);
    const active = currentSection(pathname, search);
    const [open, setOpen] = useState(null);
    const [focusFirst, setFocusFirst] = useState(false);
    const [row, setRow] = useState(-1);
    const [empty, setEmpty] = useState({});
    const [place, setPlace] = useState(null);
    const navRef = useRef(null);
    const panelRef = useRef(null);
    const triggers = useRef({});
    const rows = useRef([]);
    const timer = useRef(null);
    const pointer = useRef('mouse');

    const section = SECTIONS.find(entry => entry.key === open) || null;
    const marked = open || active;
    const panelWidth = LIST_WIDTH + (open && !empty[open] ? PREVIEW_WIDTH : 0);

    const show = useCallback(key => {
        clearTimeout(timer.current);
        setRow(-1);
        setEmpty({});
        setOpen(key);
    }, []);
    const later = (key, delay) => {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => show(key), delay);
    };
    const close = useCallback(() => show(null), [show]);

    useEffect(() => () => clearTimeout(timer.current), []);
    useEffect(close, [close, pathname, search]);

    useEscape(open ? () => {
        const inside = panelRef.current && panelRef.current.contains(document.activeElement);
        if (inside) triggers.current[open].focus();
        close();
    } : null);

    useEffect(() => {
        if (!open) return () => {};
        const closeOutside = event => {
            if (!navRef.current.contains(event.target)) close();
        };
        document.addEventListener('pointerdown', closeOutside);
        return () => document.removeEventListener('pointerdown', closeOutside);
    }, [close, open]);

    useLayoutEffect(() => {
        const measure = () => {
            const trigger = triggers.current[marked];
            if (!trigger) {
                setPlace(null);
                return;
            }
            const spot = {left: trigger.parentElement.offsetLeft, width: trigger.offsetWidth};
            setPlace({...spot, panel: placePanel(spot, panelWidth, navRef.current)});
        };
        measure();
        if (typeof ResizeObserver !== 'function') return () => {};
        const observer = new ResizeObserver(measure);
        observer.observe(navRef.current);
        observer.observe(document.documentElement);
        return () => observer.disconnect();
    }, [marked, panelWidth]);

    useEffect(() => {
        if (!open || !focusFirst || !rows.current[0]) return;
        setFocusFirst(false);
        rows.current[0].focus();
    }, [focusFirst, open, place]);

    const openWithKeyboard = key => {
        setFocusFirst(true);
        show(key);
    };

    const markEmpty = useCallback(key => setEmpty(current => ({...current, [key]: true})), []);

    const moveFocus = event => {
        const step = {ArrowDown: 1, ArrowUp: -1}[event.key];
        const at = rows.current.indexOf(document.activeElement);
        if (!step || at < 0) return;
        event.preventDefault();
        const count = section.pages.length;
        rows.current[(at + step + count) % count].focus();
    };

    const current = section ? section.pages.findIndex(entry => entry.key === page) : -1;
    const highlighted = row >= 0 ? row : current;

    return (
        <nav
            aria-label={ariaLabel}
            className={styles.nav}
            onBlur={event => {
                if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close();
            }}
            onPointerEnter={() => open && clearTimeout(timer.current)}
            onPointerLeave={event => event.pointerType === 'mouse' && later(null, CLOSE_DELAY)}
            ref={navRef}
        >
            <span
                aria-hidden="true"
                className={styles.glide}
                hidden={!place}
                style={place ? {transform: `translateX(${place.left}px)`, width: place.width} : null}
            />
            {SECTIONS.map(entry => (
                <div
                    className={styles.item}
                    key={entry.key}
                    onPointerEnter={event => event.pointerType === 'mouse' && later(entry.key, OPEN_DELAY)}
                    onPointerLeave={() => clearTimeout(timer.current)}
                >
                    <Link
                        aria-current={active === entry.key ? 'page' : null}
                        className={styles.trigger}
                        onClick={event => {
                            const touched = pointer.current !== 'mouse';
                            pointer.current = 'mouse';
                            if (touched && open !== entry.key) {
                                event.preventDefault();
                                show(entry.key);
                            } else {
                                close();
                            }
                        }}
                        onKeyDown={event => {
                            if (event.key !== 'ArrowDown') return;
                            event.preventDefault();
                            openWithKeyboard(entry.key);
                        }}
                        onPointerDown={event => {
                            pointer.current = event.pointerType || 'mouse';
                        }}
                        ref={element => {
                            triggers.current[entry.key] = element;
                        }}
                        to={entry.to}
                    >
                        <entry.icon size={18} aria-hidden="true" />
                        <span>{text(entry.label)}</span>
                    </Link>
                    <button
                        aria-controls={open === entry.key ? 'mw-section-menu' : null}
                        aria-expanded={open === entry.key}
                        aria-label={text('{section} menu', {section: text(entry.label)})}
                        className={styles.toggle}
                        onClick={() => (open === entry.key ? close() : openWithKeyboard(entry.key))}
                        type="button"
                    ><ChevronDown size={16} aria-hidden="true" /></button>
                </div>
            ))}
            {section && place ? (
                <div
                    className={styles.panel}
                    id="mw-section-menu"
                    onKeyDown={moveFocus}
                    ref={panelRef}
                    style={{
                        'transform': `translateX(${place.panel}px)`,
                        'width': panelWidth,
                        '--rows': section.pages.length
                    }}
                >
                    <div className={styles.surface}>
                        <div
                            className={styles.content}
                            key={section.key}
                        >
                            <ul
                                className={styles.list}
                                onPointerLeave={() => setRow(-1)}
                            >
                                <li
                                    aria-hidden="true"
                                    className={styles.highlight}
                                    data-visible={highlighted >= 0}
                                    style={{'--at': Math.max(highlighted, 0)}}
                                />
                                {section.pages.map((entry, index) => (
                                    <li key={entry.key}>
                                        <SectionLink
                                            aria-current={entry.key === page ? 'page' : null}
                                            className={styles.row}
                                            onClick={() => {
                                                if (entry.key === 'updates') triggers.current[open].focus();
                                                close();
                                            }}
                                            onFocus={() => setRow(index)}
                                            onPointerEnter={() => setRow(index)}
                                            page={entry}
                                            ref={element => {
                                                rows.current[index] = element;
                                            }}
                                        >
                                            {entry.key === 'random' ? (
                                                <RollingDice
                                                    rolling={row === index}
                                                    size={20}
                                                />
                                            ) : <entry.icon size={20} aria-hidden="true" />}
                                            <span className={styles.rowText}>
                                                <span className={styles.label}>{text(entry.label)}</span>
                                                <span className={styles.hint}>{text(entry.hint)}</span>
                                            </span>
                                            {entry.external ? (
                                                <ArrowUpRight
                                                    aria-hidden="true"
                                                    className={styles.leaves}
                                                    size={16}
                                                />
                                            ) : null}
                                        </SectionLink>
                                    </li>
                                ))}
                            </ul>
                            {empty[section.key] ? null : (
                                <SectionPreview
                                    onEmpty={markEmpty}
                                    onSelect={close}
                                    section={section.key}
                                />
                            )}
                        </div>
                    </div>
                </div>
            ) : null}
        </nav>
    );
};

SectionMenus.propTypes = {ariaLabel: PropTypes.string.isRequired};

export default SectionMenus;
