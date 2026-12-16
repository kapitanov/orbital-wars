// Время отсчитывается от выхода на орбиту в 11:30:00.
const limit = 1800;
const scenarios = [
    {id: 'quiet', name: 'Тихая орбита', target: 'Сфера-1', stock: 4, defense: 0, remote: false, threats: []},
    {id: 'duel', name: 'Первая дуэль', target: 'Сфера-7', stock: 4, defense: 2, remote: true, threats: [360, 960]},
    {id: 'far-side', name: 'Обратная сторона', target: 'Зигзаг-3', stock: 4, defense: 2, remote: true, threats: [660, 1050], hidden: true},
    {id: 'evacuation', name: 'Эвакуация', target: 'Зигзаг-9', stock: 8, defense: 4, arkDefense: 2, remote: true, threats: [720, 960], hidden: true, escapeAt: 1200},
    {
        id: 'double', name: 'Двойная экспозиция', target: 'Параллакс-1 и Параллакс-2', stock: 4, defense: 0, threats: [],
        objective: 'Уничтожить обе станции',
        story: 'Каждая станция хранит полную копию лунного архива. В полдень уцелевшие станции передадут данные.',
        goals: [
            {name: 'Параллакс-1', slots: 1, end: limit},
            {name: 'Параллакс-2', slots: 1, end: limit},
        ],
    },
    {
        id: 'last-orbit', name: 'Последний виток', target: 'Гонец-4', stock: 3, defense: 0, threats: [],
        objective: 'Перехватить «Гонец-4»',
        story: 'Курьер забрал резервную копию архива. После подтверждения орбиты на карте появится точка ухода.',
        goals: [{name: 'Гонец-4', slots: 2, end: 1230, courier: true}],
    },
    {
        id: 'two-clocks', name: 'Разные часы', target: 'Гонец-8 и Перепись', stock: 5, defense: 0, threats: [], anonymous: true,
        objective: 'Остановить вывоз и передачу архива',
        story: 'Курьер уходит с копией. Станция может передать архив самостоятельно. Типы обоих контактов раскроются при подтверждении любого из них.',
        goals: [
            {name: 'Гонец-8', slots: 1, end: 1140, courier: true},
            {name: 'Перепись', slots: 2, end: limit},
        ],
    },
];
const flightSpeed = 30;
const incomingDuration = 180;
const missPercent = 15;
const defensePercent = 50;
const outcomeLabels = {
    wrongOrbit: 'Цель вне сектора',
    miss: 'Промах',
    intercepted: 'Сработала ПРО',
    disabled: 'Станция уничтожена',
};

// Условные игровые значения. Длительности и стоимость не рассчитываются по 3D-сцене.
const cues = [0.14, 0.78];
const routes = {
    А: {costs: [10, 5], lift: 12, seconds: 300},
    Б: {costs: [14, 7], lift: 22, seconds: 360},
    В: {costs: [16, 9], lift: 36, seconds: 390},
    Г: {costs: [12, 6], lift: 6, seconds: 330},
    Д: {costs: [13, 9], lift: 26, seconds: 375},
    Е: {costs: [20, 12], lift: 14, seconds: 450},
};

function routeCost(track) {
    return routes[track].costs.reduce((sum, value) => sum + value, 0);
}

// Шкала игровой диаграммы. Каждая группа содержит 32 варианта рисунка орбиты.
const cloudSize = 32;
const channels = [
    {name: 'Оптическое наблюдение', short: 'ОПТ', color: '#ffc071', seconds: 60, width: 16, slope: -.6},
    {name: 'Радионаблюдение', short: 'РД', color: '#7ebeff', seconds: 60, width: 22, slope: .8},
    {name: 'ИК-наблюдение', short: 'ИК', color: '#ed8aae', seconds: 60, width: 13, slope: .15},
    {name: 'Дальняя разведка', short: 'ДКР', color: '#b59bfd', seconds: 300, remote: true},
];

function observationBand(track, center, width, channel) {
    const left = Math.max(0, Math.min(cloudSize-width, center - Math.floor(width/2)));
    return {track, left, right: left+width, channel};
}

