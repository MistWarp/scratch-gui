const SENDER = `registerProcessor('mw-send-sound', class extends AudioWorkletProcessor {
    constructor () {
        super();
        this.out = null;
        this.port.onmessage = ({data}) => {
            this.out = data;
        };
    }
    process ([channels]) {
        if (this.out && channels.length) this.out.postMessage(channels.map(channel => channel.slice()));
        return true;
    }
});`;

const RECEIVER = `registerProcessor('mw-receive-sound', class extends AudioWorkletProcessor {
    constructor () {
        super();
        this.waiting = [];
        this.isPlaying = false;
        this.port.onmessage = ({data}) => {
            data.onmessage = event => {
                this.waiting.push(event.data);
                if (this.waiting.length > 48) this.waiting.splice(0, this.waiting.length - 8);
                if (this.waiting.length >= 6) this.isPlaying = true;
            };
        };
    }
    process (_inputs, [output]) {
        const block = this.isPlaying ? this.waiting.shift() : null;
        if (!block) {
            this.isPlaying = false;
            return true;
        }
        output.forEach((channel, index) => channel.set(block[Math.min(index, block.length - 1)]));
        return true;
    }
});`;

const addWorklet = (context: AudioContext, code: string): Promise<void> => (
    context.audioWorklet.addModule(`data:text/javascript,${encodeURIComponent(code)}`)
);

export const sendSound = async (
    context: AudioContext, source: AudioNode, channels: number, port: MessagePort
): Promise<AudioWorkletNode> => {
    await addWorklet(context, SENDER);
    const node = new AudioWorkletNode(context, 'mw-send-sound', {
        channelCount: channels, channelCountMode: 'explicit', numberOfOutputs: 0
    });
    node.port.postMessage(port, [port]);
    source.connect(node);
    return node;
};

export const receiveSound = async (
    context: AudioContext, channels: number, port: MessagePort
): Promise<AudioWorkletNode> => {
    await addWorklet(context, RECEIVER);
    const node = new AudioWorkletNode(context, 'mw-receive-sound', {
        numberOfInputs: 0, outputChannelCount: [channels]
    });
    node.port.postMessage(port, [port]);
    return node;
};
