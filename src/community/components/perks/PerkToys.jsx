/* eslint-disable max-len */
import PropTypes from 'prop-types';
import React, {useState} from 'react';
import {BarChart3, HardDrive, Link2, Palette, RotateCcw, Trash2} from 'lucide-react';
import {Link} from 'react-router-dom';
import logo from '../../assets/mistwarp-logo.png';
import {formatBytes} from '../../../lib/utils/bytes.js';
import {useCommunityIntl} from '../../i18n.jsx';
import Button from '../ui/Button.jsx';
import {tierStyle} from './tiers.js';
import styles from './PerkToys.module.css';

const BRAND_COLORS = ['#ff6680', '#ffab19', '#59c059', '#4c97ff', '#b07cff'];
const BAR_COUNT = 40;
const MAX_LOG_DAYS = 1000;
const BARS = Array.from({length: BAR_COUNT}, (_, index) => (
    Math.round(30 + (index * 0.9) + (18 * Math.sin(index * 1.7)) + (12 * Math.cos(index * 0.6)))
));

const slugify = title => title.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'my-project';

const visibleBars = days => (
    days === 0 ? BAR_COUNT : Math.round(BAR_COUNT * Math.log(days) / Math.log(MAX_LOG_DAYS))
);

const Toy = ({icon: Icon, title, children, className, copy, link, action, style}) => (
    <section className={`${styles.toy} ${className}`} style={style}>
        <h3><Icon size={26} aria-hidden="true" />{title}</h3>
        <p>{copy}</p>
        <div className={styles.play}>{children}</div>
        <Link className={styles.link} to={link}>{action}</Link>
    </section>
);

Toy.propTypes = {
    icon: PropTypes.elementType.isRequired,
    title: PropTypes.node.isRequired,
    children: PropTypes.node.isRequired,
    className: PropTypes.string.isRequired,
    copy: PropTypes.node.isRequired,
    link: PropTypes.string.isRequired,
    action: PropTypes.node.isRequired,
    style: PropTypes.object
};

const BrandingToy = () => {
    const {text: communityText} = useCommunityIntl();
    const [color, setColor] = useState(BRAND_COLORS[0]);
    const [title, setTitle] = useState(() => communityText('Star Garden'));
    const [tagline, setTagline] = useState(() => communityText('A little space to explore.'));
    return (
        <Toy
            icon={Palette}
            title={communityText('Make it look like yours')}
            copy={communityText('Pick a colour and write a tagline with Plus or Pro. Pro adds a custom URL. Go on, try it.')}
            link="/mystuff?section=projects"
            action={communityText('Choose a project to customise')}
            className={styles.branding}
            style={{'--brand': color}}
        >
            <div className={styles.project}>
                <div className={styles.art} aria-hidden="true"><img key={color} src={logo} alt="" /></div>
                <div className={styles.projectText}>
                    <strong>{title || communityText('Untitled')}</strong>
                    <span>{tagline}</span>
                    <code><Link2 size={14} aria-hidden="true" />{`mistwarp.org/p/${slugify(title)}`}</code>
                </div>
            </div>
            <div className={styles.controls}>
                <div className={styles.swatches} role="group" aria-label={communityText('Brand colour')}>
                    {BRAND_COLORS.map((swatch, index) => (
                        <button
                            key={swatch}
                            type="button"
                            aria-label={communityText('Colour {number}', {number: index + 1})}
                            aria-pressed={swatch === color}
                            style={{'--swatch': swatch}}
                            onClick={() => setColor(swatch)}
                        />
                    ))}
                </div>
                <label>
                    <span>{communityText('Project name')}</span>
                    <input value={title} maxLength={24} onChange={event => setTitle(event.target.value)} />
                </label>
                <label>
                    <span>{communityText('Tagline')}</span>
                    <input value={tagline} maxLength={48} onChange={event => setTagline(event.target.value)} />
                </label>
            </div>
        </Toy>
    );
};

