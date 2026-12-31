import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {useLocation, useNavigate, useSearchParams} from 'react-router-dom';
import {
    CircleUser, Clock, Contact, ExternalLink, IdCard, Image, MessageSquareText, Shirt, ShoppingBag, Star, Wallpaper
} from 'lucide-react';

import {
    coverItem, fetchStorefront, fetchWardrobe, isWearing, itemPageUrl, mainType, openCheckout, shopLayout, stillOf
} from '../../modules/rotur-shop';
import {ensureScopes} from '../../lib/rotur/client.js';
import {getRoturToken} from '../../lib/rotur/identity.js';
import {useCommunityIntl} from '../i18n.jsx';
import {getCommunityLocale} from '../locale.js';
import {formatDate} from '../format';
import useShopViewer from '../use-shop-viewer.js';
import {useUser} from '../UserContext.jsx';
import Button from '../components/ui/Button.jsx';
import CardGrid from '../components/ui/CardGrid.jsx';
import Modal from '../components/ui/Modal.jsx';
import Notice from '../components/ui/Notice.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import SectionHeading from '../components/ui/SectionHeading.jsx';
import StatusMessage from '../components/ui/StatusMessage.jsx';
import Toast from '../components/ui/Toast.jsx';
import ShopBalance from '../components/ShopBalance.jsx';
import ShopPreview, {ShopItemStage, useLivePreview} from '../components/ShopPreview.jsx';
import styles from './Shop.module.css';

const ROTUR_STORE = 'https://rotur.dev/store';
const VIEW_SCOPE = 'cosmetics:view';

const TYPE_ICONS = {
    overlay: CircleUser,
    profile_overlay: IdCard,
    background: Image,
    wallpaper: Wallpaper,
    nameplate: Contact,
    typing_indicator: MessageSquareText
};

const checkoutHost = () => ({
    origin: window.location.origin,
    open: (url, name, features) => window.open(url, name, features),
    addEventListener: (type, listener) => window.addEventListener(type, listener),
    removeEventListener: (type, listener) => window.removeEventListener(type, listener),
    setInterval: (handler, ms) => window.setInterval(handler, ms),
    clearInterval: handle => window.clearInterval(handle)
});

const useTypeLabels = () => {
    const {text} = useCommunityIntl();
    return {
        overlay: text('Avatar overlays'),
        profile_overlay: text('Profile overlays'),
        background: text('Backgrounds'),
        wallpaper: text('Wallpapers'),
        nameplate: text('Nameplates'),
        typing_indicator: text('Typing indicators')
    };
};

const usePlaces = () => {
    const {text} = useCommunityIntl();
    return {
        overlay: text('Around your avatar, on MistWarp and across Rotur.'),
        profile_overlay: text('Over your profile, on MistWarp and across Rotur.'),
        background: text('Behind your profile, on MistWarp and across Rotur.'),
        wallpaper: text('Behind your whole profile page, on MistWarp and rotur.dev.'),
        nameplate: text('Behind your name in member lists and direct messages in originChats.'),
        typing_indicator: text('Beside your name while you type in Rotur chat apps like originChats.')
    };
};

const ItemCard = ({item, owned, wearing, onOpen, viewer, wide}) => {
    const {text} = useCommunityIntl();
    const {live, handlers} = useLivePreview();
    const price = item.viewerPrice === 0 ?
        text('Free') :
        text('{value1} credits', {value1: item.viewerPrice.toLocaleString(getCommunityLocale())});
    let state = price;
    if (wearing) state = text('Wearing');
    else if (owned) state = text('Owned');
    else if (item.status === 'sold_out') state = text('Sold out');
    else if (item.status === 'upcoming') state = text('Coming soon');
    return (
        <li>
            <button type="button" className={styles.card} onClick={() => onOpen(item.id)} {...handlers}>
                <ShopPreview item={item} live={live} viewer={viewer} wide={wide} />
                <span className={styles.cardName}>{item.name}</span>
                <span className={owned || wearing ? styles.cardOwned : styles.cardMeta}>{state}</span>
            </button>
        </li>
    );
};

const ItemGrid = ({items, wardrobe, onOpen, viewer}) => (
    <CardGrid as="ul" min={150} className={styles.grid}>
        {items.map(item => (
            <ItemCard
                key={item.id}
                item={item}
                owned={Boolean(wardrobe && wardrobe.owned.has(item.id))}
                wearing={isWearing(wardrobe, item.id)}
                onOpen={onOpen}
                viewer={viewer}
                wide={items.every(other => other.type === 'typing_indicator' || other.type === 'nameplate')}
            />
        ))}
    </CardGrid>
);

