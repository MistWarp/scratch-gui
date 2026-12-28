import {Blocks, Bug, Globe, History, Keyboard, Monitor, Pen, Play, Puzzle, Shield, SunMoon} from 'lucide-react';
import {defineMessages} from 'react-intl';
import addons from '../../addons/generated/addon-manifests';

const labels = defineMessages({
    project: {id: 'mw.settings.project', defaultMessage: 'Project'},
    general: {id: 'mw.settings.runtime', defaultMessage: 'Stage and playback'},
    experimental: {id: 'mw.settings.experimental', defaultMessage: 'Advanced'},
    editor: {id: 'mw.settings.editor', defaultMessage: 'Editor'},
    interface: {id: 'mw.settings.interface', defaultMessage: 'Interface'},
    stage: {id: 'mw.settings.stageHeader', defaultMessage: 'Stage controls'},
    loadingScreen: {id: 'mw.settings.loadingScreen', defaultMessage: 'Loading screen'},
    language: {id: 'gui.menuBar.language', defaultMessage: 'Language'},
    shortcuts: {id: 'mw.settings.shortcuts', defaultMessage: 'Keyboard shortcuts'},
    blocks: {id: 'mw.settings.blocks', defaultMessage: 'Blocks'},
    colors: {id: 'mw.settings.blockAppearance', defaultMessage: 'Colors and shapes'},
    palette: {id: 'mw.settings.palette', defaultMessage: 'Code and palette'},
    theme: {id: 'mw.settings.theme', defaultMessage: 'Theme'},
    colorsTheme: {id: 'mw.settings.groupAppearance', defaultMessage: 'Appearance'},
    appearance: {id: 'mw.settings.styles', defaultMessage: 'Styles'},
    customThemes: {id: 'mw.settings.customThemes', defaultMessage: 'Custom themes'},
    wallpaper: {id: 'mw.settings.wallpaper', defaultMessage: 'Wallpaper'},
    fonts: {id: 'mw.settings.fonts', defaultMessage: 'Fonts'},
    saving: {id: 'mw.settings.saving', defaultMessage: 'Saving and history'},
    autosave: {id: 'mw.settings.autosave', defaultMessage: 'Autosave'},
    versionControl: {id: 'mw.settings.versions', defaultMessage: 'Version history'},
    tools: {id: 'mw.settings.developerTools', defaultMessage: 'Developer tools'},
    debugger: {id: 'mw.settings.debugger', defaultMessage: 'Debugger'},
    variableManager: {id: 'mw.settings.variables', defaultMessage: 'Variable manager'},
    privacy: {id: 'mw.settings.privacy', defaultMessage: 'Privacy'},
    desktop: {id: 'mw.settings.desktop', defaultMessage: 'Desktop'},
    addons: {id: 'tw.menuBar.addons', defaultMessage: 'Addons'}
});

