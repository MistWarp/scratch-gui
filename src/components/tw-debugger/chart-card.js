import debuggerStyles from './debugger.module.css';
import LineChart from './line-chart.js';
import {getSetting} from '../../lib/debugger/settings.js';

const NUMBER_OF_POINTS = 20;

const createChartCard = ({title, max, unit}) => {
    const card = document.createElement('div');
    card.className = debuggerStyles['sa-debugger-chart-card'];
    const header = document.createElement('div');
    header.className = debuggerStyles['sa-debugger-chart-header'];
    const titleElement = document.createElement('h2');
    titleElement.textContent = title;
    const valueElement = document.createElement('span');
    valueElement.className = debuggerStyles['sa-debugger-chart-value'];
    header.append(titleElement, valueElement);
    const body = document.createElement('div');
    body.className = debuggerStyles['sa-debugger-chart-body'];
    const canvas = document.createElement('canvas');
    canvas.className = debuggerStyles['sa-debugger-chart'];
    body.appendChild(canvas);
    card.append(header, body);

    const color = getComputedStyle(document.documentElement).getPropertyValue('--looks-secondary')
        .trim() || '#4c97ff';
    return {
        card,
        chart: new LineChart(canvas, {
            points: NUMBER_OF_POINTS,
            max,
            unit,
            color,
            fancy: getSetting('fancy_graphs')
        }),
        setValue: text => {
            valueElement.textContent = text;
        }
    };
};

export default createChartCard;
