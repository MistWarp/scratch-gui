import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
import React, {useEffect, useState} from 'react';
import {Link} from 'react-router-dom';
import {
    BarChart3, ChevronRight, Crown, FolderPlus, HardDrive, Link2, Palette, PartyPopper, RotateCcw
} from 'lucide-react';
import {useUser} from '../UserContext.jsx';
import {formatBytes} from '../format';
import {watchTier} from '../tier-watch.js';
import Confetti from './Confetti.jsx';
import TierMascot from './perks/TierMascot.jsx';
import {tierStyle} from './perks/tiers.js';
import Modal from './ui/Modal.jsx';
import Button from './ui/Button.jsx';
import styles from './UpgradeCelebration.module.css';

const PROJECTS = '/mystuff?section=projects';

const newThings = ({mistwarp = {}, rotur = {}}, communityText) => [
    mistwarp.vanityProjectUrls && {
        icon: Link2,
        to: PROJECTS,
        title: communityText('Claim a custom project URL'),
        detail: communityText('Open a project, then set its URL in Details.')
    },
    mistwarp.customProjectBranding && {
        icon: Palette,
        to: PROJECTS,
        title: communityText('Brand a project'),
        detail: communityText('Give it an accent colour and a tagline.')
    },
    mistwarp.advancedAnalytics && {
        icon: BarChart3,
        to: PROJECTS,
        title: communityText('Dig into your analytics'),
        detail: mistwarp.analyticsDays === 0 ?
            communityText('See your whole view history and export it as CSV.') :
            communityText('Export up to {count} days of views as CSV.', {count: mistwarp.analyticsDays})
    },
    !mistwarp.advancedAnalytics && mistwarp.maxProjects && {
        icon: FolderPlus,
        to: PROJECTS,
        title: communityText('Make more projects'),
        detail: communityText('You now have room for {count} of them.', {count: mistwarp.maxProjects})
    },
    rotur.storageBytes && {
        icon: HardDrive,
        to: '/mystuff?section=uploads',
        title: communityText('Fill up {size} of storage', {size: formatBytes(rotur.storageBytes, {decimal: true})}),
        detail: communityText('It is shared with your other Rotur apps.')
    },
    mistwarp.recoveryDays && {
        icon: RotateCcw,
        to: '/mystuff?section=trash',
        title: communityText('Take back a deletion'),
        detail: communityText('Deleted projects now wait {count} days in your Trash.', {count: mistwarp.recoveryDays})
    }
].filter(Boolean);

const UpgradeCelebration = () => {
    const {text: communityText} = useCommunityText();
    const {user, setSubscription} = useUser();
    const [celebration, setCelebration] = useState(null);
    const username = user?.username;

    useEffect(() => {
        if (!username) return () => {};
        return watchTier(username, ({current, upgraded, acknowledge}) => {
            setSubscription(current.tier);
            if (upgraded) setCelebration({perks: current, acknowledge});
        });
    }, [username]);

    if (!celebration) return null;
    const {perks} = celebration;
    const close = () => {
        celebration.acknowledge();
        setCelebration(null);
    };

    return (
        <Modal
            className={styles.modal}
            icon={PartyPopper}
            title={communityText('Congratulations, {name}!', {name: username})}
            onClose={close}
            actions={<>
                <Button as={Link} to="/perks" onClick={close}>
                    <Crown size={16} />{communityText('See all your perks')}
                </Button>
                <Button variant="primary" onClick={close}>
                    <PartyPopper size={16} />{communityText('Got it')}
                </Button>
            </>}
        >
            <Confetti burst={1} />
            <div className={styles.banner} style={tierStyle(perks.tier)}>
                <TierMascot className={styles.mascot} tier={perks.tier} dancing />
                <h2>{communityText('You have {tier}', {tier: perks.tier})}</h2>
            </div>
            <h3 className={styles.heading}>{communityText('Here is what you can do now')}</h3>
            <ul className={styles.list}>
                {newThings(perks, communityText).map(({icon: Icon, to, title, detail}, index) => (
                    <li key={title} style={{'--index': index}}>
                        <Link to={to} onClick={close}>
                            <Icon size={22} aria-hidden="true" />
                            <span><strong>{title}</strong>{detail}</span>
                            <ChevronRight size={18} aria-hidden="true" />
                        </Link>
                    </li>
                ))}
            </ul>
        </Modal>
    );
};

export default UpgradeCelebration;
