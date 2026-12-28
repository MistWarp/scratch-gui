import {Monitor} from '../../../src/containers/monitor.jsx';
import copyText from '../../../src/lib/utils/copy-text';

jest.mock('../../../src/lib/utils/copy-text', () => jest.fn());

const makeMonitor = (value, mode) => new Monitor({
    id: 'a',
    value,
    mode,
    opcode: 'data_variable',
    params: {VARIABLE: 'points'},
    intl: {formatMessage: message => message.defaultMessage},
    openSimpleDialog: jest.fn()
});

beforeEach(() => copyText.mockReset());

test.each(['default', 'large', 'slider'])('copies the displayed %s value only on request', async mode => {
    const monitor = makeMonitor(1.23456789, mode);
    expect(copyText).not.toHaveBeenCalled();
    await monitor.handleCopy();
    expect(copyText).toHaveBeenCalledWith('1.234568');
});

test('leaves list and empty monitors alone', async () => {
    await makeMonitor(['a'], 'list').handleCopy();
    await makeMonitor('', 'default').handleCopy();
    expect(copyText).not.toHaveBeenCalled();
});

test('reports clipboard errors and preserves zero', async () => {
    const monitor = makeMonitor(0, 'large');
    copyText.mockRejectedValueOnce(new Error('denied'));
    await monitor.handleCopy();
    expect(copyText).toHaveBeenCalledWith('0');
    expect(monitor.props.openSimpleDialog).toHaveBeenCalledWith(expect.objectContaining({type: 'alert'}));
});
