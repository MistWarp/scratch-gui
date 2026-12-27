import {isTooLong} from '../collab-protocol';
import {
    applyEdits, createState, createTouched, hashOf, mergeTouched, openProject, revertChange, toSnapshot,
    touchEverything, type Change, type Edit, type ProjectSnapshot, type ProjectState, type Touched
} from '../collab-document';

export interface Commit {
    seq: number;
    by: string;
    n: number;
    edits: Edit[];
    hash: string;
}

export interface PendingEdits {
    n: number;
    tooLong: boolean;
    edits: Edit[];
}

interface Pending extends PendingEdits {
    change: Change;
}

export class Replica {
    state: ProjectState;
    seq = 0;
    private pending: Pending[] = [];
    private counter = 0;

    constructor (snapshot?: ProjectSnapshot, seq = 0) {
        this.state = snapshot ? openProject(snapshot) : createState();
        this.seq = seq;
    }

    open (snapshot: ProjectSnapshot): void {
        this.load(toSnapshot(openProject(snapshot)), this.seq, Infinity);
    }

    get waiting (): PendingEdits[] {
        return this.pending.map(({n, edits, tooLong}) => ({n, edits, tooLong}));
    }

    submit (made: Edit[]): Touched {
        const text = JSON.stringify(made);
        const edits = JSON.parse(text) as Edit[];
        const change = applyEdits(this.state, edits);
        this.pending.push({n: ++this.counter, tooLong: isTooLong(text), edits, change});
        return change.touched;
    }

    load (snapshot: ProjectSnapshot, seq: number, acknowledged = 0): Touched {
        const touched = touchEverything(this.state);
        this.state = createState(snapshot);
        this.seq = seq;
        this.pending = this.pending.filter(({n}) => n > acknowledged);
        this.replay(touched);
        return touchEverything(this.state, touched);
    }

    get lastMade (): number {
        return this.counter;
    }

    settle (upTo: number, seq: number): void {
        this.pending = this.pending.filter(({n}) => n > upTo);
        this.seq = seq;
    }

    acknowledge (n: number, seq: number, hash: string): boolean {
        if (this.pending[0]?.n !== n) return true;
        this.pending.shift();
        this.seq = seq;
        return this.pending.length > 0 || hashOf(this.state) === hash;
    }

    receive (commit: Commit, acknowledged = 0): {matches: boolean; touched: Touched} {
        const touched = createTouched();
        this.rollback(touched);
        this.pending = this.pending.filter(({n}) => n > acknowledged);
        mergeTouched(touched, applyEdits(this.state, commit.edits).touched);
        this.seq = commit.seq;
        const matches = hashOf(this.state) === commit.hash;
        this.replay(touched);
        return {matches, touched};
    }

    refuse (n: number): Touched {
        const touched = createTouched();
        this.rollback(touched);
        this.pending = this.pending.filter(item => item.n !== n);
        this.replay(touched);
        return touched;
    }

    private rollback (touched: Touched): void {
        for (const item of this.pending.slice().reverse()) {
            mergeTouched(touched, item.change.touched);
            revertChange(item.change);
        }
    }

    private replay (touched: Touched): void {
        for (const item of this.pending) {
            item.change = applyEdits(this.state, item.edits);
            mergeTouched(touched, item.change.touched);
        }
    }
}
