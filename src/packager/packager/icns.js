import {readAsArrayBuffer} from '../common/readers';

const loadImage = (src) => new Promise((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error(`Could not load image: ${src}`));
  image.src = src;
});

const canvasToBlob = (canvas) => new Promise((resolve, reject) => {
  canvas.toBlob((blob) => {
    if (blob) {
      resolve(blob);
    } else {
      reject(new Error('Could not read <canvas> as blob'));
    }
  });
});

const concat = (parts) => {
  const result = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let position = 0;
  for (const part of parts) {
    result.set(part, position);
    position += part.length;
  }
  return result;
};

const FORMATS = [
  { type: 'ic04', size: 16 },
  { type: 'ic07', size: 128 },
  { type: 'ic08', size: 256 },
  { type: 'ic09', size: 512 },
  { type: 'ic10', size: 1024 },
  { type: 'ic11', size: 32 },
  { type: 'ic12', size: 64 },
  { type: 'ic13', size: 256 },
  { type: 'ic14', size: 512 },
];

const LONGEST_RUN = 128;

export const encodeARGB = (rgba) => {
  const parts = [new TextEncoder().encode('ARGB')];
  for (const channel of [3, 0, 1, 2]) {
    const values = rgba.filter((_, index) => index % 4 === channel);
    for (let start = 0; start < values.length; start += LONGEST_RUN) {
      const run = values.subarray(start, start + LONGEST_RUN);
      parts.push(Uint8Array.of(run.length - 1), run);
    }
  }
  return concat(parts);
};

export const encodeBlock = (type, parts) => {
  const data = concat(parts);
  const header = new Uint8Array(8);
  header.set(new TextEncoder().encode(type));
  new DataView(header.buffer).setUint32(4, header.length + data.length);
  return concat([header, data]);
};

const pngToAppleICNS = async (pngData) => {
  // Read the Image.
  const pngDataBlob = new Blob([pngData], {
    type: 'image/png'
  });
  const url = URL.createObjectURL(pngDataBlob);
  const image = await loadImage(url);

  // Determine the formats to create
  const eligibleFormats = FORMATS.filter((format) => {
    // Always include the smallest size so that tiny images will get at least 1 image.
    if (format.size === 16) {
      return true;
    }
    return image.width >= format.size && image.height >= format.size;
  });

  // Create a single canvas to be used for conversion
  // Creating many canvases is prone to error in Safari
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('cannot get canvas rendering context');
  }

  const images = [];
  for (const format of eligibleFormats) {
    // Use the canvas to scale the image.
    const formatSize = format.size;
    canvas.width = formatSize;
    canvas.height = formatSize;
    ctx.drawImage(image, 0, 0, formatSize, formatSize);

    const data = format.type === 'ic04' ?
      encodeARGB(ctx.getImageData(0, 0, formatSize, formatSize).data) :
      new Uint8Array(await readAsArrayBuffer(await canvasToBlob(canvas)));
    images.push(encodeBlock(format.type, [data]));
  }

  return encodeBlock('icns', images);
};

export default pngToAppleICNS;
