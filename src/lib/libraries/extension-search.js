import React from 'react';

const messageText = (node, intl) => {
    if (node === null || typeof node === 'undefined' || typeof node === 'boolean') {
        return '';
    }
    if (typeof node === 'string' || typeof node === 'number') {
        return String(node);
    }
    if (Array.isArray(node)) {
        return node.map(child => messageText(child, intl)).join(' ');
    }
    if (React.isValidElement(node)) {
        const props = node.props || {};
        if (typeof props.id === 'string' && typeof props.defaultMessage === 'string') {
            if (intl) {
                return intl.formatMessage({id: props.id, defaultMessage: props.defaultMessage}, props.values);
            }
            return props.defaultMessage;
        }
        return messageText(props.children, intl);
    }
    return '';
};

const wordsOf = text => text.toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

const keywordsOf = (item, intl) => wordsOf([
    messageText(item.name, intl),
    item.extensionId,
    Array.isArray(item.tags) ? item.tags.join(' ') : '',
    Array.isArray(item.keywords) ? item.keywords.join(' ') : '',
    (item.credits || []).map(credit => credit.name).join(' '),
    messageText(item.collaborator, intl)
].filter(Boolean).join(' '));

const NO_MATCH = -1;

const rankExtension = (item, query, intl) => {
    const terms = wordsOf(query || '');
    if (!terms.length) return 0;
    const joined = terms.join('');
    const name = wordsOf(messageText(item.name, intl));
    const isFoundIn = words => terms.every(term => words.some(word => word.startsWith(term)));
    if (name.join('') === joined) return 0;
    if (name.join('').startsWith(joined)) return 1;
    if (isFoundIn(name)) return 2;
    if (joined.length > 1 && name.join('').includes(joined)) return 3;
    const keywords = keywordsOf(item, intl);
    if (isFoundIn(keywords)) return 4;
    return isFoundIn([...keywords, ...wordsOf(messageText(item.description, intl))]) ? 5 : NO_MATCH;
};

const matchesExtensionQuery = (item, query, intl) => rankExtension(item, query, intl) !== NO_MATCH;

export {
    NO_MATCH,
    messageText,
    matchesExtensionQuery,
    rankExtension
};
