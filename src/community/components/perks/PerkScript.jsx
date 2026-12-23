import PropTypes from 'prop-types';
import React, {useEffect, useRef, useState} from 'react';
import {Flag} from 'lucide-react';
import {formatBytes} from '../../../lib/utils/bytes.js';
import {useCommunityIntl} from '../../i18n.jsx';
import Confetti from '../Confetti.jsx';
import TierMascot from './TierMascot.jsx';
import styles from './PerkScript.module.css';

const STEP_MS = 230;
const RTL_TEXT = /[\u0590-\u08ff]/;

let scratchblocksPromise = null;
const loadScratchblocks = () => {
    if (!scratchblocksPromise) {
        scratchblocksPromise = import('scratchblocks').then(module => module.default || module);
        scratchblocksPromise.catch(() => {
            scratchblocksPromise = null;
        });
    }
    return scratchblocksPromise;
};

const perkScript = ({tier, mistwarp, rotur}, communityText) => [
    `${communityText('when {flag} clicked', {flag: '@greenFlag'})} :: events hat`,
    `${communityText('set {variable} to {value}', {
        variable: `[${communityText('power level')} v]`,
        value: `[${tier}]`
    })} :: variables`,
    `${communityText('make up to {count} projects', {count: `(${mistwarp.maxProjects})`})} :: motion`,
    `${communityText('fill up {size} of storage', {
        size: `[${formatBytes(rotur.storageBytes, {decimal: true})}]`
    })} :: sensing`,
    `${communityText('if {condition} then', {
        condition: `<${communityText('project deleted?')} :: sensing>`
    })} {\n${communityText('keep it safe for {count} days', {
        count: `(${mistwarp.recoveryDays})`
    })} :: operators\n} :: control`,
    mistwarp.analyticsDays === 0 ?
        `${communityText('look back over every day of analytics')} :: looks` :
        `${communityText('look back over {count} days of analytics', {
            count: `(${mistwarp.analyticsDays})`
        })} :: looks`,
    mistwarp.customProjectBranding &&
        `${communityText('paint my project {colour}', {colour: '[#ff6680]'})} :: pen`,
    mistwarp.advancedAnalytics &&
        `${communityText('export analytics as {format}', {format: '[CSV v]'})} :: list`,
    mistwarp.vanityProjectUrls &&
        `${communityText('set project URL to {url}', {url: '[/p/star-garden]'})} :: custom`
].filter(Boolean);

const markRtl = node => {
    if (node.info) node.info.isRTL = true;
    (node.scripts || node.blocks || node.children || []).forEach(markRtl);
};

const topLevelBlocks = canvas => Array.from(canvas.querySelectorAll('svg > g > g > g'));

const PerkScript = ({plan}) => {
    const {text: communityText} = useCommunityIntl();
    const canvas = useRef(null);
    const [step, setStep] = useState(-1);
    const [burst, setBurst] = useState(0);
    const lines = perkScript(plan, communityText);
    const source = lines.join('\n');
    const running = step >= 0;
    const run = () => setStep(0);

    useEffect(() => {
        let active = true;
        setStep(-1);
        loadScratchblocks().then(scratchblocks => {
            if (!active || !canvas.current) return;
            const script = scratchblocks.parse(source, {languages: ['en']});
            if (RTL_TEXT.test(source)) markRtl(script);
            const svg = scratchblocks.render(script, {style: 'scratch3', scale: 1});
            svg.setAttribute('viewBox', `0 0 ${svg.getAttribute('width')} ${svg.getAttribute('height')}`);
            canvas.current.replaceChildren(svg);
            topLevelBlocks(canvas.current).forEach((block, index) => {
                block.classList.add(styles.block);
                block.style.setProperty('--index', index);
            });
        })
            .catch(() => {});
        return () => {
            active = false;
        };
    }, [source]);

    useEffect(() => {
        topLevelBlocks(canvas.current).forEach((block, index) => {
            block.classList.toggle(styles.active, index === step);
        });
        if (step < 0) return;
        const timer = setTimeout(() => {
            if (step < lines.length - 1) {
                setStep(step + 1);
            } else {
                setStep(-1);
                setBurst(current => current + 1);
            }
        }, STEP_MS);
        return () => clearTimeout(timer);
    }, [step, lines.length]);

    return (
        <div className={styles.script}>
            <Confetti burst={burst} />
            <TierMascot className={styles.mascot} tier={plan.tier} dancing={running} />
            <div className={styles.workspace}>
                <button type="button" className={styles.run} onClick={run}>
                    <Flag size={20} aria-hidden="true" />{communityText('Run the script')}
                </button>
                <div
                    ref={canvas}
                    className={styles.canvas}
                    role="img"
                    aria-label={communityText('A Scratch script that shows what you get with {tier}', {
                        tier: plan.tier
                    })}
                    onClick={run}
                />
            </div>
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
