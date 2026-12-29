import {unrankedEvent} from './StudioEvents.jsx';
import {formatCommunityMessage, getCommunityLocale} from '../locale.js';
import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
/* eslint-disable max-len */
import React, {useEffect, useRef, useState} from 'react';
import {Link} from 'react-router-dom';
import {CalendarDays, Check, ExternalLink, Gavel, Info, Lightbulb, Medal, MessageCircle, PartyPopper, Play, ScrollText, Settings, Star, Trophy, UserMinus, UserPlus, Users} from 'lucide-react';
import api, {projectUrl} from '../api';
import Avatar from '../components/Avatar.jsx';
import Confetti, {useCelebration} from '../components/Confetti.jsx';
import OrgLabel, {isOrgOwned} from '../components/OrgLabel.jsx';
import UserLink from '../components/UserLink.jsx';
import CommentThread from '../components/CommentThread.jsx';
import useSpaceCommentSource from '../space-comments.js';
import ProjectCard from '../components/ProjectCard.jsx';
import ProjectThumbnail from '../components/ProjectThumbnail.jsx';
import RichText from '../components/RichText.jsx';
import SpaceProjectPicker from '../components/SpaceProjectPicker.jsx';
import UnderlineTabs from '../components/UnderlineTabs.jsx';
import {tabPanelProps} from '../components/SectionTabs.jsx';
import Button from '../components/ui/Button.jsx';
import IconButton from '../components/ui/IconButton.jsx';
import WinnerSeal from '../components/WinnerSeal.jsx';
import CardGrid from '../components/ui/CardGrid.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Notice from '../components/ui/Notice.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import SectionHeading from '../components/ui/SectionHeading.jsx';
import styles from './Challenge.module.css';

const PHASES = {
    'upcoming': {label: 'Starts soon', tone: 'planned'},
    'submissions': {label: 'Submissions open', tone: 'open'},
    'judging': {label: 'Judging', tone: 'building'},
    'awaiting-results': {label: 'Results pending', tone: 'building'},
    'finished': {label: 'Finished', tone: 'shipped'},
    'results': {label: 'Finished', tone: 'shipped'}
};

const AUDIENCE_PHASES = {
    ...PHASES,
    judging: {label: 'Voting open', tone: 'building'}
};

