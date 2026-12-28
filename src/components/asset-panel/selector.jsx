import PropTypes from 'prop-types';
import React from 'react';
import classNames from 'classnames';
import SpriteSelectorItem from '../../containers/sprite-selector-item.jsx';
import Box from '../box/box.jsx';
import ActionMenu from '../action-menu/action-menu.jsx';
import SortableAsset from './sortable-asset.jsx';
import SortableHOC from '../../lib/components/sortable-hoc.jsx';
import DragConstants from '../../lib/constants/drag-constants';
import {listMovesFor} from '../../modules/retired-addons';

import styles from './selector.css';

const Selector = props => {
    const {
        buttons,
        className,
        containerRef,
        dragType,
        isRtl,
        items,
        selectedItemIndex,
        draggingIndex,
        draggingType,
        ordering,
        onAddSortable,
        onRemoveSortable,
        onDeleteClick,
        onDuplicateClick,
        onExportClick,
        onItemClick,
        onMoveToBottomClick,
        onMoveToTopClick
    } = props;

    const isRelevantDrag = draggingType === dragType;
    const isSoundList = dragType === DragConstants.SOUND;

    let newButtonSection = null;

    if (buttons.length > 0) {
        const {img, title, onClick} = buttons[0];
        const moreButtons = buttons.slice(1);
        newButtonSection = (
            <Box className={styles.newButtons}>
                <ActionMenu
                    img={img}
                    moreButtons={moreButtons}
                    title={title}
                    tooltipPlace={isRtl ? 'left' : 'right'}
                    onClick={onClick}
                />
                <span className={styles.newButtonLabel}>{title}</span>
            </Box>
        );
    }

    return (
        <Box
            className={classNames(styles.wrapper, className, {
                [styles.soundWrapper]: isSoundList,
                [styles.hasNewButton]: newButtonSection !== null
            })}
            componentRef={containerRef}
        >
            <Box className={styles.listArea}>
                {items.map((item, index) => {
                    const moves = listMovesFor(index, items.length);
                    return (<SortableAsset
                        className={styles.sortable}
                        index={isRelevantDrag ? ordering.indexOf(index) : index}
                        key={index}
                        onAddSortable={onAddSortable}
                        onRemoveSortable={onRemoveSortable}
                    >
                        <SpriteSelectorItem
                            asset={item.asset}
                            className={classNames(styles.listItem, {
                                [styles.placeholder]: isRelevantDrag && index === draggingIndex
                            })}
                            costumeURL={item.url}
                            details={item.details}
                            dragPayload={item.dragPayload}
                            dragType={dragType}
                            editors={item.editors}
                            id={index}
                            index={index}
                            layout={isSoundList ? 'row' : 'card'}
                            name={item.name}
                            number={index + 1 /* 1-indexed */}
                            selected={index === selectedItemIndex}
                            onClick={onItemClick}
                            onDeleteButtonClick={onDeleteClick}
                            onDuplicateButtonClick={onDuplicateClick}
                            onExportButtonClick={onExportClick}
                            onMoveToBottomButtonClick={moves.canMoveToBottom ? onMoveToBottomClick : null}
                            onMoveToTopButtonClick={moves.canMoveToTop ? onMoveToTopClick : null}
                        />
                    </SortableAsset>);
                })}
            </Box>
            {newButtonSection}
        </Box>
    );
};

Selector.propTypes = {
    buttons: PropTypes.arrayOf(PropTypes.shape({
        title: PropTypes.string.isRequired,
        img: PropTypes.string.isRequired,
        onClick: PropTypes.func
    })),
    className: PropTypes.string,
    containerRef: PropTypes.func,
    dragType: PropTypes.oneOf(Object.keys(DragConstants)),
    draggingIndex: PropTypes.number,
    draggingType: PropTypes.oneOf(Object.keys(DragConstants)),
    isRtl: PropTypes.bool,
    items: PropTypes.arrayOf(PropTypes.shape({
        url: PropTypes.string,
        name: PropTypes.any // modified by folders addon
    })),
    onAddSortable: PropTypes.func,
    onDeleteClick: PropTypes.func,
    onDuplicateClick: PropTypes.func,
    onExportClick: PropTypes.func,
    onItemClick: PropTypes.func.isRequired,
    onMoveToBottomClick: PropTypes.func,
    onMoveToTopClick: PropTypes.func,
    onRemoveSortable: PropTypes.func,
    ordering: PropTypes.arrayOf(PropTypes.number),
    selectedItemIndex: PropTypes.number.isRequired
};

export default SortableHOC(Selector);
