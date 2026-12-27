/* eslint-disable react/jsx-no-bind */
import PropTypes from 'prop-types';
import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {
    AppWindow, Blocks, Bluetooth, BookOpen, Camera, Clipboard, Code2, ExternalLink, Handshake, Heart, MapPin,
    MessageSquare, MonitorUp, Play, Save, ScanSearch, Trash2, Usb, Wifi
} from 'lucide-react';
import {FormattedMessage, injectIntl, intlShape} from 'react-intl';

import Button from '../button/button.jsx';
import {ACCOUNT_ORIGIN} from '../../lib/account/origins.js';
import {messageText} from '../../lib/libraries/extension-search.js';
import {storeExtensionVersion} from '../../modules/extension-trust';
import {Cover, itemShape, nameOf, originOf, rowShape} from './item-parts.jsx';
import messages from './messages.js';
import styles from './extension-window.css';

const PERMISSIONS = {
    'network': {icon: Wifi, label: messages.network},
    'runs-code': {icon: Code2, label: messages.runsCode},
    'browser-storage': {icon: Save, label: messages.browserStorage},
    'page': {icon: AppWindow, label: messages.page},
    'clipboard': {icon: Clipboard, label: messages.clipboard},
    'location': {icon: MapPin, label: messages.location},
    'camera-or-microphone': {icon: Camera, label: messages.camera},
    'screen': {icon: MonitorUp, label: messages.screen},
    'devices': {icon: Usb, label: messages.devices},
    'editor-internals': {icon: Blocks, label: messages.editorInternals},
    'messaging': {icon: MessageSquare, label: messages.messaging},
    'hidden-global-access': {icon: ScanSearch, label: messages.hiddenAccess}
};
const LISTED_VERSIONS = 5;

const Line = ({children, href, icon: Icon}) => (
    <li>
        <Icon
            aria-hidden="true"
            size={17}
        />
        {href ? (
            <a
                href={href}
                rel="noreferrer"
                target="_blank"
            >{children}</a>
        ) : <span>{children}</span>}
    </li>
);

Line.propTypes = {
    children: PropTypes.node.isRequired,
    href: PropTypes.string,
    icon: PropTypes.elementType.isRequired
};

const IconButton = ({icon: Icon, label, onClick}) => (
    <Button
        aria-label={label}
        className={styles.iconButton}
        onClick={onClick}
        title={label}
        variant="secondary"
    >
        <Icon
            aria-hidden="true"
            size={17}
        />
    </Button>
);

IconButton.propTypes = {
    icon: PropTypes.elementType.isRequired,
    label: PropTypes.string.isRequired,
    onClick: PropTypes.func.isRequired
};

const Makers = ({credits}) => (
    <FormattedMessage
        {...messages.by}
        values={{names: (
            <React.Fragment>
                {credits.map((credit, index) => (
                    <React.Fragment key={credit.name}>
                        {index ? ', ' : ''}
                        {credit.link ? (
                            <a
                                href={credit.link}
                                rel="noreferrer"
                                target="_blank"
                            >{credit.name}</a>
                        ) : credit.name}
                    </React.Fragment>
                ))}
            </React.Fragment>
        )}}
    />
);

Makers.propTypes = {
    credits: PropTypes.arrayOf(PropTypes.shape({link: PropTypes.string, name: PropTypes.string})).isRequired
};

const VoteButton = injectIntl(({intl, item, onVote, username}) => {
    const own = username && item.credits.some(({name}) => name.toLowerCase() === username.toLowerCase());
    return (
        <Button
            aria-label={`${intl.formatMessage(messages.voteFor, {name: messageText(item.name, intl)})}, ${
                intl.formatMessage(messages.votes, {count: item.votes})}`}
            aria-pressed={item.voted}
            className={styles.vote}
            disabled={!username || own}
            onClick={() => onVote(item)}
            title={intl.formatMessage(messages.votes, {count: item.votes})}
            variant="secondary"
        >
            <Heart
                aria-hidden="true"
                fill={item.voted ? 'currentColor' : 'none'}
                size={17}
            />
            {item.votes}
        </Button>
    );
});

