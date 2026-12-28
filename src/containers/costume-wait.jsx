import PropTypes from 'prop-types';
import React, {useEffect, useState} from 'react';
import {FormattedMessage} from 'react-intl';
import {connect} from 'react-redux';
import VM from 'scratch-vm';

const SHOW_AFTER_MS = 300;

const CostumeWait = ({className, vm}) => {
    const [visible, setVisible] = useState(false);
    useEffect(() => {
        let timer = null;
        const update = waiting => {
            clearTimeout(timer);
            if (waiting) {
                timer = setTimeout(() => setVisible(true), SHOW_AFTER_MS);
            } else {
                setVisible(false);
            }
        };
        update(vm.runtime.waitingForCostumes);
        vm.on('WAITING_FOR_COSTUMES', update);
        return () => {
            clearTimeout(timer);
            vm.removeListener('WAITING_FOR_COSTUMES', update);
        };
    }, [vm]);

    return visible ? (
        <div
            className={className}
            role="status"
        >
            <FormattedMessage
                defaultMessage="Starting when all costumes are ready"
                description="Note on the stage after pressing the green flag while costumes are still loading"
                id="mw.stage.waitingForCostumes"
            />
        </div>
    ) : null;
};

CostumeWait.propTypes = {
    className: PropTypes.string,
    vm: PropTypes.instanceOf(VM).isRequired
};

const mapStateToProps = state => ({
    vm: state.scratchGui.vm
});

export {CostumeWait as CostumeWaitComponent};
export default connect(mapStateToProps)(CostumeWait);
