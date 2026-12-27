import {withoutViewKey} from '../player-frame';

const DIRECT_READ_WAIT = 15000;

type Timer = (milliseconds: number) => AbortSignal;
type AskPage = (address: string) => Promise<ArrayBuffer>;

const toDataURL = (source: string): string => `data:application/javascript,${encodeURIComponent(source)}`;

const stopAfter = (milliseconds: number): AbortSignal | null => {
    const {timeout} = AbortSignal as {timeout?: Timer};
    return timeout?.call(AbortSignal, milliseconds) ?? null;
};

const readDirectly = async (address: string): Promise<string> => {
    const response = await fetch(address, {credentials: 'omit', signal: stopAfter(DIRECT_READ_WAIT)});
    if (!response.ok) throw new Error(`The saved extension returned status ${String(response.status)}`);
    return response.text();
};

const readSaved = (address: string, askPage: AskPage | null): Promise<string> => {
    if (!askPage) return readDirectly(address);
    return askPage(withoutViewKey(address)).then(
        buffer => new TextDecoder().decode(buffer),
        () => readDirectly(address)
    );
};

const savedExtensionAddress = (address: string, askPage: AskPage | null): Promise<string> => (
    readSaved(address, askPage).then(toDataURL, () => withoutViewKey(address))
);

export {savedExtensionAddress};