const timestamp = value => {
    const parsed = typeof value === 'number' ? value :
        typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : new Date(value).getTime();
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

const dateTime = value => {
    const parsed = timestamp(value);
    return parsed ? new Date(parsed).toLocaleString(getCommunityLocale(), {dateStyle: 'medium', timeStyle: 'short'}) : formatCommunityMessage('Not set');
};

export const challengePhase = (space, now) => {
    if (timestamp(space.resultsPublishedAt)) return 'results';
    const startsAt = timestamp(space.startsAt);
    const endsAt = timestamp(space.endsAt);
    const judgingEndsAt = timestamp(space.judgingEndsAt);
    if (startsAt && now < startsAt) return 'upcoming';
    if (endsAt && now <= endsAt) return 'submissions';
    if (unrankedEvent(space)) return 'finished';
    if (judgingEndsAt && now <= judgingEndsAt) return 'judging';
    return 'awaiting-results';
};

export const challengeScore = value => {
    const score = Number(value);
    return Number.isFinite(score) && score > 0 ? score.toFixed(1) : 'No score';
};

export const challengeRatingsReady = (criteria, ratings) => (
    criteria.length > 0 && criteria.every(criterion => {
        const value = Number(ratings[criterion.id]);
        return Number.isFinite(value) && value >= 1 && value <= 10;
    })
);

const remaining = (value, now) => {
    const difference = Math.max(0, timestamp(value) - now);
    const days = Math.floor(difference / 86400000);
    const hours = Math.floor((difference % 86400000) / 3600000);
    if (days) return `${days}d ${hours}h`;
    const minutes = Math.floor((difference % 3600000) / 60000);
    return `${hours}h ${minutes}m`;
};

const elapsedFraction = (from, to, now) => {
    const start = timestamp(from);
    const end = timestamp(to);
    if (!start || !end || end <= start) return now >= end ? 1 : 0;
    return Math.min(1, Math.max(0, (now - start) / (end - start)));
};

export const challengeAudienceJudged = space => Boolean(space) && space.votingMode === 'audience';

export const challengeRating = value => {
    const rating = Number(value);
    return Number.isFinite(rating) && rating > 0 ? Math.min(5, rating) : 0;
};

export const challengeWeightedScore = (criteria, ratings) => {
    if (!challengeRatingsReady(criteria, ratings)) return 0;
    let total = 0;
    let weights = 0;
    criteria.forEach(criterion => {
        const weight = Number(criterion.weight) || 1;
        total += Number(ratings[criterion.id]) * weight;
        weights += weight;
    });
    return weights ? total / weights : 0;
};

// The winner comes from the server once results are published. Older API
// responses lack it, so fall back to the entry ranked first.
export const challengeWinner = space => {
    if (!space || !timestamp(space.resultsPublishedAt)) return null;
    if (space.winner && space.winner.id) return space.winner;
    const first = (space.projects || []).find(project => Number(project.place) === 1);
    if (!first) return null;
    const audience = challengeAudienceJudged(space);
    return {
        ...first,
        score: audience ? first.audienceScore : first.judgeScore,
        scoreOutOf: audience ? 5 : 10,
        voteCount: first.audienceVoteCount
    };
};

const isScored = project => Boolean(project.myScore && project.myScore.edited);

const savedRatings = project => Object.fromEntries(((project.myScore && project.myScore.ratings) || []).map(rating => [rating.criterionId, rating.value]));

export const nextUnscoredEntry = (projects, currentId) => {
    const index = projects.findIndex(project => project.id === currentId);
    const ordered = index < 0 ? projects : [...projects.slice(index + 1), ...projects.slice(0, index)];
    return ordered.find(project => !isScored(project)) || null;
};

const STAR_VALUES = [1, 2, 3, 4, 5];

const RADIO_STEPS = {ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1};

const radioKeyTarget = (event, index, count) => {
    let next = null;
    if (event.key in RADIO_STEPS) next = Math.max(0, Math.min(count - 1, index + RADIO_STEPS[event.key]));
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = count - 1;
    if (next === null) return null;
    event.preventDefault();
    const button = event.currentTarget.parentElement.children[next];
    if (button) button.focus();
    return next;
};

const StarRating = ({className, average, count, myVote, revealed, interactive, busy, note, title, onRate}) => {
    const {text: communityText} = useCommunityText();
    const [preview, setPreview] = useState(0);
    // Until voting ends nobody sees the averages, so the stars show your own vote.
    const shown = preview || (revealed ? challengeRating(average) : myVote);
    const label = !revealed ? (myVote ? communityText('You rated this {value1} out of 5', {value1: myVote}) : communityText('Not rated yet')) :
        count ? communityText('Rated {value1} out of 5 from {value2} ratings', {value1: challengeRating(average).toFixed(1), value2: count}) :
            communityText('No ratings yet');
    const star = value => (
        <span className={styles.star} aria-hidden="true">
            <Star size={18} />
            <span className={styles.starFill} style={{width: `${Math.round(Math.max(0, Math.min(1, shown - value + 1)) * 100)}%`}}><Star size={18} fill="currentColor" /></span>
            {revealed && myVote === value ? <i className={styles.starMine} /> : null}
        </span>
    );
    return (
        <div className={className ? `${styles.rating} ${className}` : styles.rating} title={title || label}>
            {interactive ? (
                <div className={preview ? styles.starsPreview : styles.stars} role="radiogroup" aria-label={communityText('Your rating')} onMouseLeave={() => setPreview(0)}>
                    {STAR_VALUES.map((value, index) => (
                        <button
                            key={value}
                            type="button"
                            role="radio"
                            aria-checked={myVote === value}
                            tabIndex={myVote === value || (!myVote && index === 0) ? 0 : -1}
                            onKeyDown={event => radioKeyTarget(event, index, STAR_VALUES.length)}
                            aria-label={communityText('Rate {value1} out of 5', {value1: value})}
                            disabled={busy}
                            onMouseEnter={() => setPreview(value)}
                            onFocus={() => setPreview(value)}
                            onBlur={() => setPreview(0)}
                            onClick={() => onRate(value)}
                        >{star(value)}</button>
                    ))}
                </div>
            ) : (
                <div className={styles.stars} role="img" aria-label={label}>{STAR_VALUES.map(value => <span key={value}>{star(value)}</span>)}</div>
            )}
            {note ? <span className={styles.ratingMeta}><small>{note}</small></span> : !revealed ? (
                <span className={styles.ratingMeta}><small>{myVote ? communityText('Your rating') : communityText('Rate it')}</small></span>
            ) : count ? (
                <span className={styles.ratingMeta}>
                    <strong>{challengeRating(average).toFixed(1)}</strong>
                    <small>{communityText('({value1})', {value1: count})}</small>
                </span>
            ) : <span className={styles.ratingMeta}><small>{communityText('No ratings')}</small></span>}
        </div>
    );
};

const WinnerBanner = ({challengeId, winner, audienceJudged}) => {
    const {text: communityText, rich: communityRich} = useCommunityText();
    const [burst, replay] = useCelebration(`challenge:${challengeId}:${winner.id}`);
    return (
        <section className={styles.winner} aria-label={communityText('Challenge winner')}>
            <Confetti burst={burst} />
            <div className={styles.winnerArt}>
                <Link to={projectUrl(winner)} className={styles.winnerThumb} tabIndex={-1} aria-hidden="true">
                    <ProjectThumbnail project={winner} fallbackClassName={styles.judgeFallback} />
                </Link>
                <WinnerSeal className={styles.winnerSeal} />
            </div>
            <div className={styles.winnerText}>
                <h2><Link to={projectUrl(winner)}>{winner.title}</Link></h2>
                <p className={styles.winnerBy}>{communityRich('Winning entry by {user}', {user: <UserLink username={winner.owner}>{winner.owner}</UserLink>})}</p>
                {audienceJudged ? (
                    <StarRating
                        className={styles.winnerRating}
                        average={winner.score}
                        count={winner.voteCount}
                        revealed
                        note={communityText('{value1} average from {value2} ratings', {value1: challengeScore(winner.score), value2: winner.voteCount || 0})}
                    />
                ) : <p className={styles.winnerScore}>{communityText('Scored {value1} out of 10 by the judges', {value1: challengeScore(winner.score)})}</p>}
                <div className={styles.winnerActions}>
                    <Button as={Link} to={projectUrl(winner)} variant="primary"><Play size={16} />{communityText('Play the winner')}</Button>
                    <IconButton label={communityText('Replay the celebration')} onClick={replay}><PartyPopper size={17} /></IconButton>
                </div>
            </div>
        </section>
    );
};

const Entry = ({challengeId, project, challenge, user, login, load, onError}) => {
    const {text: communityText} = useCommunityText();
    const audienceJudged = challengeAudienceJudged(challenge);
    const audienceVoting = audienceJudged || Boolean(challenge.communityVoting);
    const showRatings = audienceVoting && challenge.phase !== 'upcoming' && challenge.phase !== 'submissions';
    const showJudgeScore = !audienceJudged && challenge.phase === 'results';
    const ownEntry = Boolean(user && user.username && project.owner && user.username.toLowerCase() === project.owner.toLowerCase());
    const canVote = audienceVoting && challenge.phase === 'judging' && !ownEntry;
    const [voting, setVoting] = useState(false);
    const voteInFlight = useRef(new Set());
    const currentContext = useRef(`${challengeId}\u0000${project.id}`);
    currentContext.current = `${challengeId}\u0000${project.id}`;
    useEffect(() => {
        setVoting(false);
    }, [challengeId, project.id]);
    const vote = async value => {
        if (!user) {
            login();
            return;
        }
        const actionContext = `${challengeId}\u0000${project.id}`;
        if (voteInFlight.current.has(actionContext)) return;
        const releaseVote = () => {
            voteInFlight.current.delete(actionContext);
        };
        voteInFlight.current.add(actionContext);
        setVoting(true);
        onError('');
        try {
            await api.voteChallengeEntry(challengeId, project.id, value);
            if (currentContext.current === actionContext) await load();
        } catch (requestError) {
            if (currentContext.current === actionContext) {
                onError(requestError.message || communityText('Could not save your rating.'));
            }
        } finally {
            releaseVote();
            if (currentContext.current === actionContext) setVoting(false);
        }
    };
    return (
        <article className={styles.entry}>
            {challenge.phase === 'results' && project.place ? <span className={styles.place} data-place={project.place}>#{project.place}</span> : null}
            <ProjectCard project={project} />
            {showRatings || showJudgeScore ? (
                <div className={styles.entryFooter}>
                    {showJudgeScore ? <span className={styles.judgeResult} title={communityText('Judge score')}><Gavel size={14} aria-hidden="true" /><strong>{challengeScore(project.judgeScore)}</strong><small>{communityText('/ 10')}</small></span> : null}
                    {showRatings ? (
                        <StarRating
                            average={project.audienceScore}
                            count={project.audienceVoteCount}
                            myVote={Number(project.myVote) || 0}
                            revealed={challenge.phase === 'awaiting-results' || challenge.phase === 'results'}
                            interactive={canVote}
                            busy={voting}
                            note={ownEntry && challenge.phase === 'judging' ? communityText('Your entry') : ''}
                            title={ownEntry && challenge.phase === 'judging' ? communityText('You cannot rate your own entry.') : ''}
                            onRate={vote}
                        />
                    ) : null}
                </div>
            ) : null}
        </article>
    );
};

const ScoreScale = ({label, value, disabled, onChange}) => (
    <div className={styles.scale} role="radiogroup" aria-label={label}>
        {Array.from({length: 10}, (unused, index) => index + 1).map(step => (
            <button
                key={step}
                type="button"
                role="radio"
                aria-checked={Number(value) === step}
                tabIndex={Number(value) === step || (!(Number(value) >= 1) && step === 1) ? 0 : -1}
                onKeyDown={event => {
                    const next = radioKeyTarget(event, step - 1, 10);
                    if (next !== null) onChange(next + 1);
                }}
                className={Number(value) === step ? styles.scaleActive : ''}
                disabled={disabled}
                onClick={() => onChange(step)}
            >{step}</button>
        ))}
    </div>
);

const JudgingWorkspace = ({challengeId, projects, criteria, drafts, setDrafts, load}) => {
    const {text: communityText, rich: communityRich} = useCommunityText();
    const firstUnscored = () => (nextUnscoredEntry(projects, '') || projects[0] || {}).id || '';
    const [selectedId, setSelectedId] = useState(firstUnscored);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState({text: '', error: false});
    const saveInFlight = useRef(false);
    const panelRef = useRef(null);
    const currentId = useRef(challengeId);
    currentId.current = challengeId;

    useEffect(() => {
        setSelectedId(firstUnscored());
        setSaving(false);
        setMessage({text: '', error: false});
    }, [challengeId]);

    const selected = projects.find(project => project.id === selectedId) || projects[0];
    if (!selected) return null;
    const scoredCount = projects.filter(isScored).length;
    const draft = drafts[selected.id] || {ratings: savedRatings(selected), feedback: (selected.myScore && selected.myScore.feedback) || ''};
    const ready = challengeRatingsReady(criteria, draft.ratings);
    const weighted = challengeWeightedScore(criteria, draft.ratings);
    const remainingAfter = nextUnscoredEntry(projects, selected.id);
    const updateDraft = patch => setDrafts(current => ({...current, [selected.id]: {...draft, ...patch}}));

    const select = projectId => {
        setSelectedId(projectId);
        setMessage({text: '', error: false});
        if (panelRef.current && window.matchMedia && window.matchMedia('(max-width: 860px)').matches) {
            panelRef.current.scrollIntoView({behavior: 'smooth', block: 'start'});
        }
    };

    const save = async advance => {
        if (saveInFlight.current) return;
        if (!ready) {
            setMessage({text: communityText('Give every criterion a score from 1 to 10.'), error: true});
            return;
        }
        const actionId = challengeId;
        const project = selected;
        const releaseSave = () => {
            saveInFlight.current = false;
        };
        saveInFlight.current = true;
        setSaving(true);
        setMessage({text: '', error: false});
        try {
            await api.scoreChallengeEntry(challengeId, project.id, {
                ratings: criteria.map(criterion => ({criterionId: criterion.id, value: Number(draft.ratings[criterion.id])})),
                feedback: draft.feedback.trim()
            });
            if (currentId.current !== actionId) return;
            await load().catch(() => {});
            if (currentId.current !== actionId) return;
            setDrafts(current => {
                const next = {...current};
                delete next[project.id];
                return next;
            });
            const next = advance ? nextUnscoredEntry(projects, project.id) : null;
            if (next) select(next.id);
            setMessage({text: next ? communityText('Saved {value1}.', {value1: project.title}) : communityText('Score saved.'), error: false});
        } catch (error) {
            if (currentId.current === actionId) setMessage({text: error.message || communityText('Could not save this score.'), error: true});
        } finally {
            releaseSave();
            if (currentId.current === actionId) setSaving(false);
        }
    };

    return (
        <div className={styles.judging}>
            <div className={styles.judgeProgress}>
                <span>{scoredCount === projects.length ? communityText('Every entry has your score. You can still change them until judging ends.') : communityText('{value1} of {value2} entries scored', {value1: scoredCount, value2: projects.length})}</span>
                <span className={styles.progress}><span className={styles.progressFill} style={{width: `${Math.round((scoredCount / projects.length) * 100)}%`}} /></span>
            </div>
            <div className={styles.judgeLayout}>
                <ol className={styles.judgeQueue} aria-label={communityText('Entries to judge')}>
                    {projects.map(project => {
                        const scored = isScored(project);
                        const state = drafts[project.id] ? 'draft' : scored ? 'scored' : 'todo';
                        return (
                            <li key={project.id}>
                                <button type="button" className={project.id === selected.id ? styles.queueActive : styles.queueItem} aria-current={project.id === selected.id ? 'true' : null} onClick={() => select(project.id)}>
                                    <span className={styles.queueThumb}><ProjectThumbnail project={project} fallbackClassName={styles.queueFallback} lazy /></span>
                                    <span className={styles.queueText}><strong>{project.title}</strong><small>{project.owner}</small></span>
                                    <span className={styles.queueStatus} data-state={state}>
                                        {state === 'draft' ? communityText('Unsaved') : scored ? <><Check size={13} aria-hidden="true" />{challengeScore(challengeWeightedScore(criteria, savedRatings(project)))}</> : communityText('To do')}
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ol>
                <form
                    ref={panelRef}
                    className={styles.judgePanel}
                    onSubmit={event => {
                        event.preventDefault();
                        save(true);
                    }}
                >
                    <header className={styles.judgeEntry}>
                        <Link to={projectUrl(selected)} target="_blank" rel="noopener noreferrer" className={styles.judgeThumb} aria-label={communityText('Open {value1}', {value1: selected.title})}>
                            <ProjectThumbnail project={selected} fallbackClassName={styles.judgeFallback} />
                        </Link>
                        <div className={styles.judgeEntryText}>
                            <h3>{selected.title}</h3>
                            <span>{communityRich('by {user}', {user: <UserLink username={selected.owner}>{selected.owner}</UserLink>})}</span>
                            <Button as={Link} to={projectUrl(selected)} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} />{communityText('Play in new tab')}</Button>
                        </div>
                    </header>
                    <fieldset className={styles.judgeCriteria} disabled={saving}>
                        {criteria.map(criterion => (
                            <div key={criterion.id} className={styles.judgeCriterion}>
                                <div className={styles.judgeCriterionText}>
                                    <strong>{criterion.name}</strong>
                                    {criteria.length > 1 && Number(criterion.weight) > 1 ? <span className={styles.judgeWeight}>{communityText('×{value1} weight', {value1: criterion.weight})}</span> : null}
                                    {criterion.description ? <small>{criterion.description}</small> : null}
                                </div>
                                <ScoreScale
                                    label={criterion.name}
                                    value={draft.ratings[criterion.id]}
                                    disabled={saving}
                                    onChange={value => updateDraft({ratings: {...draft.ratings, [criterion.id]: value}})}
                                />
                            </div>
                        ))}
                        {!criteria.length ? <p>{communityText('No judging criteria are configured.')}</p> : null}
                        <label className={styles.feedbackField}>
                            <span>{communityText('Private feedback for the host')}</span>
                            <textarea maxLength={2000} value={draft.feedback} onChange={event => updateDraft({feedback: event.target.value})} placeholder={communityText('Optional notes on this entry')} />
                        </label>
                    </fieldset>
                    <footer className={styles.judgeActions}>
                        {ready ? <span className={styles.judgeTotal}><strong>{weighted.toFixed(1)}</strong><small>{communityText('/ 10 overall')}</small></span> : <span className={styles.judgeTotal}><small>{communityText('Score every criterion to save.')}</small></span>}
                        {message.text ? <span className={message.error ? styles.judgeMessageError : styles.judgeMessage} role={message.error ? 'alert' : 'status'}>{message.text}</span> : null}
                        <div className={styles.judgeButtons}>
                            {remainingAfter ? <Button disabled={!ready || saving} onClick={() => save(false)}>{communityText('Save')}</Button> : null}
                            <Button variant="primary" type="submit" busy={saving} busyLabel={communityText('Saving…')} disabled={!ready}>{remainingAfter ? communityText('Save and next') : communityText('Save score')}</Button>
                        </div>
                    </footer>
                </form>
            </div>
        </div>
    );
};

const Timeline = ({space, phase, now, audienceJudged}) => {
    const {text: communityText} = useCommunityText();
    const finished = phase === 'finished' || phase === 'results' || phase === 'awaiting-results';
    const published = phase === 'results';
    const steps = [
        {
            key: 'open',
            icon: CalendarDays,
            label: communityText('Submissions open'),
            at: space.startsAt,
            done: phase !== 'upcoming',
            active: phase === 'upcoming',
            countdown: phase === 'upcoming' ? communityText('Starts in {value1}', {value1: remaining(space.startsAt, now)}) : '',
            progress: phase === 'upcoming' ? 0 : phase === 'submissions' ? elapsedFraction(space.startsAt, space.endsAt, now) : 1
        },
        {
            key: 'close',
            icon: Trophy,
            label: communityText('Submissions close'),
            at: space.endsAt,
            done: phase === 'judging' || finished,
            active: phase === 'submissions',
            countdown: phase === 'submissions' ? communityText('{value1} left to enter', {value1: remaining(space.endsAt, now)}) : '',
            progress: finished ? 1 : phase === 'judging' ? elapsedFraction(space.endsAt, space.judgingEndsAt, now) : 0
        },
        {
            key: 'judging',
            icon: audienceJudged ? Star : Gavel,
            label: audienceJudged ? communityText('Voting ends') : communityText('Judging ends'),
            at: space.judgingEndsAt,
            done: finished,
            active: phase === 'judging',
            countdown: phase === 'judging' ? (audienceJudged ? communityText('{value1} of voting left', {value1: remaining(space.judgingEndsAt, now)}) : communityText('{value1} of judging left', {value1: remaining(space.judgingEndsAt, now)})) : '',
            ...(published ? {progress: 1} : {})
        },
        ...(published ? [{
            key: 'results',
            icon: Medal,
            label: communityText('Winner announced'),
            at: space.resultsPublishedAt,
            done: true,
            active: false,
            countdown: ''
        }] : [])
    ];
    return (
        <ol className={styles.timeline} aria-label={communityText('Challenge schedule')}>
            {(unrankedEvent(space) ? steps.slice(0, 2) : steps).map(step => (
                <li key={step.key} className={step.active ? styles.stepActive : step.done ? styles.stepDone : styles.step}>
                    <div className={styles.stepTrack}>
                        <span className={styles.stepDot}><step.icon size={13} aria-hidden="true" /></span>
                        {typeof step.progress === 'number' ? <span className={styles.progress}><span className={styles.progressFill} style={{width: `${Math.round(step.progress * 100)}%`}} /></span> : null}
                    </div>
                    <span className={styles.stepLabel}>{step.label}</span>
                    <strong className={styles.stepDate}>{dateTime(step.at)}</strong>
                    {step.countdown ? <span className={styles.stepCountdown}>{step.countdown}</span> : null}
                </li>
            ))}
        </ol>
    );
};

const resultScore = (project, audienceJudged, communityText) => {
    if (!audienceJudged) return <strong>{challengeScore(project.judgeScore)}<small>{communityText('/ 10')}</small></strong>;
    if (!project.audienceVoteCount) return <small>{communityText('No ratings')}</small>;
    return <strong>{challengeScore(project.audienceScore)}<small>{communityText('/ 5 from {value1} ratings', {value1: project.audienceVoteCount})}</small></strong>;
};

const Results = ({projects, audienceJudged}) => {
    const {text: communityText, rich: communityRich} = useCommunityText();
    const podium = projects.filter(project => project.place && project.place <= 3);
    const rest = projects.filter(project => !project.place || project.place > 3);
    return (
        <React.Fragment>
            {podium.length ? (
                <ol className={styles.podium} aria-label={communityText('Top three')}>
                    {podium.map(project => (
                        <li key={project.id} className={styles.podiumEntry}>
                            <Link to={projectUrl(project)} className={styles.podiumThumb} tabIndex={-1} aria-hidden="true">
                                <ProjectThumbnail project={project} fallbackClassName={styles.judgeFallback} lazy />
                            </Link>
                            <span className={styles.medal} data-place={project.place}>{`#${project.place}`}</span>
                            <div className={styles.podiumText}>
                                <Link to={projectUrl(project)}>{project.title}</Link>
                                <span>{communityRich('by {user}', {user: <UserLink username={project.owner}>{project.owner}</UserLink>})}</span>
                            </div>
                            <div className={styles.podiumScore}>{resultScore(project, audienceJudged, communityText)}</div>
                        </li>
                    ))}
                </ol>
            ) : null}
            {rest.length ? (
                <ol className={styles.resultList} aria-label={podium.length ? communityText('Other entries') : communityText('All entries')}>
                    {rest.map(project => (
                        <li key={project.id}>
                            <span className={styles.resultPlace}>{project.place ? `#${project.place}` : '-'}</span>
                            <Link to={projectUrl(project)} className={styles.resultThumb} tabIndex={-1} aria-hidden="true">
                                <ProjectThumbnail project={project} fallbackClassName={styles.queueFallback} lazy />
                            </Link>
                            <div><Link to={projectUrl(project)}>{project.title}</Link><span>{communityRich('by {user}', {user: <UserLink username={project.owner}>{project.owner}</UserLink>})}</span></div>
                            {resultScore(project, audienceJudged, communityText)}
                        </li>
                    ))}
                </ol>
            ) : null}
        </React.Fragment>
    );
};

const Challenge = ({id, space, user, login, load}) => {
    const {text: communityText, rich: communityRich} = useCommunityText();
    const [tab, setTab] = useState(space.phase === 'results' ? 'results' : 'overview');
    const [error, setError] = useState('');
    const [actionBusy, setActionBusy] = useState('');
    const [judgeDrafts, setJudgeDrafts] = useState({});
    const [now, setNow] = useState(Date.now());
    const actionInFlight = useRef(new Set());
    const currentId = useRef(id);
    currentId.current = id;
    const clockPhase = challengePhase(space, now);
    const ranked = !unrankedEvent(space);
    const currentPhase = space.phase || clockPhase;
    const audienceJudged = challengeAudienceJudged(space);
    const phase = (audienceJudged ? AUDIENCE_PHASES : PHASES)[currentPhase] || PHASES.upcoming;
    const liveSpace = {...space, phase: currentPhase};
    const criteria = space.criteria || [];
    const judges = space.judges || [];
    const winner = currentPhase === 'results' ? challengeWinner(space) : null;
    const winnerBadges = winner && winner.owner ? {[String(winner.owner).toLowerCase()]: communityText('Winner')} : null;
    const commentSource = useSpaceCommentSource(id);
    const viewerKey = user && user.username ? user.username.toLowerCase() : '';
    const hasSubmitted = Boolean(viewerKey) && (space.projects || []).some(project => String(project.owner || '').toLowerCase() === viewerKey);
    const judgeQueue = (space.projects || []).filter(project => !viewerKey || String(project.owner || '').toLowerCase() !== viewerKey);

    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 30000);
        return () => clearInterval(timer);
    }, []);

    useEffect(() => {
        setActionBusy('');
        setError('');
        setJudgeDrafts({});
    }, [id]);

    const phaseCheck = useRef({phase: '', attempts: 0, at: 0});
    useEffect(() => {
        if (!space.phase || clockPhase === space.phase) return;
        const check = phaseCheck.current;
        if (check.phase !== clockPhase) {
            phaseCheck.current = {phase: clockPhase, attempts: 0, at: 0};
        } else if (Date.now() - check.at < Math.min(30000 * (2 ** check.attempts), 600000)) {
            return;
        }
        phaseCheck.current = {
            phase: clockPhase,
            attempts: phaseCheck.current.attempts + 1,
            at: Date.now()
        };
        load().catch(() => {});
    }, [clockPhase, space.phase, now, load]);

    const respondToJudgeInvite = async accepted => {
        const actionId = id;
        if (actionInFlight.current.has(actionId)) return;
        const releaseAction = () => {
            actionInFlight.current.delete(actionId);
        };
        actionInFlight.current.add(actionId);
        setActionBusy('invite');
        setError('');
        try {
            await api.respondJudgeInvitation(id, accepted);
            if (currentId.current === actionId) await load();
        } catch (requestError) {
            if (currentId.current === actionId) {
                setError(requestError.message || communityText('Could not respond to the invitation.'));
            }
        } finally {
            releaseAction();
            if (currentId.current === actionId) setActionBusy('');
        }
    };

    const toggleJoined = async () => {
        if (!user) {
            login();
            return;
        }
        if (space.joined && hasSubmitted) {
            setError(communityText('Remove your submission before leaving the challenge.'));
            return;
        }
        const actionId = id;
        if (actionInFlight.current.has(actionId)) return;
        const releaseAction = () => {
            actionInFlight.current.delete(actionId);
        };
        actionInFlight.current.add(actionId);
        setActionBusy('join');
        setError('');
        try {
            if (space.joined) await api.leaveChallenge(id);
            else await api.joinChallenge(id);
            if (currentId.current === actionId) await load();
        } catch (requestError) {
            if (currentId.current === actionId) {
                setError(requestError.message || communityText('Could not update your participation.'));
            }
        } finally {
            releaseAction();
            if (currentId.current === actionId) setActionBusy('');
        }
    };

    const tabs = [
        {key: 'overview', label: communityText('Overview')},
        {key: 'submissions', label: <>{communityText('Submissions')} <b>{space.projects.length}</b></>},
        ...(space.isJudge && !audienceJudged && currentPhase === 'judging' ? [{key: 'judging', label: communityText('Judge entries')}] : []),
        ...(currentPhase === 'results' ? [{key: 'results', label: communityText('Results')}] : [])
    ];

    useEffect(() => {
        if (tabs.some(item => item.key === tab)) return;
        setTab(currentPhase === 'results' ? 'results' : 'overview');
    }, [currentPhase, space.isJudge, tab]);

    return (
        <main className={styles.page}>
            {space.judgeInvited ? (
                <Notice
                    icon={Gavel}
                    className={styles.invite}
                    title={communityRich('{user} invited you to judge this challenge.', {user: <UserLink username={space.owner}>{space.owner}</UserLink>})}
                    action={(
                        <React.Fragment>
                            <Button variant="primary" busy={actionBusy === 'invite'} busyLabel={communityText('Responding…')} disabled={Boolean(actionBusy)} onClick={() => respondToJudgeInvite(true)}>{communityText('Accept')}</Button>
                            <Button disabled={Boolean(actionBusy)} onClick={() => respondToJudgeInvite(false)}>{communityText('Decline')}</Button>
                        </React.Fragment>
                    )}
                >
                    {communityText('Judges score every submission against the published criteria.')}
                </Notice>
            ) : null}
            <PageHeader
                backTo={space.studioId ? `/spaces/${space.studioId}?tab=events` : '/spaces?kind=challenge'}
                backLabel={space.studioTitle || communityText('All challenges')}
                icon={Trophy}
                title={space.title}
                lead={(
                    <span className={styles.meta}>
                        <span className={styles.phase} data-tone={phase.tone}>{communityText(phase.label)}</span>
                        <Link to={`/users/${space.owner}`} className={styles.hostLink}><Avatar username={space.owner} size={22} /><span>{communityText('Hosted by {value1}', {value1: space.owner})}</span></Link>
                        <OrgLabel owned={isOrgOwned(space)} />
                    </span>
                )}
                actions={(
                    <React.Fragment>
                        {(currentPhase === 'upcoming' || currentPhase === 'submissions') ? <Button variant={space.joined ? 'secondary' : 'primary'} busy={actionBusy === 'join'} busyLabel={communityText('Updating…')} disabled={Boolean(actionBusy)} onClick={toggleJoined}>{space.joined ? <UserMinus size={16} /> : <UserPlus size={16} />}{space.eventType ? (space.joined ? communityText('Leave event') : communityText('Join event')) : (space.joined ? communityText('Leave challenge') : communityText('Join challenge'))}</Button> : null}
                        {space.canManage ? <Button as={Link} to={`/spaces/${id}/manage`}><Settings size={16} />{space.eventType ? communityText('Manage event') : communityText('Manage challenge')}</Button> : null}
                    </React.Fragment>
                )}
            >
                <Timeline space={space} phase={currentPhase} now={now} audienceJudged={audienceJudged} />
            </PageHeader>
            {winner ? <WinnerBanner challengeId={id} winner={winner} audienceJudged={audienceJudged} /> : null}
            <UnderlineTabs items={tabs} value={tab} onChange={setTab} className={styles.tabs} ariaLabel={communityText('Challenge sections')} idPrefix="challenge" />
            {error ? <Notice variant="error" className={styles.pageNotice}>{error}</Notice> : null}
            <div {...tabPanelProps('challenge', tab)}>
                {tab === 'overview' ? (
                    <div className={styles.overview}>
                        <div className={styles.mainColumn}>
                            {space.theme ? (
                                <section className={styles.theme}>
                                    <Lightbulb size={22} aria-hidden="true" />
                                    <div><span>{communityText('Theme')}</span><strong>{space.theme}</strong></div>
                                </section>
                            ) : null}
                            <section className={styles.section}>
                                <SectionHeading icon={Info} title={space.eventType ? communityText('About this event') : communityText('About this challenge')} />
                                <div className={styles.longText}><RichText text={space.description || communityText('The host has not added a description yet.')} /></div>
                            </section>
                            <section className={styles.section}>
                                <SectionHeading icon={ScrollText} title={communityText('Rules')} />
                                <div className={styles.longText}><RichText text={space.rules || communityText('The host has not added rules yet.')} /></div>
                            </section>
                        </div>
                        <aside className={styles.sidebar}>
                            <dl className={styles.facts}>
                                <div><dt>{communityText('Joined')}</dt><dd>{space.participantCount || 0}</dd></div>
                                <div><dt>{communityText('Submissions')}</dt><dd>{space.projects.length}</dd></div>
                                {ranked ? <div><dt>{communityText('Winner picked by')}</dt><dd>{audienceJudged ? communityText('Audience') : communityText('Judges')}</dd></div> : null}
                            </dl>
                            {ranked && audienceJudged ? (
                                <div className={styles.sidebarBlock}>
                                    <h2><Star size={16} aria-hidden="true" />{communityText('Audience vote')}</h2>
                                    <p className={styles.sidebarText}>{currentPhase === 'results' ? communityText('Voting has closed. Signed-in members rated each entry from 1 to 5 stars, and the entry with the highest average rating won.') :
                                        currentPhase === 'awaiting-results' ? communityText('Voting has closed. The winner will be announced when the host publishes the results.') :
                                            communityText('Once submissions close, anyone signed in can rate each entry from 1 to 5 stars. Ratings stay hidden until voting ends, and the entry with the highest average rating wins.')}</p>
                                </div>
                            ) : null}
                            {ranked && !audienceJudged && space.communityVoting ? <p className={styles.sidebarText}>{communityText('Audience ratings are open during judging. They are shown next to each entry but do not decide the winner.')}</p> : null}
                            {ranked && !audienceJudged ? (
                                <React.Fragment>
                                    <div className={styles.sidebarBlock}>
                                        <h2><Gavel size={16} aria-hidden="true" />{communityText('Judging criteria')}</h2>
                                        {criteria.length ? (
                                            <ul className={styles.criteria}>
                                                {criteria.map(criterion => (
                                                    <li key={criterion.id}>
                                                        <div>
                                                            <strong>{criterion.name}</strong>
                                                            {criteria.length > 1 ? <span className={styles.weight} aria-label={communityText('Weight {value1} of 5', {value1: criterion.weight})}>{[1, 2, 3, 4, 5].map(step => <i key={step} className={step <= criterion.weight ? styles.weightOn : ''} />)}</span> : null}
                                                        </div>
                                                        {criterion.description ? <p>{criterion.description}</p> : null}
                                                    </li>
                                                ))}
                                            </ul>
                                        ) : <p className={styles.sidebarEmpty}>{communityText('No judging criteria are configured.')}</p>}
                                    </div>
                                    <div className={styles.sidebarBlock}>
                                        <h2><Users size={16} aria-hidden="true" />{communityText('Judges')}</h2>
                                        {judges.length ? (
                                            <ul className={styles.people}>
                                                {judges.map(name => <li key={name}><Link to={`/users/${name}`}><Avatar username={name} size={28} /><span>{name}</span></Link></li>)}
                                            </ul>
                                        ) : <p className={styles.sidebarEmpty}>{communityText('No judges announced yet.')}</p>}
                                    </div>
                                </React.Fragment>
                            ) : null}
                        </aside>
                        <section className={styles.community} id="space-comments">
                            <SectionHeading icon={MessageCircle} title={communityText('Community')} lead={communityText('Questions, progress updates, and discussion about the challenge.')} />
                            <CommentThread source={commentSource} canModerate={Boolean(space.canManage)} canPin={Boolean(space.canManage)} reportContext={`challenge ${space.title}`} draftKey={`space:${id}`} authorBadges={winnerBadges} />
                        </section>
                    </div>
                ) : null}
                {tab === 'submissions' ? (
                    <section>
                        <SectionHeading
                            icon={Trophy}
                            title={communityText('Submissions')}
                            count={space.projects.length}
                            lead={currentPhase === 'submissions' ? communityText('Enter a shared or unlisted project before submissions close.') :
                                currentPhase === 'judging' && (audienceJudged || space.communityVoting) ? communityText('Click the stars to rate an entry. Ratings stay hidden until voting ends, and you can change yours until then.') :
                                    currentPhase === 'results' ? communityText('This challenge has finished. Entries are shown in their final ranking.') :
                                        communityText('Submissions are locked for this challenge.')}
                            actions={currentPhase === 'submissions' && (space.openSubmissions || space.canManage) ? <SpaceProjectPicker space={liveSpace} onAdded={load} /> : null}
                        />
                        {space.projects.length ? <CardGrid>{space.projects.map(project => <Entry key={project.id} challengeId={id} project={project} challenge={liveSpace} user={user} login={login} load={load} onError={setError} />)}</CardGrid> : <EmptyState icon={Trophy} title={communityText('No submissions yet')}>{communityText('The first entry will appear here.')}</EmptyState>}
                    </section>
                ) : null}
                {tab === 'results' ? (
                    <section>
                        <SectionHeading icon={Medal} title={communityText('Final results')} lead={audienceJudged ? communityText('Ranked by average audience rating. Ties go to the entry with more ratings.') : communityText('Ranked by the judges using the criteria shown on the overview.')} />
                        {space.projects.length ? <Results projects={space.projects} audienceJudged={audienceJudged} /> : <EmptyState compact icon={Medal} title={communityText('No results')}>{communityText('This challenge did not receive any submissions.')}</EmptyState>}
                    </section>
                ) : null}
                {tab === 'judging' ? (
                    <section>
                        <SectionHeading icon={Gavel} title={communityText('Judge entries')} lead={communityText('Play each entry, then score it from 1 to 10 on every criterion. Only the host sees your feedback.')} />
                        {judgeQueue.length ? <JudgingWorkspace challengeId={id} projects={judgeQueue} criteria={criteria} drafts={judgeDrafts} setDrafts={setJudgeDrafts} load={load} /> : <EmptyState icon={Gavel} title={communityText('No entries to judge')}>{space.projects.length ? communityText('The only entry is your own, and judges cannot score their own entry.') : communityText('Submissions will appear here after the deadline.')}</EmptyState>}
                    </section>
                ) : null}
            </div>
        </main>
    );
};

export default Challenge;
