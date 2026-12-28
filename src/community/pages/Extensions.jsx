import React, {useEffect, useRef, useState} from 'react';
import {ArrowLeft, Plus, Search} from 'lucide-react';
import {Link, useNavigate, useSearchParams} from 'react-router-dom';
import api from '../api';
import {useCommunityIntl} from '../i18n.jsx';
import {useUser} from '../UserContext.jsx';
import SectionHeader, {SectionSearch} from '../components/SectionHeader.jsx';
import {CardRow, CardRowSkeleton} from '../components/GameCard.jsx';
import ExtensionCard from '../components/extensions/ExtensionCard.jsx';
import ExtensionForm from '../components/extensions/ExtensionForm.jsx';
import ExtensionReviews from '../components/extensions/ExtensionReviews.jsx';
import MyExtensions from '../components/extensions/MyExtensions.jsx';
import Button from '../components/ui/Button.jsx';
import EmptyState, {SignInPrompt} from '../components/ui/EmptyState.jsx';
import StatusMessage from '../components/ui/StatusMessage.jsx';
import SelectMenu from '../../components/dropdown/select-menu.jsx';
import styles from './Extensions.module.css';

const PAGE_SIZE = 24;
const TYPING_PAUSE = 250;
const SORTS = [
    {key: 'votes', label: 'Most voted'},
    {key: 'projects', label: 'Most used'},
    {key: 'updated', label: 'Recently updated'},
    {key: 'new', label: 'Newest'}
];

const Browse = ({query, sort}) => {
    const {text: communityText} = useCommunityIntl();
    const [found, setFound] = useState(null);
    const [error, setError] = useState('');
    const [loadingMore, setLoadingMore] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const search = useRef(0);

    useEffect(() => {
        const current = ++search.current;
        const timer = setTimeout(() => {
            setError('');
            api.extensions({q: query, sort, limit: PAGE_SIZE})
                .then(answer => search.current === current && setFound(answer))
                .catch(loadError => search.current === current && setError(loadError.message));
        }, query ? TYPING_PAUSE : 0);
        return () => {
            clearTimeout(timer);
            search.current++;
        };
    }, [attempt, query, sort]);

    const loadMore = async () => {
        const current = search.current;
        setLoadingMore(true);
        try {
            const next = await api.extensions({q: query, sort, limit: PAGE_SIZE, offset: found.extensions.length});
            if (search.current === current) {
                setFound({total: next.total, extensions: found.extensions.concat(next.extensions)});
            }
        } catch (loadError) {
            if (search.current === current) setError(loadError.message);
        }
        setLoadingMore(false);
    };

    if (error) return <StatusMessage error onRetry={() => setAttempt(value => value + 1)}>{error}</StatusMessage>;
    if (!found) {
        return (
            <div aria-busy="true" role="status">
                <span className={styles.srOnly}>{communityText('Loading extensions…')}</span>
                <CardRowSkeleton count={8} />
            </div>
        );
    }
    if (!found.extensions.length) {
        return (
            <EmptyState icon={Search} title={communityText('No extensions found')}>
                {communityText('Try a broader search.')}
            </EmptyState>
        );
    }
    return (
        <>
            <CardRow>
                {found.extensions.map(extension => <ExtensionCard key={extension.id} extension={extension} />)}
            </CardRow>
            {found.extensions.length < found.total ? (
                <div className={styles.more}>
                    <Button busy={loadingMore} onClick={loadMore}>{communityText('Show more')}</Button>
                </div>
            ) : null}
        </>
    );
};

