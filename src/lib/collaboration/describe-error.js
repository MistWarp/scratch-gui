/**
 * Turn a collaboration failure into something a person can act on. Used by
 * the collaboration container and window so every surface says the same.
 *
 * Codes come from the engine: a connect() rejection carries `collabCode`,
 * and the 'connection-failed' event carries `code`.
 */

import {defineMessages} from 'react-intl';

/* eslint-disable max-len */
const messages = defineMessages({
    roomNotFound: {
        defaultMessage: 'Room "{roomId}" is not open right now. Check the code, or ask for a new invite link.',
        description: 'Live collaboration error when nobody hosts the room. {roomId} is the room code.',
        id: 'mw.collaboration.error.roomNotOpen'
    },
    roomNotFoundUnnamed: {
        defaultMessage: 'This room is not open right now. Check the code, or ask for a new invite link.',
        description: 'Live collaboration error when nobody hosts the room and its code is unknown',
        id: 'mw.collaboration.error.roomNotOpenUnnamed'
    },
    roomTaken: {
        defaultMessage: 'The code for room "{roomId}" is already in use. Pick another code, or create a new room.',
        description: 'Live collaboration error when the room code to host is taken. {roomId} is the room code.',
        id: 'mw.collaboration.error.roomTaken'
    },
    roomTakenUnnamed: {
        defaultMessage: 'The code for this room is already in use. Pick another code, or create a new room.',
        description: 'Live collaboration error when the room code to host is taken and the code is unknown',
        id: 'mw.collaboration.error.roomTakenUnnamed'
    },
    serverUnreachable: {
        defaultMessage: 'Could not reach the collaboration server. Check your internet connection, then try again.',
        description: 'Live collaboration error when the collaboration server cannot be reached',
        id: 'mw.collaboration.error.serverUnreachable'
    },
    connectionLost: {
        defaultMessage: 'The connection to the live session was lost and could not be restored. Your copy of the project is still here.',
        description: 'Live collaboration error when the connection dropped and reconnecting failed',
        id: 'mw.collaboration.error.connectionLost'
    },
    snapshotFailed: {
        defaultMessage: 'The shared project could not be loaded. Try joining again.',
        description: 'Live collaboration error when the host\'s project could not be downloaded',
        id: 'mw.collaboration.error.projectFailed'
    },
    updateNeeded: {
        defaultMessage: 'This page is running an older version of MistWarp than the live session. Reload the page, then join again.',
        description: 'Live collaboration error when the page and the server run different versions',
        id: 'mw.collaboration.error.updateNeeded'
    },
    tooLarge: {
        defaultMessage: 'This project is too large for a live session.',
        description: 'Live collaboration error when the code of the project is over the size the server accepts',
        id: 'mw.collaboration.error.tooLarge'
    },
    roomFull: {
        defaultMessage: 'This live session is full.',
        description: 'Live collaboration error when no more people fit in the room',
        id: 'mw.collaboration.error.roomFull'
    },
    notAllowed: {
        defaultMessage: 'You cannot join this live session. Only the project\'s collaborators can.',
        description: 'Live collaboration error when someone who is not a collaborator joins a project session',
        id: 'mw.collaboration.error.notAllowed'
    },
    unverified: {
        defaultMessage: 'Could not check whether you can join this project. Try again in a moment.',
        description: 'Live collaboration error when the project access check failed',
        id: 'mw.collaboration.error.unverified'
    },
    denied: {
        defaultMessage: 'The host did not let you in.',
        description: 'Shown when the host denied a request to join the live session',
        id: 'mw.collaboration.joinDenied'
    },
    hostGone: {
        defaultMessage: 'The host ended the live session. Your copy of the project is still here.',
        description: 'Live collaboration message when the host ended the session',
        id: 'mw.collaboration.error.hostGone'
    },
    generic: {
        defaultMessage: 'The live session connection failed. Check your internet connection and try again.',
        description: 'Live collaboration error for a failure without a more specific explanation',
        id: 'mw.collaboration.error.generic'
    }
});
/* eslint-enable max-len */

// Failures where trying the same thing again can work.
const RETRYABLE = new Set([
    'RECONNECT_FAILED',
    'ROOM_NOT_FOUND',
    'SERVER_UNREACHABLE',
    'SNAPSHOT_FAILED',
    'UNVERIFIED',
    'ROOM_FULL',
    'CONNECTION_LOST'
]);

/**
 * @param {string|null} code The engine's error code.
 * @param {string} [fallback] The engine's own text, used for unknown codes.
 * @param {object} [context] Context.
 * @param {string} [context.roomId] The room involved.
 * @returns {{message: object, values: object}|{text: string}} A message
 * descriptor and its values, or the engine's untranslated text.
 */
const describeCollabError = (code, fallback, {roomId} = {}) => {
    const named = (withRoom, withoutRoom) => (roomId ?
        {message: withRoom, values: {roomId}} :
        {message: withoutRoom, values: {}});
    switch (code) {
    case 'ROOM_NOT_FOUND':
        return named(messages.roomNotFound, messages.roomNotFoundUnnamed);
    case 'ROOM_TAKEN':
        return named(messages.roomTaken, messages.roomTakenUnnamed);
    case 'SERVER_UNREACHABLE':
        return {message: messages.serverUnreachable, values: {}};
    case 'VERSION':
        return {message: messages.updateNeeded, values: {}};
    case 'TOO_LARGE':
        return {message: messages.tooLarge, values: {}};
    case 'ROOM_FULL':
        return {message: messages.roomFull, values: {}};
    case 'NOT_ALLOWED':
        return fallback && fallback !== code ? {text: fallback} : {message: messages.notAllowed, values: {}};
    case 'UNVERIFIED':
        return {message: messages.unverified, values: {}};
    case 'BANNED':
    case 'DENIED':
        return {message: messages.denied, values: {}};
    case 'RECONNECT_FAILED':
    case 'CONNECTION_LOST':
        return {message: messages.connectionLost, values: {}};
    case 'SNAPSHOT_FAILED':
        return {message: messages.snapshotFailed, values: {}};
    case 'HOST_GONE':
        return {message: messages.hostGone, values: {}};
    default:
        return fallback ? {text: fallback} : {message: messages.generic, values: {}};
    }
};

/**
 * describeCollabError, as text in the editor's language.
 * @param {object} intl The react-intl object.
 * @param {string|null} code The engine's error code.
 * @param {string} [fallback] The engine's own text, used for unknown codes.
 * @param {object} [context] See describeCollabError.
 * @returns {string} The message.
 */
const formatCollabError = (intl, code, fallback, context) => {
    const description = describeCollabError(code, fallback, context);
    return description.message ? intl.formatMessage(description.message, description.values) : description.text;
};

const isRetryableCollabError = code => RETRYABLE.has(code);

export {describeCollabError, formatCollabError, isRetryableCollabError};
