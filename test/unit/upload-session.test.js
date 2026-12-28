import {setSessionProvider, uploadProject} from '../../src/lib/community/api.js';

const CHUNK_BYTES = 8 * 1024 * 1024;

describe('uploads after the session is rejected', () => {
    const {fetch: originalFetch, XMLHttpRequest: OriginalXMLHttpRequest} = global;

    afterEach(() => {
        setSessionProvider(null);
        global.fetch = originalFetch;
        global.XMLHttpRequest = OriginalXMLHttpRequest;
    });

    test('several refused chunks share one new session and are sent again', async () => {
        let token = 'old';
        let generation = 0;
        const refresh = jest.fn(async () => {
            const startedIn = generation;
            await new Promise(resolve => setTimeout(resolve, 40));
            if (startedIn !== generation) return null;
            token = 'new';
            return token;
        });
        setSessionProvider({
            get: () => token,
            refresh,
            clear: () => {
                generation++;
                token = null;
            }
        });
        const started = JSON.stringify({ok: true, token: 'part', parallelChunks: true});
        global.fetch = jest.fn(async () => ({
            ok: true, status: 200, headers: new Map(), text: async () => started, json: async () => JSON.parse(started)
        }));
        let sent = 0;
        const accepted = [];
        global.XMLHttpRequest = class {
            upload = {};
            open (method, url) {
                this.url = url;
            }
            setRequestHeader (name, value) {
                this.authorization = value;
            }
            abort () {}
            send (form) {
                const isRefused = this.authorization === 'Bearer old' && sent > 0;
                setTimeout(() => {
                    this.status = isRefused ? 401 : 200;
                    this.responseText = JSON.stringify(isRefused ? {error: 'not authenticated'} : {ok: true});
                    if (!isRefused) accepted.push(form.get('index'));
                    this.onload();
                }, 10 * sent++);
            }
        };

        const project = new Blob([new Uint8Array(CHUNK_BYTES * 12)]);
        await expect(uploadProject('1', project, null, null, {extensions: []})).resolves.toMatchObject({ok: true});
        expect(refresh).toHaveBeenCalledTimes(1);
        expect(accepted.filter(Boolean).sort((a, b) => a - b)).toEqual(Array.from({length: 12}, (_, i) => String(i)));
    });
});
