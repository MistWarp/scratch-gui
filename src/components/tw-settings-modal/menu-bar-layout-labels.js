import {defineMessages} from 'react-intl';

const labels = defineMessages({
    'file': {defaultMessage: 'File', id: 'mw.settings.menuBar.item.file'},
    'view': {defaultMessage: 'Settings', id: 'mw.settings.menuBar.item.settings'},
    'bookmarks': {defaultMessage: 'Bookmarks', id: 'mw.settings.menuBar.item.bookmarks'},
    'edit': {defaultMessage: 'Edit', id: 'mw.settings.menuBar.item.edit'},
    'tools': {defaultMessage: 'Project', id: 'mw.settings.menuBar.item.project'},
    'mode': {defaultMessage: 'Mode', id: 'mw.settings.menuBar.item.mode'},
    'block-count': {defaultMessage: 'Project analysis', id: 'mw.settings.menuBar.item.analysis'},
    'editor-mode': {defaultMessage: 'Blocks and Code switch', id: 'mw.settings.menuBar.item.editorMode'},
    'save-status': {defaultMessage: 'Save status', id: 'mw.settings.menuBar.item.saveStatus'},
    'about': {defaultMessage: 'About', id: 'mw.settings.menuBar.item.about'},
    'project-title': {defaultMessage: 'Project title', id: 'mw.settings.menuBar.item.projectTitle'},
    'community': {defaultMessage: 'Project page', id: 'mw.settings.menuBar.item.projectPage'},
    'rotur-account': {defaultMessage: 'Rotur profile', id: 'mw.settings.menuBar.item.roturProfile'},
    'help': {defaultMessage: 'Help', id: 'mw.settings.menuBar.item.help'},
    'collab-presence': {defaultMessage: 'Collaboration', id: 'mw.settings.menuBar.item.collaboration'}
});

const humanizeId = id => {
    const text = id.replace(/[-_]+/g, ' ');
    return text.charAt(0).toUpperCase() + text.slice(1);
};

const getMenuBarItemLabel = (intl, id) => {
    if (labels[id]) return intl.formatMessage(labels[id]);
    return humanizeId(id);
};

export {getMenuBarItemLabel};
