/* eslint-disable max-len */
import React, {useEffect, useState} from 'react';
import PropTypes from 'prop-types';
import {BarChart3, CalendarCheck, Check, ExternalLink, FileSpreadsheet, Film, Gamepad2, HardDrive, Heart, Link2, ListChecks, Palette, Plus, RotateCcw, Server, Users, X} from 'lucide-react';
import {Link} from 'react-router-dom';
import api, {editorUrl} from '../api';
import {getCommunityLocale} from '../locale.js';
import {formatBytes} from '../../lib/utils/bytes.js';
import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
import {useUser} from '../UserContext.jsx';
import Button from '../components/ui/Button.jsx';
import SectionHeading from '../components/ui/SectionHeading.jsx';
import StatusMessage from '../components/ui/StatusMessage.jsx';
import UnderlineTabs from '../components/UnderlineTabs.jsx';
import {tabPanelProps} from '../components/SectionTabs.jsx';
import useBenefitCatalog, {iconSource} from '../components/perks/useBenefitCatalog.js';
import PerkScript from '../components/perks/PerkScript.jsx';
import PerkToys from '../components/perks/PerkToys.jsx';
import StampCard from '../components/perks/StampCard.jsx';
import PowerPicker from '../components/perks/PowerPicker.jsx';
import {TIERS, tierStyle} from '../components/perks/tiers.js';
import styles from './PaidPerks.module.css';

const LITE_CREDITS = 20;
const PRICES = {Plus: '£1.75/month', Pro: '£5.75/month'};

const binarySize = value => formatBytes(value);
const decimalSize = value => formatBytes(value, {decimal: true});
const unbrokenSize = value => decimalSize(value).replace(' ', '\u00a0');
const count = value => value.toLocaleString(getCommunityLocale());

const MISTWARP_ROWS = [
    ['Projects', 'maxProjects', count, 'tools'],
    ['Spaces', 'maxSpaces', count, 'tools'],
    ['Releases per project', 'maxProjectReleases', count, 'tools'],
    ['Live collaboration room size', 'maxCollabUsers', (value, text) => text('{count} people', {count: value}), 'tools'],
    ['Deleted project recovery', 'recoveryDays', (value, text) => text('{count} days', {count: value}), 'tools'],
    ['Creator analytics history', 'analyticsDays', (value, text) => (value === 0 ? text('All time') : text('{count} days', {count: value})), 'tools'],
    ['Advanced analytics and CSV exports', 'advancedAnalytics', String, 'tools'],
    [text => text('Animated GIF thumbnails'), 'thumbnailSeconds', (value, text) => text('{count} seconds', {count: value}), 'tools'],
    ['Custom project branding', 'customProjectBranding', String, 'tools'],
    ['Custom project URLs', 'vanityProjectUrls', String, 'tools'],
    // Rotur's one allowance, which projects share with Rotur's other apps.
    ['Rotur storage, shared with your other Rotur apps', 'storageBytes', decimalSize, 'storage', 'rotur'],
    ['Total project assets', 'maxProjectAssetsBytes', binarySize, 'storage'],
    ['Largest project asset', 'maxProjectAssetBytes', binarySize, 'storage'],
    ['Project save storage', 'gameSaveStorageBytes', decimalSize, 'games'],
    ['Project inventory items', 'maxGameInventoryItems', count, 'games']
];

const BenefitIcon = ({icon}) => {
    const source = iconSource(icon);
    if (!source) return null;
    if (source.startsWith('https://')) {
        return <img className={styles.benefitIcon} alt="" referrerPolicy="no-referrer" src={source} />;
    }
    return <span className={styles.benefitIcon} aria-hidden="true" style={{maskImage: `url("${source}")`}} />;
};

BenefitIcon.propTypes = {icon: PropTypes.string};

const Cell = ({value, format}) => {
    const {text: communityText} = useCommunityText();
    if (typeof value === 'boolean') {
        return value ?
            <Check className={styles.included} aria-label={communityText('Included')} size={17} /> :
            <X className={styles.excluded} aria-label={communityText('Not included')} size={17} />;
    }
    if (typeof value === 'undefined' || value === null) return null;
    return format ? format(value, communityText) : String(value);
};

