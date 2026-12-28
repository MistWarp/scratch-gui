const BROWSERS = [
    ['Opera', /\bopr\/|\bopios|\bopera/i],
    ['Samsung Internet for Android', /SamsungBrowser/i],
    ['Microsoft Edge', /\sedg(e|a|ios)?\//i],
    ['Vivaldi', /vivaldi/i],
    ['Firefox', /firefox|iceweasel|fxios/i],
    ['Electron', /electron/i],
    ['Chromium', /chromium/i],
    ['Chrome', /chrome|crios|crmo/i],
    ['Safari', /safari|applewebkit/i]
];

const SYSTEMS = [
    ['Windows', /windows /i],
    ['iOS', /ipod|iphone|ipad|macintosh.*fxios\//i],
    ['macOS', /macintosh/i],
    ['Android', /android/i],
    ['Linux', /linux/i],
    ['Chrome OS', /CrOS/]
];

const findName = (names, userAgent) => {
    if (!userAgent) return null;
    const match = names.find(([, pattern]) => pattern.test(userAgent));
    return match ? match[0] : null;
};

export const browserName = userAgent => findName(BROWSERS, userAgent);

export const systemName = userAgent => findName(SYSTEMS, userAgent);

export const isMac = systemName(typeof navigator === 'undefined' ? '' : navigator.userAgent) === 'macOS';
