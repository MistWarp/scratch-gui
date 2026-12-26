import {EventEmitter} from 'events';
import {commandRows} from '../../src/components/editor-search/commands.js';
import {hasUnappliedCode, setText, unappliedFileCount} from '../../src/lib/code-mode/text-store.js';
import {lockedEditor, pauseProject} from '../../src/lib/locked-editor.js';
import * as lockedEditorModule from '../../src/lib/locked-editor.js';

const makeVM = () => Object.assign(new EventEmitter(), {addLoadProjectInterceptor: jest.fn()});

afterEach(() => jest.restoreAllMocks());

test('code that is not applied inside the frame counts, not what the hidden editor holds', () => {
    setText('outside', {targetId: 'outside', draft: true});
    expect(unappliedFileCount()).toBe(1);
    const editor = lockedEditor(makeVM());
    const state = editor.getState();
    let unapplied = 0;
    editor.isLocked = () => true;
    editor.getState = () => ({...state, guest: {...state.guest, unapplied}});
    expect(hasUnappliedCode()).toBe(false);
    unapplied = 2;
    expect(unappliedFileCount()).toBe(2);
    editor.isLocked = () => false;
    expect(unappliedFileCount()).toBe(1);
    setText('outside', null);
});

test('a project that was never locked can be paused', () => {
    expect(pauseProject(makeVM())).toEqual(expect.any(Function));
});

test('commands that need the account or saved copies open outside the frame', () => {
    const command = jest.fn();
    const dispatch = jest.fn();
    jest.spyOn(lockedEditorModule, 'lockedGuest').mockReturnValue({command});
    const rows = commandRows({codeMode: false, dispatch, intl: {formatMessage: ({defaultMessage}) => defaultMessage}});
    for (const id of ['project-history', 'restore-points', 'live-collaboration', 'shortcuts']) {
        rows.find(row => row.commandId === id).run();
    }
    expect(command.mock.calls).toEqual([
        ['projectHistory'], ['restorePoints'], ['liveCollaboration'], ['shortcutManager']
    ]);
    expect(dispatch).not.toHaveBeenCalled();
});
