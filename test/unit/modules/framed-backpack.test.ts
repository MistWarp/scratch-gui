import {describe, expect, jest, test} from '@jest/globals';

import {
    NOWHERE, createBackpackHost, createFramedBackpack, createPressGuard, readNewItem, readPlace, stripSpan, type NewItem
} from '../../../src/modules/framed-backpack';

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
    const onFail = jest.fn();
    const onPlace = jest.fn();
    const onToggle = jest.fn();
    const host = createBackpackHost({
        frame: () => ({
            contentWindow: source,
            addEventListener: () => undefined,
            removeEventListener: () => undefined
        }),
        onFail,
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
    return {guest, host, onFail, onPlace, onToggle, save};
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

    test('a place only says how wide the strip is, never how high it sits', () => {
        const place = {left: 1, width: 300, workspaceHeight: 400, isDragging: true, isOver: false};
        expect(readPlace({...place, bottom: 90, isOver: 'yes', top: 5})).toEqual(place);
        expect(readPlace({...place, left: -50, width: NaN})).toEqual({...place, left: 0, width: 0});
        expect(readPlace('here')).toEqual(NOWHERE);
    });

    test('the strip stays inside the frame or is not shown', () => {
        expect(stripSpan({left: 0, width: 5000}, 1000)).toEqual({left: 0, width: 1000});
        expect(stripSpan({left: 700, width: 5000}, 1000)).toEqual({left: 700, width: 300});
        expect(stripSpan({left: 900, width: 500}, 1000)).toBeNull();
        expect(stripSpan({left: 5000, width: 500}, 1000)).toBeNull();
        expect(stripSpan({left: 100, width: 40}, 1000)).toBeNull();
    });

    test('a script dropped in the frame is saved outside it', async () => {
        const {guest, save} = connect();
        await expect(guest.save(script)).resolves.toBe(true);
        expect(save).toHaveBeenCalledWith(script);
        await expect(guest.save({...script, mime: 'text/html'})).rejects.toThrow('cannot go in the backpack');
        expect(save).toHaveBeenCalledTimes(1);
    });

    test('a folder of many items is saved one at a time, and a flood has to wait', async () => {
        let time = 0;
        const wait = jest.fn((pause: number) => {
            time += pause;
            return Promise.resolve();
        });
        let running = 0;
        let mostRunning = 0;
        const save = jest.fn(async () => {
            mostRunning = Math.max(mostRunning, ++running);
            await Promise.resolve();
            running--;
            return true;
        });
        const {guest} = connect({now: () => time, save, wait});
        for (let round = 0; round < 6; round++) {
            await Promise.all(Array.from({length: 10}, () => guest.save(script)));
        }
        expect(wait).not.toHaveBeenCalled();
        await expect(guest.save(script)).resolves.toBe(true);
        expect(wait).toHaveBeenCalledWith(10000);
        expect(mostRunning).toBe(1);
        for (let index = 61; index < 500; index++) await guest.save(script);
        await expect(guest.save(script)).rejects.toThrow('until you open it again');
        expect(save).toHaveBeenCalledTimes(500);
    });

    test('one failed save does not stop the next', async () => {
        const save = jest.fn(() => Promise.resolve(true)).mockRejectedValueOnce(new Error('The disk is full'));
        const {guest, onFail} = connect({save});
        await expect(guest.save(script)).rejects.toThrow('The disk is full');
        expect(onFail).toHaveBeenCalledTimes(1);
        guest.fail();
        await expect(guest.save({...script, mime: 'text/html'})).rejects.toThrow('cannot go in the backpack');
        expect(onFail).toHaveBeenCalledTimes(3);
        await expect(guest.save(script)).resolves.toBe(true);
    });

    test('a project cannot open the strip by itself', async () => {
        const {guest, onToggle} = connect({isUserActive: () => false});
        guest.toggle();
        await flush();
        expect(onToggle).not.toHaveBeenCalled();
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
        insert.mockRejectedValueOnce(new Error('Your session ended. Sign in again.'));
        await expect(host.insert(item)).rejects.toThrow('This project could not add the item.');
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
        const onPress = jest.fn();
        guest.onPress(onPress);
        host.press();
        await flush();
        expect(onPress).toHaveBeenCalledTimes(1);
        host.dispose();
        expect(onPlace).toHaveBeenLastCalledWith(NOWHERE);
    });
});

describe('presses on a strip that just appeared', () => {
    const setup = () => {
        let time = 0;
        const element = document.createElement('div');
        const button = element.appendChild(document.createElement('button'));
        const onClick = jest.fn();
        button.addEventListener('click', onClick);
        const guard = createPressGuard({element, now: () => time});
        const send = (type: string, x = 0, pointerType = 'mouse') => {
            const event = new MouseEvent(type, {bubbles: true, cancelable: true, clientX: x});
            button.dispatchEvent(Object.assign(event, {pointerType}));
        };
        const press = (x?: number, pointerType?: string) => {
            for (const type of ['pointerdown', 'mousedown', 'pointerup', 'click']) send(type, x, pointerType);
        };
        const pass = (duration: number) => {
            time += duration;
        };
        return {guard, onClick, pass, press, send};
    };

    test('a mouse has to wait and move first', () => {
        const {guard, onClick, pass, press, send} = setup();
        press();
        expect(onClick).toHaveBeenCalledTimes(1);
        guard.hold();
        send('pointermove', 0);
        send('pointermove', 20);
        press(20);
        pass(500);
        press(20);
        pass(500);
        press(20);
        expect(onClick).toHaveBeenCalledTimes(1);
        pass(700);
        press(20);
        expect(onClick).toHaveBeenCalledTimes(2);
        guard.hold();
        pass(5000);
        press(20);
        expect(onClick).toHaveBeenCalledTimes(2);
    });

    test('a touch only has to wait', () => {
        const {guard, onClick, pass, press} = setup();
        guard.hold();
        press(0, 'touch');
        expect(onClick).not.toHaveBeenCalled();
        pass(700);
        press(0, 'touch');
        expect(onClick).toHaveBeenCalledTimes(1);
    });

    test('a press that began too soon does not count when it ends', () => {
        const {guard, onClick, pass, send} = setup();
        guard.hold();
        send('pointerdown');
        pass(2000);
        send('pointermove', 0);
        send('pointermove', 20);
        send('pointerup', 20);
        send('click', 20);
        expect(onClick).not.toHaveBeenCalled();
    });
});
