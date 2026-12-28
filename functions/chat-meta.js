export const onRequest = async ({request}) => {
    const url = new URL(request.url);
    if (url.origin !== 'https://mistwarp.org' ||
        request.headers.get('Sec-Fetch-Site') !== 'same-origin' ||
        request.headers.get('Sec-Fetch-Dest') !== 'empty' ||
        !['GET', 'HEAD'].includes(request.method)) {
        return new Response(null, {status: 403});
    }
    const source = url.searchParams.get('url');
    if (!source || source.length > 4096 || !/^https?:\/\//i.test(source)) {
        return new Response(null, {status: 400});
    }
    const proxy = new URL('https://originchats.com/proxy');
    proxy.searchParams.set('api', '1');
    proxy.searchParams.set('url', source);
    const response = await fetch(proxy.href, {
        method: request.method,
        credentials: 'omit',
        redirect: 'manual',
        signal: request.signal
    });
    if (response.status >= 300 && response.status < 400) {
        await response.body?.cancel();
        return new Response(null, {status: 502});
    }
    return new Response(response.body, {
        status: response.status,
        headers: {
            'Cache-Control': 'no-store',
            'Content-Type': response.headers.get('Content-Type') || 'application/octet-stream',
            'Content-Disposition': 'attachment',
            'Content-Security-Policy': "default-src 'none'; sandbox",
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'no-referrer'
        }
    });
};
