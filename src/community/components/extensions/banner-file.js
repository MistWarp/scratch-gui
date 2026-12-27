import cropImage from '../../crop-image.js';

export const BANNER_TYPES = 'image/png,image/jpeg,image/webp';

export const readBanner = file => cropImage(file, {height: 600, maxBytes: 1000000, width: 1200});
