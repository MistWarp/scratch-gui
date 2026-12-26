import {defineMessages, FormattedMessage, intlShape, injectIntl} from 'react-intl';
import PropTypes from 'prop-types';
import React from 'react';
import {AlertTriangle, Plus, RefreshCw, Trash2} from 'lucide-react';
import Modal from '../../containers/windowed-modal.jsx';
import Button from '../button/button.jsx';
import RestorePoint from './restore-point.jsx';
import styles from './restore-point-modal.css';
import {formatBytes} from '../../lib/utils/bytes';
import SelectMenu from '../dropdown/select-menu.jsx';

const messages = defineMessages({
    title: {
        defaultMessage: 'Device Backups',
        description: 'Title of local device backup management modal (restore points, this browser only)',
        id: 'tw.restorePoints.title'
    },
    never: {
        defaultMessage: 'Never',
        id: 'tw.restorePoints.never'
    },
    oneMinute: {
        defaultMessage: 'Every minute',
        id: 'tw.restorePoints.1minute'
    },
    minutes: {
        defaultMessage: 'Every {n} minutes',
        id: 'tw.restorePoints.minutes'
    },
    refresh: {
        defaultMessage: 'Refresh',
        id: 'tw.restorePoints.refresh'
    }
});

const MINUTE = 1000 * 60;
const INTERVAL_OPTIONS = [
    MINUTE,
    MINUTE * 5,
    MINUTE * 10,
    MINUTE * 15,
    MINUTE * 30,
    -1
];
const ignoreClose = () => {};

const intervalLabel = (interval, intl) => {
    if (interval < 0) return intl.formatMessage(messages.never);
    if (interval === MINUTE) return intl.formatMessage(messages.oneMinute);
    return intl.formatMessage(messages.minutes, {n: Math.round(interval / MINUTE)});
};

const intervalOptions = (value, intl) => {
    const options = INTERVAL_OPTIONS.map(interval => ({value: interval, label: intervalLabel(interval, intl)}));
    return INTERVAL_OPTIONS.includes(value) ? options : [...options, {value, label: `Every ${value}ms`}];
};

const IntervalSelector = props => (
    <SelectMenu
        align="right"
        id="restore-point-interval"
        className={styles.intervalSelector}
        options={intervalOptions(props.value, props.intl)}
        value={props.value}
        onChange={props.onChange}
    />
);

IntervalSelector.propTypes = {
    intl: intlShape,
    value: PropTypes.number.isRequired,
    onChange: PropTypes.func.isRequired
};

