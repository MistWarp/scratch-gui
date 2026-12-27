/**
 * JSON for a <script> in the packaged page. Text such as a project name must not be able to close the script.
 */
export const toInlineJSON = (value) => String(JSON.stringify(value)).replace(/</g, '\\u003c');

/**
 * A data: URL for an attribute or a style. Its type comes from the file, which can be an imported settings file.
 */
export const toInlineImage = (url) => {
  const dataStart = url.lastIndexOf(',');
  return /^data:[\w.+/;=-]*$/.test(url.slice(0, dataStart)) ? url : `data:;base64${url.slice(dataStart)}`;
};
