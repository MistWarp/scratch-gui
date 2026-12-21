import PropTypes from 'prop-types';
import React from 'react';
import {ExternalLink, LogIn, PawPrint} from 'lucide-react';
import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
import {pounceUrl} from '../claw-posts.js';
import {pouncesLeftText, usePounceQuota} from '../pounce-quota.js';
import {useUser} from '../UserContext.jsx';
import Button from './ui/Button.jsx';
import SectionHeading from './ui/SectionHeading.jsx';
import styles from './ClawSidebar.module.css';

const SignedOutSidebar = () => {
    const {text: communityText} = useCommunityText();
    const {login} = useUser();
    return (
        <aside className={styles.sidebar} aria-label={communityText('Pounces')}>
            <SectionHeading as="h2" icon={PawPrint} title={communityText('Pounces')} />
            <p className={styles.help}>
                {communityText('Sign in to like, reply and pounce. A pounce helps a post you like reach more people.')}
            </p>
            <Button variant="primary" className={styles.signIn} onClick={login}>
                <LogIn size={16} />
                {communityText('Sign in with Rotur')}
            </Button>
        </aside>
    );
};

const ClawSidebar = ({user}) => {
    const {text: communityText} = useCommunityText();
    const quota = usePounceQuota(user ? user.username : '');
    if (!user) return <SignedOutSidebar />;
    const links = [
        {href: pounceUrl('/settings/for-you'), label: communityText('For You settings')},
        {href: pounceUrl('/promotions'), label: communityText('Your promotions')},
        {href: pounceUrl('/creator'), label: communityText('Creator dashboard')},
        {href: pounceUrl('/stats'), label: communityText('Your post stats')}
    ];
    if (!quota) return null;
    return (
        <aside className={styles.sidebar} aria-label={communityText('Pounces')}>
            <SectionHeading as="h2" icon={PawPrint} title={communityText('Pounces')} />
            <p className={styles.left}>
                {pouncesLeftText(quota, communityText)}
            </p>
            <p className={styles.help}>
                {communityText('Everyone gets {value1} pounces a day. Pounce a post to help more people see it.', {
                    value1: quota.daily
                })}
            </p>
            {quota.price ? (
                <p className={styles.help}>
                    {communityText(
                        'You can buy more on pounce for {value1, plural, one {# credit} other {# credits}} each.',
                        {value1: quota.price}
                    )}
                </p>
            ) : null}
            <p className={styles.help}>
                {communityText('For You settings, promotions and creator earnings are on pounce, the claw app.')}
            </p>
            <ul className={styles.links}>
                {links.map(link => (
                    <li key={link.href}>
                        <a href={link.href} target="_blank" rel="noopener noreferrer">
                            {link.label}
                            <ExternalLink size={13} aria-hidden="true" />
                        </a>
                    </li>
                ))}
            </ul>
        </aside>
    );
};

ClawSidebar.propTypes = {
    user: PropTypes.shape({username: PropTypes.string.isRequired})
};

export default ClawSidebar;
