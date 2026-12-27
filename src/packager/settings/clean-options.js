const COLOR = /^#[0-9a-f]{6}$/i;

const CHOICES = [
  ['resizeMode', ['preserve-ratio', 'stretch', 'dynamic-resize']],
  ['loadingScreen.imageMode', ['normal', 'stretch']],
  ['cursor.type', ['auto', 'none', 'custom']],
  ['cloudVariables.mode', ['ws', 'local', '', 'custom']],
  ['app.windowMode', ['window', 'maximize', 'fullscreen']],
  ['app.escapeBehavior', ['unfullscreen-only', 'exit-only', 'unfullscreen-or-exit', 'nothing']],
  ['app.windowControls', ['default', 'frameless']],
  ['steamworks.onError', ['ignore', 'warning', 'error']]
];
const IMAGES = ['app.icon', 'cursor.custom', 'loadingScreen.image'];
const IMAGE_TYPE = /^(?:image\/[\w.+-]+)?$/;
const COLORS = [
  'appearance.background',
  'appearance.foreground',
  'appearance.accent',
  'monitors.variableColor',
  'monitors.listColor'
];

/**
 * Colors and choices are written into the packaged page as they are, and settings can come from a file somebody
 * else made. Anything the page itself could not have saved goes back to its default.
 */
const cleanOptions = (options, defaultOptions) => {
  const check = (path, isValid) => {
    const [name, ...groups] = path.split('.').reverse();
    const find = (object) => groups.reduceRight((group, key) => group[key], object);
    if (!isValid(find(options)[name])) {
      find(options)[name] = find(defaultOptions)[name];
    }
  };
  for (const path of COLORS) {
    check(path, (value) => typeof value === 'string' && COLOR.test(value));
  }
  for (const [path, choices] of CHOICES) {
    check(path, (value) => choices.includes(value));
  }
  for (const path of IMAGES) {
    check(path, (value) => value instanceof Blob && IMAGE_TYPE.test(value.type));
  }
  return options;
};

export default cleanOptions;