const StorageToy = ({plan, plans}) => {
    const {text: communityText} = useCommunityIntl();
    const biggest = Math.max(...plans.map(item => item.rotur.storageBytes));
    const selected = plan.rotur.storageBytes;
    return (
        <Toy
            icon={HardDrive}
            title={communityText('Take up more room')}
            copy={communityText('One storage allowance covers your projects and your other Rotur apps. These squares are to scale.')}
            link="/mystuff?section=uploads"
            action={communityText('View your storage')}
            className={styles.storage}
        >
            <div className={styles.squares}>
                {[...plans].reverse().map(item => {
                    const size = item.rotur.storageBytes;
                    return (
                        <div
                            key={item.tier}
                            className={size <= selected ? styles.filled : null}
                            style={{...tierStyle(item.tier), '--side': `${Math.sqrt(size / biggest) * 100}%`}}
                        >
                            <span>{formatBytes(size, {decimal: true})}</span>
                        </div>
                    );
                })}
            </div>
        </Toy>
    );
};

const RecoveryToy = ({plan, plans}) => {
    const {text: communityText} = useCommunityIntl();
    const [deleted, setDeleted] = useState(false);
    const days = plan.mistwarp.recoveryDays;
    const longest = Math.max(...plans.map(item => item.mistwarp.recoveryDays));
    return (
        <Toy
            icon={Trash2}
            title={communityText('Delete now, panic later')}
            copy={communityText('Deleted projects wait in your Trash. Every dot is one more day to change your mind.')}
            link="/mystuff?section=trash"
            action={communityText('Open your Trash')}
            className={styles.recovery}
        >
            <div className={styles.bin}>
                <div className={`${styles.tile} ${deleted ? styles.binned : ''}`} aria-hidden="true">
                    <img src={logo} alt="" />
                </div>
                <Trash2 className={deleted ? styles.gulp : null} size={72} aria-hidden="true" />
                <Button onClick={() => setDeleted(current => !current)}>
                    {deleted ? <RotateCcw size={16} /> : <Trash2 size={16} />}
                    {deleted ? communityText('Restore') : communityText('Delete')}
                </Button>
            </div>
            <div className={styles.dots} aria-hidden="true">
                {Array.from({length: longest}, (_, index) => (
                    <i
                        key={index}
                        className={index < days ? styles.day : null}
                        style={{'--index': index}}
                    />
                ))}
            </div>
            <strong className={styles.readout}>{communityText('{count} days to undo a deletion', {count: days})}</strong>
        </Toy>
    );
};

const AnalyticsToy = ({plan}) => {
    const {text: communityText} = useCommunityIntl();
    const days = plan.mistwarp.analyticsDays;
    const hidden = BAR_COUNT - visibleBars(days);
    return (
        <Toy
            icon={BarChart3}
            title={communityText('See further back')}
            copy={communityText('Follow views, hearts, library saves and playtime. A higher power level uncovers more history, and Plus and Pro can export it as CSV.')}
            link="/mystuff?section=projects"
            action={communityText('Choose a project to view analytics')}
            className={styles.analytics}
        >
            <div className={styles.chart} aria-hidden="true">
                {BARS.map((height, index) => (
                    <i
                        key={index}
                        className={index >= hidden ? styles.uncovered : null}
                        style={{'--height': height / 100, '--index': BAR_COUNT - index}}
                    />
                ))}
            </div>
            <strong className={styles.readout}>
                {days === 0 ?
                    communityText('All-time analytics history') :
                    communityText('{count} days of analytics history', {count: days})}
            </strong>
        </Toy>
    );
};

const PerkToys = ({plan, plans}) => (
    <div className={styles.toys}>
        <BrandingToy />
        <StorageToy plan={plan} plans={plans} />
        <RecoveryToy plan={plan} plans={plans} />
        <AnalyticsToy plan={plan} />
    </div>
);

const planShape = PropTypes.shape({
    tier: PropTypes.string.isRequired,
    mistwarp: PropTypes.object.isRequired,
    rotur: PropTypes.object.isRequired
});

StorageToy.propTypes = {plan: planShape.isRequired, plans: PropTypes.arrayOf(planShape).isRequired};
RecoveryToy.propTypes = {plan: planShape.isRequired, plans: PropTypes.arrayOf(planShape).isRequired};
AnalyticsToy.propTypes = {plan: planShape.isRequired};
PerkToys.propTypes = {plan: planShape.isRequired, plans: PropTypes.arrayOf(planShape).isRequired};

export default PerkToys;
