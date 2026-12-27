import PropTypes from 'prop-types';
import React, {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';

import {LOCAL_API} from '../lib/api/backpack.js';
import {NOWHERE, createBackpackHost, createPressGuard, stripSpan} from '../modules/framed-backpack';
import Backpack from './backpack.jsx';
import styles from './locked-editor-frame.css';

const boxOf = frame => (frame.current ? frame.current.getBoundingClientRect() : new DOMRect());

const createAdapter = (frame, onPlace, hold) => {
    let host = null;
    let place = NOWHERE;
    return {
        connect: ({onFail, onPlace: onDragPlace, onToggle, save}) => {
            host = createBackpackHost({
                frame: () => frame.current,
                onFail,
                onPlace: next => {
                    place = next;
                    onPlace(stripSpan(place, boxOf(frame).width));
                    onDragPlace(place);
                },
                onToggle: () => {
                    hold();
                    onToggle();
                },
                save
            });
            return () => {
                host.dispose();
                host = null;
            };
        },
        drag: ({offset, ...drag}) => {
            const {left, top} = boxOf(frame);
            if (host) host.drag({...drag, offset: offset && {x: offset.x - left, y: offset.y - top}});
        },
        height: () => Math.min(place.workspaceHeight, boxOf(frame).height),
        hold,
        insert: item => (host ? host.insert(item) : Promise.resolve(false)),
        press: () => host && host.press(),
        setLook: look => host && host.setLook(look)
    };
};

const LockedBackpack = ({frame, isHidden}) => {
    const [span, setSpan] = useState(null);
    const strip = useRef(null);
    const guard = useRef(null);
    const adapter = useMemo(() => createAdapter(frame, setSpan, () => guard.current.hold()), [frame]);
    const isShown = Boolean(span) && !isHidden;
    const {left, width} = span || {left: 0, width: 0};
    useEffect(() => {
        guard.current = createPressGuard({element: strip.current, onPress: adapter.press});
        return guard.current.dispose;
    }, [adapter]);
    useLayoutEffect(() => {
        if (guard.current) guard.current.hold();
    }, [isShown, left, width]);
    return (
        <div
            className={styles.backpack}
            ref={strip}
            style={isShown ? {left, width} : {visibility: 'hidden'}}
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
