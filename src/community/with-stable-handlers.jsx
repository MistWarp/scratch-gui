import React, {useRef} from 'react';

const withStableHandlers = Component => {
    const Memo = React.memo(Component);
    const StableHandlers = props => {
        const latest = useRef(props);
        latest.current = props;
        const forwarders = useRef(new Map());
        const passed = {};
        for (const [name, value] of Object.entries(props)) {
            if (typeof value !== 'function') {
                passed[name] = value;
                continue;
            }
            if (!forwarders.current.has(name)) {
                forwarders.current.set(name, (...args) => latest.current[name](...args));
            }
            passed[name] = forwarders.current.get(name);
        }
        return <Memo {...passed} />;
    };
    return StableHandlers;
};

export default withStableHandlers;
