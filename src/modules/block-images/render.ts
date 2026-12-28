const svgNS = 'http://www.w3.org/2000/svg';
const shapes = new Set([
    'g', 'path', 'rect', 'line', 'ellipse', 'circle', 'polygon', 'polyline', 'text', 'tspan', 'image'
]);
const geometry = new Set([
    'transform', 'x', 'y', 'dx', 'dy', 'width', 'height', 'd', 'cx', 'cy', 'rx', 'ry', 'r', 'points',
    'x1', 'x2', 'y1', 'y2', 'preserveAspectRatio'
]);
const appearance = [
    'fill', 'fill-opacity', 'stroke', 'stroke-opacity', 'stroke-width', 'stroke-linejoin', 'stroke-linecap',
    'opacity', 'font-family', 'font-size', 'font-weight', 'text-anchor', 'dominant-baseline', 'direction'
];

const inlineIcon = async (source: string): Promise<string> => {
    if (source.startsWith('data:image/')) return source;
    const url = new URL(source, location.href);
    if (url.origin !== location.origin || !['https:', 'http:', 'blob:'].includes(url.protocol)) return '';
    const response = await fetch(url, {credentials: 'omit', redirect: 'error'});
    if (!response.ok) return '';
    const blob = await response.blob();
    if (!blob.type.startsWith('image/')) return '';
    return new Promise(resolve => {
        const reader = new FileReader();
        reader.onloadend = () => {
            resolve(typeof reader.result === 'string' ? reader.result : '');
        };
        reader.readAsDataURL(blob);
    });
};

export const copyArtwork = async (root: SVGElement, hidden = new Set<string>()): Promise<SVGElement> => {
    const icons = new Map<string, Promise<string>>();
    const pending: Promise<void>[] = [];
    const copy = (element: Element): SVGElement => {
        const result = document.createElementNS(svgNS, element.localName);
        for (const attr of element.attributes) {
            if (geometry.has(attr.name)) result.setAttribute(attr.name, attr.value);
        }
        const style = getComputedStyle(element);
        for (const key of appearance) {
            const value = style.getPropertyValue(key);
            if (value && !/url\s*\(/i.test(value)) result.setAttribute(key, value);
        }
        if (element.localName === 'image') {
            const src = element.getAttribute('href') ?? element.getAttribute('xlink:href');
            if (src) {
                const data = icons.get(src) ?? inlineIcon(src).catch(() => '');
                icons.set(src, data);
                pending.push(data.then(uri => {
                    if (uri) result.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', uri);
                }));
            }
        }
        for (const child of element.childNodes) {
            if (child instanceof SVGElement && shapes.has(child.localName)) {
                if (child.getAttribute('display') === 'none' || child.getAttribute('visibility') === 'hidden' ||
                    child.style.visibility === 'hidden' || (child.style.display === 'none' &&
                        (element !== root || !root.classList.contains('blocklyBlockCanvas'))) ||
                    hidden.has(child.getAttribute('data-id') ?? '')) continue;
                result.append(copy(child));
            } else if (child instanceof Text) {
                result.append(child.data);
            }
        }
        return result;
    };
    const artwork = copy(root);
    artwork.removeAttribute('transform');
    await Promise.all(pending);
    return artwork;
};

export const pngSize = (width: number, height: number): {width: number; height: number} => {
    const scale = Math.min(2, 8192 / width, 8192 / height, Math.sqrt(16000000 / (width * height)));
    return {width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale))};
};

const rasterize = async (svg: Blob, width: number, height: number): Promise<Blob> => {
    const url = URL.createObjectURL(svg);
    try {
        const image = new Image();
        image.src = url;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Canvas unavailable');
        context.drawImage(image, 0, 0, width, height);
        return await new Promise<Blob>((resolve, reject) => {
            canvas.toBlob(blob => {
                if (blob) resolve(blob);
                else reject(new Error('PNG unavailable'));
            });
        });
    } finally {
        URL.revokeObjectURL(url);
    }
};

export const blockImage = async (
    {root, hidden}: {root: SVGElement; hidden?: Set<string>}, format: 'svg' | 'png'
): Promise<Blob> => {
    const artwork = await copyArtwork(root, hidden);
    const svg = document.createElementNS(svgNS, 'svg');
    svg.append(artwork);
    svg.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none';
    document.body.append(svg);
    let bounds: DOMRect;
    try {
        bounds = svg.getBBox();
    } finally {
        svg.remove();
        svg.removeAttribute('style');
    }
    const {x, y, width, height} = bounds;
    if (!(width > 0 && height > 0 && Number.isFinite(x + y + width + height))) throw new Error('Empty artwork');
    const w = Math.ceil(width) + 8;
    const h = Math.ceil(height) + 8;
    const size = format === 'png' ? pngSize(w, h) : {width: w, height: h};
    svg.setAttribute('viewBox', [x - 4, y - 4, w, h].join(' '));
    svg.setAttribute('width', String(size.width));
    svg.setAttribute('height', String(size.height));
    const blob = new Blob([new XMLSerializer().serializeToString(svg)], {type: 'image/svg+xml'});
    return format === 'png' ? rasterize(blob, size.width, size.height) : blob;
};
