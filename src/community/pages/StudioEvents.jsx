import React, {useState} from 'react';
import {Link} from 'react-router-dom';
import {CalendarDays, CalendarPlus, Hammer, MessagesSquare, Palette, Repeat, Trophy} from 'lucide-react';
import useLatest from '../use-latest.js';
import {useCommunityIntl} from '../i18n.jsx';
import {formatDateTime} from '../format.js';
import {isOrgOwned} from '../components/OrgLabel.jsx';
import Button from '../components/ui/Button.jsx';
import Notice from '../components/ui/Notice.jsx';
import SectionHeading from '../components/ui/SectionHeading.jsx';
import api from '../api';
import styles from './Studio.module.css';

const formats = text => ({
    jam: [Trophy, text('Game jam')],
    showcase: [Palette, text('Showcase')],
    build: [Hammer, text('Collaborative build')],
    feedback: [MessagesSquare, text('Feedback session')],
    remix: [Repeat, text('Remix challenge')]
});

export const unrankedEvent = space => ['build', 'showcase', 'feedback'].includes(space.eventType);

export const eventSchedule = (start, end, count) => {
    const first = new Date(start);
    const last = new Date(end);
    if (!(first < last)) return [];
    return Array.from({length: count}, (_, week) => {
        const later = date => new Date(date).setDate(date.getDate() + (7 * week));
        return {startsAt: later(first), endsAt: later(last)};
    });
};

const ScheduleEvent = ({space, close, load}) => {
    const {text} = useCommunityIntl();
    const beginSchedule = useLatest();
    const [eventType, setType] = useState('jam');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [created, setCreated] = useState(0);
    const ranked = !unrankedEvent({eventType});
    const submit = async event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const dates = eventSchedule(form.get('start'), form.get('end'), Number(form.get('weeks')));
        if (!dates.length || dates[0].endsAt <= Date.now()) {
            setError(text('Choose an end time after the start and in the future.'));
            return;
        }
        const active = beginSchedule()(() => true);
        setBusy(true);
        setError('');
        let completed = 0;
        try {
            for (const date of dates) {
                await api.createSpace({
                    ...date,
                    kind: 'challenge',
                    visibility: 'public',
                    studioId: space._id,
                    eventType,
                    title: form.get('title').trim(),
                    description: form.get('description').trim(),
                    openSubmissions: true,
                    votingMode: form.get('voting') || 'judges',
                    ...(isOrgOwned(space) ? {org: space.owner} : {})
                });
                if (!active()) return;
                completed++;
                setCreated(completed);
            }
            await load();
            if (active()) close();
        } catch (e) {
            if (!active()) return;
            setError(e.message || text('Could not schedule the event.'));
            if (completed) load().catch(() => {});
        } finally {
            if (active()) setBusy(false);
        }
    };
    return (
        <form className={styles.form} onSubmit={submit}>
            <fieldset disabled={busy || Boolean(created)}>
                <legend>{text('Event format')}</legend>
                <div className={styles.choices}>
                    {Object.entries(formats(text)).map(([key, [Icon, label]]) => (
                        <label key={key}>
                            <input
                                type="radio"
                                name="format"
                                checked={eventType === key}
                                onChange={() => setType(key)}
                            />
                            <Icon size={16} />{label}
                        </label>
                    ))}
                </div>
            </fieldset>
            <label>{text('Event name')}<input name="title" required maxLength={100} /></label>
            <label>{text('How to take part')}<textarea name="description" rows={3} required maxLength={5000} /></label>
            <div className={styles.dates}>
                <label>{text('Starts')}<input type="datetime-local" required name="start" /></label>
                <label>{text('Ends')}<input type="datetime-local" required name="end" /></label>
            </div>
            {ranked ? (
                <fieldset>
                    <legend>{text('Who picks the winner?')}</legend>
                    <div className={styles.choices}>
                        <label>
                            <input type="radio" name="voting" value="audience" defaultChecked />{text('Audience vote')}
                        </label>
                        <label><input type="radio" name="voting" value="judges" />{text('Invited judges')}</label>
                    </div>
                </fieldset>
            ) : <p className={styles.hint}>{text('Everyone can share projects. There are no scores or winners.')}</p>}
            <fieldset>
                <legend>{text('Schedule')}</legend>
                <div className={styles.choices}>
                    <label><input type="radio" name="weeks" value="1" defaultChecked />{text('Once')}</label>
                    <label><input type="radio" name="weeks" value="4" />{text('Weekly for four weeks')}</label>
                </div>
            </fieldset>
            <p className={styles.hint}>
                {text('Each date creates a public event, uses one space and notifies members.')}
            </p>
            {error ? <Notice variant="error">{error}</Notice> : null}
            {error && created ? (
                <Notice>
                    {text('Already scheduled {count} events. Check the list before adding more.', {
                        count: created
                    })}
                </Notice>
            ) : null}
            <div className={styles.actions}>
                <Button variant="primary" type="submit" disabled={Boolean(created)} busy={busy}>
                    <CalendarPlus size={16} />{text('Schedule event')}
                </Button>
                <Button onClick={close} disabled={busy}>{created ? text('Close') : text('Cancel')}</Button>
            </div>
        </form>
    );
};

