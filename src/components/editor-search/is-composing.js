const COMPOSING_KEY_CODE = 229;

const isComposing = event => event.nativeEvent.isComposing || event.keyCode === COMPOSING_KEY_CODE;

export default isComposing;
