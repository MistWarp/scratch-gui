import log from '../utils/log.js';
import {laterImport} from '../lazy-with-retry.js';

const loadInspector = laterImport(() => import('./dev-inspector.js'));

let showInspector = null;

const inspectBlock = async (vm, Blockly, block) => {
    try {
        const {createDevInspector} = await loadInspector();
        if (!showInspector) showInspector = createDevInspector(vm, Blockly);
        await showInspector(block);
    } catch (error) {
        log.error('The block inspector could not open', error);
    }
};

let initialized = false;

export const initDevInspector = (vm, Blockly) => {
    if (initialized) return;
    initialized = true;
    if (!vm || !Blockly) return;

    const injectInspectItem = (items, block) => {
        const inspectIndex = items.findIndex(obj => obj._isDevtoolsFirstItem);
        const insertBeforeIndex = inspectIndex === -1 ? items.length : inspectIndex;

        items.splice(insertBeforeIndex, 0, {
            enabled: true,
            text: 'Inspect Block',
            icon: 'inspect',
            callback: () => {
                inspectBlock(vm, Blockly, block);
            },
            separator: true
        });

        return items;
    };

    if (Blockly.ContextMenu && !Blockly.ContextMenu._devInspectorWrapped) {
        Blockly.ContextMenu._devInspectorWrapped = true;
        const oldShow = Blockly.ContextMenu.show;
        Blockly.ContextMenu.show = function (event, items, rtl) {
            try {
                const gesture = Blockly.mainWorkspace.currentGesture_;
                const block = gesture.targetBlock_;
                if (block && !gesture.flyout_) {
                    items = injectInspectItem(items, block);
                }
            } catch (error) {
                log.warn('Inspect Block could not be added to this menu', error);
            }

            oldShow.call(this, event, items, rtl);

            try {
                const blocklyContextMenu = Blockly.WidgetDiv.DIV.firstChild;
                items.forEach((item, i) => {
                    if (i !== 0 && item.separator) {
                        const itemElt = blocklyContextMenu.children[i];
                        itemElt.style.paddingTop = '2px';
                        itemElt.classList.add('sa-blockly-menu-item-border');
                        itemElt.style.borderTop = '1px solid var(--ui-black-transparent)';
                    }
                });
            } catch (error) {
                log.warn('The block menu could not be divided', error);
            }
        };
    }
};
