// Последняя задача может закончиться раньше общего срока кампании.
function missionScore(game) {
    const scenario = game.scenario;
    const end = scenario.goals ? Math.max(...scenario.goals.map(goal => goal.end)) : game.deadline;
    const seconds = Math.max(0, Math.floor(end - game.now));
    const launches = game.orders.length;
    const ship = scenario.defense - game.defense;
    const ark = (scenario.arkDefense ?? 0) - game.arkDefense;
    const penalty = 100 * (launches + ship + ark);
    const base = 2000;
    const points = game.phase === 'won' ? base + seconds - penalty : 0;
    return {points, base, seconds, penalty, launches, ship, ark};
}

class Campaign {
    constructor(missions, storage = () => window.localStorage) {
        this.missions = missions;
        this.storage = storage;
        this.persistent = true;
        this.records = new Map();
        this.refresh();
    }

    key(scenario) {
        return 'orbital-wars.v1.best.' + scenario.id;
    }

    refresh() {
        try {
            const storage = this.storage();
            for (const scenario of this.missions) {
                const value = Number(storage.getItem(this.key(scenario)));
                if (Number.isSafeInteger(value) && value > this.best(scenario) && value <= 3800) {
                    this.records.set(scenario, value);
                }
            }
        } catch {
            this.persistent = false;
        }
    }

    best(scenario) {
        return this.records.get(scenario) ?? 0;
    }

    get completed() {
        const first = this.missions.findIndex(item => !this.best(item));
        return first === -1 ? this.missions.length : first;
    }

    get total() {
        return this.missions.slice(0, this.completed).reduce((sum, item) => sum + this.best(item), 0);
    }

    available(scenario) {
        const index = this.missions.indexOf(scenario);
        return index >= 0 && index <= this.completed;
    }

    record(game) {
        this.refresh();
        const score = missionScore(game);
        const scenario = game.scenario;
        const previous = this.best(scenario);
        if (this.available(scenario) && score.points > previous) {
            this.records.set(scenario, score.points);
            try {
                this.storage().setItem(this.key(scenario), String(score.points));
            } catch {
                this.persistent = false;
            }
        }
        return {...score, previous, best: this.best(scenario)};
    }
}

if (typeof module !== 'undefined') {
    module.exports = {Campaign, missionScore};
}
