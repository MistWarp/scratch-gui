/* eslint-disable react/jsx-no-bind */
import PropTypes from 'prop-types';
import React, {useEffect, useState} from 'react';
import {connect} from 'react-redux';
import {defineMessages, injectIntl, intlShape} from 'react-intl';

import SpriteInfo from '../../containers/sprite-info.jsx';
import {STAGE_DISPLAY_SIZES} from '../../lib/constants/layout-constants.js';
import {getVariable, setVariableValue} from '../../lib/utils/variables.js';
import {openVariableManagerModal} from '../../reducers/modals.js';
import BufferedInputHOC from '../forms/buffered-input-hoc.jsx';
import Input from '../forms/input.jsx';
import styles from './inspector.css';

const messages = defineMessages({
    inspector: {
        id: 'mw.codeMode.inspector',
        defaultMessage: 'Inspector',
        description: 'Accessible name of the panel with the properties and variables of the selected sprite'
    },
    stage: {
        id: 'mw.codeMode.stage',
        defaultMessage: 'Stage',
        description: 'Explorer row for the Stage'
    },
    spriteVariables: {
        id: 'mw.codeMode.spriteVariables',
        defaultMessage: 'Variables for this sprite',
        description: 'Heading of the variables only the selected sprite can use'
    },
    sharedVariables: {
        id: 'mw.codeMode.sharedVariables',
        defaultMessage: 'Variables for all sprites',
        description: 'Heading of the variables every sprite can use'
    },
    noVariables: {
        id: 'mw.codeMode.noVariables',
        defaultMessage: 'No variables yet',
        description: 'Shown in the inspector when the project has no variables'
    },
    listItems: {
        id: 'mw.codeMode.listItems',
        defaultMessage: '{count, plural, one {# item} other {# items}}',
        description: 'Button showing how long a list is, which opens the variable manager'
    }
});

const BufferedInput = BufferedInputHOC(Input);
const POLL_MS = 150;
const MAX_VARIABLES = 100;
const LIST = 'list';
const SCALAR = '';

const readVariables = target => (target ? Object.values(target.variables)
    .filter(variable => variable.type === SCALAR || variable.type === LIST)
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, MAX_VARIABLES)
    .map(variable => ({
        id: variable.id,
        isList: variable.type === LIST,
        name: variable.name,
        targetId: target.id,
        value: variable.type === LIST ? variable.value.length : String(variable.value)
    })) : []);

const isSame = (a, b) => a.length === b.length && a.every((item, index) => item.id === b[index].id &&
    item.name === b[index].name && item.targetId === b[index].targetId && item.value === b[index].value);

const useVariables = (vm, targetId) => {
    const [groups, setGroups] = useState({own: [], shared: []});
    useEffect(() => {
        const read = () => {
            const stage = vm.runtime.getTargetForStage();
            const target = targetId ? vm.runtime.getTargetById(targetId) : null;
            const own = readVariables(target && !target.isStage ? target : null);
            const shared = readVariables(stage);
            setGroups(previous => (isSame(previous.own, own) && isSame(previous.shared, shared) ?
                previous : {own, shared}));
        };
        read();
        const timer = setInterval(read, POLL_MS);
        return () => clearInterval(timer);
    }, [vm, targetId]);
    return groups;
};

const Variables = ({heading, items, intl, onOpenList, onSubmit}) => (items.length ? (
    <section className={styles.group}>
        <h3 className={styles.heading}>{heading}</h3>
        <div className={styles.fields}>
            {items.map(item => (item.isList ? (
                <div
                    className={styles.field}
                    key={item.id}
                >
                    <span
                        className={styles.name}
                        title={item.name}
                    >{item.name}</span>
                    <button
                        className={styles.list}
                        type="button"
                        onClick={onOpenList}
                    >
                        {intl.formatMessage(messages.listItems, {count: item.value})}
                    </button>
                </div>
            ) : (
                <label
                    className={styles.field}
                    key={item.id}
                >
                    <span
                        className={styles.name}
                        title={item.name}
                    >{item.name}</span>
                    <BufferedInput
                        className={styles.value}
                        spellCheck={false}
                        type="text"
                        value={item.value}
                        onSubmit={value => onSubmit(item, value)}
                    />
                </label>
            )))}
        </div>
    </section>
) : null);

Variables.propTypes = {
    heading: PropTypes.string.isRequired,
    intl: intlShape,
    items: PropTypes.arrayOf(PropTypes.object).isRequired,
    onOpenList: PropTypes.func.isRequired,
    onSubmit: PropTypes.func.isRequired
};

const Inspector = ({editingTarget, intl, sprite, vm, onOpenVariableManager}) => {
    const {own, shared} = useVariables(vm, editingTarget);
    const post = info => vm.postSpriteInfo(info);
    const handleSubmit = (item, text) => {
        const target = vm.runtime.getTargetById(item.targetId);
        if (!target || !target.variables[item.id]) return;
        const wasNumber = typeof getVariable(vm, item.targetId, item.id).value === 'number';
        const isNumber = text.trim() !== '' && Number.isFinite(Number(text));
        setVariableValue(vm, item.targetId, item.id, wasNumber && isNumber ? Number(text) : text);
    };
    return (
        <section
            aria-label={intl.formatMessage(messages.inspector)}
            className={styles.inspector}
            data-mw-region="inspector"
        >
            {sprite ? (
                <SpriteInfo
                    direction={sprite.direction}
                    disabled={false}
                    name={sprite.name}
                    rotationStyle={sprite.rotationStyle}
                    size={sprite.size}
                    stageSize={STAGE_DISPLAY_SIZES.large}
                    visible={sprite.visible}
                    wrap
                    x={sprite.x}
                    y={sprite.y}
                    onChangeDirection={direction => post({direction})}
                    onChangeName={name => {
                        if (name.trim()) vm.renameSprite(sprite.id, name);
                    }}
                    onChangeRotationStyle={rotationStyle => post({rotationStyle})}
                    onChangeSize={size => post({size})}
                    onChangeVisibility={visible => post({visible})}
                    onChangeX={x => post({x})}
                    onChangeY={y => post({y})}
                />
            ) : <h2 className={styles.stageHeading}>{intl.formatMessage(messages.stage)}</h2>}
            <div className={styles.scroll}>
                <Variables
                    heading={intl.formatMessage(messages.spriteVariables)}
                    intl={intl}
                    items={own}
                    onOpenList={onOpenVariableManager}
                    onSubmit={handleSubmit}
                />
                <Variables
                    heading={intl.formatMessage(messages.sharedVariables)}
                    intl={intl}
                    items={shared}
                    onOpenList={onOpenVariableManager}
                    onSubmit={handleSubmit}
                />
                {own.length || shared.length ? null : (
                    <p className={styles.empty}>{intl.formatMessage(messages.noVariables)}</p>
                )}
            </div>
        </section>
    );
};

Inspector.propTypes = {
    editingTarget: PropTypes.string,
    intl: intlShape,
    sprite: PropTypes.object,
    vm: PropTypes.object.isRequired,
    onOpenVariableManager: PropTypes.func.isRequired
};

const mapStateToProps = state => {
    const {editingTarget, sprites} = state.scratchGui.targets;
    return {editingTarget, sprite: (editingTarget && sprites[editingTarget]) || null};
};

const mapDispatchToProps = dispatch => ({
    onOpenVariableManager: () => dispatch(openVariableManagerModal())
});

export default injectIntl(connect(mapStateToProps, mapDispatchToProps)(Inspector));
