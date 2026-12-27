import PropTypes from 'prop-types';
import React, {useMemo, useState} from 'react';

import {LOCAL_API} from '../lib/api/backpack.js';
import {createBackpackHost} from '../modules/framed-backpack';
import Backpack from './backpack.jsx';
import styles from './locked-editor-frame.css';

const createAdapter = (frame, onPlace) => {
    let host = null;
    return {
        connect: ({onPlace: onDragPlace, onToggle, save}) => {
            host = createBackpackHost({
                frame: () => frame.current && frame.current.contentWindow,
                onPlace: place => {
                    onPlace(place.box);
                    onDragPlace(place);
                },
                onToggle,
                save
            });
            return () => {
                host.dispose();
                host = null;
            };
        },
        drag: drag => host && host.drag(drag),
        height: () => (frame.current ? frame.current.getBoundingClientRect().height : null),
        insert: item => (host ? host.insert(item) : Promise.resolve(false)),
        setLook: look => host && host.setLook(look)
    };
};

const LockedBackpack = ({frame, isHidden}) => {
    const [box, setBox] = useState(null);
    const adapter = useMemo(() => createAdapter(frame, setBox), [frame]);
    const frameHeight = adapter.height() || 0;
    const style = box && !isHidden ? {
        bottom: Math.max(0, frameHeight - box.top - box.height),
        left: box.left,
        width: box.width
    } : {visibility: 'hidden'};
    return (
        <div
            className={styles.backpack}
            style={style}
        >
            <Backpack
                frame={adapter}
                host={LOCAL_API}
            />
        </div>
    );
};

LockedBackpack.propTypes = {
    frame: PropTypes.shape({current: PropTypes.instanceOf(Element)}).isRequired,
    isHidden: PropTypes.bool
};

export default LockedBackpack;
