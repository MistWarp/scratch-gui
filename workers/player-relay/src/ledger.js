export const FIRST_LEASE = 5;
export const LEASE_LIMIT = 40;
const REFUSAL_MS = 60 * 1000;
const ASKING_MS = 10 * 1000;
const WAIT_TRIES = 40;
const WAIT_MS = 25;

export const dayOf = now => Math.floor(now / 86400000);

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

    room (essential) {
        return this.limits.requests + (essential ? this.limits.essentialRequests : 0) - this.total;
    }

    addressShare (address) {
        return this.limits.perAddress - (this.addresses.get(address) || 0);
    }

    projectShare (project) {
        const {used, plays} = this.projects.get(project) || {used: 0, plays: 0};
        return this.limits.perProject + (plays * this.limits.perPlay) - used;
    }

    isNewPlay (project, address, play) {
        const plays = this.projects.get(project)?.players.get(address);
        return !plays || (!plays.has(play) && plays.size < this.limits.playsPerAddress);
    }

    countPlay (project, address, play) {
        if (!this.isNewPlay(project, address, play)) return;
        if (!this.projects.has(project)) this.projects.set(project, {used: 0, plays: 0, players: new Map()});
        const counted = this.projects.get(project);
        counted.players.set(address, (counted.players.get(address) || new Set()).add(play));
        counted.plays++;
    }

    take ({now, project, address, play, wanted, essential}) {
        this.open(dayOf(now));
        const room = this.room(essential);
        if (room <= 0) return {granted: 0, refusal: 'spent'};
        const addressShare = this.addressShare(address);
        if (addressShare <= 0) return {granted: 0, refusal: 'busy'};
        this.countPlay(project, address, play);
        const projectShare = essential ? Infinity : this.projectShare(project);
        const granted = Math.min(wanted, LEASE_LIMIT, room, addressShare, projectShare);
        if (granted <= 0) return {granted: 0, refusal: 'busy'};
        this.total += granted;
        this.addresses.set(address, (this.addresses.get(address) || 0) + granted);
        if (!essential) this.projects.get(project).used += granted;
        this.store.write(this.day, this.total);
        return {granted};
    }

    trouble ({now, project, address, play}) {
        this.open(dayOf(now));
        if (this.room(false) <= 0) return 'spent';
        const earned = this.isNewPlay(project, address, play) ? this.limits.perPlay : 0;
        return this.addressShare(address) <= 0 || this.projectShare(project) + earned <= 0 ? 'busy' : null;
    }
}

const pause = () => new Promise(resolve => {
    setTimeout(resolve, WAIT_MS);
});

const setWithin = (map, limit, key, value) => {
    if (map.size >= limit && !map.has(key)) map.clear();
    map.set(key, value);
};

export class Leases {
    constructor ({limit = 2000, wait = pause} = {}) {
        this.limit = limit;
        this.wait = wait;
        this.held = new Map();
        this.asking = new Map();
        this.refusals = new Map();
    }

    spend (key, day) {
        const held = this.held.get(key);
        if (!held || held.day !== day || held.left <= 0) return false;
        held.left--;
        return true;
    }

    isAsking (key, now) {
        return this.asking.has(key) && now - this.asking.get(key) < ASKING_MS;
    }

    refusal (keys, now) {
        for (const key of keys) {
            const refused = this.refusals.get(key);
            if (refused && refused.day === dayOf(now) && refused.until > now) return refused.reason;
        }
        return null;
    }

    async use ({kind, holder, now}, request) {
        const day = dayOf(now);
        const key = `${kind}:${holder}`;
        for (let tries = 0; this.isAsking(key, now) && tries < WAIT_TRIES; tries++) {
            if (this.spend(key, day)) return null;
            await this.wait();
        }
        if (this.spend(key, day)) return null;
        const known = this.refusal([kind, key], now);
        if (known) return known;

        const heldToday = () => {
            const held = this.held.get(key);
            return held && held.day === day ? held : {left: 0, size: 0};
        };
        const isAlone = !this.isAsking(key, now);
        const size = Math.min(LEASE_LIMIT, heldToday().size * 2) || FIRST_LEASE;
        if (isAlone) setWithin(this.asking, this.limit, key, now);
        try {
            const {granted, refusal} = await request(isAlone ? size : 1);
            if (!granted) {
                if (this.spend(key, day)) return null;
                const reason = refusal || 'spent';
                setWithin(this.refusals, this.limit, reason === 'spent' ? kind : key,
                    {day, reason, until: now + REFUSAL_MS});
                return reason;
            }
            const current = heldToday();
            setWithin(this.held, this.limit, key, {
                day,
                left: granted - 1 + current.left,
                size: isAlone ? size : current.size
            });
            return null;
        } finally {
            if (isAlone) this.asking.delete(key);
        }
    }
}
