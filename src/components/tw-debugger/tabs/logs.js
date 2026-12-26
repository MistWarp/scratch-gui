import React from 'react';
import ReactDOM from 'react-dom';

import SelectMenu from '../../dropdown/select-menu.jsx';
import debuggerStyles from '../debugger.module.css';
import LogView from '../log-view.js';
import logsIcon from '../icons/logs.svg';
import deleteIcon from '../icons/delete.svg';
import downloadIcon from '../icons/download-white.svg';

const ALL_SPRITES = '';
const SEVERITIES = ['log', 'warn', 'error'];

const pad = n => String(n).padStart(2, '0');
const formatTime = timestamp => {
    const date = new Date(timestamp);
    return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
};

const downloadText = (filename, text) => {
    const blob = new Blob([text], {type: 'text/plain'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const createLogsTab = controller => {
    const vm = controller.vm;

    const logView = new LogView();
    logView.placeholderElement.textContent = 'No logs yet';

    const filters = {
        search: '',
        severity: {log: true, warn: true, error: true},
        sprite: ALL_SPRITES
    };

    const matches = row => {
        if (!filters.severity[row.type]) return false;
        if (filters.sprite !== ALL_SPRITES) {
            const name = row.targetInfo ? row.targetInfo.name : null;
            if (name !== filters.sprite) return false;
        }
        if (filters.search) {
            if (!String(row.text).toLowerCase()
                .includes(filters.search)) return false;
        }
        return true;
    };

    const rebuild = () => {
        logView.rows = controller.rows.filter(matches);
        logView.oldLength = -1;
        logView.rowToMetadata.clear();
        logView.innerElement.querySelectorAll(`.${debuggerStyles['sa-debugger-log']}`).forEach(el => el.remove());
        logView.queueUpdateContent();
    };

    const getInputOfBlock = (targetId, blockId) => {
        const target = vm.runtime.getTargetById(targetId);
        if (!target) return null;
        const block = controller.getBlock(target, blockId);
        if (!block) return null;
        return Object.values(block.inputs)[0] && Object.values(block.inputs)[0].block;
    };

    logView.generateRow = row => {
        const root = document.createElement('div');
        root.className = debuggerStyles['sa-debugger-log'];
        if (row.internal) {
            root.classList.add(debuggerStyles['sa-debugger-log-internal']);
        }
        root.dataset.type = row.type;

        const time = document.createElement('span');
        time.className = debuggerStyles['sa-debugger-log-time'];
        time.textContent = formatTime(row.timestamp);
        root.appendChild(time);

        const icon = document.createElement('div');
        icon.className = debuggerStyles['sa-debugger-log-icon'];
        root.appendChild(icon);

        if (row.preview && row.blockId && row.targetInfo) {
            const originalId = row.targetInfo.originalId;
            const inputBlock = getInputOfBlock(originalId, row.blockId);
            if (inputBlock) {
                const preview = controller.createBlockPreview(originalId, inputBlock);
                if (preview) {
                    root.appendChild(preview);
                }
            }
        }

        const text = document.createElement('div');
        text.className = debuggerStyles['sa-debugger-log-text'];
        if (String(row.text).length === 0) {
            text.classList.add(debuggerStyles['sa-debugger-log-text-empty']);
            text.textContent = 'empty string';
        } else {
            text.textContent = row.text;
            text.title = row.text;
        }
        root.appendChild(text);

        if (row.targetInfo && row.blockId) {
            root.appendChild(controller.createBlockLink(row.targetInfo, row.blockId));
        }

        return {root};
    };

    const filterBar = document.createElement('div');
    filterBar.className = debuggerStyles['sa-debugger-filter-bar'];

    const searchInput = document.createElement('input');
    searchInput.type = 'text';
    searchInput.className = debuggerStyles['sa-debugger-search'];
    searchInput.placeholder = 'Search logs';
    searchInput.addEventListener('input', () => {
        filters.search = searchInput.value.trim().toLowerCase();
        rebuild();
    });
    filterBar.appendChild(searchInput);

    const severityGroup = document.createElement('div');
    severityGroup.className = debuggerStyles['sa-debugger-severity-group'];
    for (const severity of SEVERITIES) {
        const toggle = document.createElement('button');
        toggle.className = [debuggerStyles['sa-debugger-severity'],
            debuggerStyles[`sa-debugger-severity-${severity}`],
            debuggerStyles['sa-debugger-severity-active']].join(' ');
        toggle.textContent = severity;
        toggle.addEventListener('click', () => {
            filters.severity[severity] = !filters.severity[severity];
            toggle.classList.toggle(debuggerStyles['sa-debugger-severity-active'], filters.severity[severity]);
            rebuild();
        });
        severityGroup.appendChild(toggle);
    }
    filterBar.appendChild(severityGroup);

    const spriteSelect = document.createElement('div');
    spriteSelect.className = debuggerStyles['sa-debugger-sprite-select'];
    const renderSpriteSelect = names => {
        ReactDOM.render(React.createElement(SelectMenu, {
            align: 'right',
            ariaLabel: 'Filter by sprite',
            options: [
                {value: ALL_SPRITES, label: 'All sprites'},
                ...names.map(name => ({value: name, label: name}))
            ],
            value: filters.sprite,
            onChange: name => {
                filters.sprite = name;
                renderSpriteSelect(names);
                rebuild();
            }
        }), spriteSelect);
    };
    const refreshSprites = () => {
        const names = new Set(vm.runtime.targets
            .filter(target => target.isOriginal && !target.isStage)
            .map(target => target.getName()));
        if (!names.has(filters.sprite)) filters.sprite = ALL_SPRITES;
        renderSpriteSelect([...names]);
    };
    filterBar.appendChild(spriteSelect);

    const content = document.createElement('div');
    content.className = debuggerStyles['sa-debugger-logs-content'];
    content.appendChild(filterBar);
    content.appendChild(logView.outerElement);

    const onLog = event => {
        if (matches(event.log)) {
            logView.append(event.log);
        }
    };
    const onClear = () => {
        logView.clear();
    };
    controller.events.addEventListener('log', onLog);
    controller.events.addEventListener('clear', onClear);

    const exportButton = {
        label: 'Export',
        icon: downloadIcon,
        onClick: () => {
            const file = controller.rows
                .map(({text, targetInfo, type}) =>
                    `${targetInfo ? targetInfo.name : 'Unknown sprite'}: ${text} (${type})\n`)
                .join('');
            downloadText('logs.txt', file);
        }
    };

    const clearButton = {
        label: 'Clear',
        icon: deleteIcon,
        onClick: () => {
            controller.clearLogs();
        }
    };

    return {
        id: 'logs',
        label: 'Logs',
        icon: logsIcon,
        content,
        buttons: [exportButton, clearButton],
        show: () => {
            refreshSprites();
            rebuild();
            logView.show();
            controller.setHasUnreadMessage(false);
        },
        hide: () => {
            logView.hide();
        },
        destroy: () => {
            controller.events.removeEventListener('log', onLog);
            controller.events.removeEventListener('clear', onClear);
            ReactDOM.unmountComponentAtNode(spriteSelect);
        }
    };
};

export default createLogsTab;
