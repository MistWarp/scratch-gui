export const ROTUR_SITE = 'https://rotur.dev';
export const SHOP_APP = 'mistwarp';

export type CheckoutStatus = 'bought' | 'worn';

export interface CheckoutResult {
    id: string;
    status: CheckoutStatus;
}

const ID = /^[^\s/?#]{1,128}$/;

export const storeUrl = (path = '', params: Record<string, string> = {}): string => {
    const query = new URLSearchParams({...params, affiliate: SHOP_APP});
    return `${ROTUR_SITE}/store${path}?${query.toString()}`;
};

export const checkoutUrl = (id: string, origin: string): string =>
    storeUrl(`/checkout/${encodeURIComponent(id)}`, {app: SHOP_APP, origin});

export const itemPageUrl = (id: string): string => storeUrl(`/item/${encodeURIComponent(id)}`);

export const readCheckoutResult = (data: unknown): CheckoutResult | null => {
    if (typeof data !== 'object' || data === null) return null;
    const message = data as Record<string, unknown>;
    if (message.type !== 'rotur:cosmetic') return null;
    const id = message.id;
    const status = message.status;
    if (typeof id !== 'string' || !ID.test(id)) return null;
    if (status !== 'bought' && status !== 'worn') return null;
    return {id, status};
};

export interface CheckoutWindow {
    window: Window;
    stop: () => void;
}

export interface CheckoutHandlers {
    onResult: (result: CheckoutResult) => void;
    onClosed: () => void;
}

export interface CheckoutHost {
    origin: string;
    open: (url: string, name: string, features: string) => Window | null;
    addEventListener: (type: 'message', listener: (event: MessageEvent) => void) => void;
    removeEventListener: (type: 'message', listener: (event: MessageEvent) => void) => void;
    setInterval: (handler: () => void, ms: number) => number;
    clearInterval: (handle: number) => void;
}

export const openCheckout = (id: string, handlers: CheckoutHandlers, host: CheckoutHost): CheckoutWindow | null => {
    const popup = host.open(checkoutUrl(id, host.origin), 'rotur-checkout', 'popup,width=480,height=720');
    if (!popup) return null;
    let stopped = false;
    const onMessage = (event: MessageEvent) => {
        if (event.origin !== ROTUR_SITE || event.source !== popup) return;
        const result = readCheckoutResult(event.data);
        if (result) handlers.onResult(result);
    };
    const stop = () => {
        if (stopped) return;
        stopped = true;
        host.removeEventListener('message', onMessage);
        host.clearInterval(timer);
    };
    const timer = host.setInterval(() => {
        if (!popup.closed) return;
        stop();
        handlers.onClosed();
    }, 500);
    host.addEventListener('message', onMessage);
    return {window: popup, stop};
};
