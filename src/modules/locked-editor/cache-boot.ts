export {};

declare const cachedEditor: {
    scripts: [string, string][];
    styles: [string, string][];
    entry: string[];
};

if (window.origin !== 'null' || window.location.protocol !== 'blob:' || window.parent === window) {
    throw new Error('This editor requires an isolated frame.');
}

const imports: Record<string, string> = {};
for (const [url, source] of cachedEditor.scripts) {
    imports[url] = URL.createObjectURL(new Blob([source], {type: 'text/javascript'}));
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
document.head.append(main);
