/**
 * Costume and sound indexes come from a list that also counts folders, so a shared
 * session must get them untouched instead of matched against the real list.
 */
const passListIndexes = (vm, method) => {
  const commands = vm.editingCommands;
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

/**
 * Move targets to where they are in the wanted order, using the VM's own reordering.
 * Return whether they all got there: a read-only guest can't move anything.
 */
const moveTargets = (vm, wanted, moved) => {
  const next = wanted[wanted.indexOf(moved[moved.length - 1]) + 1];
  for (const target of moved) {
    const from = vm.runtime.targets.indexOf(target);
    const others = vm.runtime.targets.filter((i) => i !== target);
    const to = next ? others.indexOf(next) : others.length;
    if (from === to) continue;
    vm.reorderTarget(from, to);
    if (vm.runtime.targets.indexOf(target) !== to) return false;
  }
  return true;
};

export { moveTargets, passListIndexes };