// Каждая следующая сводка только вырезает участки из оставшихся интервалов.
// Полосы одного отчёта внутри группы не пересекаются.
function splitClouds(track, readings) {
    if (!readings.length) { return []; }
    let sectors = [{left: 0, right: cloudSize, sources: []}];
    for (const report of readings) {
        const bands = report.clouds.filter(band => band.track === track);
        const refined = [];
        for (const sector of sectors) {
            for (const band of bands) {
                const left = Math.max(sector.left, band.left);
                const right = Math.min(sector.right, band.right);
                if (left >= right) { continue; }
                const local = sector.sources.find(source => source.tilts);
                if (local && band.tilts) {
                    for (let cell = left; cell < right; cell++) {
                        if (local.tilts[cell-local.left] !== band.tilts[cell-band.left]) { continue; }
                        refined.push({track, left: cell, right: cell+1, label: track+(cell+1),
                            width: 1, sources: [...sector.sources, band]});
                    }
                    continue;
                }
                const label = track + (left+1) + (right > left+1 ? '–' + right : '');
                refined.push({track, left, right, label, width: right-left, sources: [...sector.sources, band]});
            }
        }
        sectors = refined;
        if (!sectors.length) { break; }
    }
    return sectors;
}

// Границы берём из первой сводки, чтобы уточнение не возвращало проверенные деления.
function choicesInCloud(cloud, initial) {
    const choices = [];
    const size = initial.right - initial.left;
    for (let part = 0; part < 3; part++) {
        const left = Math.max(cloud.left, initial.left + Math.round(part*size/3));
        const right = Math.min(cloud.right, initial.left + Math.round((part+1)*size/3));
        if (right <= left) { continue; }
        const label = cloud.track + (left+1) + (right > left+1 ? '–' + right : '');
        choices.push({...cloud, left, right, label, width: right-left});
    }
    return choices;
}

function sectorRisk(sector) {
    return missPercent + Math.round((sector.width - 1) * .6);
}

function shuffled(items, random) {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
}

function stamp(seconds) {
    return new Date((41400 + Math.floor(seconds)) * 1000).toISOString().slice(11, 19);
}

function interval(seconds) {
    return new Date(Math.ceil(Math.max(0, seconds)) * 1000).toISOString().slice(11, 19);
}

class Mission {
    #orbit;
    #position;
    #remoteVersions;
    #remoteOffset;

    constructor(random = Math.random, scenario = scenarios[0]) {
        this.scenario = scenario;
        this.defense = scenario.defense;
        this.arkDefense = scenario.arkDefense ?? 0;
        this.enemyDefense = 2;
        this.enemyStock = scenario.threats.length;
        this.incoming = null;
        this.shipLost = false;
        this.reason = '';
        this.visible = !scenario.hidden;
        this.arkLost = false;
        this.deadline = scenario.escapeAt ?? limit;
        this.channels = channels.filter(channel => !channel.remote || scenario.remote);
        this.random = random;
        this.now = 0;
        this.phase = 'brief';
        this.events = [];
        this.log = [];
        this.orders = [];
        this.scenes = [];
        this.shipDeltaV = 120;
        this.craft = Array(scenario.stock).fill(25).map((deltaV, index) => ({
            id: String(index + 1).padStart(2, '0'),
            capacity: deltaV,
            deltaV,
        }));
        this.disabledAt = null;
        this.command = null;
        this.hiddenTracks = new Set();
        this.confirmed = null;
        this.remainingSectors = [];
        const keys = Object.keys(routes);
        const possible = keys.filter(key => this.reachable(key));
        this.#orbit = possible[Math.floor(random() * possible.length)];
        this.#position = 8 + Math.floor(random() * 16);
        this.sectors = [];
        this.selection = null;
        this.rotation = Math.round(random() * 360);
        this.inclination = 42 + Math.round(random() * 30);
        // Окна затенения — события сценария, независимые от поворота камеры.
        const shadow = 660 + Math.floor(random() * 120);
        // Размеры эллипсов в единицах сцены, без привязки к стоимости приказов.
        this.ellipses = ['home', ...keys].map(() => ({
            near: 174 + random() * 52,
            far: 327 + random() * 48,
            orientation: random() * 2 * Math.PI,
        }));
        this.goals = [];
        if (scenario.goals) {
            const definitions = scenario.anonymous ? shuffled(scenario.goals, random) : scenario.goals;
            const pool = shuffled(possible, random);
            this.goals = definitions.map((goal, i) => ({
                ...goal, track: pool[i], position: 8 + Math.floor(random()*16),
                code: 'К-0' + (i+1), symbol: i === 0 ? '○' : '◇',
                enemyDefense: goal.slots, exact: null, completedAt: null, failedAt: null,
            }));
            this.deadline = Math.min(...this.goals.map(goal => goal.end));
        } else if (!scenario.hidden) {
            this.schedule(shadow, 'shadow');
            this.schedule(shadow + 150, 'light');
        }
        if (scenario.escapeAt) {
            this.schedule(scenario.escapeAt, 'escape');
        }
        for (const at of scenario.threats) {
            this.schedule(at, 'warning');
            this.schedule(at + incomingDuration, 'threat');
        }
        this.readings = [];

        const alternatives = shuffled(keys.filter(key => key !== this.#orbit), random).filter(key => possible.includes(key));
        this.#remoteVersions = alternatives.slice(0, 2).map(track => ({
            track, center: Math.floor(random()*cloudSize),
        }));
        this.#remoteVersions.push({track: this.#orbit, center: this.#position});
        this.#remoteOffset = random() - .5;

