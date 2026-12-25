type Listener<Payload> = (payload: Payload) => void;

export class Emitter<Events> {
    private readonly listeners = new Map<keyof Events, Set<Listener<never>>>();

    on<Name extends keyof Events> (name: Name, listener: Listener<Events[Name]>): () => void {
        let set = this.listeners.get(name);
        if (!set) {
            set = new Set();
            this.listeners.set(name, set);
        }
        set.add(listener);
        return () => {
            this.listeners.get(name)?.delete(listener);
        };
    }

    emit<Name extends keyof Events> (name: Name, payload: Events[Name]): void {
        for (const listener of Array.from(this.listeners.get(name) ?? [])) {
            (listener as Listener<Events[Name]>)(payload);
        }
    }

    clear (): void {
        this.listeners.clear();
    }
}
