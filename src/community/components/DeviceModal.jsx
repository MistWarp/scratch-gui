import React from 'react';
import {Camera, MapPin, Mic} from 'lucide-react';
import {useCommunityIntl as useCommunityText} from '../i18n.jsx';
import Button from './ui/Button.jsx';
import Modal from './ui/Modal.jsx';
import styles from './DeviceModal.module.css';

const DeviceModal = ({data, onAllow, onBlock, onDeny}) => {
    const {text} = useCommunityText();
    const name = data.name || text('This project');
    const {icon, lead, title, warning} = {
        camera: {
            icon: Camera,
            title: text('Use your camera?'),
            lead: text('"{value1}" wants to see video from your camera.', {value1: name}),
            warning: text('It may be able to share the pictures with other people.')
        },
        location: {
            icon: MapPin,
            title: text('Share your location?'),
            lead: text('"{value1}" wants to know where you are.', {value1: name}),
            warning: text('It may be able to share your location with other people.')
        },
        microphone: {
            icon: Mic,
            title: text('Use your microphone?'),
            lead: text('"{value1}" wants to hear sound from your microphone.', {value1: name}),
            warning: text('It may be able to share the sound with other people.')
        }
    }[data.kind];
    return (
        <Modal
            icon={icon}
            title={title}
            onDismiss={onDeny}
            actions={
                <React.Fragment>
                    <Button variant="danger" onClick={onBlock}>{text('Block this project')}</Button>
                    <Button onClick={onDeny}>{text('Not now')}</Button>
                    <Button variant="primary" onClick={onAllow}>{text('Allow')}</Button>
                </React.Fragment>
            }
        >
            <p className={styles.text}>{lead}</p>
            <p className={styles.text}>{warning}</p>
        </Modal>
    );
};

export default DeviceModal;
