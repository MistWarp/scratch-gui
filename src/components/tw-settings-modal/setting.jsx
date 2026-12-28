import bindAll from 'lodash.bindall';
import PropTypes from 'prop-types';
import React from 'react';
import {defineMessages, FormattedMessage, injectIntl, intlShape} from 'react-intl';

import DocumentationLink from '../tw-documentation-link/documentation-link.jsx';
import FancyCheckbox from '../tw-fancy-checkbox/checkbox.jsx';
import helpIcon from './help-icon.svg';
import styles from './settings-modal.css';

const messages = defineMessages({
    help: {
        defaultMessage: 'Click for help',
        description: 'Hover text of help icon in settings',
        id: 'tw.settingsModal.help'
    }
});

const LearnMore = props => (
    <React.Fragment>
        {' '}
        <DocumentationLink {...props}>
            <FormattedMessage
                defaultMessage="Learn more."
                id="gui.alerts.cloudInfoLearnMore"
            />
        </DocumentationLink>
    </React.Fragment>
);

class UnwrappedSetting extends React.Component {
    constructor (props) {
        super(props);
        bindAll(this, ['handleClickHelp']);
        this.state = {
            helpVisible: false
        };
    }
    handleClickHelp () {
        this.setState(prevState => ({helpVisible: !prevState.helpVisible}));
    }
    render () {
        const {help, intl, primary, secondary, slug} = this.props;
        const title = this.props.helpLabel || primary?.props?.title;
        const name = typeof title === 'string' ? title :
            title?.props?.id ? intl.formatMessage(title.props) : null;
        const helpButton = (help || slug) ? (
            <button
                className={styles.helpIcon}
                type="button"
                aria-expanded={this.state.helpVisible}
                onClick={this.handleClickHelp}
                aria-label={name ? `${intl.formatMessage(messages.help)} · ${name}` : intl.formatMessage(messages.help)}
                title={intl.formatMessage(messages.help)}
            >
                <img
                    src={helpIcon}
                    draggable={false}
                    alt=""
                />
            </button>
        ) : null;
        return (
            <div
                className={styles.setting}
            >
                <div className={styles.label}>
                    {this.props.inlineHelp ? React.cloneElement(primary, {helpButton}) : primary}
                    {!this.props.inlineHelp && helpButton}
                </div>
                {helpButton && this.state.helpVisible ? (
                    <div className={styles.detail}>
                        {help}
                        {slug ? <LearnMore slug={slug} /> : null}
                    </div>
                ) : null}
                {secondary}
            </div>
        );
    }
}

UnwrappedSetting.propTypes = {
    helpLabel: PropTypes.node,
    inlineHelp: PropTypes.bool,
    help: PropTypes.node,
    intl: intlShape,
    primary: PropTypes.node,
    secondary: PropTypes.node,
    slug: PropTypes.string
};

const Setting = injectIntl(UnwrappedSetting);

const BooleanSetting = ({value, onChange, label, disabled, ...props}) => (
    <Setting
        {...props}
        helpLabel={label}
        primary={
            <label className={styles.label}>
                <FancyCheckbox
                    className={styles.checkbox}
                    checked={value}
                    disabled={disabled}
                    onChange={onChange}
                />
                {label}
            </label>
        }
    />
);

BooleanSetting.propTypes = {
    disabled: PropTypes.bool,
    label: PropTypes.node.isRequired,
    onChange: PropTypes.func.isRequired,
    value: PropTypes.bool.isRequired
};

export {BooleanSetting, LearnMore, Setting, UnwrappedSetting};