        this.record('Навигатор', '«Иней» на орбите Луны · 250 км. Цель — «' + scenario.target + '».');
        if (scenario.escapeAt) {
            this.record('Ковчег', 'Старт с Луны. «Зигзаг-9» видит район старта. Выход в ' + stamp(this.deadline) + '.');
        }
        this.record('Наблюдение', scenario.hidden
            ? 'Станция за Луной. Запросите дальнюю разведку.'
            : 'Район поиска — Луна. Свежих наблюдений нет.');
    }

    record(source, text, warning = false) {
        this.log.unshift({time: stamp(this.now), source, text, warning});
    }

    schedule(at, kind, payload) {
        this.events.push({at, kind, payload});
        this.events.sort((a, b) => a.at - b.at);
    }

    start() {
        if (this.phase === 'brief') { this.phase = 'active'; }
    }

    get ready() {
        return this.phase === 'active' && !this.command;
    }

    get speed() {
        return this.command?.speed ?? 0;
    }

    beginCommand(key, seconds, screenSeconds) {
        this.command = {key, start: this.now, at: this.now + seconds, speed: seconds / screenSeconds};
    }

    get arkProgress() {
        return Math.min(1, this.now / this.deadline);
    }

    get arkDeltaV() {
        return Math.floor(this.arkProgress * 51);
    }

    escort() {
        if (!this.ready || !this.scenario.escapeAt) { return; }
        const remaining = this.deadline - this.now;
        this.beginCommand('escort', remaining, Math.min(15, remaining / flightSpeed));
        this.record('Экипаж', 'Сопровождаем «Ковчег» до выхода из опасной зоны.');
    }

    scan(channel) {
        if (!this.ready || !this.channels.includes(channel) || this.disabledAt !== null) { return; }
        this.beginCommand(channel, channel.seconds, 5);
        this.schedule(this.command.at, 'scan', channel);
        this.record('Экипаж', channel.name + ' · ответ в ' + stamp(this.command.at) + '.');
    }

    localCloud(track, position, channel) {
        const shift = Math.floor(this.random()*channel.width) - Math.floor((channel.width-1)/2);
        const band = observationBand(track, position+shift, channel.width, channel);
        band.tilts = Array.from({length: channel.width}, (_, i) =>
            channel.slope * (band.left+i-position));
        return band;
    }

    get identified() {
        return !this.scenario.anonymous || this.goals.some(goal => goal.exact);
    }

    goalFor(track) {
        return this.goals.find(goal => goal.track === track);
    }

    mapSector(track) {
        const active = this.selection ?? this.flights[0]?.sector ?? this.confirmed;
        if (active?.track === track) { return active; }
        if (!this.goals.length) { return null; }
        const options = this.sectors.filter(item => item.track === track);
        return options[Math.floor(options.length / 2)];
    }

    goalLabel(goal) {
        const id = goal.symbol + ' ' + goal.code;
        return this.identified ? id + ' · ' + goal.name : id;
    }

    observeGoals(channel) {
        const prior = this.readings.find(report => report.channel === channel);
        const active = this.goals.filter(goal => goal.completedAt === null);
        const clouds = active.map(goal => prior?.clouds.find(band => band.track === goal.track)
            ?? this.localCloud(goal.track, goal.position, channel));
        this.readings.push({channel, clouds, time: stamp(this.now)});
        this.updateOrbits();
        this.refreshSectors();
        const lines = active.map(goal => {
            const status = goal.exact ? 'Точная орбита ' + goal.exact.label : 'Облако ' + goal.track;
            return this.goalLabel(goal) + ' · ' + status;
        });
        this.record('Наблюдение', channel.short + ' · ' + stamp(this.now) + '<br>' + lines.join('<br>'));
    }

    receiveObservation(channel) {
        if (this.goals.length) {
            this.observeGoals(channel);
            return;
        }
        if (this.confirmed) {
            this.record('Наблюдение', 'Точная орбита ' + this.confirmed.label + ' уже подтверждена.');
            return;
        }
        if (!this.visible && !channel.remote) {
            this.record('Наблюдение', 'Луна закрывает сектор. Новых данных нет.', true);
            return;
        }
        const prior = this.readings.find(report => report.channel === channel);
        if (prior && !channel.remote) {
            this.readings.push({...prior, time: stamp(this.now)});
            this.record('Наблюдение', channel.short + ' · то же облако. Выберите другой бортовой прибор.');
            return;
        }

        let clouds;
        if (channel.remote) {
            clouds = this.#remoteClouds(channel, Boolean(prior));
        } else {
            const band = this.localCloud(this.#orbit, this.#position, channel);
            clouds = [band];
        }
        const groups = clouds.map(band => band.track);
        this.readings.push({channel, clouds, groups, time: stamp(this.now)});
        this.updateOrbits();
        this.refreshSectors();
        let message = 'Облако ' + groups[0] + ' · секторов ' + this.remainingSectors.length + '. Для уточнения смените прибор.';
        if (channel.remote) {
            message = 'Облаков в сводке · ' + clouds.length + '. ' + groups.join(', ');
        }
        if (this.confirmed) { message = 'Точная орбита ' + this.confirmed.label + ' подтверждена.'; }
        this.record('Наблюдение', channel.short + ' · ' + message);
    }

    #remoteClouds(channel, repeat) {
        this.#remoteVersions = this.#remoteVersions.filter(version =>
            this.reachable(version.track) &&
            (!repeat || this.remainingSectors.some(sector => sector.track === version.track)));
        if (repeat && this.#remoteVersions.length > 1) { this.#remoteVersions.shift(); }
        const width = [0, 1, 11, 19][this.#remoteVersions.length];
        return this.#remoteVersions.map(({track, center}) => {
            const shift = track === this.#orbit ? Math.round(this.#remoteOffset*(width-1)) : 0;
            return observationBand(track, center+shift, width, channel);
        }).sort((a,b) => a.track.localeCompare(b.track));
    }

    #confirmOrbit(sector) {
        this.confirmed = {
            track: this.#orbit, left: this.#position, right: this.#position + 1,
            width: 1, label: this.#orbit + (this.#position + 1), sources: sector.sources,
        };
        this.selection = this.confirmed;
        this.hiddenTracks.clear();
        this.remainingSectors = [this.confirmed];
    }

    reachable(track) {
        return this.availableCraft.some(unit => unit.deltaV >= routeCost(track));
    }

    updateOrbits() {
        if (this.confirmed) {
            this.remainingSectors = [this.confirmed];
        } else {
            const empty = this.orders.filter(order => order.outcome === 'wrongOrbit');
            const latest = new Map(this.readings.map(report => [report.channel, report]));
            this.remainingSectors = this.readings[0].clouds
                .filter(band => this.reachable(band.track) && !this.goalFor(band.track)?.completedAt)
                .flatMap(band => splitClouds(band.track, [...latest.values()])
                    .flatMap(cloud => choicesInCloud(cloud, band)))
                .filter(sector => !empty.some(order => order.track === sector.track &&
                    sector.left >= order.sector.left && sector.right <= order.sector.right));
            if (this.goals.length) {
                this.remainingSectors = this.goals.flatMap(goal => {
                    if (goal.completedAt !== null || !this.reachable(goal.track)) { return []; }
                    const choices = this.remainingSectors.filter(item => item.track === goal.track);
                    if (choices.length === 1 && choices[0].width === 1) { goal.exact = choices[0]; }
                    if (!goal.exact) { return choices; }
                    this.hiddenTracks.delete(goal.track);
                    return [goal.exact];
                });
                return;
            }
            const [first] = this.remainingSectors;
            if (!first) { return; }
            const oneCloud = this.remainingSectors.every(sector => sector.track === first.track);
            const remoteOnly = first.sources.every(source => source.channel.remote);
            const exact = this.remainingSectors.length === 1 && first.width === 1;
            if (exact || (remoteOnly && oneCloud)) { this.#confirmOrbit(first); }
        }
    }

    refreshSectors() {
        this.sectors = this.remainingSectors.filter(sector => !this.hiddenTracks.has(sector.track));
        if (!this.selection) { return; }
        const previous = this.selection;
        const children = this.sectors.filter(sector => sector.track === previous.track &&
            sector.left >= previous.left && sector.right <= previous.right);
        if (children.length === 1) {
            this.selection = children[0];
            return;
        }
        this.selection = null;
        const change = children.length ? ' разделён.' : ' исключён.';
        this.record('Навигатор', 'Сектор ' + previous.label + change + ' Выберите новый участок.', true);
    }

    get track() {
        return this.selection?.track ?? null;
    }

    selectSector(sector) {
        if (!this.ready || this.disabledAt !== null) { return; }
        if (sector === null || this.sectors.includes(sector)) { this.selection = sector; }
    }

    get candidates() {
        return [...new Set(this.sectors.map(sector => sector.track))];
    }

    protectedTrack(track) {
        return this.track === track || this.confirmed?.track === track || Boolean(this.goalFor(track)?.exact);
    }

    removeTrack(track) {
        if (!this.ready || this.protectedTrack(track)) { return false; }
        if (!this.candidates.includes(track)) { return false; }
        this.hiddenTracks.add(track);
        this.refreshSectors();
        return true;
    }

    restoreTracks() {
        if (!this.ready) { return; }
        this.hiddenTracks.clear();
        this.refreshSectors();
    }

    get eligibleCraft() {
        if (!this.track) { return []; }
        const cost = routeCost(this.track);
        return this.availableCraft.filter(unit => unit.deltaV >= cost);
    }

    get availableCraft() {
        return this.craft.filter(unit => !this.orders.some(order => order.craftId === unit.id));
    }

    get draft() {
        if (!this.track || !this.ready || this.disabledAt !== null) { return null; }
        const unit = this.eligibleCraft[0];
        if (!unit) { return null; }
        const cost = routeCost(this.track);
        const duration = routes[this.track].seconds;
        return {
            sector: this.selection, risk: sectorRisk(this.selection),
            track: this.track, craftId: unit.id, initial: unit.deltaV,
            cost, duration, at: this.now + duration, remaining: unit.deltaV - cost,
        };
    }

    issue() {
        const draft = this.draft;
        if (!draft || draft.remaining < 0) { return false; }
        const order = {
            ...draft,
            number: this.orders.length + 1,
            stage: 0,
            issuedAt: this.now,
        };
        this.beginCommand('flight', order.duration, order.duration / flightSpeed);
        this.orders.push(order);
        this.selection = null;
        this.record('Боевой пост', '№' + order.craftId + ' · сектор ' + order.sector.label + ' · исполнение в ' + stamp(order.at) + '.');
        this.schedule(order.at, 'execution', order);
        return true;
    }

    get incomingFlight() {
        if (!this.incoming || this.finished) { return null; }
        return {
            incoming: true,
            ark: Boolean(this.scenario.escapeAt),
            at: this.incoming,
            track: this.#orbit,
            issuedAt: this.incoming - incomingDuration,
            duration: incomingDuration,
        };
    }

    get flights() {
        return this.orders.filter(order => !order.completedAt);
    }

    updateFlight(order) {
        const unit = this.craft.find(item => item.id === order.craftId);
        while (order.stage < cues.length) {
            const at = order.issuedAt + cues[order.stage] * order.duration;
            if (this.now < at) { break; }
            unit.deltaV -= routes[order.track].costs[order.stage];
            order.stage++;
        }
    }

    resolve(event) {
        switch (event.kind) {
            case 'scan':
                this.command = null;
                this.receiveObservation(event.payload);
                break;
            case 'execution':
                this.completeFlight(event.payload);
                break;
            case 'shadow':
            case 'light':
                this.visible = event.kind === 'light';
                this.record('Навигатор', this.visible ? 'Сектор снова виден.' : 'Сектор за Луной на 150 секунд.');
                break;
            case 'escape':
                this.finish('«Ковчег» вышел в безопасную зону. Δv ' + this.arkDeltaV + ' м/с.', true);
                break;
            case 'warning':
                this.enemyStock--;
                this.incoming = event.at + incomingDuration;
                const target = this.scenario.escapeAt ? '«Ковчег» · РУ-22 «Сосна»' : '«Иней» · РУ-21 «Клён»';
                this.record('Тревога', '«' + this.scenario.target + '» атакует ' + target + ' · ' + stamp(this.incoming) + '.', true);
                break;
            case 'threat':
                this.resolveThreat();
                break;
        }
    }

    // Обе стороны используют одну таблицу случайных исходов настольного сценария.
    rollOutcome(defender, risk = missPercent, owner = this) {
        if (this.random() * 100 < risk) { return 'miss'; }
        if (owner[defender] > 0) {
            owner[defender]--;
            if (this.random() * 100 < defensePercent) { return 'intercepted'; }
            const scene = {incoming: defender !== 'enemyDefense', outcome: 'defenseMiss'};
            if (owner.courier) { scene.courier = true; }
            this.scenes.push(scene);
        }
        return 'disabled';
    }

    resolveThreat() {
        this.incoming = null;
        const defender = this.scenario.escapeAt ? 'arkDefense' : 'defense';
        const outcome = this.rollOutcome(defender);
        this.scenes.push({incoming: true, outcome});
        if (outcome === 'disabled') {
            if (this.scenario.escapeAt) {
                this.arkLost = true;
                this.finish('«Ковчег» уничтожен. Эвакуация сорвана.');
            } else {
                this.shipLost = true;
                this.finish('«Иней» уничтожен.');
            }
            return;
        }
        const text = outcome === 'miss' ? 'Противник промахнулся.' : '«Арба» отразила атаку.';
        const ship = this.scenario.escapeAt ? '«Ковчег»' : '«Иней»';
        this.record('Оборона', ship + ' · ' + text);
    }

    completeGoalFlight(order, goal) {
        if (order.sector.left <= goal.position && goal.position < order.sector.right) {
            order.outcome = this.rollOutcome('enemyDefense', order.risk, goal);
            goal.exact = {
                track: goal.track, left: goal.position, right: goal.position+1, width: 1,
                label: goal.track + (goal.position+1), sources: order.sector.sources,
            };
        }
        this.scenes.push({incoming: false, outcome: order.outcome, courier: Boolean(goal.courier)});
        const reference = '№' + order.craftId + ' · ' + this.goalLabel(goal);
        this.record('Телеметрия', reference + ' · полёт завершён.');
        if (order.outcome === 'disabled') {
            goal.completedAt = this.now;
            this.selection = null;
            this.record('Командование', reference + ' · связь потеряна.');
        } else if (goal.exact) {
            this.selection = goal.exact;
            this.record('Командование', reference + ' · ' + outcomeLabels[order.outcome] +
                '. Точная орбита ' + goal.exact.label + '.', true);
        } else {
            this.record('Командование', reference + ' · сектор ' + order.sector.label + ' пуст.', true);
        }
        this.updateOrbits();
        this.refreshSectors();
        const pending = this.goals.filter(item => item.completedAt === null);
        if (!pending.length) {
            this.finish('Все цели уничтожены. Архив не покинул Луну.', true);
            return;
        }
        this.deadline = Math.min(...pending.map(item => item.end));
        if (!this.availableCraft.length) {
            this.finish('Боекомплект исчерпан. Остались незавершённые задачи.');
        } else if (pending.some(item => !this.reachable(item.track))) {
            this.finish('Оставшимся аппаратам не хватает Δv.');
        }
    }

    expireGoals() {
        const expired = this.goals.filter(goal => goal.completedAt === null && goal.end <= this.now);
        for (const goal of expired) { goal.failedAt = this.now; }
        const courier = expired.find(goal => goal.courier);
        if (courier) {
            this.scenes.push({outcome: 'departure', name: courier.name});
            this.finish('«' + courier.name + '» покинул орбиту с архивом.');
        } else {
            this.finish('Архив передан. Источник — ' + expired.map(goal => goal.name).join(', ') + '.');
        }
    }

    completeFlight(order) {
        this.command = null;
        order.completedAt = this.now;
        order.outcome = 'wrongOrbit';
        if (this.goals.length) {
            this.completeGoalFlight(order, this.goalFor(order.track));
            return;
        }
        if (order.track === this.#orbit && order.sector.left <= this.#position && this.#position < order.sector.right) {
            order.outcome = this.rollOutcome('enemyDefense', order.risk);
            this.#confirmOrbit(order.sector);
        }
        this.updateOrbits();
        this.refreshSectors();
        this.scenes.push({incoming: false, outcome: order.outcome});
        const reference = '№' + order.craftId + ' · ';
        this.record('Телеметрия', reference + 'Полёт завершён. Связь прервана.');
        if (order.outcome === 'disabled') {
            this.disabledAt = this.now;
            const report = '«' + this.scenario.target + '» уничтожена в ' + stamp(this.now) + '.';
            if (this.scenario.escapeAt) {
                this.events = this.events.filter(event =>
                    event.kind === 'escape' || (event.kind === 'threat' && event.at === this.incoming)
                );
                this.enemyStock = 0;
                this.record('Командование', report + ' Продолжайте сопровождение «Ковчега».');
            } else {
                this.finish(report, true);
            }
            return;
        }
        let report = outcomeLabels[order.outcome] + '.';
        if (order.outcome === 'wrongOrbit') { report = 'Сектор ' + order.sector.label + ' пуст. Версия исключена.'; }
        if (this.confirmed) { report += ' Точная орбита ' + this.confirmed.label + ' подтверждена.'; }
        this.record('Командование', reference + report, true);
        const remaining = this.availableCraft;
        if (!remaining.length) {
            this.finish('Боекомплект исчерпан. Станция уцелела.');
        } else if (!this.remainingSectors.some(sector =>
            remaining.some(unit => unit.deltaV >= routeCost(sector.track)))) {
            this.finish('Запаса Δv оставшихся аппаратов не хватает для известных орбит.');
        }
    }

    finish(reason, won = false) {
        this.command = null;
        this.phase = won ? 'won' : 'lost';
        this.reason = reason;
        this.record('Командование', reason, this.phase === 'lost');
    }

    get revealedTrack() {
        return this.finished || this.confirmed ? this.#orbit : null;
    }

    get revealedPosition() {
        return this.finished || this.confirmed ? this.#orbit + (this.#position + 1) : null;
    }

    get finished() {
        return ['won','lost'].includes(this.phase);
    }

    get nextTime() {
        return Math.min(this.events[0]?.at ?? limit, this.deadline);
    }

    tick(elapsed) {
        if (!this.command) { return; }
        this.advance(elapsed * this.speed);
    }

    advance(seconds) {
        if (!this.command || this.phase !== 'active' || seconds < 0) { return; }
        // Даже длинный кадр не может списать больше времени, чем стоит приказ.
        const end = Math.min(this.now + seconds, this.command.at, limit);
        while (this.phase === 'active') {
            this.now = Math.min(end, this.nextTime);
            for (const order of this.flights) { this.updateFlight(order); }
            if (this.goals.length && this.now >= this.deadline) {
                this.expireGoals();
                return;
            }
            if (this.now >= limit) {
                this.finish('Срок истёк. Станция продолжает работу.');
                return;
            }
            if (this.events[0]?.at !== this.now) { return; }
            this.resolve(this.events.shift());
        }
    }
}

if (typeof module !== 'undefined') {
    module.exports = {Mission, stamp, limit, scenarios, channels, cues, routeCost, splitClouds, sectorRisk};
}
