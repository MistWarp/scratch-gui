import './locked-storage.js';
import {isPreviewGuest} from '../modules/locked-editor';

if (isPreviewGuest()) import('./editor.jsx');
else location.replace('/extensions');
