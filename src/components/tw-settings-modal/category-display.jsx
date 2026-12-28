import React, {useCallback, useEffect, useState} from 'react';
import {defineMessages, injectIntl, intlShape} from 'react-intl';
import SelectMenu from '../dropdown/select-menu.jsx';
import {followCategoryDisplay, getCategoryDisplay, setCategoryDisplay} from '../../modules/category-display';
import styles from './settings-modal.css';

const messages = defineMessages({
    title: {id: 'mw.categories.display', defaultMessage: 'Category display'},
    dotsNames: {id: 'mw.categories.dotsNames', defaultMessage: 'Dots and names'},
    iconsNames: {id: 'mw.categories.iconsNames', defaultMessage: 'Icons and names'},
    dots: {id: 'mw.categories.dots', defaultMessage: 'Dots only'},
    icons: {id: 'mw.categories.icons', defaultMessage: 'Icons only'},
    spacing: {id: 'mw.categories.spacing', defaultMessage: 'Icon spacing'},
    scale: {id: 'mw.categories.scale', defaultMessage: 'Icon size'},
    legacyName: {id: 'mw.categories.legacyName', defaultMessage: 'Block palette category icons'},
    legacyDescription: {
        id: 'mw.categories.legacyDescription',
        defaultMessage: 'Adds icons inside the colored circles that identify block categories.'
    }
});

const choices = ['dotsNames', 'iconsNames', 'dots', 'icons'];

const CategoryDisplay = ({intl}) => {
    const [display, refresh] = useState(getCategoryDisplay);
    useEffect(() => followCategoryDisplay(() => refresh(getCategoryDisplay())), []);
    const change = useCallback(value => {
        setCategoryDisplay({
            ...getCategoryDisplay(),
            icons: value.startsWith('icons'),
            names: value.endsWith('Names')
        });
    }, []);
    const resize = useCallback(event => {
        const {name, valueAsNumber} = event.currentTarget;
        setCategoryDisplay({...getCategoryDisplay(), [name]: valueAsNumber});
    }, []);
    const title = intl.formatMessage(messages.title);
    return (
        <>
            <div className={styles.setting}>
                <div className={styles.categoryChoice}>
                    {title}
                    <SelectMenu
                        ariaLabel={title}
                        options={choices.map(value => ({value, label: intl.formatMessage(messages[value])}))}
                        value={choices[(display.names ? 0 : 2) + (display.icons ? 1 : 0)]}
                        onChange={change}
                    />
                </div>
            </div>
            {!display.names && ['scale', 'spacing'].map(name => (
                <label
                    className={styles.categoryChoice}
                    key={name}
                >
                    {intl.formatMessage(messages[name])}
                    <input
                        type="range"
                        name={name}
                        min={name === 'scale' ? 50 : 10}
                        max={name === 'scale' ? 300 : 200}
                        value={display[name]}
                        aria-valuetext={`${display[name]}%`}
                        onChange={resize}
                    />
                    <span aria-hidden="true">{`${display[name]}%`}</span>
                </label>
            ))}
        </>
    );
};
CategoryDisplay.propTypes = {intl: intlShape.isRequired};
const ConnectedDisplay = injectIntl(CategoryDisplay);
ConnectedDisplay.searchMessages = Object.values(messages);
ConnectedDisplay.alias = 'Hide category text and expand icons icon scale';
export default ConnectedDisplay;