const Comparison = ({plans, rows, selected, source}) => {
    const {text: communityText} = useCommunityText();
    return (<div className={styles.tableWrap}>
        <table>
            <thead><tr><th scope="col">{communityText('Benefit')}</th>{TIERS.map(tier => <th scope="col" key={tier} className={tier === selected ? styles.picked : null}>{tier}</th>)}</tr></thead>
            <tbody>{rows.map(([label, key, format, , rowSource, perk]) => (
                <tr key={key}>
                    <th scope="row"><BenefitIcon icon={perk?.icon} />{typeof label === 'function' ? label(communityText) : communityText(label)}</th>
                    {TIERS.map(tier => {
                        const plan = plans.find(item => item.tier === tier);
                        return <td key={tier} className={tier === selected ? styles.picked : null}><Cell format={format} value={perk ? perk.values[TIERS.indexOf(tier)] : plan?.[rowSource || source]?.[key]} /></td>;
                    })}
                </tr>
            ))}</tbody>
        </table>
    </div>);
};

Cell.propTypes = {
    value: PropTypes.oneOfType([PropTypes.bool, PropTypes.number, PropTypes.string]),
    format: PropTypes.func
};

Comparison.propTypes = {
    plans: PropTypes.arrayOf(PropTypes.object).isRequired,
    rows: PropTypes.arrayOf(PropTypes.array).isRequired,
    selected: PropTypes.oneOf(TIERS).isRequired,
    source: PropTypes.string.isRequired
};