const RestorePointModal = props => (
    <Modal
        centered
        className={styles.modalContent}
        contentLabel={props.intl.formatMessage(messages.title)}
        height={560}
        id="restorePointModal"
        minHeight={420}
        minWidth={500}
        onRequestClose={props.confirmationBusy ? ignoreClose : props.onClose}
        width={680}
    >
        <div className={styles.body}>
            {props.confirmation ? (
                <div className={styles.confirmationOverlay}>
                    <div className={styles.confirmationCard}>
                        <AlertTriangle />
                        <strong>{props.confirmation.title}</strong>
                        <p>{props.confirmation.message}</p>
                        {props.confirmationError ? (
                            <p className={styles.confirmationError}>{props.confirmationError}</p>
                        ) : null}
                        <div className={styles.confirmationActions}>
                            <Button
                                variant="secondary"
                                size="small"
                                disabled={props.confirmationBusy}
                                onClick={props.onCancelConfirmation}
                            >
                                <FormattedMessage
                                    defaultMessage="Cancel"
                                    description="Button that dismisses a device backup confirmation"
                                    id="mw.restorePoints.cancel"
                                />
                            </Button>
                            <Button
                                variant="danger"
                                size="small"
                                disabled={props.confirmationBusy}
                                onClick={props.onConfirm}
                            >
                                {props.confirmationBusy ? (
                                    <FormattedMessage
                                        defaultMessage="Working…"
                                        description="Shown on a device backup confirmation button while it runs"
                                        id="mw.restorePoints.working"
                                    />
                                ) : props.confirmation.action}
                            </Button>
                        </div>
                    </div>
                </div>
            ) : null}
            <div className={styles.automaticRow}>
                <div>
                    <label htmlFor="restore-point-interval">
                        <FormattedMessage
                            defaultMessage="Automatic device backups"
                            id="tw.restorePoints.automaticHeading"
                        />
                    </label>
                    <span>
                        <FormattedMessage
                            // eslint-disable-next-line max-len
                            defaultMessage="Recovery copies kept in this browser only. Versions you saved to MistWarp are under Project history."
                            // eslint-disable-next-line max-len
                            description="Explains device backups. Project history is the name of another window that lists saved versions."
                            id="mw.restorePoints.automaticDescription"
                        />
                    </span>
                </div>
                <IntervalSelector
                    intl={props.intl}
                    value={props.interval}
                    onChange={props.onChangeInterval}
                />
            </div>
            {props.interval < 0 && (
                <div className={styles.warning}>
                    <AlertTriangle />
                    <FormattedMessage
                        defaultMessage="Automatic device backups are off. You can still create one yourself."
                        id="tw.restorePoints.off"
                    />
                </div>
            )}

            <div className={styles.listToolbar}>
                <div>
                    <strong>
                        <FormattedMessage
                            defaultMessage="Saved on this device"
                            id="tw.restorePoints.savedHeading"
                        />
                    </strong>
                    {!props.isLoading && !props.error && (
                        <span className={styles.summary}>
                            <FormattedMessage
                                defaultMessage="{count} device backups · {size}"
                                id="tw.restorePoints.summary"
                                values={{
                                    count: props.restorePoints.length,
                                    size: formatBytes(props.totalSize)
                                }}
                            />
                        </span>
                    )}
                </div>
                <div className={styles.headerActions}>
                    <button
                        type="button"
                        aria-label={props.intl.formatMessage(messages.refresh)}
                        className={styles.iconButton}
                        disabled={props.isLoading}
                        onClick={props.onClickRefresh}
                        title={props.intl.formatMessage(messages.refresh)}
                    >
                        <RefreshCw />
                    </button>
                    <Button
                        variant="primary"
                        size="small"
                        iconElem={Plus}
                        disabled={props.isLoading}
                        onClick={props.onClickCreate}
                    >
                        <FormattedMessage
                            defaultMessage="Create"
                            id="tw.restorePoints.create"
                        />
                    </Button>
                </div>
            </div>

            {props.error ? (
                <div className={styles.state}>
                    <AlertTriangle />
                    <strong>
                        <FormattedMessage
                            defaultMessage="Device backups could not be loaded."
                            id="tw.restorePoints.error"
                        />
                    </strong>
                    <span className={styles.errorMessage}>{props.error}</span>
                    <Button
                        variant="secondary"
                        size="small"
                        iconElem={RefreshCw}
                        onClick={props.onClickRefresh}
                    >
                        <FormattedMessage
                            defaultMessage="Try again"
                            id="tw.restorePoints.retry"
                        />
                    </Button>
                </div>
            ) : props.isLoading ? (
                <div className={styles.state}>
                    <RefreshCw className={styles.spinner} />
                    <FormattedMessage
                        defaultMessage="Loading device backups…"
                        id="tw.restorePoints.loading"
                    />
                </div>
            ) : props.restorePoints.length === 0 ? (
                <div className={styles.state}>
                    <strong>
                        <FormattedMessage
                            defaultMessage="No device backups yet"
                            id="tw.restorePoints.empty"
                        />
                    </strong>
                    <span>
                        <FormattedMessage
                            defaultMessage="Create one now or keep working until the next automatic snapshot."
                            id="tw.restorePoints.emptyDescription"
                        />
                    </span>
                </div>
            ) : (
                <div className={styles.table}>
                    <div className={styles.tableHeader}>
                        <span>
                            <FormattedMessage
                                defaultMessage="Project"
                                id="tw.restorePoints.projectColumn"
                            />
                        </span>
                        <span>
                            <FormattedMessage
                                defaultMessage="Type"
                                id="tw.restorePoints.typeColumn"
                            />
                        </span>
                        <span>
                            <FormattedMessage
                                defaultMessage="Created"
                                id="tw.restorePoints.createdColumn"
                            />
                        </span>
                        <span>
                            <FormattedMessage
                                defaultMessage="Size"
                                id="tw.restorePoints.sizeColumn"
                            />
                        </span>
                        <span />
                    </div>
                    <div className={styles.restorePointContainer}>
                        {props.restorePoints.map(restorePoint => (
                            <RestorePoint
                                key={restorePoint.id}
                                isExporting={props.isExporting(restorePoint.id)}
                                onClickDelete={props.onClickDelete}
                                onClickExport={props.onClickExport}
                                onClickLoad={props.onClickLoad}
                                {...restorePoint}
                            />
                        ))}
                    </div>
                </div>
            )}

            {!props.isLoading && !props.error && props.restorePoints.length > 0 && (
                <div className={styles.footer}>
                    <span>
                        <FormattedMessage
                            defaultMessage="Shared assets are counted once."
                            id="tw.restorePoints.size2"
                        />
                    </span>
                    <Button
                        variant="secondary"
                        size="small"
                        iconElem={Trash2}
                        onClick={props.onClickDeleteAll}
                    >
                        <FormattedMessage
                            defaultMessage="Delete all"
                            id="tw.restorePoints.deleteAll"
                        />
                    </Button>
                </div>
            )}
        </div>
    </Modal>
);

RestorePointModal.propTypes = {
    intl: intlShape,
    interval: PropTypes.number.isRequired,
    onChangeInterval: PropTypes.func.isRequired,
    onClose: PropTypes.func.isRequired,
    onClickCreate: PropTypes.func.isRequired,
    onClickDelete: PropTypes.func.isRequired,
    onClickDeleteAll: PropTypes.func.isRequired,
    onClickExport: PropTypes.func.isRequired,
    onClickLoad: PropTypes.func.isRequired,
    onClickRefresh: PropTypes.func.isRequired,
    isExporting: PropTypes.func.isRequired,
    isLoading: PropTypes.bool.isRequired,
    totalSize: PropTypes.number.isRequired,
    restorePoints: PropTypes.arrayOf(PropTypes.shape({})),
    error: PropTypes.string,
    confirmation: PropTypes.shape({
        action: PropTypes.string.isRequired,
        message: PropTypes.string.isRequired,
        title: PropTypes.string.isRequired
    }),
    confirmationBusy: PropTypes.bool.isRequired,
    confirmationError: PropTypes.string,
    onCancelConfirmation: PropTypes.func.isRequired,
    onConfirm: PropTypes.func.isRequired
};

export default injectIntl(RestorePointModal);
