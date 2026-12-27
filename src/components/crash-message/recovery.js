import {defineMessages} from 'react-intl';

const {oldCopy} = defineMessages({
    oldCopy: {
        // eslint-disable-next-line max-len
        defaultMessage: 'The latest version of this project can\'t be read. Anything changed since {time} would be lost.',
        description: 'Question shown when the newest version of a project cannot be backed up. {time} is a time of day',
        id: 'mw.lockedEditor.oldCopy'
    }
});

export {oldCopy};
