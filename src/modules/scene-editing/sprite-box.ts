interface Point {
    x: number;
    y: number;
}

interface SceneCostume {
    rotationCenter: ArrayLike<number>;
    size: ArrayLike<number>;
    visiblePixels?: ArrayLike<number>[];
}

interface SceneTarget {
    direction: number;
    rotationStyle: string;
    size: number;
    x: number;
    y: number;
}

interface SpriteShape {
    bottom: number;
    left: number;
    right: number;
    top: number;
    turn: number;
    x: number;
    y: number;
}

const ALL_AROUND = 'all around';
const LEFT_RIGHT = 'left-right';
const SNAP_DEGREES = 15;

const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;

const spriteShapeOf = (target: SceneTarget, costume: SceneCostume): SpriteShape | null => {
    const {0: width, 1: height} = costume.size;
    if (!width || !height) return null;
    const pixels = costume.visiblePixels?.length ? costume.visiblePixels : [[0, 0], [width - 1, height - 1]];
    const across = pixels.map(pixel => pixel[0] ?? 0);
    const down = pixels.map(pixel => pixel[1] ?? 0);
    const scale = target.size / 100;
    const {0: centerX = 0, 1: centerY = 0} = costume.rotationCenter;
    const flipped = target.rotationStyle === LEFT_RIGHT && target.direction < 0;
    const left = (Math.min(...across) - centerX) * scale;
    const right = (Math.max(...across) + 1 - centerX) * scale;
    return {
        bottom: (centerY - Math.max(...down) - 1) * scale,
        left: flipped ? -right : left,
        right: flipped ? -left : right,
        top: (centerY - Math.min(...down)) * scale,
        turn: target.rotationStyle === ALL_AROUND ? target.direction - 90 : 0,
        x: target.x,
        y: target.y
    };
};

const place = ({turn, x, y}: SpriteShape, across: number, up: number): Point => {
    const angle = toRadians(turn);
    return {
        x: x + (across * Math.cos(angle)) + (up * Math.sin(angle)),
        y: y + (up * Math.cos(angle)) - (across * Math.sin(angle))
    };
};

const cornersOf = (shape: SpriteShape): Point[] => [
    place(shape, shape.left, shape.top),
    place(shape, shape.right, shape.top),
    place(shape, shape.right, shape.bottom),
    place(shape, shape.left, shape.bottom)
];

const handlePoint = (shape: SpriteShape, distance: number): Point =>
    place(shape, (shape.left + shape.right) / 2, shape.top + distance);

const distanceFrom = (origin: Point, point: Point): number => Math.hypot(point.x - origin.x, point.y - origin.y);

const sizeTowards = (origin: Point, start: Point, point: Point, startSize: number): number => {
    const from = distanceFrom(origin, start);
    return from < 1 ? startSize : Math.max(1, Math.round((startSize * distanceFrom(origin, point)) / from));
};

const angleOf = (origin: Point, point: Point): number =>
    (Math.atan2(point.x - origin.x, point.y - origin.y) * 180) / Math.PI;

const directionTowards = (
    origin: Point,
    start: Point,
    point: Point,
    startDirection: number,
    snap: boolean
): number => {
    const turned = startDirection + angleOf(origin, point) - angleOf(origin, start);
    const step = snap ? SNAP_DEGREES : 1;
    const direction = Math.round(turned / step) * step;
    const wrapped = ((((direction + 180) % 360) + 360) % 360) - 180;
    return wrapped === -180 ? 180 : wrapped;
};

export {
    cornersOf,
    directionTowards,
    handlePoint,
    sizeTowards,
    spriteShapeOf,
    type Point,
    type SceneCostume,
    type SceneTarget,
    type SpriteShape
};
