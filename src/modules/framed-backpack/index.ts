import {createFrameGuest, createFrameHost, type LinkedFrame} from '../frame-link';

export {createPressGuard, type PressGuard} from './press-guard';

export interface NewItem {
    body: string;
    mime: string;
    name: string;
    thumbnail: string;
    type: string;
}

export interface StoredItem {
    bodyData: ArrayBuffer;
    bodyMD5: string;
    mime: string;
    name: string;
    type: string;
}

export interface Place {
    isDragging: boolean;
    isOver: boolean;
    left: number;
    width: number;
    workspaceHeight: number;
}

export interface Look {
    count: number;
    height: number;
    isExpanded: boolean;
}

export interface Drag {
    isDragging: boolean;
    item?: StoredItem;
    offset?: {x: number; y: number};
}

export interface BackpackHostOptions {
    frame: () => LinkedFrame | null | undefined;
    isUserActive?: () => boolean;
    now?: () => number;
    onFail: (error: unknown) => void;
    onPlace: (place: Place) => void;
    onToggle: () => void;
    page?: Pick<Window, 'addEventListener' | 'removeEventListener'>;
    save: (item: NewItem) => Promise<boolean>;
    wait?: (time: number) => Promise<unknown>;
}

export interface BackpackHost {
    dispose: () => void;
    insert: (item: StoredItem) => Promise<boolean>;
    drag: (drag: Drag) => void;
    press: () => void;
    setLook: (look: Look) => void;
}

export interface FramedBackpack {
    fail: () => void;
    onDrag: (listener: (drag: Drag) => void) => () => void;
    onLook: (listener: (look: Look) => void) => () => void;
    onInsert: (insert: (item: StoredItem) => Promise<boolean>) => () => void;
    onPress: (listener: () => void) => () => void;
    save: (item: NewItem) => Promise<boolean>;
    setPlace: (place: Place) => void;
    toggle: () => void;
}

const LINK_NAME = 'mw:backpack';

const ACCEPTED: Record<string, readonly string[]> = {
    costume: ['image/svg+xml', 'image/png', 'image/jpeg'],
    script: ['application/json'],
    sound: ['audio/x-wav', 'audio/mp3', 'audio/ogg'],
    sprite: ['application/zip']
};
const LONGEST_NAME = 200;
const LARGEST_BODY = 40 * 1024 * 1024;
const LARGEST_THUMBNAIL = 1024 * 1024;
const LARGEST_TOTAL = 120 * 1024 * 1024;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

const SAVE_WINDOW = 10000;
const MOST_IN_WINDOW = 60;
const MOST_SAVES = 500;

const NARROWEST = 200;

export const NOWHERE: Place = {isDragging: false, isOver: false, left: 0, width: 0, workspaceHeight: 0};

type Loose = Record<string, unknown>;

const isLoose = (value: unknown): value is Loose => typeof value === 'object' && value !== null;

const isBase64 = (value: unknown, longest: number): value is string => (
    typeof value === 'string' && value.length <= longest && BASE64.test(value)
);

export const readNewItem = (value: unknown): NewItem | null => {
    if (!isLoose(value)) return null;
    const {body, mime, name, thumbnail, type} = value;
    if (typeof type !== 'string' || !Object.hasOwn(ACCEPTED, type)) return null;
    if (typeof mime !== 'string' || !ACCEPTED[type]?.includes(mime)) return null;
    if (!isBase64(thumbnail, LARGEST_THUMBNAIL) || !isBase64(body, LARGEST_BODY)) return null;
    return {type, mime, body, thumbnail, name: typeof name === 'string' ? name.slice(0, LONGEST_NAME) : type};
};

const readSize = (value: unknown): number => (
    typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0
);

export const readPlace = (value: unknown): Place => {
    const {isDragging, isOver, left, width, workspaceHeight} = isLoose(value) ? value : {};
    return {
        isDragging: isDragging === true,
        isOver: isOver === true,
        left: readSize(left),
        width: readSize(width),
        workspaceHeight: readSize(workspaceHeight)
    };
};

export const stripSpan = (
    {left, width}: Pick<Place, 'left' | 'width'>, frameWidth: number
): {left: number; width: number} | null => {
    const start = Math.min(left, frameWidth);
    const span = Math.min(width, frameWidth - start);
    return span >= NARROWEST ? {left: start, width: span} : null;
};

const CLOSED: Look = {count: 0, height: 0, isExpanded: false};

