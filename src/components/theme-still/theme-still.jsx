import PropTypes from 'prop-types';
import React from 'react';

import {CustomTheme} from '../../lib/themes/custom-themes.js';
import themeVariables from './theme-variables.js';

const NEAR = '400px';

const variablesOf = theme => {
    try {
        const variables = themeVariables(typeof theme.getGuiColors === 'function' ? theme : CustomTheme.import(theme));
        return Object.fromEntries(Object.entries(variables).map(([name, value]) => [`--${name}`, value]));
    } catch (error) {
        return null;
    }
};

const ThemeStill = ({className, label, theme}) => {
    const host = React.useRef(null);
    const variables = React.useMemo(() => variablesOf(theme), [theme]);

    React.useEffect(() => {
        const element = host.current;
        if (!element.attachShadow || typeof IntersectionObserver === 'undefined') return;
        let active = true;
        const watcher = new IntersectionObserver(entries => {
            if (!entries.some(entry => entry.isIntersecting)) return;
            watcher.disconnect();
            import('./editor-still.js').then(({default: drawEditor}) => {
                if (active && !element.shadowRoot) drawEditor(element.attachShadow({mode: 'open'}));
            })
                .catch(() => {});
        }, {rootMargin: NEAR});
        watcher.observe(element);
        return () => {
            active = false;
            watcher.disconnect();
        };
    }, []);

    return (
        <div
            ref={host}
            className={className}
            role={label ? 'img' : null}
            aria-label={label}
            aria-hidden={label ? null : 'true'}
            style={variables ? {
                ...variables,
                aspectRatio: '16 / 10',
                background: variables['--ui-primary']
            } : {aspectRatio: '16 / 10'}}
        />
    );
};

ThemeStill.propTypes = {
    className: PropTypes.string,
    label: PropTypes.string,
    theme: PropTypes.object.isRequired
};

export default ThemeStill;
