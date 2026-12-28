import classNames from 'classnames';
import {isStudentSession} from '../../lib/rotur/student-flag.js';
import PropTypes from 'prop-types';
import React from 'react';
import {FormattedMessage, injectIntl, intlShape} from 'react-intl';
import {connect} from 'react-redux';
import locales from '@turbowarp/scratch-l10n/src/supported-locales.js';

import {getInputShapes, setInputShapes, subscribeShapes} from '../../modules/input-shapes';
import FancyCheckbox from '../tw-fancy-checkbox/checkbox.jsx';
import Box from '../box/box.jsx';
import {BooleanSetting} from './setting.jsx';
import {Theme, BLOCKS_CUSTOM, BLOCKS_DARK, BLOCKS_HIGH_CONTRAST, BLOCKS_THREE}
    from '../../lib/themes/index.js';
import {PageHeader} from './theme-accent-panel.jsx';
import CustomThemesPage from './custom-themes-page.jsx';
import communityEnabled from '../../lib/community/enabled.js';
import {themeStateToProps, themeDispatchToProps} from './theme-connect.js';
import {selectLocale} from '../../reducers/locales.js';
import {getCatBlocks, getCatBlocksWatch, setCatBlocks, setCatBlocksWatch} from '../../lib/mw-cat-blocks.js';

import styles from './settings-modal.css';

import threeIcon from '../menu-bar/tw-blocks-three.svg';
import highContrastIcon from '../menu-bar/tw-blocks-high-contrast.svg';
import darkIcon from '../menu-bar/tw-blocks-dark.svg';

import {ExternalLink} from 'lucide-react';
import SelectMenu from '../dropdown/select-menu.jsx';

const UnconnectedLanguagePage = ({currentLocale, onChangeLanguage, intl}) => (
    <Box className={styles.body}>
        <PageHeader>
            <FormattedMessage
                defaultMessage="Language"
                description="Language sub-menu"
                id="gui.menuBar.language"
            />
        </PageHeader>
        <div className={styles.setting}>
            <SelectMenu
                ariaLabel={intl.formatMessage({id: 'gui.menuBar.language', defaultMessage: 'Language'})}
                className={styles.languageSelect}
                options={Object.keys(locales).map(locale => ({value: locale, label: locales[locale].name}))}
                value={currentLocale}
                onChange={onChangeLanguage}
            />
            <p className={styles.detail}>
                <FormattedMessage
                    defaultMessage="Changes the language of the editor interface."
                    id="mw.settings.languageHelp"
                />
            </p>
        </div>
    </Box>
);
UnconnectedLanguagePage.propTypes = {
    intl: intlShape,
    currentLocale: PropTypes.string,
    onChangeLanguage: PropTypes.func
};
export const LanguagePage = connect(
    state => ({currentLocale: state.locales.locale}),
    dispatch => ({onChangeLanguage: locale => dispatch(selectLocale(locale))})
)(injectIntl(UnconnectedLanguagePage));

const BLOCKS_OPTIONS = [
    {
        id: BLOCKS_THREE,
        icon: threeIcon,
        message: {
            defaultMessage: 'Original',
            description: 'Name of normal Scratch block colors.',
            id: 'tw.blockColors.three'
        }
    },
    {
        id: BLOCKS_HIGH_CONTRAST,
        icon: highContrastIcon,
        message: {
            defaultMessage: 'High Contrast',
            description: 'Name of the high contrast block colors.',
            id: 'tw.blockColors.highContrast'
        }
    },
    {
        id: BLOCKS_DARK,
        icon: darkIcon,
        message: {
            defaultMessage: 'Dark (Beta)',
            description: 'Name of the dark block colors',
            id: 'tw.blockColors.dark'
        }
    }
];

const BlockAddonLink = ({id, onOpen, children}) => {
    const open = React.useCallback(() => onOpen(id), [id, onOpen]);
    return (
        <button
            type="button"
            className={styles.inlineLinkButton}
            onClick={open}
        >
            {children} <ExternalLink size={14} />
        </button>
    );
};

