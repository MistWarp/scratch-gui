import {findMessages, wordMessages} from './messages.js';
import {getAssets} from './asset-search.js';

const OUTLINE_SECTIONS = [
    ['script', findMessages.scripts],
    ['procedure', findMessages.procedures],
    ['broadcast', findMessages.broadcasts],
    ['variable', findMessages.variables],
    ['list', findMessages.lists]
];

const isNamed = kind => kind === 'variable' || kind === 'list' || kind === 'broadcast';

const targetName = (vm, intl, targetId) => {
    const target = vm.runtime.getTargetById(targetId);
    if (!target) return '';
    return target.isStage ? intl.formatMessage(wordMessages.stage) : target.sprite.name;
};

const projectRow = ({entry, homeTargetId, index, intl, isElsewhere, vm}) => {
    const details = [];
    if (isElsewhere) details.push(targetName(vm, intl, entry.targetId));
    else if (isNamed(entry.kind) && !entry.isGlobal && entry.kind !== 'broadcast') {
        details.push(intl.formatMessage(findMessages.onlyThisSprite));
    }
    if (entry.detail) details.push(entry.detail);
    return {
        id: entry.key,
        kind: entry.kind,
        entry,
        title: entry.text,
        detail: details.join(' \u00b7 '),
        colour: entry.colour,
        countPlaces: () => index.countPlaces(entry),
        getPlaces: () => index.placesOf(entry, homeTargetId)
    };
};

const outlineSections = ({homeTargetId, index, intl, vm}) => {
    const entries = index.outline(homeTargetId);
    return OUTLINE_SECTIONS.map(([kind, message]) => ({
        id: kind,
        title: intl.formatMessage(message),
        rows: entries.filter(entry => entry.kind === kind)
            .map(entry => projectRow({entry, homeTargetId, index, intl, vm}))
    }));
};

const splitSections = ({elsewhere, here, homeTargetId, intl, vm}) => [
    {
        id: 'here',
        title: intl.formatMessage(findMessages.inTarget, {name: targetName(vm, intl, homeTargetId)}),
        rows: here
    },
    {id: 'elsewhere', title: intl.formatMessage(findMessages.inOtherSprites), rows: elsewhere}
];

const pinnedSections = ({entry, homeTargetId, index, intl, vm}) => splitSections({
    homeTargetId, intl, vm, here: [projectRow({entry, homeTargetId, index, intl, vm})], elsewhere: []
});

const scriptSections = ({homeTargetId, index, intl, matcher, vm}) => {
    const context = {homeTargetId, index, intl, vm};
    if (matcher.isEmpty) return outlineSections(context);
    const {here, elsewhere} = index.search(matcher, homeTargetId);
    return splitSections({
        ...context,
        here: here.map(({entry}) => projectRow({...context, entry})),
        elsewhere: elsewhere.map(({entry}) => projectRow({...context, entry, isElsewhere: true}))
    });
};

const assetRow = (asset, intl, showsTarget) => ({
    id: `${asset.kind}:${asset.targetId}:${asset.index}`,
    kind: asset.kind,
    asset,
    title: asset.text,
    detail: showsTarget ?
        (asset.isStage ? intl.formatMessage(wordMessages.stage) : asset.targetName) : '',
    getImage: asset.getImage
});

const assetSections = ({homeTargetId, intl, kind, matcher, vm}) => {
    const matches = getAssets(vm, kind)
        .map(asset => ({asset, score: matcher.isEmpty ? 1 : matcher.score(asset)}))
        .filter(({score}) => score > 0)
        .sort((a, b) => b.score - a.score);
    const rowsFor = isHere => matches
        .filter(({asset}) => (asset.targetId === homeTargetId) === isHere)
        .map(({asset}) => assetRow(asset, intl, !isHere));
    return splitSections({homeTargetId, intl, vm, here: rowsFor(true), elsewhere: rowsFor(false)});
};

const withRows = sections => sections.filter(section => section.rows.length > 0);

export {
    assetRow,
    assetSections,
    pinnedSections,
    projectRow,
    scriptSections,
    targetName,
    withRows
};
