import React from 'react';
import PropTypes from 'prop-types';
import bindAll from 'lodash.bindall';
import {DropdownItem} from '../dropdown/dropdown.jsx';

class FontDropdownItem extends React.Component {
    constructor (props) {
        super(props);
        bindAll(this, [
            'handleSelect'
        ]);
    }

    handleSelect () {
        this.props.onSelect(this.props.family);
    }

    render () {
        return (
            <DropdownItem
                tabIndex={-1}
                title={this.props.family}
                style={{
                    fontFamily: this.props.family
                }}
                onMouseDown={this.handleSelect}
            >
                {this.props.family}
            </DropdownItem>
        );
    }
}

FontDropdownItem.propTypes = {
    family: PropTypes.string.isRequired,
    onSelect: PropTypes.func.isRequired
};

export default FontDropdownItem;
