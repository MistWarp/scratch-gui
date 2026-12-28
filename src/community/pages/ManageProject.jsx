/* eslint-disable max-len */
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {unstable_batchedUpdates as batchUpdates} from 'react-dom';
import {useParams, useSearchParams} from 'react-router-dom';
import {Lock} from 'lucide-react';

import api from '../api';
import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
import useLatest from '../use-latest.js';
import {useUser} from '../UserContext.jsx';
import {aiLabelLocked} from '../../modules/ai-disclosure';
import {parseTags} from '../../modules/project-tags';
import {tabPanelProps} from '../components/SectionTabs.jsx';
import UnderlineTabs from '../components/UnderlineTabs.jsx';
import EmptyState, {SignInPrompt} from '../components/ui/EmptyState.jsx';
import StatusMessage from '../components/ui/StatusMessage.jsx';
import DetailsTab from './manage/DetailsTab.jsx';
import EarningsTab from './manage/EarningsTab.jsx';
import FeedbackTab from './manage/FeedbackTab.jsx';
import ManageHeader from './manage/ManageHeader.jsx';
import OverviewTab from './manage/OverviewTab.jsx';
import OwnershipTab from './manage/OwnershipTab.jsx';
import SaveBar from './manage/SaveBar.jsx';
import SharingTab from './manage/SharingTab.jsx';
import TeamTab from './manage/TeamTab.jsx';
import {FORM_SECTIONS, changedFields, formFromProject, projectPatch} from './manage/manage-form.js';
import {normalizeProjectSectionParam, projectNavigationState, sectionsForRole} from './manage/manage-navigation.js';
import styles from './manage/Manage.module.css';

const SAVED_MESSAGE_TIME = 2500;
const TABS_ID = 'manage-project';

const usePerks = (username, tier) => {
    const [perks, setPerks] = useState(null);
    useEffect(() => {
        let active = true;
        setPerks(null);
        if (username) {
            api.perks()
                .then(data => active && setPerks(data.current || null))
                .catch(() => active && setPerks(null));
        }
        return () => {
            active = false;
        };
    }, [username, tier]);
    return perks;
};