const PaidPerks = () => {
    const {text: communityText, rich: communityRich} = useCommunityText();
    const {user, login} = useUser();
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const groups = useBenefitCatalog();
    const [pickedGroup, setComparison] = useState('tools');
    const group = groups?.find(item => item.id === pickedGroup) || groups?.[0];
    const comparison = group?.id || pickedGroup;
    const [picked, setPicked] = useState(null);
    const [previous, setPrevious] = useState(null);

    useEffect(() => {
        let active = true;
        api.perks().then(result => active && setData(result)).catch(e => active && setError(e.message));
        return () => {
            active = false;
        };
    }, [user?.username, user?.subscription]);

    if (error) return <main className={styles.status}><StatusMessage error>{error}</StatusMessage></main>;
    if (!data) return <main className={styles.status}><StatusMessage>{communityText('Loading membership benefits…')}</StatusMessage></main>;

    const currentTier = data.current?.tier || 'Free';
    const plans = (data.plans || []).map(plan => ({
        ...plan,
        mistwarp: {
            ...plan.mistwarp,
            thumbnailSeconds: plan.mistwarp.customProjectBranding && (plan.mistwarp.vanityProjectUrls ? 15 : 5)
        }
    }));
    const freePlan = plans.find(plan => plan.tier === 'Free');
    const litePlan = plans.find(plan => plan.tier === 'Lite');
    const dailyCredits = freePlan?.rotur?.dailyCreditMultiplier;
    const showLiteFree = dailyCredits > 0 && Boolean(litePlan?.rotur?.storageBytes) &&
        TIERS.indexOf(currentTier) <= TIERS.indexOf('Lite');
    const selected = picked || (currentTier === 'Free' ? 'Plus' : currentTier);
    const pick = tier => {
        setPrevious(selected);
        setPicked(tier);
    };
    const selectedPlan = plans.find(plan => plan.tier === selected) || freePlan;
    if (!selectedPlan) return <main className={styles.status}><StatusMessage error>{communityText('Membership benefits are not available right now.')}</StatusMessage></main>;
    const claimDays = dailyCredits > 0 ? Math.ceil(LITE_CREDITS / dailyCredits) : 0;
    const priceOf = tier => {
        if (tier === 'Free') return communityText('Always free');
        if (tier === 'Lite') return communityText('{count, plural, one {# credit/month} other {# credits/month}}', {count: LITE_CREDITS});
        return PRICES[tier];
    };
    const joinButton = tier => (tier === 'Free' ? (
        <Button as="a" href={editorUrl()} className={styles.join}><Plus size={16} />{communityText('Start creating')}</Button>
    ) : (
        <Button as="a" href="https://rotur.dev/membership?source=mistwarp" target="_blank" rel="noopener noreferrer" className={styles.join}>
            <ExternalLink size={16} />{communityText('View {tier} on Rotur', {tier})}
        </Button>
    ));
    const rows = group ? group.perks.map(perk => [perk.label, perk.id, null, group.id, null, perk]) :
        MISTWARP_ROWS.filter(([, , , section]) => section === comparison);
    const planDescriptions = {
        Free: communityText('Start creating and find your community.'),
        Lite: showLiteFree ?
            communityRich('{free}, or pay with credits you already have.', {free: <a href="#lite-free">{communityText('Free with daily credits')}</a>}) :
            communityText('Support MistWarp with Rotur credits.'),
        Plus: communityText('Get more insight and make your projects your own.'),
        Pro: communityText('More flexibility for an established creator.')
    };
    return (
        <div><main style={tierStyle(selected)}>
            <section className={styles.hero}>
                <div className={styles.wash} style={tierStyle(previous || selected)} />
                <div key={`wash-${selected}`} className={`${styles.wash} ${previous ? styles.fresh : ''}`} />
                <div className={styles.heroInner}>
                    <div className={styles.pitch}>
                        <h1>{communityText('Power up your projects')}</h1>
                        <p>{communityText('Creating on MistWarp is free. A Rotur membership gives you more room and more tools, and helps keep the servers on.')}</p>
                        <PowerPicker value={selected} onChange={pick} />
                        <div className={styles.buy}>
                            <strong key={selected}>{priceOf(selected)}</strong>
                            {joinButton(selected)}
                        </div>
                    </div>
                    <PerkScript plan={selectedPlan} />
                </div>
            </section>

            <div className={styles.page}>
                <section aria-labelledby="perks-toys-title">
                    <div className={styles.toysHeading}>
                        <h2 id="perks-toys-title" className={styles.title}><Gamepad2 size={34} aria-hidden="true" />{communityText('Play with the perks')}</h2>
                        <div className={styles.levels} role="group" aria-label={communityText('Pick a power level')}>
                            {TIERS.map(tier => (
                                <button key={tier} type="button" aria-pressed={tier === selected} onClick={() => pick(tier)}>{tier}</button>
                            ))}
                        </div>
                    </div>
                    <PerkToys plan={selectedPlan} plans={plans} />
                </section>

                {showLiteFree ? (
                    <section id="lite-free" className={styles.liteFree} aria-labelledby="lite-free-title" style={tierStyle('Lite')}>
                        <div className={styles.liteCopy}>
                            <h2 id="lite-free-title" className={styles.title}><CalendarCheck size={34} aria-hidden="true" />{communityText('Get Lite free by showing up')}</h2>
                            <p>
                                {communityText('Claim your free Rotur credit once a day from your wallet. At {daily, plural, one {# credit} other {# credits}} a day, {days, plural, one {# day} other {# days}} of claims pays for a month of Lite, which raises your Rotur storage from {free} to {lite}.', {
                                    daily: dailyCredits,
                                    days: claimDays,
                                    lite: unbrokenSize(litePlan.rotur.storageBytes),
                                    free: unbrokenSize(freePlan.rotur.storageBytes)
                                })}
                            </p>
                            <p className={styles.liteNote}>
                                {communityText('Lite renews from your credits each month until you cancel. If you have fewer than {count, plural, one {# credit} other {# credits}} when it renews, you go back to Free and can get Lite again once you have enough.', {count: LITE_CREDITS})}
                            </p>
                            <div className={styles.liteActions}>
                                <Button as={Link} to="/wallet" className={styles.join}><CalendarCheck size={16} />{communityText('Claim daily credits')}</Button>
                                <Button as="a" href="https://rotur.dev/membership?source=mistwarp" target="_blank" rel="noopener noreferrer" className={styles.quiet}><ExternalLink size={16} />{communityText('Get Lite with credits')}</Button>
                            </div>
                        </div>
                        <StampCard days={claimDays} />
                    </section>
                ) : null}

                <section id="memberships" className={styles.section} aria-labelledby="perks-plans-title">
                    <div className={styles.sectionHeading}>
                        <h2 id="perks-plans-title" className={styles.title}><Heart size={34} aria-hidden="true" />{communityText('Choose how you support MistWarp')}</h2>
                        {user ? null : <Button onClick={login}>{communityText('Sign in to view your membership')}</Button>}
                    </div>
                    <div className={styles.plans}>
                        {plans.map((plan, index) => {
                            const isCurrent = Boolean(user) && plan.tier === currentTier;
                            return (
                                <article className={styles.plan} key={plan.tier} style={{...tierStyle(plan.tier), '--step': index}}>
                                    <div className={styles.planTitle}>
                                        <h3>{plan.tier}</h3>
                                        {isCurrent ? <span>{communityText('Your membership')}</span> : plan.tier === 'Plus' ? <span>{communityText('Recommended')}</span> : null}
                                    </div>
                                    <strong>{priceOf(plan.tier)}</strong>
                                    <p>{planDescriptions[plan.tier]}</p>
                                    <ul>
                                        {plan.tier === 'Free' ? <li><Users size={16} />{communityText('Create, share, and join the community')}</li> : null}
                                        {groups ? groups.flatMap(item => item.perks).map(perk => {
                                            const value = perk.values[TIERS.indexOf(plan.tier)];
                                            if (!perk.card || !value) return null;
                                            return (
                                                <li key={perk.id}>
                                                    {perk.icon ? <BenefitIcon icon={perk.icon} /> : <Check size={16} />}
                                                    {communityText(perk.card, {value: value === true ? '' : value})}
                                                </li>
                                            );
                                        }) : (
                                            <>
                                                {plan.mistwarp.maxCollabUsers ? <li><Users size={16} />{communityText('Up to {count} people in a live collaboration room', {count: plan.mistwarp.maxCollabUsers})}</li> : null}
                                                <li><HardDrive size={16} />{communityText('{size} of Rotur storage', {size: unbrokenSize(plan.rotur.storageBytes)})}</li>
                                                <li><RotateCcw size={16} />{communityText('{count} days to undo a deletion', {count: plan.mistwarp.recoveryDays})}</li>
                                                <li><BarChart3 size={16} />{plan.mistwarp.analyticsDays === 0 ? communityText('All-time analytics history') : communityText('{count} days of analytics history', {count: plan.mistwarp.analyticsDays})}</li>
                                                {plan.mistwarp.advancedAnalytics ? <li><FileSpreadsheet size={16} />{communityText('Advanced analytics and CSV exports')}</li> : null}
                                                {plan.mistwarp.thumbnailSeconds ? <li><Film size={16} />{communityText('Animated GIF thumbnails up to {count} seconds', {count: plan.mistwarp.thumbnailSeconds})}</li> : null}
                                                {plan.mistwarp.customProjectBranding ? <li><Palette size={16} />{communityText('Custom project branding')}</li> : null}
                                                {plan.mistwarp.vanityProjectUrls ? <li><Link2 size={16} />{communityText('Custom project URLs')}</li> : null}
                                            </>
                                        )}
                                    </ul>
                                    {joinButton(plan.tier)}
                                </article>
                            );
                        })}
                    </div>
                    <p className={styles.note}>{communityText('Prices are monthly. Rotur shows the billing options and payment terms before you join.')}</p>
                </section>

                <section className={styles.section}>
                    <SectionHeading icon={ListChecks} title={communityText('Compare the details')} />
                    <UnderlineTabs
                        items={groups ? groups.map(item => ({key: item.id, label: communityText(item.title)})) : [{key: 'tools', label: communityText('Creator tools')}, {key: 'storage', label: communityText('Storage')}, {key: 'games', label: communityText('Projects')}]}
                        value={comparison}
                        onChange={setComparison}
                        ariaLabel={communityText('Membership comparison')}
                        idPrefix="perks-compare"
                    />
                    <div {...tabPanelProps('perks-compare', comparison)}>
                        <Comparison plans={plans} rows={rows} selected={selected} source="mistwarp" />
                        {comparison === 'storage' ? <p className={styles.note}>{communityText('Storage covers every project you own, including its assets, version history and anything in the trash. Deleting a project and emptying it from the trash frees its space.')}</p> : null}
                    </div>
                </section>

                <section className={styles.section}>
                    <SectionHeading icon={Server} title={communityText('Help keep MistWarp running')} />
                    <div className={styles.support}>
                        <p>{communityText('Keeping projects available has an ongoing cost, including storing older work. Memberships help cover storage, hosting, and the work of maintaining MistWarp. Projects do not expire just because they are old or their creator is inactive.')}</p>
                        <p>{communityText('Rotur runs MistWarp, so support goes through your Rotur membership. Use the same Rotur account here to receive your benefits. You do not need a separate MistWarp subscription.')}</p>
                    </div>
                </section>
            </div>
        </main></div>
    );
};

export {MISTWARP_ROWS};
export default PaidPerks;
