import {browserName, systemName} from '../../src/lib/utils/browser.js';

const CHROMIUM = 'AppleWebKit/537.36 (KHTML, like Gecko)';
const WEBKIT = 'AppleWebKit/605.1.15 (KHTML, like Gecko)';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7';
const LINUX = 'Mozilla/5.0 (X11; Linux x86_64';
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X';

test.each([
    ['Chrome', 'Windows', `${WINDOWS}) ${CHROMIUM} Chrome/143.0.0.0 Safari/537.36`],
    ['Chrome', 'macOS', `${MAC}) ${CHROMIUM} Chrome/143.0.0.0 Safari/537.36`],
    ['Chrome', 'Chrome OS', `Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) ${CHROMIUM} Chrome/143.0.0.0 Safari/537.36`],
    ['Chrome', 'Android', `${ANDROID}) ${CHROMIUM} Chrome/143.0.0.0 Mobile Safari/537.36`],
    ['Chrome', 'iOS', `${IPHONE}) ${WEBKIT} CriOS/143.0 Mobile/15E148 Safari/604.1`],
    ['Firefox', 'Linux', `${LINUX}; rv:146.0) Gecko/20100101 Firefox/146.0`],
    ['Firefox', 'macOS', `${MAC}; rv:146.0) Gecko/20100101 Firefox/146.0`],
    ['Firefox', 'iOS', `${MAC}; rv:146.0) ${WEBKIT} FxiOS/146.0 Safari/605.1.15`],
    ['Safari', 'macOS', `${MAC}) ${WEBKIT} Version/26.0 Safari/605.1.15`],
    ['Safari', 'iOS', `${IPHONE}) ${WEBKIT} Version/26.0 Mobile/15E148 Safari/604.1`],
    ['Microsoft Edge', 'Windows', `${WINDOWS}) ${CHROMIUM} Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0`],
    ['Opera', 'macOS', `${MAC}) ${CHROMIUM} Chrome/142.0.0.0 Safari/537.36 OPR/126.0.0.0`],
    ['Vivaldi', 'Windows', `${WINDOWS}) ${CHROMIUM} Chrome/142.0.0.0 Safari/537.36 Vivaldi/7.7.3851.52`],
    ['Samsung Internet for Android', 'Android', `${ANDROID}) ${CHROMIUM} SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36`],
    ['Electron', 'Linux', `${LINUX}) ${CHROMIUM} mistwarp-desktop/1.0 Chrome/140.0.0.0 Electron/38.0.0 Safari/537.36`],
    [null, null, 'something else']
])('names %s on %s', (browser, system, userAgent) => {
    expect(browserName(userAgent)).toBe(browser);
    expect(systemName(userAgent)).toBe(system);
});
