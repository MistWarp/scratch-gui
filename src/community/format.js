import {formatBytes} from '../lib/utils/bytes.js';
import {getCommunityLocale, formatCommunityMessage} from './locale';

const timeAgo = ms => {
    const timestamp = Number(ms);
    if (!Number.isFinite(timestamp) || timestamp <= 0) return '';
    const mins = Math.floor((Date.now() - timestamp) / 60000);
    const locale = getCommunityLocale();
    if (locale !== 'en' && typeof Intl.RelativeTimeFormat === 'function') {
        const seconds = Math.floor((timestamp - Date.now()) / 1000);
        const [size, unit] = Math.abs(seconds) < 60 ? [1, 'second'] :
            Math.abs(seconds) < 3600 ? [60, 'minute'] :
                Math.abs(seconds) < 86400 ? [3600, 'hour'] :
                    Math.abs(seconds) < 31536000 ? [86400, 'day'] : [31536000, 'year'];
        return new Intl.RelativeTimeFormat(locale, {numeric: 'auto', style: 'short'})
            .format(Math.trunc(seconds / size), unit);
    }
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h`;
    const days = Math.floor(hours / 24);
    if (days < 365) return `${days}d`;
    return `${Math.floor(days / 365)}y`;
};

const compactCount = value => {
    const count = Number(value) || 0;
    if (Math.abs(count) < 1000) return count.toLocaleString(getCommunityLocale());
    return new Intl.NumberFormat(getCommunityLocale(), {notation: 'compact', maximumFractionDigits: 1}).format(count);
};

const collapseBlankLines = value => String(value || '').replace(/\n(?:[^\S\n]*\n){2,}/g, '\n\n');

const timeAgoText = ms => {
    const relative = timeAgo(ms);
    if (!relative || relative === 'just now' || getCommunityLocale() !== 'en') return relative;
    return formatCommunityMessage('{value1} ago', {value1: relative});
};

const sameUser = (a, b) => Boolean(a && b) && a.toLowerCase() === b.toLowerCase();

const safeDate = value => {
    if (!value) return null;
    const normalized = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
    if (typeof normalized === 'number' && (!Number.isFinite(normalized) || normalized <= 0)) return null;
    const date = new Date(normalized);
    return Number.isNaN(date.getTime()) ? null : date;
};

const formatDate = (value, fallback = '') => {
    const date = safeDate(value);
    if (!date) return fallback;
    return date.toLocaleDateString(getCommunityLocale(), {year: 'numeric', month: 'short', day: 'numeric'});
};

const formatDateTime = (value, fallback = '') => {
    const date = safeDate(value);
    if (!date) return fallback;
    return date.toLocaleString(getCommunityLocale(), {dateStyle: 'medium', timeStyle: 'short'});
};

const formatPlaytime = (value, includeLabel = true) => {
    const milliseconds = Number(value);
    const hasPlaytime = Number.isFinite(milliseconds) && milliseconds > 0;
    const minutes = hasPlaytime ? Math.floor(milliseconds / 60000) : 0;
    let duration;
    if (hasPlaytime && minutes === 0) duration = '<1m';
    else if (minutes < 60) duration = `${minutes}m`;
    else {
        const hours = Math.floor(minutes / 60);
        const remainder = minutes % 60;
        duration = remainder ? `${hours}h ${remainder}m` : `${hours}h`;
    }
    const locale = getCommunityLocale();
    if (locale !== 'en') {
        const unit = (amount, name) => new Intl.NumberFormat(locale, {
            style: 'unit', unit: name, unitDisplay: 'narrow'
        }).format(amount);
        if (hasPlaytime && minutes === 0) duration = `<${unit(1, 'minute')}`;
        else if (minutes < 60) duration = unit(minutes, 'minute');
        else {
            const hours = unit(Math.floor(minutes / 60), 'hour');
            duration = minutes % 60 ? `${hours} ${unit(minutes % 60, 'minute')}` : hours;
        }
    }
    return includeLabel ? formatCommunityMessage('{duration} played', {duration}) : duration;
};

const formatCountdown = ms => {
    const remaining = Number(ms);
    if (!Number.isFinite(remaining) || remaining <= 0) return 'soon';
    const mins = Math.ceil(remaining / 60000);
    if (mins < 60) return `${mins}m`;
    const hours = Math.floor(mins / 60);
    if (hours < 48) {
        const rest = mins % 60;
        return rest ? `${hours}h ${rest}m` : `${hours}h`;
    }
    const days = Math.floor(hours / 24);
    const restHours = hours % 24;
    return restHours ? `${days}d ${restHours}h` : `${days}d`;
};

export {
    collapseBlankLines, compactCount, timeAgo, timeAgoText, sameUser, formatBytes,
    formatCountdown, formatDate, formatDateTime, formatPlaytime, safeDate
};
