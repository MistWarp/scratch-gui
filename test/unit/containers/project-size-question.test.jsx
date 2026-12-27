import React from 'react';
import {IntlProvider} from 'react-intl';
import {mountWithIntl} from '../../helpers/intl-helpers.jsx';
import {ProjectSizeQuestion} from '../../../src/containers/project-size-question.jsx';
import {confirmLeavingHistory, isTooLarge, openAnySize, tooLarge} from '../../../src/modules/project-file/size-limits';

const {intl} = new IntlProvider({locale: 'en'}, {}).getChildContext();
const openLarge = (part, question) => openAnySize({}, anySize => {
    if (!anySize) throw tooLarge(part);
    return 'opened';
}, question);

describe('project size question', () => {
    let onOpenDialog;
    let wrapper;

    beforeEach(() => {
        onOpenDialog = jest.fn();
        wrapper = mountWithIntl(
            <ProjectSizeQuestion
                intl={intl}
                onOpenDialog={onOpenDialog}
            />
        );
    });

    afterEach(() => wrapper.exists() && wrapper.unmount());

    test.each([
        ['project', undefined, 'Open it anyway', undefined],
        ['history', undefined, 'Open it anyway', undefined],
        ['history', 'embedded-history', 'Open with history', 'Open without history']
    ])('asks about a large %s (%s) and opens it when told to', async (part, question, label, cancelLabel) => {
        const opening = openLarge(part, question);
        await Promise.resolve();
        const [[dialog]] = onOpenDialog.mock.calls;
        expect(dialog.choices[0].label).toBe(label);
        expect(dialog.cancelLabel).toBe(cancelLabel);
        dialog.onOk('open');
        await expect(opening).resolves.toBe('opened');
    });

    test('asks before leaving damaged history out of a save', async () => {
        const leaving = confirmLeavingHistory();
        const [[dialog]] = onOpenDialog.mock.calls;
        expect(dialog).toMatchObject({title: 'Project history', choices: [{label: 'Save without history'}]});
        dialog.onCancel();
        await expect(leaving).resolves.toBe(false);
        wrapper.unmount();
        await expect(confirmLeavingHistory()).resolves.toBeNull();
    });

    test('keeps the file closed when cancelled', async () => {
        const opening = openLarge('project');
        await Promise.resolve();
        onOpenDialog.mock.calls[0][0].onCancel();
        await expect(opening).rejects.toMatchObject({declined: true});
    });

    test('refuses without asking once it is gone', async () => {
        wrapper.unmount();
        const error = await openLarge('project').catch(reason => reason);
        expect(isTooLarge(error)).toBe(true);
        expect(onOpenDialog).not.toHaveBeenCalled();
    });
});
