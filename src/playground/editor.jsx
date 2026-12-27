/**
 * Copyright (C) 2021 Thomas Weber
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3 as
 * published by the Free Software Foundation.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */

import {installDatabases} from './locked-storage.js';
import './import-first';
import LazyScratchBlocks from '../lib/tw-lazy-scratch-blocks';

import React from 'react';
import {prepareLocale} from '../lib/editor-locales';
import {preloadLibraries} from '../lib/libraries/tw-async-libraries.js';

import Interface from './render-interface.jsx';
import render from './app-target';
import {framedDevices} from '../lib/framed-devices.js';
import {canLockEditor, lockedEditor, lockedGuest} from '../lib/locked-editor.js';
import {isolateProjects, takePreload} from '../modules/locked-editor';
import {vmInitialState} from '../reducers/vm.js';
import {moveEditorData} from '../lib/account/data-move.js';
import {syncAnalyticsChoice, trackOnce} from '../community/analytics.js';

const guest = lockedGuest();
const direct = isolateProjects() && canLockEditor();
if (direct) lockedEditor(vmInitialState).isolate();
else takePreload('');
framedDevices();

const prepare = async () => {
    if (guest) {
        try {
            await Promise.all([installDatabases(guest.connected), prepareLocale(), LazyScratchBlocks.load()]);
        } catch (error) {
            await guest.connected;
            guest.failed(error);
            throw error;
        }
        return;
    }
    if (await moveEditorData()) await new Promise(() => {});
    syncAnalyticsChoice().then(() => trackOnce('editor_open'));
    await Promise.all([prepareLocale(), direct ? null : LazyScratchBlocks.load()]);
};

render(<Interface />, prepare).then(() => {
    const whenIdle = window.requestIdleCallback || (callback => setTimeout(callback, 2000));
    if (!direct) whenIdle(preloadLibraries);
});
