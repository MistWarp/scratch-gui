import PropTypes from 'prop-types';
import React from 'react';
import {injectIntl} from 'react-intl';

import ExtensionCover from '../extension-cover/extension-cover.jsx';
import {messageText} from '../../lib/libraries/extension-search.js';
import {storeExtensionVersion} from '../../modules/extension-trust';
import messages from './messages.js';

const itemShape = PropTypes.shape({
    credits: PropTypes.arrayOf(PropTypes.shape({link: PropTypes.string, name: PropTypes.string})),
    description: PropTypes.node,
    extensionId: PropTypes.string.isRequired,
    iconURL: PropTypes.string,
    name: PropTypes.node.isRequired,
    source: PropTypes.string.isRequired,
    storeId: PropTypes.string
});

const entryShape = PropTypes.shape({
    id: PropTypes.string,
    kind: PropTypes.string,
    name: PropTypes.string,
    status: PropTypes.string,
    url: PropTypes.string
});

const rowShape = PropTypes.shape({entry: entryShape, item: itemShape, key: PropTypes.string});

const nameOf = ({entry, item}, intl) => messageText(item ? item.name : entry.name, intl);

const Cover = injectIntl(({intl, row}) => (row.item && row.item.iconURL ? (
    <img
        alt=""
        draggable={false}
        loading="lazy"
        src={row.item.iconURL}
    />
) : <ExtensionCover name={nameOf(row, intl)} />));

const hostOf = url => {
    try {
        return new URL(url).host;
    } catch {
        return url;
    }
};

const originOf = (entry, intl) => {
    if (entry.status === 'denied') return intl.formatMessage(messages.notAllowed);
    if (entry.status === 'failed') {
        const reason = (entry.error && entry.error.message) || String(entry.error);
        return intl.formatMessage(messages.notLoaded, {reason});
    }
    if (entry.kind === 'builtin') return intl.formatMessage(messages.builtIn);
    if (entry.kind === 'embedded') return intl.formatMessage(messages.savedInProject);
    const version = storeExtensionVersion(entry.url);
    return version ? intl.formatMessage(messages.communityVersion, {version}) : hostOf(entry.url);
};

export {Cover, entryShape, itemShape, nameOf, originOf, rowShape};