const plainItem = ({bodyData, bodyMD5, mime, name, type}: StoredItem): StoredItem => (
    {bodyData, bodyMD5, mime, name, type}
);

const isSomeoneActive = () => (navigator as Partial<Navigator>).userActivation?.isActive ?? true;

const createSaveQueue = ({
    now, save, wait
}: Pick<BackpackHostOptions, 'save'> & {now: () => number; wait: (time: number) => Promise<unknown>}) => {
    let accepted = 0;
    let total = 0;
    let starts: number[] = [];
    let last: Promise<unknown> = Promise.resolve();

    const run = async (item: NewItem) => {
        const [oldest = 0] = starts.length >= MOST_IN_WINDOW ? starts : [];
        const pause = oldest + SAVE_WINDOW - now();
        if (starts.length >= MOST_IN_WINDOW && pause > 0) await wait(pause);
        starts = [...starts.slice(1 - MOST_IN_WINDOW), now()];
        return save(item);
    };

    return (item: NewItem): Promise<boolean> => {
        const size = item.body.length + item.thumbnail.length;
        if (accepted >= MOST_SAVES || total + size > LARGEST_TOTAL) {
            throw new Error('This project cannot add more to the backpack until you open it again.');
        }
        accepted++;
        total += size;
        const saved = last.then(() => run(item));
        last = saved.catch(() => undefined);
        return saved;
    };
};

export const createBackpackHost = ({
    frame, isUserActive = isSomeoneActive, now = () => Date.now(), onFail, onPlace, onToggle, page, save,
    wait = time => new Promise(resolve => {
        setTimeout(resolve, time);
    })
}: BackpackHostOptions): BackpackHost => {
    let look = CLOSED;
    const queueSave = createSaveQueue({now, save, wait});
    const link = createFrameHost({
        frame,
        name: LINK_NAME,
        page,
        onConnect: () => {
            link.send('look', look);
        },
        onDisconnect: () => {
            onPlace(NOWHERE);
        },
        events: {
            fail: () => {
                onFail(new Error('This cannot go in the backpack.'));
            },
            place: value => {
                onPlace(readPlace(value));
            },
            toggle: () => {
                if (isUserActive()) onToggle();
            }
        },
        handlers: {
            save: async value => {
                try {
                    const item = readNewItem(value);
                    if (!item) throw new Error('This cannot go in the backpack. It may be too big.');
                    return await queueSave(item);
                } catch (error) {
                    onFail(error);
                    throw error;
                }
            }
        }
    });
    return {
        dispose: link.dispose,
        insert: async item => {
            try {
                return await link.request('insert', plainItem(item)) === true;
            } catch {
                throw new Error('This project could not add the item.');
            }
        },
        drag: ({isDragging, item, offset}) => {
            link.send('drag', {isDragging, item: item && plainItem(item), offset});
        },
        press: () => {
            link.send('press');
        },
        setLook: next => {
            look = next;
            link.send('look', look);
        }
    };
};

export const createFramedBackpack = (
    page?: {parent: Pick<Window, 'postMessage'>}
): FramedBackpack => {
    const dragListeners = new Set<(drag: Drag) => void>();
    const lookListeners = new Set<(look: Look) => void>();
    const pressListeners = new Set<() => void>();
    let look = CLOSED;
    let insert: ((item: StoredItem) => Promise<boolean>) | null = null;
    const link = createFrameGuest({
        name: LINK_NAME,
        page,
        events: {
            drag: value => {
                for (const listener of dragListeners) listener(value as Drag);
            },
            look: value => {
                look = value as Look;
                for (const listener of lookListeners) listener(look);
            },
            press: () => {
                for (const listener of pressListeners) listener();
            }
        },
        handlers: {
            insert: item => insert?.(item as StoredItem) ?? false
        }
    });
    return {
        onDrag: listener => {
            dragListeners.add(listener);
            return () => {
                dragListeners.delete(listener);
            };
        },
        onLook: listener => {
            lookListeners.add(listener);
            listener(look);
            return () => {
                lookListeners.delete(listener);
            };
        },
        onPress: listener => {
            pressListeners.add(listener);
            return () => {
                pressListeners.delete(listener);
            };
        },
        onInsert: next => {
            insert = next;
            return () => {
                if (insert === next) insert = null;
            };
        },
        fail: () => {
            link.send('fail');
        },
        save: async item => await link.request('save', item) === true,
        setPlace: place => {
            link.send('place', place);
        },
        toggle: () => {
            link.send('toggle');
        }
    };
};
