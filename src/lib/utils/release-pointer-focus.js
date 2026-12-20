const isKeyboardClick = event => event.type === 'click' && event.detail === 0;

const releasePointerFocus = event => {
    if (isKeyboardClick(event)) return;
    const target = event.target;
    const control = target && typeof target.closest === 'function' ?
        target.closest('button, a[href], [role="button"]') :
        null;
    if (!control || !event.currentTarget.contains(control)) return;
    if (control.ownerDocument.activeElement === control) control.blur();
};

export default releasePointerFocus;
