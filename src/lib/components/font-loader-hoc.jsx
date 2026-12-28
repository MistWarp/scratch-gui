import React from 'react';
import PropTypes from 'prop-types';
import {connect} from 'react-redux';
import {setFontsLoaded} from '../../reducers/fonts-loaded';
import {loadFonts} from 'scratch-render-fonts';
import {afterOpening} from '../after-opening.js';

/* Higher Order Component to provide behavior for loading fonts.
 * @param {React.Component} WrappedComponent component to receive fontsLoaded prop
 * @returns {React.Component} component with font loading behavior
 */
const FontLoaderHOC = function (WrappedComponent) {
    class FontLoaderComponent extends React.Component {
        componentDidMount () {
            if (this.props.fontsLoaded) return;

            afterOpening().then(loadFonts)
                .then(() => {
                    this.props.onSetFontsLoaded();
                })
                .catch(() => {
                    // Don't block loading if fonts fail - continue without custom fonts
                    console.warn('⚠️ Font loading failed, continuing with system fonts');
                    this.props.onSetFontsLoaded();
                });
        }
        render () {
            const componentProps = {...this.props};
            delete componentProps.fontsLoaded;
            delete componentProps.onSetFontsLoaded;
            return (
                <WrappedComponent
                    {...componentProps}
                />
            );
        }
    }


    FontLoaderComponent.propTypes = {
        fontsLoaded: PropTypes.bool.isRequired,
        onSetFontsLoaded: PropTypes.func.isRequired
    };
    const mapStateToProps = state => ({
        fontsLoaded: state.scratchGui.fontsLoaded
    });
    const mapDispatchToProps = dispatch => ({
        onSetFontsLoaded: () => dispatch(setFontsLoaded())
    });
    return connect(
        mapStateToProps,
        mapDispatchToProps
    )(FontLoaderComponent);
};

export {
    FontLoaderHOC as default
};
