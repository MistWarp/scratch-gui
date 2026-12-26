import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
import PropTypes from 'prop-types';
import React, {useEffect, useRef, useState} from 'react';
import {ArrowUpRight} from 'lucide-react';
import SECTIONS, {sectionOfPage} from '../site-sections.js';
import RollingDice from './RollingDice.jsx';
import SectionLink from './SectionLink.jsx';
import styles from './SectionNav.module.css';

const SectionNav = ({active}) => {
    const {text: communityText} = useCommunityText();
    const navRef = useRef(null);
    const [rolling, setRolling] = useState(false);
    const section = sectionOfPage(active);
    useEffect(() => {
        const nav = navRef.current;
        const current = nav && nav.querySelector('[aria-current="page"]');
        if (!current || nav.scrollWidth <= nav.clientWidth) return;
        nav.scrollLeft = current.offsetLeft - nav.offsetLeft - ((nav.clientWidth - current.offsetWidth) / 2);
    }, [active]);
    return (
        <nav
            className={styles.nav}
            ref={navRef}
            aria-label={communityText('{section} pages', {section: communityText(section.label)})}
        >
            {section.pages.map(page => {
                const isDice = page.key === 'random';
                return (
                    <SectionLink
                        aria-current={active === page.key ? 'page' : null}
                        className={active === page.key ? styles.active : styles.link}
                        key={page.key}
                        onPointerEnter={isDice ? () => setRolling(true) : null}
                        onPointerLeave={isDice ? () => setRolling(false) : null}
                        page={page}
                    >
                        {isDice ? (
                            <RollingDice
                                rolling={rolling}
                                size={16}
                            />
                        ) : <page.icon size={16} aria-hidden="true" />}
                        {communityText(page.label)}
                        {page.external ? <ArrowUpRight size={14} aria-hidden="true" /> : null}
                    </SectionLink>
                );
            })}
        </nav>
    );
};

SectionNav.propTypes = {
    active: PropTypes.oneOf(SECTIONS.flatMap(section => section.pages.map(page => page.key))).isRequired
};

export default SectionNav;