const Lead = ({collection, children}) => {
    const {text} = useCommunityIntl();
    const cover = coverItem(collection);
    const still = cover ? stillOf(cover) : '';
    let when = '';
    if (collection.status === 'upcoming' && collection.availableFrom) {
        when = text('Opens {value1}', {value1: formatDate(collection.availableFrom)});
    } else if (collection.availableUntil) {
        when = text('Available until {value1}', {value1: formatDate(collection.availableUntil)});
    }
    return (
        <section className={styles.lead} aria-labelledby="shop-lead">
            <div className={styles.leadBanner}>
                {still ? <img className={styles.leadArt} src={still} alt="" /> : null}
                <div className={styles.leadText}>
                    <h2 id="shop-lead" className={styles.leadTitle}>
                        <Star size={20} aria-hidden="true" />
                        <span>{collection.name}</span>
                    </h2>
                    {collection.description ? <p className={styles.leadDescription}>{collection.description}</p> : null}
                    {when ? (
                        <p className={styles.leadWhen}><Clock size={14} aria-hidden="true" />{when}</p>
                    ) : null}
                </div>
            </div>
            {children}
        </section>
    );
};

const ItemDialog = ({item, owned, wearing, onClose, onCheckout, opening, blocked, viewer}) => {
    const {text} = useCommunityIntl();
    const typeLabels = useTypeLabels();
    const places = usePlaces();
    const locale = getCommunityLocale();
    const credits = value => (value === 0 ?
        text('Free') :
        text('{value1} credits', {value1: value.toLocaleString(locale)}));
    const memberPrices = item.viewerPrice === item.price && item.price > 0 &&
        typeof item.memberPrice === 'number' && item.memberPrice < item.price;
    let plans = '';
    if (memberPrices) {
        plans = typeof item.proPrice === 'number' && item.proPrice < item.memberPrice ?
            text('{value1} with Plus, {value2} with Pro', {
                value1: item.memberPrice.toLocaleString(locale),
                value2: item.proPrice.toLocaleString(locale)
            }) :
            text('{value1} with Plus', {value1: item.memberPrice.toLocaleString(locale)});
    }
    const available = item.status === 'available';
    let note = text('This item is not on sale any more.');
    if (available || owned) {
        note = text('You confirm on rotur.dev in its own window. It stays on your Rotur account.');
    } else if (item.status === 'upcoming') {
        note = text('This item is not on sale yet.');
    }
    let action = null;
    if (wearing) {
        action = <Button variant="primary" disabled><Shirt size={16} />{text('You are wearing this')}</Button>;
    } else if (owned) {
        action = (
            <Button variant="primary" onClick={onCheckout} busy={opening} busyLabel={text('Waiting for rotur.dev…')}>
                <Shirt size={16} />{text('Wear it on rotur.dev')}
            </Button>
        );
    } else if (available) {
        action = (
            <Button variant="primary" onClick={onCheckout} busy={opening} busyLabel={text('Waiting for rotur.dev…')}>
                <ShoppingBag size={16} />{text('Buy on rotur.dev')}
            </Button>
        );
    }
    return (
        <Modal
            title={item.name}
            icon={TYPE_ICONS[item.type]}
            onClose={onClose}
            className={styles.dialog}
        >
            <div className={styles.dialogLayout}>
                <ShopItemStage item={item} viewer={viewer} />
                <div className={styles.dialogDetails}>
                    {item.description ? <p className={styles.dialogDescription}>{item.description}</p> : null}
                    <dl className={styles.facts}>
                        <div>
                            <dt>{text('Price')}</dt>
                            <dd>
                                {credits(item.viewerPrice)}
                                {plans ? <span className={styles.memberPrice}>{plans}</span> : null}
                            </dd>
                        </div>
                        <div>
                            <dt>{text('Kind')}</dt>
                            <dd>{typeLabels[item.type]}</dd>
                        </div>
                        {item.creator ? (
                            <div>
                                <dt>{text('Made by')}</dt>
                                <dd>{item.creator}</dd>
                            </div>
                        ) : null}
                        {item.stock > 0 && typeof item.remaining === 'number' ? (
                            <div>
                                <dt>{text('Left')}</dt>
                                <dd>{item.remaining.toLocaleString(locale)}</dd>
                            </div>
                        ) : null}
                        <div className={styles.place}>
                            <dt>{text('Where it shows')}</dt>
                            <dd>{places[item.type]}</dd>
                        </div>
                    </dl>
                    {action ? <div className={styles.dialogAction}>{action}</div> : null}
                    <p className={styles.dialogNote}>{note}</p>
                    {blocked ? (
                        <Notice variant="error">
                            {/* eslint-disable-next-line max-len */}
                            {text('Your browser blocked the rotur.dev window. Allow pop-ups for MistWarp and try again.')}
                        </Notice>
                    ) : null}
                    <a
                        className={styles.dialogLink}
                        href={itemPageUrl(item.id)}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        {text('See it on rotur.dev')}<ExternalLink size={14} aria-hidden="true" />
                    </a>
                </div>
            </div>
        </Modal>
    );
};

