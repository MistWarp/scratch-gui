import PropTypes from 'prop-types';
import React from 'react';
import {Link} from 'react-router-dom';
import {MessageSquareText, Shirt} from 'lucide-react';

import {inShop, stillOf} from '../../modules/rotur-shop';
import {useCommunityIntl} from '../i18n.jsx';
import QuietLink from './ui/QuietLink.jsx';
import SectionHeading from './ui/SectionHeading.jsx';
import styles from './ProfileWearing.module.css';

const ProfileWearing = ({className, displayName, items}) => {
    const {text} = useCommunityIntl();
    const kinds = {
        overlay: text('Avatar overlay'),
        profile_overlay: text('Profile overlay'),
        background: text('Background'),
        wallpaper: text('Wallpaper'),
        typing_indicator: text('Typing indicator')
    };
    if (!items.length) return null;
    return (
        <section className={className} aria-labelledby="profile-wearing">
            <SectionHeading
                id="profile-wearing"
                icon={Shirt}
                title={text('Wearing')}
                actions={<QuietLink to="/shop">{text('Shop')}</QuietLink>}
            />
            <ul className={styles.list}>
                {items.map(item => {
                    const still = stillOf(item);
                    const phrase = item.type === 'typing_indicator' && item.typingText;
                    const row = (
                        <>
                            <span className={styles.preview} data-type={item.type}>
                                {still ? (
                                    <img src={still} alt="" loading="lazy" />
                                ) : <MessageSquareText size={18} aria-hidden="true" />}
                            </span>
                            <span className={styles.words}>
                                <strong>{phrase ? `${displayName} ${phrase}` : item.name}</strong>
                                <span>{kinds[item.type]}</span>
                            </span>
                        </>
                    );
                    const link = `/shop?item=${encodeURIComponent(item.id)}`;
                    return (
                        <li key={item.type}>
                            {inShop(item) ? (
                                <Link className={styles.row} to={link}>{row}</Link>
                            ) : <span className={styles.row}>{row}</span>}
                        </li>
                    );
                })}
            </ul>
        </section>
    );
};

ProfileWearing.propTypes = {
    className: PropTypes.string,
    displayName: PropTypes.string.isRequired,
    items: PropTypes.array.isRequired
};

export default ProfileWearing;