export const eventEnd = item => item.resultsPublishedAt ||
    (unrankedEvent(item) ? item.endsAt : item.judgingEndsAt || item.endsAt);

export const EventRows = ({events, now}) => {
    const {text} = useCommunityIntl();
    const labels = formats(text);
    return events.map(item => {
        const [Icon, label] = labels[item.eventType] || [CalendarDays, text('Challenge')];
        const future = item.startsAt > now;
        const end = eventEnd(item);
        const date = formatDateTime(end);
        let status = text('Ends {date}', {date: formatDateTime(item.endsAt)});
        if (future) status = text('Starts {date}', {date: formatDateTime(item.startsAt)});
        else if (end < now) status = text('Ended {date}', {date});
        else if (item.endsAt < now) {
            status = item.votingMode === 'audience' ?
                text('Voting ends {date}', {date}) : text('Judging ends {date}', {date});
        }
        return (
            <Link key={item._id} className={styles.row} to={`/spaces/${item._id}`}>
                <span className={styles.symbol}><Icon size={20} /></span>
                <span className={styles.details}>
                    <strong>{item.title}</strong>
                    <small>{label} · {status}</small>
                </span>
                <small>{text('{count} joined', {count: item.participantCount || 0})}</small>
            </Link>
        );
    });
};

const StudioEvents = ({space, home, load}) => {
    const {text} = useCommunityIntl();
    const [writing, setWriting] = useState(false);
    const now = Date.now();
    const events = space.events || [];
    const active = events.filter(item => eventEnd(item) >= now);
    const past = events.filter(item => eventEnd(item) < now).reverse();
    const canHost = space.canHost;
    if (home && !active.length) return null;
    return (
        <section>
            <SectionHeading
                icon={CalendarDays}
                title={home ? text('Happening now and next') : text('Events')}
                link={home ? `/spaces/${space._id}?tab=events` : null}
                actions={!home && canHost && !writing ? (
                    <Button variant="primary" onClick={() => setWriting(true)}>
                        <CalendarPlus size={16} />{text('New event')}
                    </Button>
                ) : null}
            />
            {writing && canHost ? <ScheduleEvent space={space} load={load} close={() => setWriting(false)} /> : null}
            {!active.length && !writing ? <p className={styles.hint}>{space.visibility === 'public' ?
                text('No events scheduled yet.') : text('Only public studios can host events.')}</p> : null}
            <EventRows events={home ? active.slice(0, 3) : active} now={now} />
            {!home && past.length ? (
                <>
                    <SectionHeading icon={CalendarDays} title={text('Past events')} />
                    <EventRows events={past} now={now} />
                </>
            ) : null}
        </section>
    );
};

export default StudioEvents;
