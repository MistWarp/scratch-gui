export const validBranchName = (name: unknown): name is string => (
    typeof name === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,99}$/.test(name) &&
    !name.includes('..') && name.split('/').every(part =>
        part !== '' && !part.startsWith('.') && !part.endsWith('.') && !part.endsWith('.lock'))
);

export const availableBranchName = (name: string, branches: string[]): boolean => (
    validBranchName(name) && !branches.some(branch =>
        name === branch || name.startsWith(`${branch}/`) || branch.startsWith(`${name}/`))
);
