const readImage = file => new Promise((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => {
        URL.revokeObjectURL(url);
        resolve(image);
    };
    image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Could not read this image.'));
    };
    image.src = url;
});

const encode = (canvas, type, quality) => new Promise(resolve => canvas.toBlob(resolve, type, quality));

const cropImage = async (file, {height, maxBytes = Infinity, width}) => {
    const image = await readImage(file);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    const drawnWidth = image.naturalWidth * scale;
    const drawnHeight = image.naturalHeight * scale;
    canvas.getContext('2d')
        .drawImage(image, (width - drawnWidth) / 2, (height - drawnHeight) / 2, drawnWidth, drawnHeight);
    for (const [type, quality] of [['image/png'], ['image/jpeg', 0.9], ['image/jpeg', 0.7]]) {
        const blob = await encode(canvas, type, quality);
        if (blob && blob.size <= maxBytes) return blob;
    }
    throw new Error('Could not process this image.');
};

export default cropImage;
