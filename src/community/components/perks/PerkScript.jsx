import PropTypes from 'prop-types';
import React, {useEffect, useState} from 'react';
import {
    BarChart3, Crown, FileSpreadsheet, Flag, FolderPlus, HardDrive, History, Link2, Palette, RotateCcw
} from 'lucide-react';
import logo from '../../assets/mistwarp-logo.png';
import {formatBytes} from '../../../lib/utils/bytes.js';
import {useCommunityIntl} from '../../i18n.jsx';
import {getCommunityLocale} from '../../locale.js';
import Confetti from '../Confetti.jsx';
import styles from './PerkScript.module.css';

const STEP_MS = 230;

const planBlocks = ({mistwarp, rotur}, communityText, communityRich) => {
    const value = content => <b key={content} className={styles.value}>{content}</b>;
    const days = count => value(communityText('{count} days', {count}));
    return [
        {
            key: 'projects',
            icon: FolderPlus,
            tone: styles.motion,
            label: communityRich('make up to {count} projects', {
                count: value(mistwarp.maxProjects.toLocaleString(getCommunityLocale()))
            })
        },
        {
            key: 'storage',
            icon: HardDrive,
            tone: styles.variables,
            label: communityRich('fill up {size} of storage', {
                size: value(formatBytes(rotur.storageBytes, {decimal: true}))
            })
        },
        {
            key: 'recovery',
            icon: RotateCcw,
            tone: styles.operators,
            label: communityRich('rescue deleted projects for {days}', {days: days(mistwarp.recoveryDays)})
        },
        {
            key: 'analytics',
            icon: BarChart3,
            tone: styles.looks,
            label: communityRich('look back over {days} of analytics', {
                days: mistwarp.analyticsDays === 0 ? value(communityText('All time')) : days(mistwarp.analyticsDays)
            })
        },
        mistwarp.historyCheckpoints && {
            key: 'checkpoints',
            icon: History,
            tone: styles.sensing,
            label: communityText('name my history checkpoints')
        },
        mistwarp.customProjectBranding && {
            key: 'branding',
            icon: Palette,
            tone: styles.custom,
            label: communityText('paint projects in my own colours')
        },
        mistwarp.advancedAnalytics && {
            key: 'csv',
            icon: FileSpreadsheet,
            tone: styles.pen,
            label: communityText('export analytics as CSV')
        },
        mistwarp.vanityProjectUrls && {
            key: 'url',
            icon: Link2,
            tone: styles.control,
            label: communityText('claim a custom project URL')
        }
    ].filter(Boolean);
};

const PerkScript = ({plan}) => {
    const {text: communityText, rich: communityRich} = useCommunityIntl();
    const [step, setStep] = useState(-1);
    const [burst, setBurst] = useState(0);
    const blocks = planBlocks(plan, communityText, communityRich);
    const running = step >= 0;

    useEffect(() => setStep(-1), [plan.tier]);

    useEffect(() => {
        if (step < 0) return;
        const timer = setTimeout(() => {
            if (step < blocks.length) {
                setStep(step + 1);
            } else {
                setStep(-1);
                setBurst(current => current + 1);
            }
        }, STEP_MS);
        return () => clearTimeout(timer);
    }, [step, blocks.length]);

    return (
        <div className={styles.script}>
            <Confetti burst={burst} />
            <div className={`${styles.sprite} ${running ? styles.dancing : ''}`} aria-hidden="true">
                <div key={plan.tier} className={styles.hop}>
                    {plan.tier === 'Pro' ? <Crown className={styles.crown} size={52} /> : null}
                    <img src={logo} alt="" />
                </div>
            </div>
            <div className={`${styles.block} ${styles.hat} ${step === 0 ? styles.active : ''}`}>
                <span>
                    {communityRich('when {flag} clicked with {tier}', {
                        flag: (
                            <button
                                key="flag"
                                type="button"
                                className={styles.flag}
                                aria-label={communityText('Run the script')}
                                onClick={() => setStep(0)}
                            ><Flag size={20} /></button>
                        ),
                        tier: <b key={plan.tier} className={styles.value}>{plan.tier}</b>
                    })}
                </span>
            </div>
            <ul className={styles.stack} aria-label={communityText('What you get with {tier}', {tier: plan.tier})}>
                {blocks.map(({key, icon: Icon, tone, label}, index) => (
                    <li
                        key={key}
                        className={`${styles.block} ${tone} ${step === index + 1 ? styles.active : ''}`}
                        style={{'--index': index, 'zIndex': blocks.length - index}}
                    >
                        <Icon size={18} aria-hidden="true" />
                        <span>{label}</span>
                    </li>
                ))}
            </ul>
        </div>
    );
};

PerkScript.propTypes = {
    plan: PropTypes.shape({
        tier: PropTypes.string.isRequired,
        mistwarp: PropTypes.object.isRequired,
        rotur: PropTypes.object.isRequired
    }).isRequired
};

export default PerkScript;