const Shop = () => {
    const {text} = useCommunityIntl();
    const typeLabels = useTypeLabels();
    const {user} = useUser();
    const username = (user && user.username) || '';
    const viewer = useShopViewer(username);
    const [searchParams, setSearchParams] = useSearchParams();
    const location = useLocation();
    const navigate = useNavigate();
    const [storefront, setStorefront] = useState(null);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [wardrobe, setWardrobe] = useState(null);
    const [recent, setRecent] = useState(() => ({bought: new Set(), worn: new Map()}));
    const [canSeeOwned, setCanSeeOwned] = useState(null);
    const [allowing, setAllowing] = useState(false);
    const [opening, setOpening] = useState(false);
    const [blocked, setBlocked] = useState(false);
    const [toast, setToast] = useState('');
    const [spent, setSpent] = useState(0);
    const checkout = useRef(null);
    const currentName = useRef(username);
    currentName.current = username;

    useEffect(() => {
        let stale = false;
        setFailed(false);
        fetchStorefront(getRoturToken() || null)
            .then(data => !stale && setStorefront(data))
            .catch(() => !stale && setFailed(true));
        return () => {
            stale = true;
        };
    }, [attempt, username]);

    const loadWardrobe = useCallback(async () => {
        const context = currentName.current;
        if (!context) {
            setWardrobe(null);
            setCanSeeOwned(null);
            return;
        }
        const allowed = await ensureScopes([VIEW_SCOPE]);
        if (currentName.current !== context) return;
        setCanSeeOwned(allowed);
        const token = getRoturToken();
        if (!allowed || !token) {
            setWardrobe(null);
            return;
        }
        try {
            const next = await fetchWardrobe(token);
            if (currentName.current !== context) return;
            setWardrobe(next);
            setRecent(current => ({bought: current.bought, worn: new Map()}));
        } catch (e) {
            if (currentName.current === context) setWardrobe(null);
        }
    }, []);

    useEffect(() => {
        setRecent({bought: new Set(), worn: new Map()});
        loadWardrobe();
    }, [username, loadWardrobe]);

    useEffect(() => () => {
        if (checkout.current) checkout.current.stop();
    }, []);

    const layout = useMemo(() => (storefront ? shopLayout(storefront) : null), [storefront]);
    const items = useMemo(() => {
        const byId = new Map();
        if (!storefront) return byId;
        for (const collection of storefront.collections) {
            for (const item of collection.items) byId.set(item.id, item);
        }
        for (const item of storefront.individuals) byId.set(item.id, item);
        return byId;
    }, [storefront]);

    const known = useMemo(() => {
        const owned = new Set(recent.bought);
        if (storefront) for (const id of storefront.owned) owned.add(id);
        if (wardrobe) for (const id of wardrobe.owned) owned.add(id);
        const wearing = new Map(wardrobe ? wardrobe.wearing : []);
        for (const [type, id] of recent.worn) wearing.set(type, id);
        return username ? {owned, wearing} : null;
    }, [recent, storefront, wardrobe, username]);

    const openId = searchParams.get('item') || '';
    const openItem = items.get(openId) || null;
    const setOpenId = id => {
        setBlocked(false);
        if (!id && location.state && location.state.shopItem) {
            navigate(-1);
            return;
        }
        const params = new URLSearchParams(searchParams);
        if (id) params.set('item', id);
        else params.delete('item');
        setSearchParams(params, id ? {state: {shopItem: true}} : {replace: true});
    };

    const allow = async () => {
        setAllowing(true);
        try {
            if (await ensureScopes([VIEW_SCOPE], {prompt: true})) await loadWardrobe();
        } finally {
            setAllowing(false);
        }
    };

    const startCheckout = item => {
        if (checkout.current) checkout.current.stop();
        setBlocked(false);
        const opened = openCheckout(item.id, {
            onResult: result => {
                const target = items.get(result.id) || item;
                if (result.status === 'bought') {
                    setRecent(current => ({bought: new Set([...current.bought, result.id]), worn: current.worn}));
                    setToast(text('{value1} is yours.', {value1: target.name}));
                    setSpent(value => value + 1);
                } else {
                    setRecent(current => ({
                        bought: new Set([...current.bought, result.id]),
                        worn: new Map([...current.worn, [target.type, result.id]])
                    }));
                    setToast(text('You are now wearing {value1}.', {value1: target.name}));
                }
                loadWardrobe();
            },
            onClosed: () => {
                checkout.current = null;
                setOpening(false);
                loadWardrobe();
            }
        }, checkoutHost());
        if (!opened) {
            setBlocked(true);
            return;
        }
        checkout.current = opened;
        setOpening(true);
    };

    const gridProps = {wardrobe: known, onOpen: setOpenId, viewer};

    let body;
    if (failed) {
        body = (
            <StatusMessage error onRetry={() => setAttempt(value => value + 1)}>
                {text('Could not load the shop from Rotur.')}
            </StatusMessage>
        );
    } else if (!layout) {
        body = <StatusMessage />;
    } else {
        body = (
            <div className={styles.sections}>
                {layout.lead ? (
                    <Lead collection={layout.lead}>
                        {layout.lead.items.length ? <ItemGrid items={layout.lead.items} {...gridProps} /> : null}
                    </Lead>
                ) : null}
                {layout.shelves.map(collection => (
                    <section key={collection.id} aria-labelledby={`shop-${collection.id}`}>
                        <SectionHeading
                            id={`shop-${collection.id}`}
                            as="h2"
                            icon={TYPE_ICONS[mainType(collection)] || Shirt}
                            title={collection.name}
                            lead={collection.description || null}
                            count={collection.items.length}
                        />
                        <ItemGrid items={collection.items} {...gridProps} />
                    </section>
                ))}
                {layout.groups.map(group => (
                    <section key={group.type} aria-labelledby={`shop-type-${group.type}`}>
                        <SectionHeading
                            id={`shop-type-${group.type}`}
                            as="h2"
                            icon={TYPE_ICONS[group.type]}
                            title={typeLabels[group.type]}
                            count={group.items.length}
                        />
                        <ItemGrid items={group.items} {...gridProps} />
                    </section>
                ))}
            </div>
        );
    }

    return (
        <main className={styles.page}>
            <PageHeader
                icon={ShoppingBag}
                title={text('Shop')}
                // eslint-disable-next-line max-len
                lead={text('Overlays, backgrounds and more for your Rotur profile. You buy on rotur.dev, and what you wear follows you across Rotur.')}
                actions={(
                    <Button as="a" href={ROTUR_STORE} target="_blank" rel="noopener noreferrer">
                        <ExternalLink size={16} />{text('Open on rotur.dev')}
                    </Button>
                )}
            />
            <ShopBalance username={username} refresh={spent} />
            {user && canSeeOwned === false ? (
                <Notice
                    className={styles.notice}
                    action={(
                        <Button size="small" onClick={allow} busy={allowing} busyLabel={text('Waiting for Rotur…')}>
                            <Shirt size={15} />{text('Show what I own')}
                        </Button>
                    )}
                >
                    {text('Let MistWarp see which cosmetics you own and wear, so the shop can mark them.')}
                </Notice>
            ) : null}
            {body}
            {openItem ? (
                <ItemDialog
                    item={openItem}
                    owned={Boolean(known && known.owned.has(openItem.id))}
                    wearing={isWearing(known, openItem.id)}
                    onClose={() => setOpenId('')}
                    onCheckout={() => startCheckout(openItem)}
                    opening={opening}
                    blocked={blocked}
                    viewer={viewer}
                />
            ) : null}
            {toast ? <Toast onDismiss={() => setToast('')}>{toast}</Toast> : null}
        </main>
    );
};

export default Shop;