const useLeaveWarning = dirty => {
    useEffect(() => {
        if (!dirty) return () => {};
        const warn = event => {
            event.preventDefault();
            event.returnValue = '';
        };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [dirty]);
};

const ManagedProject = ({id, viewerName, perks, tier}) => {
    const {text: communityText} = useCommunityText();
    const [searchParams, setSearchParams] = useSearchParams();
    const requestedSection = searchParams.get('section');
    const [project, setProject] = useState(null);
    const [form, setForm] = useState(null);
    const [loadError, setLoadError] = useState('');
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [saveError, setSaveError] = useState('');
    const [thumbnail, setThumbnail] = useState({busy: false, error: ''});
    const locks = useRef(new Set());
    const beginLoad = useLatest();
    const beginSave = useLatest();
    const beginThumbnail = useLatest();

    const setRouteSection = useCallback((value, options) => {
        const next = new URLSearchParams(searchParams);
        if (value) next.set('section', value);
        else next.delete('section');
        setSearchParams(next, options);
    }, [searchParams, setSearchParams]);

    useEffect(() => {
        const normalized = normalizeProjectSectionParam(requestedSection);
        if ((requestedSection || '') !== normalized) setRouteSection(normalized, {replace: true});
    }, [requestedSection, setRouteSection]);

    const load = useCallback(() => {
        const fresh = beginLoad();
        setLoadError('');
        api.getProject(id)
            .then(data => {
                if (!data || !data.project) throw new Error('Project response was incomplete.');
                return data.project;
            })
            .then(fresh(loadedProject => {
                batchUpdates(() => {
                    setProject(loadedProject);
                    setForm(formFromProject(loadedProject));
                });
            }))
            .catch(fresh(e => setLoadError(e && e.status === 404 ?
                communityText('Project not found.') :
                communityText('Could not load this project.'))));
    }, [beginLoad, id]);

    useEffect(load, [load]);

    const savedForm = useMemo(() => project && formFromProject(project), [project]);
    const changed = useMemo(() => (savedForm && form ? changedFields(savedForm, form) : []), [savedForm, form]);
    const dirty = changed.length > 0;
    useLeaveWarning(dirty);

    useEffect(() => {
        if (!saved) return () => {};
        const timer = setTimeout(() => setSaved(false), SAVED_MESSAGE_TIME);
        return () => clearTimeout(timer);
    }, [saved]);

    const ready = Boolean(project && form);
    useEffect(() => {
        const tab = document.querySelector(`[id^="${TABS_ID}-tab-"][aria-selected="true"]`);
        if (tab && tab.scrollIntoView) tab.scrollIntoView({block: 'nearest', inline: 'center'});
    }, [ready, requestedSection]);

    if (loadError && !project) {
        return <StatusMessage error onRetry={load}>{loadError}</StatusMessage>;
    }
    if (!ready) return <StatusMessage />;
    if (!project.isOwner) {
        return (
            <EmptyState icon={Lock} title={communityText('This is not your project')}>
                {communityText('Only the owner and team of a project can manage it.')}
            </EmptyState>
        );
    }

    const sections = sectionsForRole(project.myRole);
    const navigation = projectNavigationState(requestedSection);
    const section = sections.some(item => item.key === navigation.section) ? navigation.section : 'overview';
    const changedIn = sections
        .filter(item => changed.some(key => FORM_SECTIONS[key] === item.key))
        .map(item => communityText(item.label));

    const change = (key, value) => {
        setForm(current => ({...current, [key]: value}));
        setSaveError('');
        setSaved(false);
    };

    const discard = () => {
        setForm(savedForm);
        setSaveError('');
    };

    const problemWithForm = () => {
        if (!form.title.trim()) return communityText('Project titles cannot be empty.');
        if (changed.includes('visibility') && form.visibility !== 'private' && form.ai.level === null && !aiLabelLocked(project)) {
            return communityText('Say whether you used AI before sharing.');
        }
        if (parseTags(form.tagsText).includes('feedback') && !form.notes.trim() &&
            (changed.includes('tagsText') || changed.includes('notes'))) {
            return communityText('Add a question to Creator notes so people know what feedback would help.');
        }
        return '';
    };

    const save = async () => {
        if (locks.current.has('save')) return;
        const problem = problemWithForm();
        if (problem) {
            setSaveError(problem);
            return;
        }
        const fresh = beginSave();
        const patch = projectPatch(savedForm, form);
        locks.current.add('save');
        setSaving(true);
        setSaveError('');
        try {
            let updated = project;
            if (Object.keys(patch).length) {
                updated = (await api.updateProject(id, patch)).project;
                fresh(setProject)(updated);
            }
            if (changed.includes('visibility')) {
                updated = (await api.setVisibility(id, form.visibility)).project;
                fresh(setProject)(updated);
            }
            fresh(next => {
                batchUpdates(() => {
                    setProject(next);
                    setForm(formFromProject(next));
                    setSaved(true);
                });
            })(updated);
        } catch (e) {
            fresh(setSaveError)(e.message || communityText('Could not save changes.'));
        } finally {
            locks.current.delete('save');
            fresh(setSaving)(false);
        }
    };

    const uploadThumbnail = async file => {
        const fresh = beginThumbnail();
        setThumbnail({busy: true, error: ''});
        try {
            await api.setThumbnail(id, file);
            const data = await api.getProject(id);
            fresh(setProject)(current => ({...current, thumbUrl: data.project.thumbUrl}));
            fresh(setThumbnail)({busy: false, error: ''});
        } catch (e) {
            fresh(setThumbnail)({busy: false, error: e.message || communityText('Could not set the thumbnail.')});
        }
    };

    const refresh = () => {
        const fresh = beginLoad();
        api.getProject(id)
            .then(fresh(data => {
                if (!data || !data.project) return;
                setProject(data.project);
                if (!dirty) setForm(formFromProject(data.project));
            }))
            .catch(() => {});
    };

    const fields = {disabled: saving, form, onChange: change, project};
    return (
        <React.Fragment>
            <ManageHeader project={project} />
            <UnderlineTabs
                items={sections.map(({key, label, icon: Icon}) => ({
                    key,
                    label: <React.Fragment><Icon size={16} aria-hidden="true" />{communityText(label)}</React.Fragment>
                }))}
                value={section}
                onChange={next => setRouteSection(next === 'overview' ? '' : next)}
                className={styles.tabs}
                ariaLabel={communityText('Project sections')}
                idPrefix={TABS_ID}
            />
            <div className={styles.panel} {...tabPanelProps(TABS_ID, section)}>
                {section === 'overview' ? <OverviewTab perks={perks} project={project} /> : null}
                {section === 'page' ? (
                    <DetailsTab
                        viewerName={viewerName}
                        tier={tier}
                        {...fields}
                        perks={perks}
                        onThumbnail={uploadThumbnail}
                        thumbnailBusy={thumbnail.busy}
                        thumbnailError={thumbnail.error}
                    />
                ) : null}
                {section === 'publishing' ? <SharingTab {...fields} /> : null}
                {section === 'products' ? <EarningsTab {...fields} /> : null}
                {section === 'collaboration' ? (
                    <TeamTab
                        disabled={saving}
                        focus={navigation.focus}
                        onChange={change}
                        project={project}
                        team={form.team}
                    />
                ) : null}
                {section === 'activity' ? <FeedbackTab focus={navigation.focus} projectId={project.id} /> : null}
                {section === 'ownership' ? (
                    <OwnershipTab onReload={refresh} project={project} viewerName={viewerName} />
                ) : null}
            </div>
            <SaveBar
                changedIn={changedIn}
                dirty={dirty}
                error={saveError}
                saved={saved}
                saving={saving}
                onDiscard={discard}
                onSave={save}
            />
        </React.Fragment>
    );
};

const ManageProject = () => {
    const {text: communityText} = useCommunityText();
    const {id} = useParams();
    const {user, loading, login} = useUser();
    const viewerName = (user && user.username) || '';
    const perks = usePerks(viewerName, user?.subscription || '');
    let content = <ManagedProject key={`${id}:${viewerName}`} id={id} perks={perks} tier={user?.subscription} viewerName={viewerName} />;
    if (loading) content = <StatusMessage />;
    else if (!user) {
        content = <SignInPrompt onSignIn={login}>{communityText('Sign in to manage your projects.')}</SignInPrompt>;
    }
    return <main className={styles.page}>{content}</main>;
};

export default ManageProject;
