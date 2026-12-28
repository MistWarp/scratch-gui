/* eslint-disable max-len */
import PropTypes from 'prop-types';
import React, {useEffect, useRef, useState} from 'react';
import {FileCode2, Upload} from 'lucide-react';
import {getState as identityState} from '../../../lib/rotur/identity.js';
import api from '../../api';
import {MAX_SOURCE_BYTES, describeSource, nextVersion, splitTags} from '../../extension-source.js';
import {formatDateTime} from '../../format.js';
import {useCommunityIntl} from '../../i18n.jsx';
import Button from '../ui/Button.jsx';
import Notice from '../ui/Notice.jsx';
import SectionHeading from '../ui/SectionHeading.jsx';
import BannerPicker from './BannerPicker.jsx';
import styles from './ExtensionForm.module.css';

const EMPTY = {name: '', description: '', blockId: '', version: '1.0', tags: '', homepage: '', notes: '', source: ''};

const fieldsOf = extension => (extension ? {
    ...EMPTY,
    name: extension.name,
    description: extension.description,
    version: nextVersion(extension.version),
    homepage: extension.homepage,
    ...extension.draft,
    blockId: extension.blockId,
    tags: (extension.draft?.tags || extension.tags).join(', ')
} : EMPTY);

const ExtensionForm = ({extension, onSent}) => {
    const {text: communityText} = useCommunityIntl();
    const [fields, setFields] = useState(() => fieldsOf(extension));
    const [fileName, setFileName] = useState('');
    const [banner, setBanner] = useState(null);
    const [allowance, setAllowance] = useState(null);
    const [reading, setReading] = useState(false);
    const [sending, setSending] = useState(false);
    const [error, setError] = useState('');
    const mounted = useRef(true);
    const fileRead = useRef(0);

    useEffect(() => {
        let active = true;
        api.myExtensions().then(({submissions}) => active && setAllowance(submissions))
            .catch(() => {});
        return () => {
            mounted.current = false;
            active = false;
        };
    }, []);

    const field = key => ({
        value: fields[key],
        onChange: event => {
            const {value} = event.target;
            setFields(current => ({...current, [key]: value}));
        }
    });

    const readFile = async event => {
        const [file] = event.target.files;
        const read = ++fileRead.current;
        setFileName('');
        setReading(false);
        if (!file) return;
        if (file.size > MAX_SOURCE_BYTES) {
            setError(communityText('The file is larger than 1 MB.'));
            return;
        }
        setReading(true);
        let source;
        try {
            source = await file.text();
        } catch {
            if (read === fileRead.current) setError(communityText('The file could not be read.'));
            return;
        } finally {
            if (read === fileRead.current) setReading(false);
        }
        if (fileRead.current !== read) return;
        const found = describeSource(source);
        setError('');
        setFileName(file.name);
        setFields(current => ({
            ...current,
            source,
            name: current.name || found.name,
            blockId: extension ? current.blockId : found.blockId || current.blockId
        }));
    };

    const send = async event => {
        event.preventDefault();
        if (reading || sending) return;
        if (!fields.source.trim()) {
            setError(communityText('Paste JavaScript or choose a file.'));
            return;
        }
        setSending(true);
        setError('');
        if (new Blob([fields.source]).size > MAX_SOURCE_BYTES) {
            setError(communityText('The file is larger than 1 MB.'));
            setSending(false);
            return;
        }
        const body = {...fields, tags: splitTags(fields.tags)};
        delete body.reason;
        try {
            const author = identityState().user?.username;
            const sent = await (extension ?
                api.submitExtensionVersion(extension.id, body) :
                api.submitExtension(body));
            const bannerFailed = Boolean(banner) && (!author || author !== identityState().user?.username ||
                await api.setExtensionBanner(sent.extension.id, banner).then(() => false, () => true));
            if (!mounted.current) return;
            onSent(sent.version?.submission ?
                {bannerFailed, id: sent.extension.id, submission: sent.version.submission} : {bannerFailed});
        } catch (sendError) {
            setError(sendError.message);
            setSending(false);
        }
    };

    const spent = Boolean(allowance && allowance.limit && !allowance.left);
    return (
        <form
            className={styles.form}
            onSubmit={send}
        >
            <SectionHeading
                icon={FileCode2}
                title={extension ?
                    communityText('Update {name}', {name: extension.name}) :
                    communityText('Publish an extension')}
                lead={communityText(
                    'Every submission is checked before publication. Follow progress and see feedback in Your extensions.'
                )}
            />
            {fields.reason ? <Notice variant="warning" title={communityText('Review feedback')}>{fields.reason}</Notice> : null}
            {spent ? (
                <Notice variant="warning">
                    {communityText('You have used all {limit} submissions for today. You can send the next one on {date}.', {
                        limit: allowance.limit, date: formatDateTime(allowance.resets)
                    })}
                </Notice>
            ) : null}
            <label className={styles.file}>
                <FileCode2 aria-hidden="true" size={22} />
                <span className={styles.fileText}>
                    <strong>{fileName || communityText('Choose a JavaScript file')}</strong>
                    <small>{communityText('One file, up to 1 MB. Don\'t minify it, or it can\'t be checked.')}</small>
                </span>
                <input
                    accept=".js,text/javascript"
                    aria-label={communityText('JavaScript file')}
                    type="file"
                    onChange={readFile}
                />
            </label>
            <div className={styles.pair}>
                <label>
                    {communityText('Name')}
                    <input maxLength="60" required {...field('name')} />
                </label>
                <label>
                    {communityText('Version')}
                    <input inputMode="decimal" maxLength="20" pattern="[0-9]+(\.[0-9]+){0,2}" required {...field('version')} />
                </label>
            </div>
            <label>
                {communityText('Description')}
                <textarea maxLength="500" minLength="10" required {...field('description')} />
            </label>
            <BannerPicker
                image={extension && extension.banner ? extension.image : ''}
                onPick={setBanner}
            />
            {extension ? (
                <small>{communityText('Extension ID: {id}', {id: extension.blockId})}</small>
            ) : (
                <label>
                    {communityText('Extension ID')}
                    <input maxLength="60" pattern="[A-Za-z0-9]{2,60}" required {...field('blockId')} />
                    <small>{communityText('The id your getInfo() returns. It can\'t change later, because projects are saved with it.')}</small>
                </label>
            )}
            <label>
                {extension ? communityText('What changed') : communityText('Release notes (optional)')}
                <textarea maxLength="2000" {...field('notes')} />
            </label>
            <div className={styles.pair}>
                <label>
                    {communityText('Tags (optional)')}
                    <input placeholder={communityText('sound, tools')} {...field('tags')} />
                </label>
                <label>
                    {communityText('Link to the source (optional)')}
                    <input maxLength="300" placeholder="https://" type="url" {...field('homepage')} />
                </label>
            </div>
            <label>
                {communityText('JavaScript source')}
                <textarea
                    className={styles.source}
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    rows={fields.source ? 16 : 5}
                    placeholder={communityText('Paste code or choose a file above')}
                    {...field('source')}
                    onChange={event => {
                        fileRead.current++;
                        setReading(false);
                        setFileName('');
                        field('source').onChange(event);
                    }}
                />
                {extension ? <small>{communityText('Publishing a new version keeps existing projects on their original code.')}</small> : null}
            </label>
            {error ? <Notice variant="error">{error}</Notice> : null}
            <div className={styles.send}>
                <Button
                    busy={sending}
                    busyLabel={communityText('Sending…')}
                    disabled={spent || reading}
                    type="submit"
                    variant="primary"
                >
                    <Upload aria-hidden="true" size={16} />
                    {communityText('Send for review')}
                </Button>
                {allowance && allowance.limit && !spent ? (
                    <span>{communityText('{left} of {limit} submissions left today', allowance)}</span>
                ) : null}
            </div>
        </form>
    );
};

ExtensionForm.propTypes = {
    extension: PropTypes.shape({
        banner: PropTypes.bool,
        draft: PropTypes.object,
        blockId: PropTypes.string,
        description: PropTypes.string,
        homepage: PropTypes.string,
        id: PropTypes.string,
        image: PropTypes.string,
        name: PropTypes.string,
        tags: PropTypes.arrayOf(PropTypes.string),
        version: PropTypes.string
    }),
    onSent: PropTypes.func.isRequired
};

export default ExtensionForm;
