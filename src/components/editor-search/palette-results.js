import {recentBoost, searchable} from '../../modules/editor-search';
import {getAssets, getSprites} from './asset-search.js';
import {commandRows, helpRows, SUGGESTED_IDS} from './commands.js';
import {filterMessages, wordMessages} from './messages.js';
import {assetRow, projectRow} from './result-rows.js';

const FILTERS = ['all', 'blocks', 'project', 'sprites', 'costumes', 'sounds', 'commands', 'help'];
const PREVIEW_ROWS = 5;
const MAX_ROWS = 100;
const MAX_RECENT_ROWS = 5;
const MAX_SPRITE_SHORTCUTS = 8;
const KEYWORD_PENALTY = 1500;
const OTHER_SPRITE_PENALTY = 150;

const recentChoiceOf = row => {
    if (row.commandId) return {kind: 'action', key: row.commandId};
    if (row.kind === 'add') return {kind: 'block', key: row.title};
    if (row.kind === 'sprite' || row.kind === 'costume' || row.kind === 'sound') {
        return {kind: 'asset', key: `${row.kind}:${row.title}`};
    }
    return row.kind === 'procedure' ? {kind: 'asset', key: `customblock:${row.title}`} : null;
};

const spriteRow = (sprite, intl) => ({
    id: `sprite:${sprite.targetId}`,
    kind: 'sprite',
    targetId: sprite.targetId,
    title: sprite.isStage ? intl.formatMessage(wordMessages.stage) : sprite.text,
    getImage: sprite.getImage
});

const rank = (rows, matcher, recents) => rows
    .map(row => {
        const base = Math.max(
            matcher.score(searchable(row.title)),
            row.keywords ? matcher.score(row.keywords) - KEYWORD_PENALTY : 0
        );
        const choice = recentChoiceOf(row);
        return {row, score: base > 0 ? base + (choice ? recentBoost(recents, choice) : 0) : 0};
    })
    .filter(({score}) => score > 0)
    .sort((a, b) => b.score - a.score);

const projectHits = ({homeTargetId, index, intl, matcher, vm}) => {
    if (!index || !homeTargetId) return [];
    const {here, elsewhere} = index.search(matcher, homeTargetId);
    const toRow = isElsewhere => ({entry, score}) => ({
        score: isElsewhere ? score - OTHER_SPRITE_PENALTY : score,
        entry,
        isElsewhere
    });
    return [...here.map(toRow(false)), ...elsewhere.map(toRow(true))]
        .sort((a, b) => b.score - a.score)
        .map(({entry, isElsewhere, score}) => ({
            score,
            get row () {
                return projectRow({entry, homeTargetId, index, intl, isElsewhere: isElsewhere && !entry.isGlobal, vm});
            }
        }));
};

const section = ({filter, hits, id, intl}) => {
    const shown = hits.slice(0, filter === 'all' ? PREVIEW_ROWS : MAX_ROWS);
    return {
        id,
        title: intl.formatMessage(filterMessages[id]),
        rows: shown.map(hit => hit.row),
        total: hits.length,
        best: hits.length ? hits[0].score : 0
    };
};

const searchResults = context => {
    const {blocks, filter, intl, matcher, recents, vm} = context;
    const assetHits = kind => rank(getAssets(vm, kind).map(asset => assetRow(asset, intl, true)), matcher, recents);
    const providers = {
        blocks: () => blocks.map(({row, score}) => ({row, score: score + recentBoost(recents, recentChoiceOf(row))}))
            .sort((a, b) => b.score - a.score),
        sprites: () => rank(getSprites(vm).map(sprite => spriteRow(sprite, intl)), matcher, recents),
        project: () => projectHits(context),
        commands: () => rank(commandRows(context), matcher, recents),
        costumes: () => assetHits('costume'),
        sounds: () => assetHits('sound'),
        help: () => rank(helpRows(context), matcher, recents)
    };
    return Object.entries(providers)
        .filter(([id]) => filter === 'all' || filter === id)
        .map(([id, provider]) => section({filter, hits: provider(), id, intl}))
        .filter(({rows}) => rows.length > 0)
        .sort((a, b) => b.best - a.best);
};

const recentRows = context => {
    const {blocks, intl, recents, vm} = context;
    const candidates = new Map([
        ...commandRows(context),
        ...helpRows(context),
        ...getSprites(vm).map(sprite => spriteRow(sprite, intl)),
        ...['sound', 'costume'].flatMap(kind => getAssets(vm, kind).map(asset => assetRow(asset, intl, true))),
        ...blocks.map(({row}) => row)
    ].map(row => {
        const {kind, key} = recentChoiceOf(row);
        return [`${kind}:${key}`, row];
    }));
    return recents.map(({kind, key}) => candidates.get(`${kind}:${key}`)).filter(Boolean)
        .slice(0, MAX_RECENT_ROWS);
};

const startingResults = context => {
    const {filter, homeTargetId, intl, vm} = context;
    const titled = (id, rows) => ({id, title: intl.formatMessage(filterMessages[id]), rows, total: rows.length});
    const sprites = getSprites(vm).map(sprite => spriteRow(sprite, intl));
    const all = {
        sprites: () => sprites,
        costumes: () => getAssets(vm, 'costume').map(asset => assetRow(asset, intl, true)),
        sounds: () => getAssets(vm, 'sound').map(asset => assetRow(asset, intl, true)),
        commands: () => commandRows(context),
        help: () => helpRows(context),
        project: () => (context.index && homeTargetId ? context.index.outline(homeTargetId).map(entry => (
            projectRow({entry, homeTargetId, index: context.index, intl, vm})
        )) : []),
        blocks: () => []
    };
    if (filter !== 'all') return [titled(filter, all[filter]().slice(0, MAX_ROWS))].filter(({rows}) => rows.length);
    const recent = recentRows(context);
    const recentIds = new Set(recent.map(row => row.id));
    const isNew = row => !recentIds.has(row.id);
    const commands = new Map(commandRows(context).map(row => [row.commandId, row]));
    return [
        titled('recent', recent),
        titled('suggested', SUGGESTED_IDS.map(id => commands.get(id)).filter(isNew)),
        titled('sprites', sprites.filter(row => isNew(row) && row.targetId !== homeTargetId)
            .slice(0, MAX_SPRITE_SHORTCUTS))
    ].filter(({rows}) => rows.length > 0);
};

const paletteSections = context => (
    context.matcher.isEmpty ? startingResults(context) : searchResults(context)
);

export {
    FILTERS,
    paletteSections,
    recentChoiceOf
};
