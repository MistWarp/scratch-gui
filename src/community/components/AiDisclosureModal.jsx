import React, {useCallback, useEffect, useRef, useState} from 'react';
import PropTypes from 'prop-types';
import {Sparkles} from 'lucide-react';
import {aiLevelOf, aiUsesOf, asksBeforeSharing} from '../../modules/ai-disclosure';
import {useCommunityIntl} from '../i18n.jsx';
import AiDisclosureFields from './AiDisclosureFields.jsx';
import Button from './ui/Button.jsx';
import Modal from './ui/Modal.jsx';
import Notice from './ui/Notice.jsx';
import styles from './AiDisclosureModal.module.css';

const AiDisclosureModal = ({kind, onClose, onSubmit, project}) => {
    const {text} = useCommunityIntl();
    const [answer, setAnswer] = useState({
        level: kind === 'edit' || kind === 'moderate' ? aiLevelOf(project) : null,
        uses: kind === 'answer' ? project.aiLabelRequest?.uses || [] : aiUsesOf(project)
    });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const mounted = useRef(true);
    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
        };
    }, []);

    const submit = async () => {
        setBusy(true);
        setError('');
        try {
            await onSubmit(answer);
        } catch (e) {
            if (mounted.current) setError(e.message || text('Could not save your answer.'));
        } finally {
            if (mounted.current) setBusy(false);
        }
    };
    const intro = {
        share: text('People can filter projects by this. It doesn\'t change where yours shows up otherwise.'),
        edit: text('People can filter projects by this. It doesn\'t change where yours shows up otherwise.'),
        moderate: text('This replaces the creator\'s answer. They can\'t change it while there\'s a label.'),
        answer: text('Several people think this project uses AI. Only you and moderators can see that.')
    };
    const title = kind === 'moderate' ? text('Set the AI label') : text('Did you use AI to make this project?');
    return (
        <Modal
            icon={Sparkles}
            title={title}
            onClose={onClose}
            dismissDisabled={busy}
            actions={(
                <>
                    <Button onClick={onClose} disabled={busy}>{text('Cancel')}</Button>
                    <Button
                        variant="primary"
                        busy={busy}
                        busyLabel={text('Saving…')}
                        disabled={answer.level === null}
                        onClick={submit}
                    >{kind === 'share' ? text('Share project') : text('Save answer')}</Button>
                </>
            )}
        >
            <p className={styles.intro}>{intro[kind]}</p>
            <AiDisclosureFields
                allowSkip={kind !== 'answer'}
                disabled={busy}
                label={title}
                level={answer.level}
                moderating={kind === 'moderate'}
                uses={answer.uses}
                onChange={setAnswer}
            />
            {kind === 'answer' && answer.level === 'none' ? (
                <Notice variant="info">
                    {text('A moderator will take a look. Nothing changes on your project meanwhile.')}
                </Notice>
            ) : null}
            {error ? <Notice variant="error">{error}</Notice> : null}
        </Modal>
    );
};

AiDisclosureModal.propTypes = {
    kind: PropTypes.oneOf(['share', 'edit', 'moderate', 'answer']).isRequired,
    onClose: PropTypes.func.isRequired,
    onSubmit: PropTypes.func.isRequired,
    project: PropTypes.shape({
        aiLabelRequest: PropTypes.shape({uses: PropTypes.arrayOf(PropTypes.string)})
    }).isRequired
};

export const useShareQuestion = projectId => {
    const [pending, setPending] = useState(null);
    useEffect(() => setPending(null), [projectId]);
    const askThenShare = useCallback((project, share) => {
        if (!asksBeforeSharing(project)) return share(null);
        setPending({project, share});
        return Promise.resolve();
    }, []);
    const modal = pending ? (
        <AiDisclosureModal
            kind="share"
            project={pending.project}
            onClose={() => setPending(null)}
            onSubmit={answer => {
                setPending(null);
                return pending.share(answer);
            }}
        />
    ) : null;
    return {askThenShare, shareQuestion: modal};
};

export default AiDisclosureModal;
