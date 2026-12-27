import {BOOT_FAILED, EDITOR_FILES, type EditorFiles} from './protocol';

if (window.origin !== 'null' || window.location.protocol !== 'blob:' || window.parent === window) {
    throw new Error('This editor requires an isolated frame.');
}

const failed = () => {
    window.parent.postMessage({type: BOOT_FAILED}, '*');
};

const start = (cachedEditor: EditorFiles) => {
    window.removeEventListener('message', receive);
    const base = document.createElement('base');
    base.href = cachedEditor.base;
    document.head.append(base);
    const imports: Record<string, string> = {};
    for (const [url, source] of cachedEditor.scripts) {
        imports[url] = URL.createObjectURL(source);
    }
    const map = document.createElement('script');
    map.type = 'importmap';
    map.textContent = JSON.stringify({imports});
    document.head.append(map);

    for (const [url, source] of cachedEditor.styles) {
        const stylesheet = document.createElement('style');
        stylesheet.textContent = source;
        const marker = document.createElement('link');
        marker.disabled = true;
        marker.rel = 'stylesheet';
        marker.href = url;
        document.head.append(stylesheet, marker);
    }

    const main = document.createElement('script');
    main.type = 'module';
    main.textContent = cachedEditor.entry.map(name => `import ${JSON.stringify(name)}`).join(';');
    main.onerror = failed;
    document.head.append(main);
};

const receive = (event: MessageEvent<{type?: unknown; files?: EditorFiles} | null>) => {
    if (event.source !== window.parent) return;
    if (event.data?.type === BOOT_FAILED) {
        window.removeEventListener('message', receive);
        failed();
        return;
    }
    if (event.data?.type !== EDITOR_FILES) return;
    const [port] = event.ports;
    if (port) {
        port.onmessage = ({data}: MessageEvent<EditorFiles>) => {
            port.close();
            start(data);
        };
        port.onmessageerror = failed;
    } else if (event.data.files) start(event.data.files);
    else failed();
};
window.addEventListener('message', receive);
