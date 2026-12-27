/* eslint-disable max-len */
import PropTypes from 'prop-types';
import React, {useEffect, useRef, useState} from 'react';
import {Blocks, RotateCcw} from 'lucide-react';
import SelectMenu from '../../../components/dropdown/select-menu.jsx';
import {connectPreview, nameWithSettings, previewSettings} from '../../../modules/locked-editor';
import {LOCKED_SANDBOX} from '../../../modules/player-frame';
import {local} from '../../../modules/storage';
import {useCommunityIntl} from '../../i18n.jsx';
import useMediaQuery, {PHONE_QUERY} from '../../use-media-query.js';
import Button from '../ui/Button.jsx';
import IconButton from '../ui/IconButton.jsx';
import SectionHeading from '../ui/SectionHeading.jsx';
import StatusMessage from '../ui/StatusMessage.jsx';
import styles from './TryExtension.module.css';

const PREVIEW_PAGE = '/extension-preview';
const PATIENCE = 60000;

const Workspace = ({name, onRetry, url}) => {
    const {text: communityText} = useCommunityIntl();
    const frame = useRef(null);
    const [settings] = useState(() => nameWithSettings(previewSettings(local)));
    const [source, setSource] = useState(null);
    const [phase, setPhase] = useState('loading');

    useEffect(() => {
        const timer = setTimeout(() => setPhase('failed'), PATIENCE);
        const disconnect = connectPreview(frame.current, url, next => {
            clearTimeout(timer);
            setPhase(next);
        });
        setSource(PREVIEW_PAGE);
        return () => {
            clearTimeout(timer);
            disconnect();
        };
    }, [url]);

    return (
        <div className={styles.workspace}>
            {phase === 'failed' ? (
                <StatusMessage error onRetry={onRetry}>
                    {communityText('The blocks did not load.')}
                </StatusMessage>
            ) : (
                <iframe
                    allow="autoplay; fullscreen; gamepad"
                    className={phase === 'open' ? null : styles.hidden}
                    name={settings}
                    ref={frame}
                    referrerPolicy="no-referrer"
                    sandbox={LOCKED_SANDBOX}
                    src={source}
                    title={communityText('{name} blocks', {name})}
                />
            )}
            {phase === 'loading' ? <StatusMessage>{communityText('Loading blocks…')}</StatusMessage> : null}
        </div>
    );
};

Workspace.propTypes = {
    name: PropTypes.string.isRequired,
    onRetry: PropTypes.func.isRequired,
    url: PropTypes.string.isRequired
};

const TryExtension = ({name, onVersionChange, version, versions}) => {
    const {text: communityText} = useCommunityIntl();
    const isPhone = useMediaQuery(PHONE_QUERY);
    const [isOpen, setIsOpen] = useState(!isPhone);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        if (!isPhone) setIsOpen(true);
    }, [isPhone]);
    const chosen = versions.find(entry => entry.version === version);
    const restart = () => setAttempt(current => current + 1);

    return (
        <section className={styles.section} id="try">
            <SectionHeading
                title={communityText('Try it')}
                lead={communityText('Drag the blocks out and run them. Nothing you make here is saved.')}
                actions={(
                    <>
                        {versions.length > 1 ? (
                            <SelectMenu
                                align="right"
                                ariaLabel={communityText('Version to try')}
                                options={versions.map(entry => ({
                                    label: communityText('Version {version}', {version: entry.version}),
                                    value: entry.version
                                }))}
                                value={version}
                                onChange={onVersionChange}
                            />
                        ) : null}
                        {isOpen ? (
                            <IconButton
                                label={communityText('Start again')}
                                onClick={restart}
                            >
                                <RotateCcw aria-hidden="true" size={16} />
                            </IconButton>
                        ) : null}
                    </>
                )}
            />
            {isOpen ? (
                <Workspace
                    key={`${chosen.url} ${attempt}`}
                    name={name}
                    onRetry={restart}
                    url={chosen.url}
                />
            ) : (
                <Button
                    className={styles.open}
                    onClick={() => setIsOpen(true)}
                >
                    <Blocks aria-hidden="true" size={18} />
                    {communityText('Show the blocks')}
                </Button>
            )}
        </section>
    );
};

TryExtension.propTypes = {
    name: PropTypes.string.isRequired,
    onVersionChange: PropTypes.func.isRequired,
    version: PropTypes.string.isRequired,
    versions: PropTypes.arrayOf(PropTypes.shape({url: PropTypes.string, version: PropTypes.string})).isRequired
};

export default TryExtension;