const keywords = defineMessages({
    general: {
        id: 'mw.search.runtime',
        defaultMessage: 'general runtime framerate frame rate fps 60 smooth pen settings interpolation high quality pen'
    },
    experimental: {
        id: 'mw.search.experimental',
        defaultMessage: 'experimental warp timer infinite clones remove fencing miscellaneous limits case sensitive'
    },
    editor: {id: 'mw.search.editor', defaultMessage: 'workspace advanced defaults hide backpack hide delete button'},
    stage: {
        id: 'mw.search.stage',
        defaultMessage: 'stage controls pause frame step mouse position clones volume mute screenshot sound url preview'
    },
    loadingScreen: {
        id: 'mw.search.loading',
        defaultMessage: 'loading ring spinner block animation title stage message progress bar details quotes github'
    },
    language: {id: 'mw.search.language', defaultMessage: 'translation locale interface'},
    shortcuts: {id: 'mw.search.shortcuts', defaultMessage: 'hotkeys keys bindings'},
    blocks: {
        id: 'mw.search.blocks',
        defaultMessage: 'colors high contrast dark accessibility cat hat eyes follow mouse block size bigger smaller'
    },
    palette: {
        id: 'mw.search.palette',
        defaultMessage: 'workspace categories toolbox operator arrows extensions hide unclip vanilla compatible'
    },
    theme: {id: 'mw.search.theme', defaultMessage: 'dark light mode accent colors pride rainbow gradients'},
    menuBar: {
        id: 'mw.search.menu',
        defaultMessage: 'menu bar text colors layout alignment order icons labels block costume sound count complexity'
    },
    appearance: {id: 'mw.search.styles', defaultMessage: 'tabs window look corners icons text labels'},
    customThemes: {id: 'mw.search.custom', defaultMessage: 'create import export marketplace gradient library'},
    wallpaper: {id: 'mw.search.wallpaper', defaultMessage: 'background image url opacity darkness grid'},
    fonts: {id: 'mw.search.fonts', defaultMessage: 'typeface text recently used'},
    autosave: {
        id: 'mw.search.autosave',
        defaultMessage: 'automatic save interval minutes notifications changed projects'
    },
    versionControl: {
        id: 'mw.search.history',
        defaultMessage: 'version control versions author name email default branch save automatic snapshot'
    },
    debugger: {id: 'mw.search.debug', defaultMessage: 'logs logging running green flag breakpoints'},
    variableManager: {id: 'mw.search.variables', defaultMessage: 'variables lists live updates'},
    privacy: {
        id: 'mw.search.privacy',
        defaultMessage: 'account safety presence permissions blocked projects analytics usage data tracking'
    },
    desktop: {
        id: 'mw.search.desktop',
        defaultMessage: 'updates microphone camera hardware acceleration spellchecker fullscreen escape discord data'
    },
    addons: {id: 'mw.search.addons', defaultMessage: 'add-ons extensions features tweaks customize'}
});

const getSettingsPages = (intl, desktop, withAddons) => {
    const label = id => intl.formatMessage(labels[id]);
    const tab = (id, title = id) => ({id, label: label(title), keywords: intl.formatMessage(keywords[id])});
    const page = (id, icon, tabs = [tab(id)]) => ({id, icon, label: label(id), tabs});
    const pages = [
        page('project', Play, [tab('general'), tab('experimental')]),
        page('editor', Pen, [tab('stage'), tab('editor', 'interface'), tab('loadingScreen')]),
        page('blocks', Blocks, [tab('blocks', 'colors'), tab('palette')]),
        page('theme', SunMoon, [
            tab('theme', 'colorsTheme'), tab('appearance'), tab('wallpaper'), tab('fonts'), tab('customThemes')
        ]),
        page('saving', History, [tab('autosave'), tab('versionControl')]),
        page('tools', Bug, [tab('debugger'), tab('variableManager')]),
        page('shortcuts', Keyboard),
        page('language', Globe),
        page('privacy', Shield)
    ];
    if (desktop) pages.push(page('desktop', Monitor));
    if (withAddons) pages.push(page('addons', Puzzle));
    return pages;
};

const getSearchEntries = (pages, intl) => {
    const entries = pages.flatMap(page => page.tabs.map(tab => ({
        ...tab,
        icon: page.icon,
        label: page.tabs.length > 1 ? `${page.label} › ${tab.label}` : page.label
    })));
    const theme = entries.find(entry => entry.id === 'theme');
    entries.push({
        ...theme,
        id: 'menuBar',
        keywords: intl.formatMessage(keywords.menuBar),
        label: intl.formatMessage({id: 'mw.search.menuTitle', defaultMessage: 'Theme › Menu bar'})
    });
    const addon = entries.find(entry => entry.id === 'addons');
    if (addon) {
        for (const [id, manifest] of Object.entries(addons)) {
            if (!manifest.unsupported) {
                entries.push({
                    id: `addon:${id}`,
                    label: manifest.name,
                    keywords: id.replace(/-/g, ' '),
                    icon: Puzzle
                });
            }
        }
    }
    return entries;
};

export {getSettingsPages, getSearchEntries};
