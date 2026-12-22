import PropTypes from 'prop-types';
import React, {useEffect, useState} from 'react';
import {Link} from 'react-router-dom';

import {fetchStorefront, shopLayout} from '../../modules/rotur-shop';
import {getRoturToken} from '../../lib/rotur/identity.js';
import {formatDate} from '../format';
import {useCommunityIntl} from '../i18n.jsx';
import {getCommunityLocale} from '../locale.js';
import {RailCard} from './HomeRail.jsx';
import ShopPreview from './ShopPreview.jsx';
import QuietLink from './ui/QuietLink.jsx';
import styles from './HomeShop.module.css';

const SHOWN = 4;

const pick = layout => {
    if (layout.lead && layout.lead.items.length) return {collection: layout.lead, items: layout.lead.items};
    const shelf = layout.shelves.find(collection => collection.items.length);
    return shelf ? {collection: shelf, items: shelf.items} : null;
};

const HomeShop = ({username}) => {
    const {text} = useCommunityIntl();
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
    const until = collection.status === 'available' && collection.availableUntil ?
        text('Until {value1}', {value1: formatDate(collection.availableUntil)}) :
        '';
    const displayName = username || text('Someone');

    return (
        <RailCard
            id="home-shop-heading"
            title={text('In the shop')}
            action={<QuietLink to="/shop">{text('See all')}</QuietLink>}
        >
            <p className={styles.collection}>
                <strong>{collection.name}</strong>
                {until ? <span>{until}</span> : null}
            </p>
            <ul className={styles.grid}>
                {items.slice(0, SHOWN).map(item => (
                    <li key={item.id}>
                        <Link className={styles.item} to={`/shop?item=${encodeURIComponent(item.id)}`}>
                            <ShopPreview
                                className={styles.preview}
                                item={item}
                                username={username}
                                displayName={displayName}
                                hidden
                            />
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
                ))}
            </ul>
        </RailCard>
    );
};

HomeShop.propTypes = {
    username: PropTypes.string
};

export default HomeShop;