const Publish = ({onSent, update, revision}) => {
    const {user} = useUser();
    const {text: communityText} = useCommunityIntl();
    const [extension, setExtension] = useState(null);
    const [error, setError] = useState('');
    useEffect(() => {
        setExtension(null);
        setError('');
        if (!update) return;
        let active = true;
        api.extension(update)
            .then(async answer => {
                if (!active) return;
                if (!answer.own || answer.extension.author.toLowerCase() !== user.username.toLowerCase()) {
                    setError(communityText('Only the owner can manage this extension.'));
                    return;
                }
                if (answer.versions.some(entry => ['queued', 'reviewing'].includes(entry.status))) {
                    setError(communityText('Withdraw the pending submission before sending another version.'));
                    return;
                }
                const attempt = revision ? await api.submissionDraft(update, revision) : null;
                if (!active) return;
                const latest = answer.versions
                    .filter(entry => ['published', 'retired'].includes(entry.status))
                    .reduce((highest, {version}) => (
                        version.localeCompare(highest, 'en', {numeric: true}) > 0 ? version : highest
                    ), answer.extension.version);
                setExtension({...answer.extension, version: latest, draft: attempt && attempt.draft});
            })
            .catch(loadError => active && setError(loadError.message));
        return () => {
            active = false;
        };
    }, [update, revision, user.username]);

    if (error) {
        return (
            <>
                <StatusMessage error>{error}</StatusMessage>
                <Button as={Link} to={`/extensions?tab=mine&review=${encodeURIComponent(update)}`}>
                    {communityText('Reviews')}
                </Button>
            </>
        );
    }
    if (update && !extension) return <StatusMessage>{communityText('Loading extension…')}</StatusMessage>;
    return <ExtensionForm key={update || 'new'} extension={extension} onSent={onSent} />;
};

const Extensions = () => {
    const {text: communityText} = useCommunityIntl();
    const {user, login} = useUser();
    const navigate = useNavigate();
    const [params, setParams] = useSearchParams();
    const tab = ['mine', 'publish'].includes(params.get('tab')) ? params.get('tab') : 'browse';
    const query = params.get('q') || '';
    const sort = SORTS.some(({key}) => key === params.get('sort')) ? params.get('sort') : 'votes';

    const setParam = (key, value) => {
        const next = new URLSearchParams(params);
        if (value) next.set(key, value);
        else next.delete(key);
        setParams(next, {replace: true});
    };
    const openTab = name => (user ? navigate(`/extensions?tab=${name}`) : login());

    const actions = tab === 'browse' ? (
        <>
            {user ? <Button onClick={() => openTab('mine')}>{communityText('Your extensions')}</Button> : null}
            <Button variant="primary" onClick={() => openTab('publish')}>
                <Plus aria-hidden="true" size={16} />
                {communityText('Publish')}
            </Button>
        </>
    ) : (
        <Button onClick={() => navigate('/extensions')}>
            <ArrowLeft aria-hidden="true" size={16} />
            {communityText('Browse extensions')}
        </Button>
    );

    let content = (
        <SignInPrompt onSignIn={login} title={communityText('Sign in to publish')}>
            {communityText('Extensions are published under your Rotur account.')}
        </SignInPrompt>
    );
    if (tab === 'browse') content = <Browse query={query} sort={sort} />;
    else if (user && tab === 'mine' && params.get('review')) {
        content = (
            <ExtensionReviews
                key={JSON.stringify([user.username, params.get('review'), params.get('submission')])}
                id={params.get('review')}
                submission={params.get('submission')}
                sent={params.get('sent')}
            />
        );
    } else if (user && tab === 'mine') {
        content = (
            <MyExtensions
                key={user.username}
                bannerFailed={params.get('sent') === 'no-banner'}
                justSent={params.has('sent')}
            />
        );
    } else if (user) {
        content = (
            <Publish
                key={JSON.stringify([user.username, params.get('update'), params.get('revision')])}
                revision={params.get('revision')}
                update={params.get('update')}
                onSent={({bannerFailed, id, submission}) => {
                    const next = new URLSearchParams({tab: 'mine', sent: bannerFailed ? 'no-banner' : '1'});
                    if (id && submission) {
                        next.set('review', id);
                        next.set('submission', submission);
                    }
                    navigate(`/extensions?${next}`);
                }}
            />
        );
    }

    return (
        <main className={styles.page}>
            <SectionHeader
                active="extensions"
                actions={actions}
                lead={tab === 'browse' ? communityText(
                    'New blocks made by the community. Every version is checked before it is published.'
                ) : null}
            >
                {tab === 'browse' ? (
                    <>
                        <SectionSearch
                            ariaLabel={communityText('Search extensions')}
                            placeholder={communityText('Search by name, creator or tag')}
                            value={query}
                            onChange={value => setParam('q', value)}
                        />
                        <SelectMenu
                            align="right"
                            className={styles.sort}
                            ariaLabel={communityText('Sort extensions')}
                            value={sort}
                            onChange={value => setParam('sort', value === 'votes' ? '' : value)}
                            options={SORTS.map(({key, label}) => ({value: key, label: communityText(label)}))}
                        />
                    </>
                ) : null}
            </SectionHeader>
            {content}
        </main>
    );
};

export default Extensions;
