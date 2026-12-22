import PropTypes from 'prop-types';
import React, {useEffect, useState} from 'react';
import {Link} from 'react-router-dom';

import {fetchStorefront, shopLayout} from '../../modules/rotur-shop';
import {getRoturToken} from '../../lib/rotur/identity.js';
import {formatDate} from '../format';
import {useCommunityIntl} from '../i18n.jsx';
import {getCommunityLocale} from '../locale.js';
import {HomeSection} from './HomeSections.jsx';
import useShopViewer from '../use-shop-viewer.js';
import ShopPreview, {useLivePreview} from './ShopPreview.jsx';
import QuietLink from './ui/QuietLink.jsx';
import styles from './HomeShop.module.css';

const SHOWN = 6;

const pick = layout => {
    if (layout.lead && layout.lead.items.length) return {collection: layout.lead, items: layout.lead.items};
    const shelf = layout.shelves.find(collection => collection.items.length);
    return shelf ? {collection: shelf, items: shelf.items} : null;
};

const ShopTile = ({item, viewer}) => {
    const {text} = useCommunityIntl();
    const {live, handlers} = useLivePreview();
    return (
        <li>
            <Link className={styles.item} to={`/shop?item=${encodeURIComponent(item.id)}`} {...handlers}>
                <ShopPreview className={styles.preview} item={item} live={live} viewer={viewer} />
                <span className={styles.name}>{item.name}</span>
                <span className={styles.price}>
                    {item.viewerPrice === 0 ?
                        text('Free') :
                        text('{value1} credits', {
                            value1: item.viewerPrice.toLocaleString(getCommunityLocale())
                        })}
                </span>
            </Link>
        </li>
    );
};

ShopTile.propTypes = {
    item: PropTypes.object.isRequired,
    viewer: PropTypes.object.isRequired
};

const HomeShop = ({username}) => {
    const {text} = useCommunityIntl();
    const viewer = useShopViewer(username);
    const [featured, setFeatured] = useState(null);

    useEffect(() => {
        let stale = false;
        fetchStorefront(getRoturToken() || null)
            .then(storefront => !stale && setFeatured(pick(shopLayout(storefront))))
            .catch(() => !stale && setFeatured(null));
        return () => {
            stale = true;
        };
    }, [username]);

    if (!featured) return null;
    const {collection, items} = featured;
    const lead = collection.status === 'available' && collection.availableUntil ?
        text('{value1}, until {value2}', {
            value1: collection.name,
            value2: formatDate(collection.availableUntil)
        }) :
        collection.name;

    return (
        <HomeSection
            id="home-shop-heading"
            title={text('In the shop')}
            lead={lead}
            action={<QuietLink to="/shop">{text('See all')}</QuietLink>}
        >
            <ul className={styles.grid}>
                {items.slice(0, SHOWN).map(item => <ShopTile key={item.id} item={item} viewer={viewer} />)}
            </ul>
        </HomeSection>
    );
};

HomeShop.propTypes = {
    username: PropTypes.string
};

export default HomeShop;
