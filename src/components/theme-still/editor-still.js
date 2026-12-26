import css from './editor.css?raw';
import html from './editor.html?raw';

const FRAME = `
*, ::before, ::after { box-sizing: border-box; animation: none !important; transition: none !important; }
:host { display: block; position: relative; overflow: hidden; width: 100%; aspect-ratio: 16 / 10;
    container-type: inline-size; }
.editor-body { position: absolute; top: 0; left: 0; width: 1280px; height: 800px; overflow: hidden;
    transform-origin: 0 0; transform: scale(tan(atan2(100cqw, 1280px))); pointer-events: none; user-select: none;
    color-scheme: var(--color-scheme); color: var(--text-primary); background: var(--ui-primary); }
input { appearance: textfield; }
.blocklySvg { background-image: var(--wallpaper); background-size: cover; background-position: center; }
`;

const template = document.createElement('template');
template.innerHTML = `<style>${css}${FRAME}</style><div class="editor-body">${html}</div>`;

const drawEditor = root => root.append(template.content.cloneNode(true));

export default drawEditor;
