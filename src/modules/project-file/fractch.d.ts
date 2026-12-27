declare module 'fractch' {
    export const filesToProject: (files: Map<string, Uint8Array>) => Promise<{
        projectJson: {meta?: Record<string, unknown>};
        assets: Map<string, Uint8Array>;
    }>;
}
