export const LEASE_LIMIT = 16;

export const dayOf = now => Math.floor(now / 86400000);

const addTo = (counts, key, amount) => counts.set(key, (counts.get(key) || 0) + amount);

export class Ledger {
    constructor (store, limits) {
        this.store = store;
        this.limits = limits;
        this.day = null;
        this.total = 0;
        this.projects = new Map();
        this.addresses = new Map();
    }

    open (day) {
        if (this.day === day) return;
        this.day = day;
        this.total = this.store.read(day);
        this.projects.clear();
        this.addresses.clear();
    }

    take ({now, project, address, wanted, essential}) {
        this.open(dayOf(now));
        const {requests, essentialRequests, perProject, perAddress} = this.limits;
        const room = requests + (essential ? essentialRequests : 0) - this.total;
        if (room <= 0) return {granted: 0, refusal: 'spent'};
        const shares = [
            perProject - (this.projects.get(project) || 0),
            perAddress - (this.addresses.get(address) || 0)
        ];
        const granted = Math.min(wanted, LEASE_LIMIT, room, ...shares);
        if (granted <= 0) return {granted: 0, refusal: 'busy'};
        this.total += granted;
        addTo(this.projects, project, granted);
        addTo(this.addresses, address, granted);
        this.store.write(this.day, this.total);
        return {granted};
    }

    spent (now) {
        this.open(dayOf(now));
        return this.total >= this.limits.requests;
    }
}

export class Leases {
    constructor (limit = 2000) {
        this.limit = limit;
        this.held = new Map();
    }

    async use (key, now, request) {
        const day = dayOf(now);
        const held = this.held.get(key);
        if (held && held.day === day && held.left > 0) {
            held.left--;
            return null;
        }
        const wanted = held && held.day === day ? Math.min(LEASE_LIMIT, held.size * 2) : 1;
        const {granted, refusal} = await request(wanted);
        if (!granted) return refusal || 'spent';
        const current = this.held.get(key);
        const left = granted - 1 + (current && current.day === day ? current.left : 0);
        if (this.held.size >= this.limit) this.held.clear();
        this.held.set(key, {day, left, size: wanted});
        return null;
    }
}
