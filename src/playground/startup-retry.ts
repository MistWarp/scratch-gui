declare global {
    interface Window {
        StartupReady?: () => void;
    }
}

const DELAYS = [500, 1000, 2000, 4000, 8000, 15000, 30000, 30000, 45000];
const COUNT = 'mwStartupRetries';

type PageState = Record<string, unknown> | null;

const readState = (): PageState => {
    const state: unknown = window.history.state;
    return state && typeof state === 'object' ? state as Record<string, unknown> : null;
};

const readCount = (): number => {
    const count = readState()?.[COUNT];
    return typeof count === 'number' && count > 0 ? count : 0;
};

const saveCount = (count: number): boolean => {
    const {[COUNT]: _previous, ...rest} = readState() ?? {};
    const next = count > 0 ? {...rest, [COUNT]: count} : rest;
    try {
        window.history.replaceState(Object.keys(next).length > 0 ? next : null, '');
        return readCount() === count;
    } catch {
        return false;
    }
};

const showNotice = (text: string, isWaiting: () => boolean, onRetry?: () => void): void => {
    const notice = document.createElement('div');
    notice.setAttribute('role', 'status');
    notice.id = 'startup-retry';
    notice.style.cssText = 'position:fixed;z-index:9600;left:50%;bottom:2rem;transform:translateX(-50%);' +
        'box-sizing:border-box;width:max-content;max-width:90vw;padding:.75rem 1rem;border-radius:.5rem;' +
        'background:#fff;color:#222;font:1rem/1.4 "Helvetica Neue",Helvetica,Arial,sans-serif;text-align:center';
    notice.textContent = text;
    if (onRetry) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'Try again';
        button.style.cssText = 'margin-left:.75rem;padding:.35rem .75rem;border:0;border-radius:.35rem;' +
            'background:#8a3f94;color:#fff;font:inherit;cursor:pointer';
        button.addEventListener('click', onRetry);
        notice.append(button);
    }
    const show = () => {
        if (!isWaiting()) return;
        document.getElementById(notice.id)?.remove();
        document.body.append(notice);
    };
    if (document.querySelector('body')) show();
    else document.addEventListener('DOMContentLoaded', show, {once: true});
};

export const watchStartup = (reload: () => void): void => {
    let waiting = true;
    const isWaiting = () => waiting;
    const isStartupFile = (target: EventTarget | null): boolean =>
        target instanceof HTMLScriptElement && target.type === 'module';

    const handleError = (event: Event): void => {
        if (!isStartupFile(event.target)) return;
        window.removeEventListener('error', handleError, true);
        const count = readCount();
        const delay = DELAYS[count];
        if (delay === undefined || !saveCount(count + 1)) {
            saveCount(0);
            showNotice('This page could not finish loading. Check your connection.', isWaiting, reload);
            return;
        }
        if (count > 1) showNotice('Some files are not ready yet. Trying again in a moment.', isWaiting);
        const timer = setTimeout(reload, delay);
        window.StartupReady = () => {
            clearTimeout(timer);
            finish();
        };
    };

    const finish = (): void => {
        waiting = false;
        window.removeEventListener('error', handleError, true);
        document.getElementById('startup-retry')?.remove();
        if (readCount()) saveCount(0);
        delete window.StartupReady;
    };

    window.StartupReady = finish;
    window.addEventListener('error', handleError, true);
};
