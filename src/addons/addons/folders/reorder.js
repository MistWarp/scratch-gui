/**
 * Replace the VM's own reordering. The VM captures its editing methods when it is
 * created, so replacing them on its prototype has no effect. The indexes come from a
 * list that also counts folders, so a shared session must get them untouched.
 */
const replaceReorder = (vm, method, reorder) => {
  const commands = vm.editingCommands;
  if (reorder) commands.originals[method] = reorder;
  vm[method] = (...args) => {
    if (!commands.handler) return commands.originals[method].apply(vm, args);
    let result;
    try {
      result = Promise.resolve(commands.handler({ method, args, targetId: null }));
    } catch (error) {
      result = Promise.reject(error);
    }
    result.catch((error) => vm.emit("EDIT_COMMAND_ERROR", error));
    return true;
  };
};

export { replaceReorder };
