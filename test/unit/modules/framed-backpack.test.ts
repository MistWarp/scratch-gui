import {describe, expect, jest, test} from '@jest/globals';

import {createBackpackHost, createFramedBackpack, readNewItem, readPlace, type NewItem} from
    '../../../src/modules/framed-backpack';

const script: NewItem = {
    type: 'script', mime: 'application/json', name: 'when flag clicked', body: 'W10=', thumbnail: 'AAAA'
};

const flush = async () => {
    for (let index = 0; index < 40; index++) await Promise.resolve();
};

class FakePort {
    other: FakePort | null = null;
    onmessage: ((event: {data: unknown}) => void) | null = null;
    addEventListener = () => undefined;

    postMessage (data: unknown) {
        const {other} = this;
        void Promise.resolve().then(() => other?.onmessage?.({data}));
    }
    close () {
        this.other = null;
    }
}

const connect = (options: Partial<Parameters<typeof createBackpackHost>[0]> = {}) => {
    const source = {} as Window;
    const listeners = new Set<(event: unknown) => void>();
    globalThis.MessageChannel = class {
        port1 = new FakePort();
        port2 = new FakePort();
        constructor () {
            this.port1.other = this.port2;
            this.port2.other = this.port1;
        }
    } as unknown as typeof MessageChannel;
    const save = jest.fn<(item: NewItem) => Promise<boolean>>(() => Promise.resolve(true));
    const onPlace = jest.fn();
    const onToggle = jest.fn();
    const host = createBackpackHost({
        frame: () => ({
            contentWindow: source,
            addEventListener: () => undefined,
            removeEventListener: () => undefined
        }),
        onPlace,
        onToggle,
        page: {
            addEventListener: (_type: string, listener: unknown) => {
                listeners.add(listener as (event: unknown) => void);
            },
            removeEventListener: (_type: string, listener: unknown) => {
                listeners.delete(listener as (event: unknown) => void);
            }
        },
        save,
        ...options
    });
    const guest = createFramedBackpack({parent: {postMessage: (data: unknown, _origin: unknown, ports?: unknown) => {
        for (const listener of listeners) listener({data, ports, source});
    }}});
    return {guest, host, onPlace, onToggle, save};
};

describe('framed backpack', () => {
    test('accepts the four kinds of item and nothing else', () => {
        expect(readNewItem({...script, extra: true})).toEqual(script);
        expect(readNewItem({...script, type: 'constructor'})).toBeNull();
        expect(readNewItem({...script, mime: 'text/html'})).toBeNull();
        expect(readNewItem({...script, body: '<script>'})).toBeNull();
        expect(readNewItem({...script, thumbnail: 7})).toBeNull();
        expect(readNewItem({...script, name: 'a'.repeat(5000)})?.name).toHaveLength(200);
        expect(readNewItem(null)).toBeNull();
    });

    test('a place needs four sizes', () => {
        const box = {left: 1, top: 2, width: 3, height: 4};
        expect(readPlace({box, isDragging: true, isOver: 'yes'})).toEqual({box, isDragging: true, isOver: false});
        expect(readPlace({box: {...box, left: NaN}}).box).toBeNull();
        expect(readPlace({box: {...box, top: -5}}).box).toBeNull();
        expect(readPlace('here')).toEqual({box: null, isDragging: false, isOver: false});
    });

    test('a script dropped in the frame is saved outside it', async () => {
        const {guest, save} = connect();
        await expect(guest.save(script)).resolves.toBe(true);
        expect(save).toHaveBeenCalledWith(script);
        await expect(guest.save({...script, mime: 'text/html'})).rejects.toThrow('cannot go in the backpack');
        expect(save).toHaveBeenCalledTimes(1);
    });

    test('a project cannot flood the backpack', async () => {
        let time = 0;
        const {guest, save} = connect({now: () => time});
        for (let index = 0; index < 10; index++) await guest.save(script);
        await expect(guest.save(script)).rejects.toThrow('too much');
        time = 10001;
        await expect(guest.save(script)).resolves.toBe(true);
        expect(save).toHaveBeenCalledTimes(11);
    });

    test('only the chosen item goes in, without its id', async () => {
        const {guest, host} = connect();
        const insert = jest.fn<(item: unknown) => Promise<boolean>>(() => Promise.resolve(true));
        guest.onInsert(insert);
        guest.toggle();
        await flush();
        const item = {
            id: '4', type: 'script', mime: 'application/json', name: 'mine', bodyMD5: 'x', bodyData: new ArrayBuffer(2)
        };
        await expect(host.insert(item)).resolves.toBe(true);
        expect(Object.keys(insert.mock.calls[0]?.[0] as object).sort()).toEqual([
            'bodyData', 'bodyMD5', 'mime', 'name', 'type'
        ]);
    });

    test('the frame hears how the strip looks and what is dragged over it', async () => {
        const {guest, host, onPlace, onToggle} = connect();
        const look = {count: 3, height: 140, isExpanded: true};
        host.setLook(look);
        const onLook = jest.fn();
        const onDrag = jest.fn();
        guest.onLook(onLook);
        guest.onDrag(onDrag);
        guest.toggle();
        await flush();
        expect(onToggle).toHaveBeenCalledTimes(1);
        expect(onLook).toHaveBeenLastCalledWith(look);
        host.drag({isDragging: true, offset: {x: 1, y: 2}});
        await flush();
        expect(onDrag).toHaveBeenLastCalledWith(expect.objectContaining({isDragging: true, offset: {x: 1, y: 2}}));
        host.dispose();
        expect(onPlace).toHaveBeenLastCalledWith({box: null, isDragging: false, isOver: false});
    });
});
