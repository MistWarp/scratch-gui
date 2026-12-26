/* eslint-disable max-len */
import PropTypes from 'prop-types';
import React from 'react';
import {Coins, Pencil, ShoppingBag, Split} from 'lucide-react';

import {editorUrl} from '../../api';
import {useCommunityIntl as useCommunityText} from '../../i18n.jsx';
import ProjectDonationAnalytics from '../../components/ProjectDonationAnalytics.jsx';
import {embeddedImage} from '../../../modules/theme-values';
import Button from '../../components/ui/Button.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Group from './Group.jsx';
import styles from './Manage.module.css';

const EarningsTab = ({disabled, form, onChange, project}) => {
    const {text: communityText} = useCommunityText();
    const products = project.gameProducts || [];
    return (
        <React.Fragment>
            <div className={styles.wideSection}>
                <ProjectDonationAnalytics projectId={project.id} donations={(project.analytics || {}).donations || {}} />
            </div>
            <Group
                wide
                icon={ShoppingBag}
                title={communityText('In-project products')}
                lead={communityText('Things players can buy with credits while playing.')}
                actions={(
                    <Button as="a" href={editorUrl({platformProject: project.id})}>
                        <Pencil size={15} aria-hidden="true" />{communityText('Edit in the editor')}
                    </Button>
                )}
            >
                {products.length ? (
                    <ul className={styles.rows}>
                        {products.map(product => (
                            <li key={product.id} className={styles.row}>
                                <span className={styles.productIcon}>
                                    {embeddedImage(product.icon) ? <img src={embeddedImage(product.icon)} alt="" /> : <ShoppingBag size={20} aria-hidden="true" />}
                                </span>
                                <span className={styles.rowText}>
                                    <strong>{product.name}</strong>
                                    {product.description ? <span>{product.description}</span> : null}
                                    <code>{product.id}</code>
                                </span>
                                <span className={styles.amount}>
                                    <Coins size={14} aria-hidden="true" />
                                    {communityText('{value1} credits', {value1: product.price})}
                                </span>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <EmptyState compact icon={ShoppingBag} title={communityText('No in-project products yet')}>
                        {communityText('Add products in the editor to sell them while people play.')}
                    </EmptyState>
                )}
            </Group>
            {project.remixParent && project.myRole === 'owner' ? (
                <Group
                    icon={Split}
                    title={communityText('Original creator share')}
                    lead={communityText('Percentage of each in-project product sale paid to the original project.')}
                >
                    <label className={styles.percent}>
                        <input
                            type="number"
                            min="0"
                            max="50"
                            step="1"
                            disabled={disabled}
                            value={form.remixShare}
                            aria-label={communityText('Share in percent')}
                            onChange={event => onChange('remixShare', event.target.value)}
                        />
                        <span aria-hidden="true">%</span>
                    </label>
                </Group>
            ) : null}
        </React.Fragment>
    );
};

EarningsTab.propTypes = {
    disabled: PropTypes.bool,
    form: PropTypes.object.isRequired,
    onChange: PropTypes.func.isRequired,
    project: PropTypes.object.isRequired
};

export default EarningsTab;
