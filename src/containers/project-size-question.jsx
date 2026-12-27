import {defineMessages, injectIntl, intlShape} from 'react-intl';
import PropTypes from 'prop-types';
import React from 'react';
import {connect} from 'react-redux';
import {setSizeQuestion} from '../modules/project-file';
import {openSimpleDialog} from '../reducers/modals';

const messages = defineMessages({
    title: {
        defaultMessage: 'Open this large project?',
        description: 'Title of the question asked before opening a very large project',
        id: 'mw.projectSize.title'
    },
    project: {
        // eslint-disable-next-line max-len
        defaultMessage: 'This project is very large. Opening it may use a lot of memory and crash this tab. If you cancel, nothing changes.',
        description: 'Question asked before opening a very large project',
        id: 'mw.projectSize.project'
    },
    history: {
        // eslint-disable-next-line max-len
        defaultMessage: 'The saved history of this project is very large. Opening it may use a lot of memory and crash this tab. If you cancel, nothing changes.',
        description: 'Question asked before opening the very large version history of a project',
        id: 'mw.projectSize.history'
    },
    open: {
        defaultMessage: 'Open it anyway',
        description: 'Button that opens a very large project',
        id: 'mw.projectSize.open'
    },
    historyTitle: {
        defaultMessage: 'Project history',
        description: 'Title of messages about the version history inside a project file',
        id: 'mw.projectSize.historyTitle'
    },
    embeddedHistory: {
        // eslint-disable-next-line max-len
        defaultMessage: 'The history saved in this project is very large and may crash this tab. You can open the project without it, but saving over the file will then remove its history for good.',
        description: 'Question asked when the version history inside a project file is very large',
        id: 'mw.projectSize.embeddedHistory'
    },
    withHistory: {
        defaultMessage: 'Open with history',
        description: 'Button that opens a project together with its very large version history',
        id: 'mw.projectSize.withHistory'
    },
    withoutHistory: {
        defaultMessage: 'Open without history',
        description: 'Button that opens a project and leaves out its very large version history',
        id: 'mw.projectSize.withoutHistory'
    },
    damagedHistory: {
        // eslint-disable-next-line max-len
        defaultMessage: 'The history saved in this project could not be read, so the project was opened without it. Saving over the file will remove its history for good.',
        description: 'Shown when the version history inside a project file is damaged',
        id: 'mw.projectSize.damagedHistory'
    },
    unsavedHistory: {
        // eslint-disable-next-line max-len
        defaultMessage: 'Part of this project\'s history is damaged and can\'t be saved. You can save the project as it is now, but the file won\'t include any earlier versions.',
        description: 'Question asked when a project is saved and part of its version history is damaged',
        id: 'mw.projectSize.unsavedHistory'
    },
    saveWithoutHistory: {
        defaultMessage: 'Save without history',
        description: 'Button that saves a project and leaves out its damaged version history',
        id: 'mw.projectSize.saveWithoutHistory'
    }
});

const dialogFor = (question, format) => {
    if (question === 'damaged-history') {
        return {type: 'alert', title: format(messages.historyTitle), message: format(messages.damagedHistory)};
    }
    if (question === 'unsaved-history') {
        return {
            type: 'confirm',
            title: format(messages.historyTitle),
            message: format(messages.unsavedHistory),
            choices: [{value: 'save', label: format(messages.saveWithoutHistory)}]
        };
    }
    if (question === 'embedded-history') {
        return {
            type: 'confirm',
            title: format(messages.historyTitle),
            message: format(messages.embeddedHistory),
            cancelLabel: format(messages.withoutHistory),
            choices: [{value: 'open', label: format(messages.withHistory)}]
        };
    }
    return {
        type: 'confirm',
        title: format(messages.title),
        message: format(question === 'history' ? messages.history : messages.project),
        choices: [{value: 'open', label: format(messages.open)}]
    };
};

class ProjectSizeQuestion extends React.Component {
    componentDidMount () {
        this.stopAsking = setSizeQuestion(this.ask);
    }
    componentWillUnmount () {
        this.stopAsking();
    }
    ask = question => new Promise(resolve => {
        this.props.onOpenDialog({
            ...dialogFor(question, this.props.intl.formatMessage),
            onOk: () => resolve(true),
            onCancel: () => resolve(false)
        });
    });
    render () {
        return null;
    }
}

ProjectSizeQuestion.propTypes = {
    intl: intlShape.isRequired,
    onOpenDialog: PropTypes.func.isRequired
};

export {ProjectSizeQuestion};
export default injectIntl(connect(null, dispatch => ({
    onOpenDialog: config => dispatch(openSimpleDialog(config))
}))(ProjectSizeQuestion));
