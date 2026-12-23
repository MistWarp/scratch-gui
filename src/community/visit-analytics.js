import {local} from '../modules/storage';
import {analyticsEnabled, track} from './analytics';

const FIRST_VISIT_KEY = 'mw:first-visit-day';
const VISIT_KEY = 'mw:visit';
const VISIT_IDLE_MS = 30 * 60 * 1000;
const MAX_SEEN = 40;
const DEPTHS = [2, 3, 5, 10];

const ACTIONS = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'];

let acted = false;
let waiting = false;

const automated = () => typeof navigator !== 'undefined' && navigator.webdriver === true;

const today = () => new Date().toISOString()
    .slice(0, 10);

const stringList = value => Array.isArray(value) && value.every(item => typeof item === 'string');

const validVisit = value => Boolean(value && typeof value === 'object' &&
    Number(value.last) > 0 && stringList(value.seen) && stringList(value.tracked));

export const visitKind = (firstVisitDay, day) => (firstVisitDay && firstVisitDay < day ? 'returning' : 'new');

export const depthMilestone = count => (DEPTHS.includes(count) ? String(count) : '');

export const currentVisit = (now = Date.now()) => {
    const stored = local.readJSON(VISIT_KEY, null);
    if (!validVisit(stored)) return {last: now, seen: [], tracked: []};
    const idle = now - Number(stored.last);
    if (idle > VISIT_IDLE_MS || idle < -VISIT_IDLE_MS) return {last: now, seen: [], tracked: []};
    return stored;
};

const saveVisit = (visit, now) => {
    local.writeJSON(VISIT_KEY, {last: now, seen: visit.seen, tracked: visit.tracked});
};

export const visitProjects = (now = Date.now()) => currentVisit(now).seen;

const startedKey = visit => visit.tracked.find(key => key.startsWith('visit_start:'));

const withVisitStart = visit => {
    if (startedKey(visit) || !analyticsEnabled()) return visit;
    const day = today();
    const firstVisitDay = local.readString(FIRST_VISIT_KEY);
    if (!firstVisitDay) local.writeString(FIRST_VISIT_KEY, day);
    const variant = visitKind(firstVisitDay, day);
    track('visit_start', {variant});
    return {...visit, tracked: [...visit.tracked, `visit_start:${variant}`]};
};

const refreshVisit = (now = Date.now()) => {
    saveVisit(withVisitStart(currentVisit(now)), now);
};

const startOnFirstAction = () => {
    if (waiting) return;
    waiting = true;
    const start = () => {
        acted = true;
        ACTIONS.forEach(name => window.removeEventListener(name, start, true));
        refreshVisit();
    };
    ACTIONS.forEach(name => window.addEventListener(name, start, {capture: true, passive: true}));
};

export const touchVisit = now => {
    if (automated()) return;
    if (acted) refreshVisit(now);
    else startOnFirstAction();
};

export const trackVisitStart = touchVisit;

export const rememberVisitProject = (id, now = Date.now()) => {
    const visit = withVisitStart(currentVisit(now));
    const earlier = visit.seen;
    const seen = [...earlier.filter(item => item !== id), id].slice(-MAX_SEEN);
    saveVisit({...visit, seen}, now);
    return earlier.length >= MAX_SEEN ? 0 : seen.length;
};

export const trackVisitDepth = (count, now = Date.now()) => {
    const depth = depthMilestone(count);
    if (!depth || automated() || !analyticsEnabled()) return;
    const visit = withVisitStart(currentVisit(now));
    const key = `visit_depth:${depth}`;
    if (visit.tracked.includes(key)) {
        saveVisit(visit, now);
        return;
    }
    saveVisit({...visit, tracked: [...visit.tracked, key]}, now);
    track('visit_depth', {variant: depth});
};