BlockAddonLink.propTypes = {
    id: PropTypes.string.isRequired,
    onOpen: PropTypes.func.isRequired,
    children: PropTypes.node
};

class CatBlocksSettings extends React.Component {
    constructor (props) {
        super(props);
        this.handleEnabledChange = this.handleEnabledChange.bind(this);
        this.handleWatchChange = this.handleWatchChange.bind(this);
        this.state = {
            enabled: getCatBlocks(),
            watch: getCatBlocksWatch()
        };
    }
    handleEnabledChange (e) {
        const enabled = e.target.checked;
        setCatBlocks(enabled);
        this.setState({enabled});
    }
    handleWatchChange (e) {
        const watch = e.target.checked;
        setCatBlocksWatch(watch);
        this.setState({watch});
    }
    render () {
        return (
            <React.Fragment>
                <BooleanSetting
                    value={this.state.enabled}
                    onChange={this.handleEnabledChange}
                    label={<FormattedMessage
                        defaultMessage="Cat Hat Blocks"
                        id="mw.settingsModal.scratchHatBlocks"
                    />}
                    help={<FormattedMessage
                        defaultMessage={'Draws cat ears and a face on hat blocks, like Scratch did ' +
                            'for April Fools\' Day 2020. Takes effect after blocks reload.'}
                        id="mw.settingsModal.scratchHatBlocksHelp"
                    />}
                />
                {this.state.enabled && <BooleanSetting
                    value={this.state.watch}
                    onChange={this.handleWatchChange}
                    label={<FormattedMessage
                        defaultMessage="Cat eyes follow mouse cursor"
                        id="mw.settingsModal.scratchHatBlocksWatch"
                    />}
                    help={<FormattedMessage
                        defaultMessage={'The face on hat blocks watches the mouse cursor. ' +
                            'This may impact performance while the editor is open.'}
                        id="mw.settingsModal.scratchHatBlocksWatchHelp"
                    />}
                />}
            </React.Fragment>
        );
    }
}

export const shapeLabels = {
    text: {id: 'editor-square-inputs/@settings-name-text', defaultMessage: 'Text inputs'},
    color: {id: 'editor-square-inputs/@settings-name-color', defaultMessage: 'Color inputs'},
    number: {id: 'editor-square-inputs/@settings-name-number', defaultMessage: 'Number inputs'}
};

const InputShapes = () => {
    const [shapes, update] = React.useState(getInputShapes);
    React.useEffect(() => subscribeShapes(() => update(getInputShapes())), []);
    const change = React.useCallback(({target}) => {
        setInputShapes({...getInputShapes(), [target.name]: target.checked});
    }, []);
    return (
        <div
            role="group"
            aria-labelledby="square-input-heading"
        >
            <PageHeader>
                <span id="square-input-heading">
                    <FormattedMessage
                        id="editor-square-inputs/@name"
                        defaultMessage="Square block inputs"
                    />
                </span>
            </PageHeader>
            <p className={styles.detail}>
                <FormattedMessage
                    id="mw.blocks.squareInputsHint"
                    defaultMessage="Choose which inputs have square corners, like in Scratch 2.0."
                />
            </p>
            {Object.entries(shapeLabels).map(([key, message]) => (
                <div
                    className={styles.setting}
                    key={key}
                >
                    <label className={styles.label}>
                        <FancyCheckbox
                            className={styles.checkbox}
                            name={key}
                            checked={shapes[key]}
                            onChange={change}
                        />
                        <FormattedMessage {...message} />
                    </label>
                </div>
            ))}
        </div>
    );
};

