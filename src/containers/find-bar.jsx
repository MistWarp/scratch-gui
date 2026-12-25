import {injectIntl} from 'react-intl';
import {connect} from 'react-redux';
import FindBar from '../components/editor-search/find-bar.jsx';

const mapStateToProps = state => ({
    isAvailable: state.scratchGui.editorTab.editorMode !== 'code' && !state.scratchGui.mode.isPlayerOnly,
    locale: state.locales.locale,
    theme: state.scratchGui.theme ? state.scratchGui.theme.theme : null
});

export default injectIntl(connect(mapStateToProps, dispatch => ({dispatch}))(FindBar));
