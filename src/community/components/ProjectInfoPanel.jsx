import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
/* eslint-disable max-len */
import React, {useEffect, useRef, useState} from 'react';
import {Link} from 'react-router-dom';
import {Check, GitPullRequest, Import, Pencil, Plus, Users, X, GitFork} from 'lucide-react';
import api, {projectUrl} from '../api';
import AiUseSummary from './AiUseSummary.jsx';
import Avatar from './Avatar.jsx';
import ClampedText from './ClampedText.jsx';
import RichText from './RichText.jsx';
import UnderlineTabs from './UnderlineTabs.jsx';
import {tabPanelProps} from './SectionTabs.jsx';
import ProjectCompatibility, {CONTROL_TYPES} from './ProjectCompatibility.jsx';
import Button from './ui/Button.jsx';
import EmptyState from './ui/EmptyState.jsx';
import IconButton from './ui/IconButton.jsx';
import Notice from './ui/Notice.jsx';
import {parseTags} from '../../modules/project-tags';
import TagSuggestions from './TagSuggestions.jsx';
import styles from './ProjectInfoPanel.module.css';

const creditLink = credit => {
    const url = (credit.url || '').trim();
    if (url.startsWith('https://') || url.startsWith('http://')) return url;
    return null;
};

const useRemixParent = parentId => {
    const [parent, setParent] = useState(null);
    useEffect(() => {
        setParent(null);
        if (!parentId) return;
        let cancelled = false;
        api.getProject(parentId)
            .then(data => {
                if (!cancelled && data && data.project) setParent(data.project);
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [parentId]);
    return parent;
};

const scratchProjectLink = id => (/^\d+$/.test(String(id || '')) ? `https://scratch.mit.edu/projects/${id}/` : null);

const ProjectInfoPanel = ({project, onSaved, embedded = false, facts = null}) => {
    const {text: communityText} = useCommunityText();
    const [tab, setTab] = useState('About');
    const [editing, setEditing] = useState(false);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState('');
    const [instructions, setInstructions] = useState(project.instructions || '');
    const [notes, setNotes] = useState(project.notes || '');
    const [credits, setCredits] = useState(project.credits || []);
    const [tagsText, setTagsText] = useState((project.tags || []).join(' '));
    const [compatibility, setCompatibility] = useState(project.compatibility || {mobile: false, keyboard: false, controller: false});
    const saveLocks = useRef(new Set());
    const remixParent = useRemixParent(project.remixParent);
    const scratchLink = scratchProjectLink(project.scratchOrigin);
    const currentProjectId = useRef(project.id);
    currentProjectId.current = project.id;

    useEffect(() => {
        setEditing(false);
        setSaving(false);
        setSaveError('');
    }, [project.id]);

    const startEdit = () => {
        setInstructions(project.instructions || '');
        setNotes(project.notes || '');
        setCredits(project.credits || []);
        setTagsText((project.tags || []).join(' '));
        setCompatibility(project.compatibility || {mobile: false, keyboard: false, controller: false});
        setSaveError('');
        setEditing(true);
    };

    const cancelEdit = () => {
        setSaveError('');
        setEditing(false);
    };

    const saveDetails = async () => {
        const projectId = project.id;
        if (saveLocks.current.has(projectId)) return;
        if (parseTags(tagsText).includes('feedback') && !notes.trim()) {
            setSaveError(communityText('Add a question to Creator notes so people know what feedback would help.'));
            setTab('About');
            return;
        }
        saveLocks.current.add(projectId);
        setSaving(true);
        setSaveError('');
        try {
            const data = await api.updateProject(project.id, {
                instructions,
                notes,
                credits: credits.filter(c => c.who && c.who.trim()),
                tags: parseTags(tagsText),
                compatibility
            });
            if (currentProjectId.current === projectId) {
                setEditing(false);
                onSaved(data.project);
            }
        } catch (e) {
            if (currentProjectId.current === projectId) {
                setSaveError(e.message || communityText('Could not save your changes.'));
            }
        } finally {
            saveLocks.current.delete(projectId);
            if (currentProjectId.current === projectId) setSaving(false);
        }
    };
    const save = () => saveDetails();

    const updateCredit = (i, field, value) => {
        setCredits(list => list.map((c, idx) => (idx === i ? {...c, [field]: value} : c)));
    };
    const addCredit = () => setCredits(list => [...list, {who: '', role: '', url: ''}]);
    const removeCredit = i => setCredits(list => list.filter((c, idx) => idx !== i));

    return (
        <aside className={embedded ? `${styles.sidePanel} ${styles.sidePanelEmbedded}` : styles.sidePanel}>
            <UnderlineTabs
                items={[
                    {key: 'About', label: communityText('About')},
                    {key: 'Details', label: communityText('Details')}
                ]}
                value={tab}
                onChange={setTab}
                className={styles.panelTabs}
                ariaLabel={communityText('Project information')}
                idPrefix="project-info"
            />
            <div className={styles.panelBody} {...tabPanelProps('project-info', tab)}>
                {saveError ? <Notice variant="error" className={styles.panelError}>{saveError}</Notice> : null}
                {tab === 'About' && (
                    <div className={styles.aboutSections}>
                        {editing ? <section>
                            <label>
                                <input
                                    type="checkbox"
                                    checked={parseTags(tagsText).includes('feedback')}
                                    disabled={saving}
                                    onChange={event => {
                                        const tags = parseTags(tagsText).filter(tag => tag !== 'feedback');
                                        if (event.target.checked && tags.length >= 10) {
                                            setSaveError(communityText('Remove a tag in Details to make room for the feedback tag.'));
                                            return;
                                        }
                                        setSaveError('');
                                        setTagsText([...tags, ...(event.target.checked ? ['feedback'] : [])].join(' '));
                                    }}
                                />{' '}{communityText('Looking for feedback')}</label>
                            <p className={styles.fieldHint}>{communityText('Shared projects with this option appear in Looking for feedback. Add a specific question to Creator notes, such as "Is the first level too difficult?"')}</p>
                        </section> : (project.tags || []).includes('feedback') ? <section>
                            <h3>{communityText('Looking for feedback')}</h3>
                            <p className={styles.panelText}>{communityText("Try the project and answer the creator's question in the comments.")}</p>
                        </section> : null}
                        <section>
                            <h3>{communityText('Instructions')}</h3>
                            {editing ? (
                                <textarea
                                    className={styles.panelInput}
                                    value={instructions}
                                    disabled={saving}
                                    maxLength={5000}
                                    placeholder={communityText('How do you play or use this project?')}
                                    onChange={e => setInstructions(e.target.value)}
                                />
                            ) : project.instructions ? (
                                <ClampedText><p className={styles.panelText}><RichText text={project.instructions} /></p></ClampedText>
                            ) : (
                                <EmptyState compact title={communityText('No instructions yet')}>
                                    {communityText('The creator has not added instructions.')}
                                </EmptyState>
                            )}
                        </section>
                        {(editing || project.notes) ? (
                            <section>
                                <h3>{communityText('Creator notes')}</h3>
                                {editing ? (
                                    <textarea
                                        className={styles.panelInput}
                                        value={notes}
                                        disabled={saving}
                                        maxLength={5000}
                                        placeholder={communityText('Development notes, known issues, or anything else worth sharing')}
                                        onChange={e => setNotes(e.target.value)}
                                    />
                                ) : <ClampedText><p className={styles.panelText}><RichText text={project.notes} /></p></ClampedText>}
                            </section>
                        ) : null}
                    </div>
                )}

                {tab === 'Details' && (
                    <div className={styles.detailSections}>
                        {facts ? (
                            <section>
                                <h3>{communityText('Project')}</h3>
                                <div className={styles.facts}>{facts}</div>
                            </section>
                        ) : null}
                        <section>
                            <h3>{communityText('Team')}</h3>
                            <div className={styles.teamPanel}>
                                <div className={styles.teamSummary}>
                                    <Users size={17} />
                                    <strong>{project.collaboration?.teamSize || 1}</strong>
                                    <span>{(project.collaboration?.teamSize || 1) === 1 ? communityText('person') : communityText('people')}</span>
                                </div>
                                <ul className={styles.teamList}>
                                    <li>
                                        <Link to={`/users/${project.owner}`}><Avatar username={project.owner} size={30} /><span><strong>{project.owner}</strong><small>{communityText('Owner')}</small></span></Link>
                                    </li>
                                    {(project.collaboration?.contributors || []).map(username => (
                                        <li key={username}>
                                            <Link to={`/users/${username}`}><Avatar username={username} size={30} /><span><strong>{username}</strong><small>{communityText('Contributor')}</small></span></Link>
                                        </li>
                                    ))}
                                </ul>
                                {(project.collaboration?.acceptedChanges || 0) > 0 ? (
                                    <div className={styles.acceptedChanges}>
                                        <GitPullRequest size={16} />
                                        <span>
                                            {project.collaboration.acceptedChanges === 1 ?
                                                communityText('1 accepted contribution') :
                                                communityText('{value1} accepted contributions', {value1: project.collaboration.acceptedChanges})}
                                        </span>
                                    </div>
                                ) : null}
                            </div>
                        </section>

                        {(editing || (project.credits && project.credits.length)) ? <section>
                            <h3>{communityText('Credits')}</h3>
                            {editing ? (
                                <div className={styles.creditEditor}>
                                    {credits.map((c, i) => (
                                        <div
                                            key={i}
                                            className={styles.creditEditRow}
                                        >
                                            <div className={styles.creditFields}>
                                                <input
                                                    className={styles.creditWho}
                                                    value={c.who}
                                                    disabled={saving}
                                                    maxLength={60}
                                                    placeholder={communityText('name or MistWarp username')}
                                                    aria-label={communityText('Name or MistWarp username')}
                                                    onChange={e => updateCredit(i, 'who', e.target.value)}
                                                />
                                                <input
                                                    className={styles.creditRole}
                                                    value={c.role}
                                                    disabled={saving}
                                                    maxLength={120}
                                                    placeholder={communityText('what they did')}
                                                    aria-label={communityText('Contribution')}
                                                    onChange={e => updateCredit(i, 'role', e.target.value)}
                                                />
                                                <input
                                                    className={styles.creditUrl}
                                                    type="url"
                                                    value={c.url || ''}
                                                    disabled={saving}
                                                    maxLength={500}
                                                    placeholder={communityText('external profile URL (optional)')}
                                                    aria-label={communityText('External profile URL')}
                                                    onChange={e => updateCredit(i, 'url', e.target.value)}
                                                />
                                            </div>
                                            <IconButton
                                                className={styles.creditRemove}
                                                disabled={saving}
                                                onClick={() => removeCredit(i)}
                                                label={communityText('Remove credit for {value1}', {value1: c.who || 'unnamed contributor'})}
                                            >
                                                <X size={14} />
                                            </IconButton>
                                        </div>
                                    ))}
                                    <Button
                                        variant="secondary"
                                        className={styles.creditAdd}
                                        disabled={saving}
                                        onClick={addCredit}
                                    >
                                        <Plus size={14} />{communityText('Add credit')}</Button>
                                </div>
                            ) : <ul className={styles.creditList}>
                                {project.credits.map((c, i) => {
                                    const externalUrl = creditLink(c);
                                    return (
                                        <li key={i}>
                                            {externalUrl ? (
                                                <a
                                                    href={externalUrl}
                                                    className={styles.creditName}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                >{c.who}</a>
                                            ) : (
                                                <Link
                                                    to={`/users/${c.who}`}
                                                    className={styles.creditName}
                                                >{c.who}</Link>
                                            )}
                                            {c.role ? (
                                                <span className={styles.creditRoleText}>
                                                    {' '}
                                                    <RichText text={c.role} />
                                                </span>
                                            ) : null}
                                        </li>
                                    );
                                })}
                            </ul>}
                        </section> : null}

                        <section>
                            <h3>{communityText('AI use')}</h3>
                            <AiUseSummary project={project} onSaved={editing ? null : onSaved} />
                        </section>

                        {(editing || (project.tags && project.tags.length)) ? <section>
                            <h3>{communityText('Tags')}</h3>
                            {editing ? (
                                <div className={styles.tagEditor}>
                                    <input
                                        className={styles.tagInput}
                                        value={tagsText}
                                        disabled={saving}
                                        placeholder={communityText('platformer game pixel-art')}
                                        onChange={e => setTagsText(e.target.value)}
                                    />
                                    <TagSuggestions
                                        tags={parseTags(tagsText)}
                                        disabled={saving}
                                        onChange={tags => setTagsText(tags.join(' '))}
                                    />
                                    <p className={styles.fieldHint}>{communityText('Up to 10 tags.')}</p>
                                </div>
                            ) : <div className={styles.tagRow}>
                                {project.tags.map(tag => (
                                    <Link
                                        key={tag}
                                        to={`/explore?tag=${encodeURIComponent(tag)}`}
                                        className={styles.tag}
                                    >{`#${tag}`}</Link>
                                ))}
                            </div>}
                        </section> : null}

                        <section>
                            <h3>{communityText('Controls')}</h3>
                            {editing ? (
                                <div className={styles.controlEditor}>
                                    {CONTROL_TYPES.map(({key, label, detail, Icon}) => (
                                        <label key={key} className={compatibility[key] ? styles.controlOptionActive : styles.controlOption}>
                                            <input
                                                type="checkbox"
                                                checked={Boolean(compatibility[key])}
                                                disabled={saving}
                                                onChange={event => {
                                                    const {checked} = event.target;
                                                    setCompatibility(current => ({...current, [key]: checked}));
                                                }}
                                            />
                                            <Icon size={19} />
                                            <span><strong>{label}</strong><small>{detail}</small></span>
                                        </label>
                                    ))}
                                </div>
                            ) : Object.entries(project.compatibility || {}).some(([, supported]) => supported) ? (
                                <ProjectCompatibility compatibility={project.compatibility} />
                            ) : (
                                <EmptyState compact title={communityText('No controls listed')}>
                                    {communityText('The creator has not listed supported controls.')}
                                </EmptyState>
                            )}
                        </section>
                    </div>
                )}

                {!editing && project.remixParent ? (
                    <Link
                        to={projectUrl(project.remixParent)}
                        className={styles.remixOf}
                    >
                        <GitFork size={13} />
                        {remixParent && remixParent.title && remixParent.owner ?
                            communityText('Remix of {value1} by {value2}', {
                                value1: remixParent.title,
                                value2: remixParent.owner
                            }) :
                            communityText('Based on another project')}
                    </Link>
                ) : null}
                {!editing && scratchLink ? (
                    <a
                        href={scratchLink}
                        className={styles.remixOf}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        <Import size={13} />{communityText('Imported from Scratch')}</a>
                ) : null}
                {project.isOwner ? (
                    <div className={styles.panelBodyFooter}>
                        {editing ? (
                            <div className={styles.panelBodyActions}>
                                <Button
                                    variant="secondary"
                                    className={styles.panelContentAction}
                                    onClick={cancelEdit}
                                    disabled={saving}
                                >
                                    <X size={14} />{communityText('Cancel')}</Button>
                                <Button
                                    variant="primary"
                                    className={styles.panelSave}
                                    onClick={save}
                                    busy={saving}
                                    busyLabel={communityText('Saving…')}
                                >
                                    <Check size={14} />{communityText('Save')}</Button>
                            </div>
                        ) : (
                            <Button variant="secondary" className={styles.panelContentAction} onClick={startEdit}>
                                <Pencil size={14} />{communityText('Edit details')}</Button>
                        )}
                    </div>
                ) : null}
            </div>
        </aside>
    );
};

export default ProjectInfoPanel;
