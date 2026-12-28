import {supportsVisibilityCheck} from '../../components/account-frame/visibility.js';
import {FRAME_PATH, PROMPT_LIFETIME} from './protocol.js';

const REVIEW_CHANNEL = 'mw:account-review';
const ANSWERS = [true, false, 'block', 'this', 'all'];

const randomId = () => {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
};

const openReviewWindow = (id, attempt) => {
    const left = Math.max(0, (screen.width - 480) / 2);
    const top = Math.max(0, (screen.height - 640) / 2);
    return window.open(`${location.origin}${FRAME_PATH}?review=${id}`, `mw-account-review-${id}-${attempt}`,
        `popup,width=480,height=640,left=${left},top=${top}`);
};

const fromReviewWindow = (event, reviewWindow) => Boolean(reviewWindow) && event.source === reviewWindow &&
    event.origin === location.origin && event.data && event.data.type === REVIEW_CHANNEL;

const createFramePrompts = ({root, broadcast, loadView}) => {
    let promptOpen = false;
    let account = 0;
    let cancelCurrent = null;

    const showPrompt = (type, data, lifetime, signal) => new Promise(resolve => {
        const reviewId = randomId();
        const review = !supportsVisibilityCheck();
        let reviewWindow = null;
        let attempts = 0;
        let timer = null;
        let settled = false;
        let view = null;
        let onReviewMessage = null;
        const finish = answer => {
            if (settled) return;
            settled = true;
            cancelCurrent = null;
            clearTimeout(timer);
            window.removeEventListener('message', onReviewMessage);
            if (reviewWindow && !reviewWindow.closed) reviewWindow.close();
            if (view) {
                view.clearPrompt(root);
                promptOpen = false;
                broadcast({kind: 'hide'});
            }
            resolve(answer);
        };
        onReviewMessage = event => {
            if (!fromReviewWindow(event, reviewWindow) || event.data.id !== reviewId) return;
            if (event.data.kind === 'request') {
                reviewWindow.postMessage({type: REVIEW_CHANNEL, kind: 'prompt', id: reviewId, prompt: type, data},
                    location.origin);
            }
            if (event.data.kind === 'answer') finish(ANSWERS.includes(event.data.answer) ? event.data.answer : false);
        };
        cancelCurrent = () => finish(null);
        timer = setTimeout(() => finish(view ? false : null), lifetime);
        if (signal) signal.addEventListener('abort', () => finish(null), {once: true});
        const render = reviewError => {
            view.showPrompt(root, {
                key: reviewId,
                type,
                data,
                mode: review ? 'review' : 'inline',
                reviewError,
                onAnswer: finish,
                onReview: () => {
                    if (reviewWindow && !reviewWindow.closed) reviewWindow.close();
                    attempts += 1;
                    reviewWindow = openReviewWindow(reviewId, attempts);
                    if (!reviewWindow) render('Allow pop-ups for this site, then try again.');
                }
            });
        };
        loadView().then(loaded => {
            if (settled) return;
            view = loaded;
            view.applyTheme();
            document.documentElement.style.background = 'transparent';
            document.body.style.background = 'transparent';
            promptOpen = true;
            broadcast({kind: 'show'});
            if (review) window.addEventListener('message', onReviewMessage);
            render('');
        })
            .catch(() => finish(null));
    });

    let promptQueue = Promise.resolve();

    const prompt = (type, data, lifetime = PROMPT_LIFETIME, signal = null) => {
        const deadline = Date.now() + Math.min(lifetime, PROMPT_LIFETIME);
        const askedBy = account;
        const run = promptQueue.then(() => {
            const remaining = deadline - Date.now();
            const canAsk = remaining > 0 && !signal?.aborted && askedBy === account;
            return canAsk ? showPrompt(type, data, remaining, signal) : null;
        });
        promptQueue = run.catch(() => null);
        return run;
    };

    const accountChanged = () => {
        account += 1;
        if (cancelCurrent) cancelCurrent();
    };

    return {accountChanged, prompt, isOpen: () => promptOpen};
};

export {REVIEW_CHANNEL, createFramePrompts};
