import React from 'react';
import {shallow} from 'enzyme';
import DefaultMonitor from '../../../src/components/monitor/default-monitor.jsx';

const render = value => shallow(
    <DefaultMonitor
        categoryColor={{background: '#000', text: '#fff'}}
        label="score"
        value={value}
    />
);

describe('DefaultMonitor', () => {
    test('offers the full name on hover', () => {
        expect(render(1).find('[title="score"]')).toHaveLength(1);
    });

    test('renders the whole value whatever its length', () => {
        const value = '1'.repeat(500);
        expect(render(value).text()).toContain(value);
        expect(render('').exists()).toBe(true);
    });
});
