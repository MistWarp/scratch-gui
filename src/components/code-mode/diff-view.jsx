/* eslint-disable react/jsx-no-bind */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import {GitCompare, X} from 'lucide-react';

import {lineDiff} from '../../lib/line-diff.js';
import styles from './workbench.css';

const DiffView = ({beforeLabel, afterLabel, onClose, sections, title, closeLabel}) => (
    <div
        className={styles.diffView}
        role="region"
        aria-label={title}
    >
        <div className={styles.diffHeader}>
            <GitCompare size={14} />
            <h3 className={styles.diffTitle}>{title}</h3>
            <span className={styles.diffLegend}>
                <span className={styles.diffLegendRemoved}>{beforeLabel}</span>
                <span className={styles.diffLegendAdded}>{afterLabel}</span>
            </span>
            {onClose ? (
                <button
                    aria-label={closeLabel}
                    className={styles.iconButton}
                    title={closeLabel}
                    type="button"
                    onClick={onClose}
                >
                    <X size={14} />
                </button>
            ) : null}
        </div>
        <div className={styles.diffBody}>
            {sections.map(section => (
                <section
                    className={styles.diffSection}
                    key={section.key}
                >
                    {section.label ? <div className={styles.diffSectionLabel}>{section.label}</div> : null}
                    <pre className={styles.diffLines}>
                        {lineDiff(section.before, section.after).map((row, index) => (
                            <div
                                className={classNames(styles.diffLine, {
                                    [styles.diffAdded]: row.type === 'added',
                                    [styles.diffRemoved]: row.type === 'removed'
                                })}
                                key={index}
                            >
                                <span className={styles.diffMark}>
                                    {row.type === 'added' ? '+' : row.type === 'removed' ? '-' : ' '}
                                </span>
                                {row.text}
                            </div>
                        ))}
                    </pre>
                    {section.actions && section.actions.length ? (
                        <div className={styles.diffActions}>
                            {section.actions.map(action => {
                                const Icon = action.icon;
                                return (
                                    <button
                                        className={action.primary ? styles.primaryButton : styles.secondaryButton}
                                        key={action.label}
                                        type="button"
                                        onClick={() => action.onClick()}
                                    >
                                        {Icon ? <Icon size={14} /> : null}
                                        <span>{action.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    ) : null}
                </section>
            ))}
        </div>
    </div>
);

DiffView.propTypes = {
    afterLabel: PropTypes.string.isRequired,
    beforeLabel: PropTypes.string.isRequired,
    closeLabel: PropTypes.string,
    sections: PropTypes.arrayOf(PropTypes.shape({
        actions: PropTypes.arrayOf(PropTypes.shape({
            icon: PropTypes.elementType,
            label: PropTypes.string.isRequired,
            onClick: PropTypes.func.isRequired,
            primary: PropTypes.bool
        })),
        after: PropTypes.string,
        before: PropTypes.string,
        key: PropTypes.string.isRequired,
        label: PropTypes.string
    })).isRequired,
    title: PropTypes.string.isRequired,
    onClose: PropTypes.func
};

export {lineDiff};
export default DiffView;
