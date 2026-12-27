import {createFrameGuest, createFrameHost, type LinkedFrame} from '../frame-link';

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
    box: {height: number; left: number; top: number; width: number} | null;
    isDragging: boolean;
    isOver: boolean;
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
    now?: () => number;
    onPlace: (place: Place) => void;
    onToggle: () => void;
    page?: Pick<Window, 'addEventListener' | 'removeEventListener'>;
    save: (item: NewItem) => Promise<boolean>;
}

export interface BackpackHost {
    dispose: () => void;
    insert: (item: StoredItem) => Promise<boolean>;
    drag: (drag: Drag) => void;
    setLook: (look: Look) => void;
}

export interface FramedBackpack {
    onDrag: (listener: (drag: Drag) => void) => () => void;
    onLook: (listener: (look: Look) => void) => () => void;
    onInsert: (insert: (item: StoredItem) => Promise<boolean>) => () => void;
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
const LARGEST_BODY = 140 * 1024 * 1024;
const LARGEST_THUMBNAIL = 2 * 1024 * 1024;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

const SAVE_WINDOW = 10000;
const MOST_IN_WINDOW = 10;
const MOST_SAVES = 200;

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
    if (!isBase64(body, LARGEST_BODY) || !isBase64(thumbnail, LARGEST_THUMBNAIL)) return null;
    return {type, mime, body, thumbnail, name: typeof name === 'string' ? name.slice(0, LONGEST_NAME) : type};
};

export const readPlace = (value: unknown): Place => {
    const {box, isDragging, isOver} = isLoose(value) ? value : {};
    const sizes = isLoose(box) ? [box.left, box.top, box.width, box.height] : [];
    const [left, top, width, height] = sizes as number[];
    const isWhole = sizes.length === 4 && sizes.every(size => Number.isFinite(size) && (size as number) >= 0);
    return {
        box: isWhole ? {left: left ?? 0, top: top ?? 0, width: width ?? 0, height: height ?? 0} : null,
        isDragging: isDragging === true,
        isOver: isOver === true
    };
};

const CLOSED: Look = {count: 0, height: 0, isExpanded: false};

const plainItem = ({bodyData, bodyMD5, mime, name, type}: StoredItem): StoredItem => (
    {bodyData, bodyMD5, mime, name, type}
);

export const createBackpackHost = ({
    frame, now = () => Date.now(), onPlace, onToggle, page, save
}: BackpackHostOptions): BackpackHost => {
    let look = CLOSED;
    let saves = 0;
    let recent: number[] = [];
    const link = createFrameHost({
        frame,
        name: LINK_NAME,
        page,
        onConnect: () => {
            link.send('look', look);
        },
        onDisconnect: () => {
            onPlace({box: null, isDragging: false, isOver: false});
        },
        events: {
            place: value => {
                onPlace(readPlace(value));
            },
            toggle: () => {
                onToggle();
            }
        },
        handlers: {
            save: async value => {
                const item = readNewItem(value);
                if (!item) throw new Error('This cannot go in the backpack.');
                recent = recent.filter(time => now() - time < SAVE_WINDOW);
                if (recent.length >= MOST_IN_WINDOW || saves >= MOST_SAVES) {
                    throw new Error('This project added too much to the backpack.');
                }
                recent.push(now());
                saves++;
                return save(item);
            }
        }
    });
    return {
        dispose: link.dispose,
        insert: async item => await link.request('insert', plainItem(item)) === true,
        drag: ({isDragging, item, offset}) => {
            link.send('drag', {isDragging, item: item && plainItem(item), offset});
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
        onInsert: next => {
            insert = next;
            return () => {
                if (insert === next) insert = null;
            };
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
