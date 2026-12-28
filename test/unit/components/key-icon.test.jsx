import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {IntlProvider} from 'react-intl';

import {KeyIcon, ShortcutHint} from '../../../src/components/shortcut-manager/key-icon.jsx';
import KeyCombo from '../../../src/components/shortcut-manager/key-combo.jsx';

const renderKeys = children => {
    const root = document.createElement('div');
    root.innerHTML = renderToStaticMarkup(
        <IntlProvider
            locale="en"
            messages={{'makeymakey.upArrow': 'Haut', 'makeymakey.downArrow': 'Bas'}}
        >
            <div>{children}</div>
        </IntlProvider>
    );
    return root;
};

test('navigation icons have localized accessible names and no text glyphs', () => {
    const root = renderKeys(<><KeyIcon name="ArrowUp" /><KeyIcon name="ArrowDown" /></>);
    expect(root.textContent).toBe('');
    expect(Array.from(root.querySelectorAll('svg[role="img"]'), icon => icon.getAttribute('aria-label')))
        .toEqual(['Haut', 'Bas']);
});

test('menu hints preserve literal keys and plus signs alongside icons', () => {
    const root = renderKeys(<ShortcutHint shortcut="Ctrl+Shift++" />);
    expect(root.textContent).toBe('Ctrl+++');
    expect(root.querySelector('svg').getAttribute('aria-label')).toBe('Shift');
});

test('custom arrow shortcuts use the same icons and preserve literal key names', () => {
    const root = renderKeys(<><KeyCombo keyCombo="Ctrl+arrowdown" /><KeyCombo keyCombo="Enter" /></>);
    expect(root.querySelector('svg').getAttribute('aria-label')).toBe('Bas');
    expect(root.lastElementChild.lastElementChild.textContent).toBe('Enter');
});
