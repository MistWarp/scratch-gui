import PropTypes from 'prop-types';
import React from 'react';
import {useLocation} from 'react-router-dom';
import {useCommunityIntl} from '../i18n.jsx';
import {menuSections as SECTIONS, currentPage} from '../site-sections.js';
import SectionLink from './SectionLink.jsx';
import Modal from './ui/Modal.jsx';
import styles from './BrowseSheet.module.css';

const BrowseSheet = ({onClose}) => {
    const {text} = useCommunityIntl();
    const {pathname, search} = useLocation();
    const page = currentPage(pathname, search);
    return (
        <Modal
            onClose={onClose}
            title={text('Browse MistWarp')}
        >
            <nav
                aria-label={text('Browse MistWarp')}
                className={styles.sections}
            >
                {SECTIONS.map(section => (
                    <section
                        aria-labelledby={`browse-${section.key}`}
                        key={section.key}
                    >
                        <h2
                            className={styles.heading}
                            id={`browse-${section.key}`}
                        >{text(section.label)}</h2>
                        <ul className={styles.pages}>
                            {section.pages.map(entry => (
                                <li key={entry.key}>
                                    <SectionLink
                                        aria-current={entry.key === page ? 'page' : null}
                                        className={styles.page}
                                        onClick={onClose}
                                        page={entry}
                                    >
                                        <entry.icon size={20} aria-hidden="true" />
                                        <span>{text(entry.label)}</span>
                                    </SectionLink>
                                </li>
                            ))}
                        </ul>
                    </section>
                ))}
            </nav>
        </Modal>
    );
};

BrowseSheet.propTypes = {onClose: PropTypes.func.isRequired};

export default BrowseSheet;
