/* eslint-disable react/jsx-no-bind */
import PropTypes from 'prop-types';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import VM from 'scratch-vm';
import {connect} from 'react-redux';
import {injectIntl, intlShape} from 'react-intl';

import ExtensionWindow from '../components/extension-window/extension-window.jsx';
import messages from '../components/extension-window/messages.js';
import {applyExtensionSource} from '../lib/code-mode/extension-apply.js';
import {request} from '../lib/community/api.js';
import {openExtension, openRemoveExtensions} from '../lib/extension-dev/actions.js';
import {getEntries, isCollaborating} from '../lib/extension-dev/session.js';
import {messageText} from '../lib/libraries/extension-search.js';
import extensionLibraryContent from '../lib/libraries/extensions/index.jsx';
import {getVanillaPalette} from '../lib/mw-vanilla-palette';
import {canLockEditor, lockedGuest} from '../lib/locked-editor.js';
import isTrustedExtensionUrl from '../lib/trusted-extension.js';
import {isStudentSession} from '../lib/rotur/student-flag.js';
import log from '../lib/utils/log';
import {selectCategory} from '../lib/extension-blocks.js';
import {chooseExtension} from '../modules/extension-access';
import {loadStoreItems, mistiumItems, turboWarpItems} from '../modules/extension-catalog';
import {checkStoreExtension} from '../modules/extension-trust';
import {showStandardAlert} from '../reducers/alerts.js';
import {activateTab, BLOCKS_TAB_INDEX} from '../reducers/editor-tab.js';

const EDITOR_URL = `${process.env.ROOT}editor`;

let cachedGallery = null;

const fetchCatalog = async (name, url) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${name} extensions: HTTP status ${response.status}`);
    const data = await response.json();
    if (!data || !Array.isArray(data.extensions)) {
        throw new Error(`${name} extensions: Invalid catalog response`);
    }
    return data.extensions;
};

const fetchTurboWarp = async locale => turboWarpItems(
    await fetchCatalog('TurboWarp', 'https://extensions.turbowarp.org/generated-metadata/extensions-v0.json'),
    locale,
    EDITOR_URL
);

const fetchMistium = async locale => mistiumItems(
    await fetchCatalog('Mistium', 'https://extensions.mistium.com/generated-metadata/extensions-v0.json'),
    locale,
    EDITOR_URL
);

const listedItems = items => items.filter(item => item.extensionId !== 'faceSensing');

const fetchLibrary = async (locale = 'en', onPart = () => {}) => {
    const parts = await Promise.all([
        [() => fetchTurboWarp(locale)],
        isStudentSession() ? [() => fetchMistium(locale)] :
            [() => loadStoreItems(request), () => fetchMistium(locale)]
    ].map(async sources => {
        for (const [index, load] of sources.entries()) {
            try {
                const items = listedItems(await load());
                onPart(items);
                return {items, complete: index === 0};
            } catch (error) {
                log.error(error);
            }
        }
        return {items: [], complete: false};
    }));
    return {items: parts.flatMap(part => part.items), complete: parts.every(part => part.complete)};
};

const builtInItems = vanilla => extensionLibraryContent
    .filter(item => !vanilla || item.tags.includes('scratch'))
    .map(item => ({credits: [], permissions: [], ...item, source: item.tags[0]}));

const loadDetails = storeId => request(`/extensions/${encodeURIComponent(storeId)}`);

const fetchSource = async url => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP status ${response.status}`);
    return response.text();
};

const reasonOf = error => (error && error.message) || String(error);

const useGallery = (locale, student, wanted) => {
    const key = `${locale}:${student ? 'student' : 'everyone'}`;
    const [gallery, setGallery] = useState({key, items: [], status: wanted ? 'loading' : 'ready'});
    const votes = useRef(new Map());
    const latest = useRef(null);
    const withVotes = items => items.map(item => ({...item, ...votes.current.get(item.storeId)}));
    const load = useCallback(async () => {
        const started = Symbol(key);
        latest.current = started;
        setGallery({key, items: [], status: 'loading'});
        const {complete, items} = await fetchLibrary(locale, part => {
            if (latest.current !== started) return;
            setGallery(current => ({...current, items: [...current.items, ...withVotes(part)]}));
        });
        const found = withVotes(items);
        if (complete) cachedGallery = {key, items: found};
        if (latest.current === started) setGallery({key, items: found, status: complete ? 'ready' : 'error'});
    }, [key, locale]);
    useEffect(() => {
        if (wanted) {
            if (cachedGallery && cachedGallery.key === key) {
                setGallery({key, items: cachedGallery.items, status: 'ready'});
            } else {
                load();
            }
        }
        return () => {
            latest.current = null;
        };
    }, [key, load, wanted]);
    const change = useCallback((storeId, changes) => {
        votes.current.set(storeId, changes);
        if (cachedGallery) cachedGallery = {...cachedGallery, items: withVotes(cachedGallery.items)};
        setGallery(current => ({...current, items: withVotes(current.items)}));
    }, []);
    return {change, load, ...(gallery.key === key ? gallery : {items: [], status: 'loading'})};
};

const activeEntries = vm => getEntries(vm)
    .filter(({id}) => id !== 'patching' || vm.extensionManager.projectCodeAllowed !== false);

const useProjectEntries = vm => {
    const [entries, setEntries] = useState(() => activeEntries(vm));
    const refresh = useCallback(() => setEntries(activeEntries(vm)), [vm]);
    useEffect(() => {
        const {runtime} = vm;
        let timer = null;
        const settle = () => {
            clearTimeout(timer);
            timer = setTimeout(refresh);
        };
        const events = ['EXTENSION_ADDED', 'EXTENSION_REMOVED', 'EXTENSION_RELOADED', 'PROJECT_LOADED'];
        for (const event of events) runtime.on(event, settle);
        return () => {
            clearTimeout(timer);
            for (const event of events) runtime.off(event, settle);
        };
    }, [refresh, vm]);
    return [entries, refresh];
};

