import PropTypes from 'prop-types';
import React, {useEffect, useRef, useState} from 'react';
import {Link} from 'react-router-dom';
import {CalendarCheck, Coins, Wallet} from 'lucide-react';

import {allowWallet, claimDailyCredits, getDailyWait, getWallet} from '../../lib/rotur/wallet.js';
import {useCommunityIntl} from '../i18n.jsx';
import {getCommunityLocale} from '../locale.js';
import Button from './ui/Button.jsx';
import styles from './ShopBalance.module.css';

const HOUR_MS = 60 * 60 * 1000;

const ShopBalance = ({username, refresh}) => {
    const {text} = useCommunityIntl();
    const [wallet, setWallet] = useState(null);
    const [attempt, setAttempt] = useState(0);
    const [readyAt, setReadyAt] = useState(0);
    const [now, setNow] = useState(Date.now());
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const viewer = useRef(username);
    viewer.current = username;

    useEffect(() => {
        setWallet(null);
        setReadyAt(0);
        setMessage('');
        setBusy(false);
    }, [username]);

    useEffect(() => {
        if (!username) return () => {};
        let stale = false;
        getWallet()
            .then(data => !stale && setWallet(data))
            .catch(() => !stale && setWallet({allowed: false, hidden: true, balance: null}));
        return () => {
            stale = true;
        };
    }, [username, attempt, refresh]);

    useEffect(() => {
        if (!username) return () => {};
        let stale = false;
        getDailyWait()
            .then(wait => !stale && setReadyAt(wait > 0 ? Date.now() + wait : 0))
            .catch(() => {});
        return () => {
            stale = true;
        };
    }, [username]);

    useEffect(() => {
        if (readyAt <= Date.now()) return () => {};
        setNow(Date.now());
        const timer = setInterval(() => setNow(Date.now()), 60000);
        return () => clearInterval(timer);
    }, [readyAt]);

    if (!username) return null;

    const run = async task => {
        if (busy) return;
        const context = viewer.current;
        setBusy(true);
        setMessage('');
        try {
            await task(context);
        } catch (e) {
            if (viewer.current === context) setMessage(text('Could not reach Rotur. Try again.'));
        } finally {
            if (viewer.current === context) setBusy(false);
        }
    };

    const claim = () => run(async context => {
        const result = await claimDailyCredits();
        if (viewer.current !== context) return;
        if (result.claimed) {
            setMessage(text('Daily credits claimed.'));
            setReadyAt(Date.now() + (24 * HOUR_MS));
            setAttempt(value => value + 1);
        } else if (result.denied) {
            setMessage(text('MistWarp needs your permission on Rotur to claim daily credits.'));
        } else {
            setReadyAt(result.waitMs > 0 ? Date.now() + result.waitMs : 0);
        }
    });

    const allow = () => run(async context => {
        if (await allowWallet() && viewer.current === context) setAttempt(value => value + 1);
    });

    const wait = readyAt - now;
    const waitHours = wait > 0 ? Math.ceil(wait / HOUR_MS) : 0;
    let balance = <span className={styles.value}>{'…'}</span>;
    if (wallet && wallet.allowed) {
        balance = (
            <span className={styles.value}>
                {text('{value1} credits', {value1: wallet.balance.toLocaleString(getCommunityLocale())})}
            </span>
        );
    } else if (wallet && !wallet.hidden) {
        balance = (
            <Button size="small" onClick={allow} disabled={busy}>
                <Coins size={15} />{text('Show my balance')}
            </Button>
        );
    } else if (wallet) {
        balance = null;
    }

    return (
        <section className={styles.bar} aria-label={text('Your credits')}>
            <span className={styles.icon}><Coins size={20} aria-hidden="true" /></span>
            <div className={styles.text}>
                <span className={styles.label}>{text('Your credits')}</span>
                {balance}
                {message ? <span className={styles.message} role="status">{message}</span> : null}
            </div>
            <div className={styles.actions}>
                <Button
                    variant="primary"
                    onClick={claim}
                    busy={busy}
                    busyLabel={text('Claiming…')}
                    disabled={waitHours > 0}
                >
                    <CalendarCheck size={16} />
                    {waitHours > 0 ?
                        text('Claim again in {value1}h', {value1: waitHours}) :
                        text('Claim daily credits')}
                </Button>
                <Button as={Link} to="/wallet">
                    <Wallet size={16} />{text('Wallet')}
                </Button>
            </div>
        </section>
    );
};

ShopBalance.propTypes = {
    refresh: PropTypes.number,
    username: PropTypes.string
};

export default ShopBalance;
