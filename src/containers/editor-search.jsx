import {injectIntl} from 'react-intl';
import {connect} from 'react-redux';
import EditorSearch from '../components/editor-search/editor-search.jsx';
import {isBlocksEditorVisible, isCodeMode} from '../lib/editor-visibility.js';

const mapStateToProps = state => ({
    codeMode: isCodeMode(state),
    isBlocksVisible: isBlocksEditorVisible(state),
    isPlayerOnly: state.scratchGui.mode.isPlayerOnly,
    isRtl: state.locales.isRtl,
    locale: state.locales.locale,
    theme: state.scratchGui.theme ? state.scratchGui.theme.theme : null
});

export default injectIntl(connect(mapStateToProps, dispatch => ({dispatch}))(EditorSearch));
