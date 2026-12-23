/* eslint-disable max-len */
import PropTypes from 'prop-types';
import React from 'react';
import {Link} from 'react-router-dom';
import {Bookmark, ChartLine, ChevronRight, ClipboardCheck, Clock3, Download, Eye, Heart} from 'lucide-react';

import {editorUrl} from '../../api';
import {useCommunityIntl as useCommunityText} from '../../i18n.jsx';
import {getCommunityLocale} from '../../locale.js';
import {formatPlaytime} from '../../format.js';
import StatChart, {historyRows} from '../../components/StatChart.jsx';
import Button from '../../components/ui/Button.jsx';
import Group, {StatStrip} from './Group.jsx';
import {manageProjectPath} from './manage-navigation.js';
import styles from './Manage.module.css';

const number = value => (Number(value) || 0).toLocaleString(getCommunityLocale());

const exportAnalyticsCsv = (project, analytics) => {
    const days = Object.keys(analytics.viewHistory || {}).sort();
    const rows = ['date,views', ...days.map(day => {
        const date = new Date(Number(day) * 86400000).toISOString().slice(0, 10);
        return `${date},${analytics.viewHistory[day] || 0}`;
    })];
    const url = URL.createObjectURL(new Blob([rows.join('\n')], {type: 'text/csv'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${project.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-analytics.csv`;
    link.click();
    URL.revokeObjectURL(url);
};

const missingSteps = (project, communityText) => [
    {key: 'content', done: project.hasContent, label: communityText('Upload the project'), href: editorUrl({platformProject: project.id})},
    {key: 'title', done: project.title && !/^untitled$/i.test(project.title), label: communityText('Give it a clear title')},
    {key: 'thumbnail', done: project.thumbUrl, label: communityText('Add a thumbnail')},
    {key: 'instructions', done: project.instructions, label: communityText('Explain how to play')},
    {key: 'notes', done: project.description || project.notes, label: communityText('Add creator notes')},
    {key: 'tags', done: project.tags && project.tags.length, label: communityText('Add tags so people can find it')}
].filter(step => !step.done);

const OverviewTab = ({perks, project}) => {
    const {text: communityText} = useCommunityText();
    const analytics = project.analytics || {};
    const canExport = Boolean(perks?.mistwarp?.analyticsExport);
    const steps = missingSteps(project, communityText);
    const historyLength = analytics.historyDays === 0 ?
        communityText('all-time') : communityText('{value1}-day', {value1: analytics.historyDays});
    return (
        <React.Fragment>
            <StatStrip
                items={[
                    {icon: Eye, label: communityText('Views'), value: number(project.views)},
                    {icon: Heart, label: communityText('Hearts'), value: number(project.loveCount)},
                    {icon: Bookmark, label: communityText('Library saves'), value: number(analytics.saves)},
                    {icon: Clock3, label: communityText('Total playtime'), value: formatPlaytime(analytics.totalPlaytimeMs || 0, false)}
                ]}
            />
            {steps.length ? (
                <Group icon={ClipboardCheck} title={communityText('Finish your page')} lead={communityText('Projects with these filled in are easier to find and play.')}>
                    <ul className={styles.steps}>
                        {steps.map(step => {
                            const content = <React.Fragment>{step.label}<ChevronRight size={16} aria-hidden="true" /></React.Fragment>;
                            return (
                                <li key={step.key}>
                                    {step.href ? <a href={step.href}>{content}</a> : <Link to={manageProjectPath(project.id, 'page')}>{content}</Link>}
                                </li>
                            );
                        })}
                    </ul>
                </Group>
            ) : null}
            <Group
                wide
                icon={ChartLine}
                title={communityText('Views over the last 2 weeks')}
                actions={canExport ? (
                    <Button size="small" onClick={() => exportAnalyticsCsv(project, analytics)}>
                        <Download size={14} aria-hidden="true" />{communityText('Export CSV')}
                    </Button>
                ) : null}
            >
                <StatChart
                    bare
                    rows={historyRows(analytics.viewHistory)}
                    accent="#4C97FF"
                    emptyText={communityText('No views in the last two weeks.')}
                />
                {canExport ? null : (
                    <p className={styles.hint}>
                        {communityText('Rotur Plus includes downloadable analytics. Your current membership includes {value1} history.', {value1: historyLength})}
                    </p>
                )}
            </Group>
        </React.Fragment>
    );
};

OverviewTab.propTypes = {
    perks: PropTypes.object,
    project: PropTypes.object.isRequired
};

export default OverviewTab;