const UpdateQuestion = injectIntl(({intl, question}) => (
    <div
        className={styles.question}
        role="alert"
    >
        <p>
            {intl.formatMessage(messages.updateImpact, {
                version: question.version,
                count: question.impact.reduce((sum, item) => sum + item.blocks, 0),
                names: question.impact.map(item => item.label).join(', ')
            })}
        </p>
        <Button
            onClick={() => question.answer(true)}
            variant="danger"
        >{intl.formatMessage(messages.updateAnyway)}</Button>
        <Button
            onClick={() => question.answer(false)}
            variant="secondary"
        >{intl.formatMessage(messages.keepVersion)}</Button>
    </div>
));

const useVersions = (storeId, loadDetails) => {
    const [found, setFound] = useState({storeId: null, versions: []});
    useEffect(() => {
        if (!storeId) return;
        let current = true;
        const timer = setTimeout(() => {
            loadDetails(storeId).then(({versions}) => {
                if (current) setFound({storeId, versions: versions.filter(({status}) => status === 'published')});
            })
                .catch(() => {});
        }, 150);
        return () => {
            current = false;
            clearTimeout(timer);
        };
    }, [storeId, loadDetails]);
    return found.storeId === storeId ? found.versions : [];
};

const Facts = injectIntl(({intl, item}) => {
    const lines = [
        ...item.permissions.filter(name => PERMISSIONS[name]).map(name => (
            <Line
                icon={PERMISSIONS[name].icon}
                key={name}
            >{intl.formatMessage(PERMISSIONS[name].label)}</Line>
        )),
        item.collaborator && (
            <Line
                icon={Handshake}
                key="collaborator"
            >{intl.formatMessage(messages.collaboration, {name: messageText(item.collaborator, intl)})}</Line>
        ),
        item.bluetoothRequired && (
            <Line
                icon={Bluetooth}
                key="bluetooth"
            >{intl.formatMessage(messages.needsBluetooth)}</Line>
        ),
        item.internetConnectionRequired && (
            <Line
                icon={Wifi}
                key="internet"
            >{intl.formatMessage(messages.needsInternet)}</Line>
        )
    ].filter(Boolean);
    return lines.length ? (
        <section>
            <h3>{intl.formatMessage(item.permissions.length ? messages.canUse : messages.goodToKnow)}</h3>
            <ul className={styles.lines}>{lines}</ul>
        </section>
    ) : null;
});

const Versions = injectIntl(({installed, intl, versions}) => (versions.length ? (
    <section>
        <h3>{intl.formatMessage(messages.versions)}</h3>
        <ol className={styles.versions}>
            {versions.slice(0, LISTED_VERSIONS).map(({created, decided, notes, version}) => (
                <li key={version}>
                    <strong>{version}</strong>
                    <span>{notes}</span>
                    <time>
                        {installed === version ? intl.formatMessage(messages.usedHere) :
                            intl.formatDate(new Date(decided || created), {month: 'short', day: 'numeric'})}
                    </time>
                </li>
            ))}
        </ol>
    </section>
) : null));

const Links = injectIntl(({intl, item}) => (
    <ul className={styles.links}>
        {item.docsURI ? (
            <Line
                href={item.docsURI}
                icon={BookOpen}
            >{intl.formatMessage(messages.documentation)}</Line>
        ) : null}
        {item.sampleURI ? (
            <Line
                href={item.sampleURI}
                icon={Play}
            >{intl.formatMessage(messages.sample)}</Line>
        ) : null}
        {item.storeId ? (
            <Line
                href={`${ACCOUNT_ORIGIN}/extensions/${encodeURIComponent(item.storeId)}`}
                icon={ExternalLink}
            >{intl.formatMessage(messages.extensionPage)}</Line>
        ) : null}
    </ul>
));

