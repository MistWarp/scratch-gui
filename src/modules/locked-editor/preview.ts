import {READY, readGuestMessage, type HostMessage} from './protocol';
import {guestSettings, type Settings} from './seed';
import type {Store} from '../storage';

const PREVIEW_KEY = 'mw:extension-preview';
const SHARED_SETTINGS = ['tw:custom-themes', 'tw:language', 'tw:theme'];
const PREVIEW_SETTINGS = {[PREVIEW_KEY]: '1', 'mw:hide-backpack': 'true', 'mw:hide-extension-button': 'true'};
const NOBODY = {id: '', loggedIn: false, name: '', username: ''};

export type PreviewPhase = 'open' | 'failed';

export const previewSettings = (store: Pick<Store, 'readString'>): Settings => {
    const settings: Settings = {...PREVIEW_SETTINGS};
    for (const key of SHARED_SETTINGS) {
        const value = store.readString(key);
        if (value !== null) settings[key] = value;
    }
    return settings;
};

export const isPreviewGuest = (page: Window = window): boolean => Boolean(guestSettings(page)?.[PREVIEW_KEY]);

export const connectPreview = (
    frame: HTMLIFrameElement, url: string, onPhase: (phase: PreviewPhase, message: string) => void,
    host: Window = window
): (() => void) => {
    let port: MessagePort | null = null;
    const send = (message: HostMessage) => port?.postMessage(message);
    const receive = (data: unknown) => {
        const message = readGuestMessage(data);
        if (message?.type === 'opened') onPhase('open', '');
        else if (message?.type === 'failed') onPhase('failed', message.message);
        else if (message?.type === 'rotur') {
            const error = 'Accounts are not available in this preview.';
            send({type: 'answer', id: message.request.id, granted: [], error});
        }
    };
    const onMessage = (event: MessageEvent<{type?: unknown} | null>) => {
        if (!frame.contentWindow || event.source !== frame.contentWindow || event.data?.type !== READY) return;
        if (port) {
            port.close();
            port = null;
            onPhase('failed', '');
            return;
        }
        const channel = new MessageChannel();
        port = channel.port1;
        port.onmessage = incoming => {
            receive(incoming.data);
        };
        frame.contentWindow.postMessage({type: READY}, '*', [channel.port2]);
        send({
            type: 'open',
            project: new ArrayBuffer(0),
            title: '',
            extensions: [url],
            sources: {},
            projectId: '',
            user: NOBODY
        });
    };
    host.addEventListener('message', onMessage);
    return () => {
        host.removeEventListener('message', onMessage);
        port?.close();
        port = null;
    };
};
