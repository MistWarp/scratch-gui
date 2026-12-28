import debuggerStyles from '../debugger.module.css';
import createChartCard from '../chart-card.js';
import memoryIcon from '../icons/memory.svg';
import clearIcon from '../icons/clear.svg';

const MAX_VARIABLE_ROWS = 300;

const pushValue = (chart, value) => {
    chart.push(value);
    chart.max = Math.max(1000, Math.max(...chart.values) * 1.2);
};

const createMemoryTab = controller => {
    const vm = controller.vm;
    const engine = controller.engine;

    const content = document.createElement('div');
    content.className = debuggerStyles['sa-memory-tab-content'];

    const createInfoCard = ({title, className = ''}) => {
        const card = document.createElement('div');
        card.className = `${debuggerStyles['sa-memory-info-card']} ${className}`;
        const titleElement = document.createElement('h3');
        titleElement.textContent = title;
        titleElement.className = debuggerStyles['sa-memory-info-title'];
        const valueElement = document.createElement('div');
        valueElement.textContent = '0';
        valueElement.className = debuggerStyles['sa-memory-info-value'];
        card.appendChild(titleElement);
        card.appendChild(valueElement);
        return {
            element: card,
            updateValue: value => {
                valueElement.textContent = value;
            }
        };
    };

    const now = () => performance.now();

    const infoSection = document.createElement('div');
    infoSection.className = debuggerStyles['sa-memory-info-section'];

    const clonesCard = createInfoCard({title: 'Clones', className: debuggerStyles['sa-memory-clones']});
    const variablesCard = createInfoCard({title: 'Variables', className: debuggerStyles['sa-memory-variables']});
    const variableDataCard = createInfoCard({title: 'Variable chars', className: 'sa-memory-variable-data'});
    const listsCard = createInfoCard({title: 'Lists', className: debuggerStyles['sa-memory-lists']});
    const listItemsCard = createInfoCard({title: 'List items', className: debuggerStyles['sa-memory-list-items']});

    infoSection.append(
        clonesCard.element,
        variablesCard.element,
        variableDataCard.element,
        listsCard.element,
        listItemsCard.element
    );

    const variableDataGraph = createChartCard({title: 'Variable data size', max: 1000, unit: 'chars'});
    const listItemsGraph = createChartCard({title: 'List items', max: 1000, unit: 'items'});

    const variablesHeader = document.createElement('h2');
    variablesHeader.className = debuggerStyles['sa-memory-section-title'];
    variablesHeader.textContent = 'Variables';
    const variablesList = document.createElement('div');
    variablesList.className = debuggerStyles['sa-memory-variables-list'];

    content.append(
        infoSection,
        variableDataGraph.card,
        listItemsGraph.card,
        variablesHeader,
        variablesList
    );

    const getStats = () => {
        let variableCount = 0;
        let variableChars = 0;
        let listCount = 0;
        let listItems = 0;
        for (const target of vm.runtime.targets) {
            const variableMap = target.variables;
            for (const variableId in variableMap) {
                const variable = variableMap[variableId];
                if (variable.type === '') {
                    if (target.isOriginal) variableCount++;
                    if (typeof variable.value === 'string') variableChars += variable.value.length;
                } else if (variable.type === 'list') {
                    if (target.isOriginal) listCount++;
                    if (Array.isArray(variable.value)) listItems += variable.value.length;
                }
            }
        }
        return {
            cloneCount: vm.runtime._cloneCounter,
            variableCount,
            variableChars,
            listCount,
            listItems
        };
    };

    const renderVariables = () => {
        const fragment = document.createDocumentFragment();
        let count = 0;
        for (const target of vm.runtime.targets) {
            if (!target.isOriginal) continue;
            const variableMap = target.variables;
            for (const variableId in variableMap) {
                if (count >= MAX_VARIABLE_ROWS) break;
                const variable = variableMap[variableId];
                if (variable.type !== '' && variable.type !== 'list') continue;

                const row = document.createElement('div');
                row.className = debuggerStyles['sa-memory-variable-row'];

                const scope = document.createElement('span');
                scope.className = debuggerStyles['sa-memory-variable-scope'];
                scope.textContent = target.isStage ? 'Stage' : target.getName();
                row.appendChild(scope);

                const name = document.createElement('span');
                name.className = debuggerStyles['sa-memory-variable-name'];
                name.textContent = variable.name;
                row.appendChild(name);

                const value = document.createElement('span');
                value.className = debuggerStyles['sa-memory-variable-value'];
                if (variable.type === 'list') {
                    row.classList.add(debuggerStyles['sa-memory-variable-list']);
                    const items = Array.isArray(variable.value) ? variable.value : [];
                    value.textContent = `[${items.length}] ${items.slice(0, 8).join(', ')}`;
                } else {
                    value.textContent = String(variable.value);
                }
                value.title = value.textContent;
                row.appendChild(value);

                fragment.appendChild(row);
                count++;
            }
        }
        variablesList.textContent = '';
        if (count === 0) {
            const empty = document.createElement('div');
            empty.className = debuggerStyles['sa-memory-variables-empty'];
            empty.textContent = 'No variables';
            variablesList.appendChild(empty);
        } else {
            variablesList.appendChild(fragment);
        }
    };

    const updateInfo = () => {
        const stats = getStats();
        clonesCard.updateValue(stats.cloneCount);
        variablesCard.updateValue(stats.variableCount);
        variableDataCard.updateValue(stats.variableChars);
        listsCard.updateValue(stats.listCount);
        listItemsCard.updateValue(stats.listItems);

        clonesCard.element.classList.toggle(debuggerStyles['sa-memory-warning'], stats.cloneCount > 250);
        clonesCard.element.classList.toggle(debuggerStyles['sa-memory-critical'], stats.cloneCount >= 300);
        listItemsCard.element.classList.toggle(debuggerStyles['sa-memory-warning'], stats.listItems > 5000);
        listItemsCard.element.classList.toggle(debuggerStyles['sa-memory-critical'], stats.listItems > 10000);
        return stats;
    };

    let lastMemoryTime = now() + 3000;
    let isVisible = false;

    const removeAfterStep = controller.addAfterStepCallback(() => {
        if (engine.isPaused() || !isVisible) {
            return;
        }
        const time = now();
        if (time - lastMemoryTime > 1000) {
            lastMemoryTime = time;
            const stats = updateInfo();
            renderVariables();

            variableDataGraph.setValue(`${stats.variableChars}`);
            listItemsGraph.setValue(`${stats.listItems}`);
            pushValue(variableDataGraph.chart, stats.variableChars);
            pushValue(listItemsGraph.chart, stats.listItems);
        } else {
            updateInfo();
        }
    });

    let pauseTime = 0;
    const removePauseListener = engine.onPauseChanged(paused => {
        if (paused) {
            pauseTime = now();
        } else {
            lastMemoryTime += now() - pauseTime;
        }
    });

    const clearButton = {
        label: 'Clear charts',
        icon: clearIcon,
        onClick: () => {
            variableDataGraph.chart.clear();
            listItemsGraph.chart.clear();
        }
    };

    return {
        id: 'memory',
        label: 'Memory',
        icon: memoryIcon,
        content,
        buttons: [clearButton],
        show: () => {
            isVisible = true;
            updateInfo();
            renderVariables();
        },
        hide: () => {
            isVisible = false;
        },
        destroy: () => {
            removeAfterStep();
            removePauseListener();
            variableDataGraph.chart.destroy();
            listItemsGraph.chart.destroy();
        }
    };
};

export default createMemoryTab;