const Actions = injectIntl(({
    busy, entry, intl, item, name, onAdd, onRemove, onShowBlocks, onUpdate, onViewCode, onVote, state, update, username
}) => (
    <div
        className={styles.actions}
        data-actions
    >
        {item && item.storeId ? (
            <VoteButton
                item={item}
                onVote={onVote}
                username={username}
            />
        ) : null}
        {entry ? (
            <IconButton
                icon={Code2}
                label={intl.formatMessage(messages.viewCode, {name})}
                onClick={() => onViewCode(entry.id)}
            />
        ) : null}
        {entry && onRemove ? (
            <IconButton
                icon={Trash2}
                label={intl.formatMessage(messages.remove, {name})}
                onClick={() => onRemove(entry.id)}
            />
        ) : null}
        {state === 'added' ? (
            <Button
                onClick={() => onShowBlocks(entry.id)}
                variant={update ? 'secondary' : 'primary'}
            >{intl.formatMessage(messages.showBlocks)}</Button>
        ) : null}
        {update ? (
            <Button
                disabled={busy}
                onClick={() => onUpdate(entry, update)}
                variant="primary"
            >
                {busy ? intl.formatMessage(messages.updating) :
                    intl.formatMessage(messages.update, {version: update.version})}
            </Button>
        ) : null}
        {state === 'available' ? (
            <Button
                disabled={busy}
                onClick={() => onAdd(item)}
                variant="primary"
            >{intl.formatMessage(busy ? messages.adding : messages.add)}</Button>
        ) : null}
    </div>
));

const useKeptFocus = () => {
    const root = useRef(null);
    const inside = useRef(false);
    const enter = () => {
        inside.current = true;
    };
    const leave = ({target}) => requestAnimationFrame(() => {
        const stays = !root.current || root.current.contains(document.activeElement);
        if (!stays && target.isConnected && !target.disabled) inside.current = false;
    });
    useLayoutEffect(() => {
        if (!inside.current || document.activeElement !== document.body) return;
        const next = [...root.current.querySelectorAll('[data-actions] button:not(:disabled)')].pop();
        if (next) next.focus({preventScroll: true});
    });
    return {ref: root, onFocus: enter, onBlur: leave};
};

const ExtensionPreview = ({intl, loadDetails, question, row, ...actions}) => {
    const {entry, item} = row;
    const name = nameOf(row, intl);
    const versions = useVersions((item && item.storeId) || null, loadDetails);
    const focus = useKeptFocus();
    return (
        <div
            className={styles.shown}
            {...focus}
        >
            <div className={styles.cover}><Cover row={row} /></div>
            <div className={styles.heading}>
                <div>
                    <h2>{name}</h2>
                    <p className={styles.quiet}>
                        {item && item.credits.length ? <Makers credits={item.credits} /> : null}
                        {item && item.projects ? (
                            <span>{intl.formatMessage(messages.projects, {count: item.projects})}</span>
                        ) : null}
                        {entry && !versions.length ? <span>{originOf(entry, intl)}</span> : null}
                    </p>
                </div>
                <Actions
                    entry={entry}
                    item={item}
                    name={name}
                    {...actions}
                />
            </div>
            {question ? <UpdateQuestion question={question} /> : null}
            {actions.state === 'taken' ? <p>{intl.formatMessage(messages.taken, {id: item.extensionId})}</p> : null}
            {item ? (
                <React.Fragment>
                    <p>{item.description}</p>
                    <Links item={item} />
                    <div className={styles.columns}>
                        <Facts item={item} />
                        <Versions
                            installed={entry ? storeExtensionVersion(entry.url) : null}
                            versions={versions}
                        />
                    </div>
                </React.Fragment>
            ) : null}
        </div>
    );
};

ExtensionPreview.propTypes = {
    busy: PropTypes.bool,
    intl: intlShape,
    loadDetails: PropTypes.func.isRequired,
    onAdd: PropTypes.func.isRequired,
    onRemove: PropTypes.func,
    onShowBlocks: PropTypes.func.isRequired,
    onUpdate: PropTypes.func,
    onViewCode: PropTypes.func.isRequired,
    onVote: PropTypes.func.isRequired,
    question: PropTypes.shape({
        answer: PropTypes.func,
        impact: PropTypes.arrayOf(PropTypes.shape({label: PropTypes.string})),
        version: PropTypes.string
    }),
    row: rowShape.isRequired,
    state: PropTypes.string.isRequired,
    update: itemShape,
    username: PropTypes.string
};

export default injectIntl(ExtensionPreview);