const ExtensionLibrary = ({
    collaborating, dispatch, intl, onOpenCustomExtensionModal, onRequestClose, username, vm
}) => {
    const vanilla = Boolean(getVanillaPalette());
    const student = isStudentSession();
    const {change, items: gallery, load, status} = useGallery(intl.locale, student, !vanilla);
    const items = useMemo(() => [...builtInItems(vanilla), ...gallery], [gallery, vanilla]);
    const [entries, refresh] = useProjectEntries(vm);
    const [busy, setBusy] = useState(() => new Set());
    const [notice, setNotice] = useState(null);
    const [questions, setQuestions] = useState({});
    const working = useRef(new Set());
    const asking = useRef(new Map());
    const mounted = useRef(true);

    useEffect(() => {
        const declineAll = () => {
            for (const answer of [...asking.current.values()]) answer(false);
        };
        vm.runtime.on('PROJECT_LOADED', declineAll);
        return () => {
            mounted.current = false;
            vm.runtime.off('PROJECT_LOADED', declineAll);
            declineAll();
        };
    }, [vm]);

    const run = async (key, message, name, task) => {
        if (working.current.has(key)) return;
        working.current.add(key);
        setBusy(new Set(working.current));
        setNotice(null);
        let failure = null;
        try {
            await task();
        } catch (error) {
            log.error(error);
            failure = intl.formatMessage(message, {name, reason: reasonOf(error)});
        }
        working.current.delete(key);
        if (!mounted.current) {
            if (failure && message !== messages.voteFailed) dispatch(showStandardAlert('extensionLoadError'));
            return;
        }
        if (failure) setNotice(failure);
        setBusy(new Set(working.current));
        refresh();
    };

    const add = item => run(item.extensionId, messages.addFailed, messageText(item.name, intl), async () => {
        const url = item.extensionURL || item.extensionId;
        await checkStoreExtension(url, request);
        if (!chooseExtension(vm, url, {
            live: collaborating && !lockedGuest(),
            canLock: canLockEditor(),
            isTrusted: !item.extensionURL || isTrustedExtensionUrl(url)
        })) {
            onRequestClose();
            return;
        }
        if (!vm.extensionManager.isExtensionLoaded(item.extensionId)) await vm.extensionManager.loadExtensionURL(url);
        selectCategory(item.extensionId);
    });

    const ask = (id, version, impact) => new Promise(resolve => {
        const answer = agreed => {
            asking.current.delete(id);
            if (mounted.current) setQuestions(({[id]: _, ...rest}) => rest);
            resolve(agreed);
        };
        if (!mounted.current) {
            resolve(false);
            return;
        }
        asking.current.set(id, answer);
        setQuestions(current => ({...current, [id]: {version, impact, answer}}));
    });

    const update = (entry, item) => run(entry.id, messages.updateFailed, entry.name, async () => {
        const source = await fetchSource(item.extensionURL);
        let kept = false;
        const confirm = async impact => {
            const agreed = await ask(entry.id, item.version, impact);
            kept = !agreed;
            return agreed;
        };
        try {
            await applyExtensionSource({vm, id: entry.id, source, url: item.extensionURL, confirm});
        } catch (error) {
            if (!kept) throw error;
        }
    });

    const vote = item => run(`vote:${item.storeId}`, messages.voteFailed, item.name, async () => {
        const {votes, voted} = await request(`/extensions/${encodeURIComponent(item.storeId)}/vote`, {
            method: 'POST',
            body: {vote: !item.voted}
        });
        change(item.storeId, {votes, voted});
    });

    const leaveTo = action => (...args) => {
        onRequestClose();
        action(...args);
    };

    return (
        <ExtensionWindow
            busy={busy}
            canPublish={!student && gallery.some(item => item.storeId)}
            entries={entries}
            items={items}
            loadDetails={loadDetails}
            notice={notice}
            onAdd={add}
            onDismissNotice={() => setNotice(null)}
            onLoadOwn={vanilla || student ? null : onOpenCustomExtensionModal}
            onRemove={collaborating ? null : leaveTo(id => openRemoveExtensions(dispatch, [id]))}
            onRequestClose={onRequestClose}
            onRetry={load}
            onShowBlocks={leaveTo(id => {
                dispatch(activateTab(BLOCKS_TAB_INDEX));
                setTimeout(() => selectCategory(id));
            })}
            onUpdate={collaborating || student ? null : update}
            onViewCode={leaveTo(id => openExtension(dispatch, id))}
            onVote={vote}
            questions={questions}
            status={status}
            username={username}
        />
    );
};

ExtensionLibrary.propTypes = {
    collaborating: PropTypes.bool,
    dispatch: PropTypes.func.isRequired,
    intl: intlShape.isRequired,
    onOpenCustomExtensionModal: PropTypes.func,
    onRequestClose: PropTypes.func.isRequired,
    username: PropTypes.string,
    vm: PropTypes.instanceOf(VM).isRequired
};

const mapStateToProps = state => ({
    collaborating: isCollaborating(state),
    username: (state.scratchGui.rotur && state.scratchGui.rotur.username) || null
});

export default injectIntl(connect(mapStateToProps, dispatch => ({dispatch}))(ExtensionLibrary));

export {ExtensionLibrary, fetchLibrary};