const UnconnectedThemePage = ({theme, onChangeTheme, onClickAddonSettings}) => {
    const handleSelectBlocks = React.useCallback(e => {
        onChangeTheme(theme.set('blocks', e.currentTarget.value));
    }, [theme, onChangeTheme]);
    return (
        <Box className={styles.body}>
            <PageHeader>
                <FormattedMessage
                    defaultMessage="Block Colors"
                    description="Label for to choose what color blocks should be, eg. original or high contrast"
                    id="tw.menuBar.blockColors"
                />
            </PageHeader>
            {theme.blocks === BLOCKS_CUSTOM && (
                <p className={styles.detail}>
                    <FormattedMessage
                        id="mw.settings.customBlockColors"
                        defaultMessage="Turn off the block colors addon to choose a preset."
                    />
                </p>
            )}
            <div className={styles.stylePicker}>
                {BLOCKS_OPTIONS.map(option => (
                    <button
                        key={option.id}
                        type="button"
                        aria-pressed={theme.blocks === option.id}
                        disabled={theme.blocks === BLOCKS_CUSTOM}
                        className={classNames(styles.styleOption, {
                            [styles.styleOptionSelected]: theme.blocks === option.id
                        })}
                        value={option.id}
                        onClick={handleSelectBlocks}
                    >
                        <div className={styles.themeCardPreview}>
                            <img
                                src={option.icon}
                                draggable={false}
                                width={32}
                            />
                        </div>
                        <span className={styles.styleOptionLabel}>
                            <FormattedMessage {...option.message} />
                        </span>
                    </button>
                ))}
            </div>
            {onClickAddonSettings && (
                <React.Fragment>
                    <div className={styles.addonLinks}>
                        <BlockAddonLink
                            id="editor-theme3"
                            onOpen={onClickAddonSettings}
                        >
                            <FormattedMessage
                                id="mw.blocks.customizeColors"
                                defaultMessage="Customize block colors"
                            />
                        </BlockAddonLink>
                    </div>
                    <PageHeader>
                        <FormattedMessage
                            id="mw.blocks.size"
                            defaultMessage="Block size and shape"
                        />
                    </PageHeader>
                    <p className={styles.detail}>
                        <FormattedMessage
                            id="mw.blocks.zoomHint"
                            defaultMessage="Use + and − in the code area to zoom now, or change these addon settings."
                        />
                    </p>
                    <div className={styles.addonLinks}>
                        <BlockAddonLink
                            id="custom-zoom"
                            onOpen={onClickAddonSettings}
                        >
                            <FormattedMessage
                                id="mw.blocks.zoom"
                                defaultMessage="Starting zoom"
                            />
                        </BlockAddonLink>
                        <BlockAddonLink
                            id="custom-block-shape"
                            onOpen={onClickAddonSettings}
                        >
                            <FormattedMessage
                                id="mw.blocks.shape"
                                defaultMessage="Block shape and spacing"
                            />
                        </BlockAddonLink>
                    </div>
                </React.Fragment>
            )}
            <CatBlocksSettings />
            <InputShapes />
        </Box>
    );
};
UnconnectedThemePage.propTypes = {
    onClickAddonSettings: PropTypes.func,
    theme: PropTypes.instanceOf(Theme),
    onChangeTheme: PropTypes.func
};
export const ThemePage = connect(themeStateToProps, themeDispatchToProps)(UnconnectedThemePage);

export {UnconnectedWallpaperPage, WallpaperPage} from './wallpaper-page.jsx';
export {FontsPage} from './fonts-page.jsx';
export {ColorThemePage} from './color-theme-page.jsx';

const openThemeMarketplace = id => {
    window.open(`/themes/${encodeURIComponent(id)}`, '_blank', 'noopener');
};

const UnconnectedCustomThemesSettingsPage = ({theme, onChangeTheme, onPreviewTheme}) => (
    <Box className={styles.body}>
        <PageHeader>
            <FormattedMessage
                defaultMessage="Custom themes"
                id="mw.settingsModal.customThemes"
            />
        </PageHeader>
        <CustomThemesPage
            theme={theme}
            onChangeTheme={onChangeTheme}
            onOpenThemeMarketplace={communityEnabled && !isStudentSession() ? openThemeMarketplace : null}
            onPreviewTheme={onPreviewTheme}
        />
    </Box>
);
UnconnectedCustomThemesSettingsPage.propTypes = {
    theme: PropTypes.instanceOf(Theme),
    onChangeTheme: PropTypes.func,
    onPreviewTheme: PropTypes.func
};
export const CustomThemesSettingsPage = connect(
    themeStateToProps,
    themeDispatchToProps
)(UnconnectedCustomThemesSettingsPage);
