import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import {Link} from 'react-router-dom';
import {MoreHorizontal} from 'lucide-react';
import ProjectThumbnail from './ProjectThumbnail.jsx';
import Dropdown from '../../components/dropdown/dropdown.jsx';
import styles from './StuffRow.module.css';

// One line of a My Stuff list: a small cover, the title over a line of plain
// words about it, then anything quiet at the end and the row's menu. Lists
// of projects, saved games and the trash all use it, like the groups list.
const StuffRowView = ({
    checked, dimmed, menu, menuLabel, meta, onCheck, project, selecting, title, to, trailing
}) => (
    <li className={classNames(styles.row, {[styles.dimmed]: dimmed, [styles.checked]: selecting && checked})}>
        {selecting ? (
            <label className={styles.check}>
                <input
                    type="checkbox"
                    checked={checked}
                    onChange={event => onCheck(event.target.checked)}
                    aria-label={typeof title === 'string' ? title : null}
                />
            </label>
        ) : null}
        {to ? (
            <Link
                to={to}
                className={styles.thumb}
                tabIndex={-1}
                aria-hidden="true"
            >
                <ProjectThumbnail project={project} fallbackClassName={styles.fallback} lazy />
            </Link>
        ) : (
            <span className={styles.thumb} aria-hidden="true">
                <ProjectThumbnail project={project} fallbackClassName={styles.fallback} lazy />
            </span>
        )}
        <span className={styles.text}>
            {to ? (
                <Link to={to} className={styles.title}>{title}</Link>
            ) : (
                <span className={styles.title}>{title}</span>
            )}
            {meta ? <span className={styles.meta}>{meta}</span> : null}
        </span>
        {trailing ? <span className={styles.trailing}>{trailing}</span> : null}
        {menu ? (
            <Dropdown
                menuClassName={styles.menu}
                renderTrigger={({open, toggle}) => (
                    <button
                        type="button"
                        className={styles.more}
                        aria-label={menuLabel}
                        title={menuLabel}
                        aria-expanded={open}
                        aria-haspopup="menu"
                        disabled={dimmed}
                        onClick={toggle}
                    ><MoreHorizontal size={18} aria-hidden="true" /></button>
                )}
            >
                {menu}
            </Dropdown>
        ) : null}
    </li>
);

const StuffRow = React.memo(StuffRowView);

StuffRow.propTypes = {
    checked: PropTypes.bool,
    dimmed: PropTypes.bool,
    menu: PropTypes.func,
    menuLabel: PropTypes.string,
    meta: PropTypes.node,
    onCheck: PropTypes.func,
    project: PropTypes.object.isRequired,
    selecting: PropTypes.bool,
    title: PropTypes.node.isRequired,
    to: PropTypes.string,
    trailing: PropTypes.node
};

StuffRow.defaultProps = {
    checked: false,
    dimmed: false,
    selecting: false,
    onCheck: () => {}
};

// Words joined into one meta line, skipping the empty ones.
const MetaLine = ({parts}) => {
    const shown = parts.filter(Boolean);
    return (
        <React.Fragment>
            {shown.map((part, index) => (
                <React.Fragment key={index}>
                    {index ? <span className={styles.dot} aria-hidden="true">·</span> : null}
                    {part}
                </React.Fragment>
            ))}
        </React.Fragment>
    );
};

MetaLine.propTypes = {
    parts: PropTypes.arrayOf(PropTypes.node).isRequired
};

const StuffList = ({children, busy, className}) => (
    <ul
        className={classNames(styles.list, {[styles.busy]: busy}, className)}
        aria-busy={busy || null}
    >{children}</ul>
);

StuffList.propTypes = {
    busy: PropTypes.bool,
    children: PropTypes.node,
    className: PropTypes.string
};

export {MetaLine, StuffList};
export default StuffRow;
