const test = require('node:test');
const assert = require('node:assert/strict');
const {Mission, limit, scenarios, channels, cues, routeCost, splitClouds} = require('../site/mission.js');

function start(seed = .25, scenario = scenarios[0]) {
    const mission = new Mission(() => seed, scenario);
    mission.start();
    return mission;
}

function observe(seed = .25, scenario) {
    const mission = start(seed, scenario);
    mission.scan(channels[0]);
    mission.tick(5);
    return mission;
}

function observeRemote() {
    const mission = start(.25, scenarios[2]);
    mission.scan(remote);
    mission.tick(5);
    return mission;
}

function runScans(mission, count) {
    for (let i = 0; i < count; i++) {
        mission.scan(channels[0]);
        mission.tick(5);
    }
}

function selectGroup(mission, track) {
    const sectors = mission.sectors.filter(sector => sector.track === track);
    // Положения в тестовых вахтах с постоянными значениями .25, .5 и .75.
    const position = {Б: 12, В: 16, Г: 20}[track];
    const sector = sectors.find(item => item.left <= position && position < item.right);
    mission.selectSector(sector ?? sectors[0] ?? null);
}

function playFlight(mission, track) {
    selectGroup(mission, track);
    assert(mission.issue());
    mission.tick(15);
}

test('Время до принятия вахты не идёт', () => {
    const mission = new Mission();
    mission.advance(limit);
    mission.scan(channels[0]);
    assert.equal(mission.now, 0);
    assert.equal(mission.command, null);
});

test('У каждого сценария свой комплект, повторная вахта начинается с полным запасом', () => {
    for (const [index, scenario] of scenarios.entries()) {
        const mission = start(.25, scenario);
        assert.deepEqual(mission.craft.map(unit => unit.deltaV), Array([4,4,4,8,4,3,5][index]).fill(25));
        assert.equal(mission.defense, [0,2,2,4,0,0,0][index]);
        assert.equal(mission.arkDefense, [0,0,0,2,0,0,0][index]);
        assert.equal(mission.enemyStock, [0,2,2,2,0,0,0][index]);
        assert.equal(mission.enemyDefense, 2);
        assert.equal(mission.visible, index < 2 || index >= 4);
        assert.equal(mission.revealedTrack, null);
    }
});

test('До выбора известной орбиты приказ не расходует аппарат', () => {
    const mission = start();
    selectGroup(mission, 'Б');
    mission.scan(channels[0]);
    mission.advance(59);
    assert.deepEqual(mission.candidates, []);
    mission.advance(1);
    assert.equal(mission.candidates.length, 1);
    assert.equal(mission.issue(), false);
    selectGroup(mission, 'Б');
    selectGroup(mission, null);
    assert.equal(mission.issue(), false);
    assert.equal(mission.availableCraft.length, 4);
});

test('Любая пара разных бортовых приборов имеет одну общую орбиту независимо от порядка', () => {
    const local = channels.filter(channel => !channel.remote);
    for (const first of local) {
        for (const second of local) {
            if (first === second) { continue; }
            for (const seed of [0, .25, .5, .75, .99]) {
                const mission = start(seed);
                mission.scan(first);
                mission.tick(5);
                assert.equal(mission.sectors.length, 3);
                const firstCloud = mission.sectors[0];
                assert.equal(mission.sectors.reduce((sum, item) => sum + item.width, 0), first.width);
                mission.scan(first);
                mission.tick(5);
                assert.equal(mission.sectors[0], firstCloud);
                assert.equal(mission.confirmed, null);
                mission.scan(second);
                mission.tick(5);
                const [a, , b] = mission.readings;
                assert.equal(a.clouds.length, 1);
                assert.equal(b.clouds.length, 1);
                const common = splitClouds(firstCloud.track, [a,b]);
                assert.equal(common.length, 1);
                assert.equal(common[0].width, 1);
                assert.equal(common[0].label, mission.revealedPosition);
                assert.equal(mission.confirmed.label, mission.revealedPosition);
                assert.equal(mission.confirmed.sources.length, 2);
            }
        }
    }
});

test('В тени новых данных нет, видимость восстанавливается', () => {
    const mission = start();
    runScans(mission, 12);
    assert(!mission.visible);
    mission.scan(channels[0]);
    mission.tick(5);
    assert.equal(mission.readings.length, 11);
    runScans(mission, 1);
    assert(mission.visible);
    mission.scan(channels[2]);
    mission.tick(5);
    assert.equal(mission.readings.length, 13);
});

test('Скан блокирует остальные приказы на пять секунд и останавливает часы', () => {
    const mission = observe();
    selectGroup(mission, 'Б');
    mission.scan(channels[1]);
    mission.scan(channels[2]);
    mission.tick(4);
    assert.equal(mission.speed, 12);
    assert(!mission.issue());
    mission.tick(1.5);
    assert.equal(mission.now, 120);
    assert.equal(mission.speed, 0);
    assert.equal(mission.selection, mission.confirmed);
    assert.equal(mission.readings.length, 2);
});

test('Время удара зависит от дуги и не сдвигается в полёте при ускорении ×30', () => {
    const mission = observeRemote();
    for (const track of ['Г', 'Д']) {
        selectGroup(mission, track);
        const duration = mission.draft.duration;
        const before = mission.now;
        const arrival = mission.draft.at;
        assert.equal(arrival, before + duration);
        assert(mission.issue());
        mission.tick(duration / 30 - 1);
        assert.equal(mission.speed, 30);
        assert.equal(mission.now, arrival - 30);
        assert.equal(mission.command.at, arrival);
        assert.equal(mission.flights[0].at, arrival);
        assert(!mission.ready);
        mission.scan(channels[1]);
        mission.tick(1);
        assert.equal(mission.now, before + duration);
        assert.equal(mission.speed, 0);
        assert(mission.ready);
    }
    assert.equal(mission.readings.length, 1);
});

test('Выбранные и использованные дуги защищены. Скрытая возвращается со своей историей', () => {
    const mission = observe();
    selectGroup(mission, 'Б');
    assert(!mission.removeTrack('Б'));
    selectGroup(mission, null);
    assert(mission.removeTrack('Б'));
    selectGroup(mission, 'Б');
    assert.equal(mission.track, null);
    mission.scan(channels[0]);
    mission.tick(5);
    assert(!mission.candidates.includes('Б'));
    mission.restoreTracks();
    assert.equal(mission.sectors.find(sector => sector.track === 'Б').sources.length, 1);
    playFlight(mission, 'Б');
    assert(!mission.removeTrack('Б'));
});

test('Нулевой остаток разрешён. Боезапас разных слотов не суммируется', () => {
    const mission = observe(.5);
    selectGroup(mission, 'В');
    assert.equal(mission.draft.remaining, 0);
    mission.scan(channels[1]);
    mission.tick(5);
    const far = observe(.75);
    selectGroup(far, 'Е');
    assert(!far.candidates.includes('Е'));
    assert.equal(far.track, null);
    assert.equal(far.draft, null);
    assert(!far.issue());
    assert.equal(far.availableCraft.length, 4);
});

test('Слоты расходуются автоматически по порядку', () => {
    const mission = observe();
    selectGroup(mission, 'Б');
    const duration = mission.draft.duration;
    mission.issue();
    mission.advance(duration * cues[0] - 1);
    assert.equal(mission.craft[0].deltaV, 25);
    mission.advance(2);
    assert.equal(mission.craft[0].deltaV, 11);
    mission.advance(duration);
    assert.deepEqual(mission.craft.map(unit => unit.deltaV), [4,25,25,25]);
    selectGroup(mission, 'Б');
    assert.equal(mission.draft.craftId, '02');
    assert.equal(mission.shipDeltaV, 120);
});

test('Другая орбита и промах не расходуют оборону', () => {
    const mission = observeRemote();
    playFlight(mission, 'Г');
    mission.random = () => .1;
    playFlight(mission, 'Б');
    assert.deepEqual(mission.orders.map(order => order.outcome), ['wrongOrbit','miss']);
    assert.equal(mission.enemyDefense, 2);
});

test('Два отражённых события исчерпывают запас станции', () => {
    const mission = observe();
    for (let i = 0; i < 3; i++) { playFlight(mission, 'Б'); }
    assert.deepEqual(mission.orders.map(order => order.outcome), ['intercepted','intercepted','disabled']);
    assert.equal(mission.enemyDefense, 0);
    assert.equal(mission.phase, 'won');
    assert.equal(mission.log[0].source, 'Командование');
    assert.equal(mission.log[1].source, 'Телеметрия');
    assert.equal(mission.log[0].time, mission.log[1].time);
});

test('Порог автоматической обороны составляет 50 процентов', () => {
    for (const roll of [.499, .5]) {
        const mission = observe();
        mission.random = () => roll;
        playFlight(mission, 'Б');
        assert.equal(mission.enemyDefense, 1);
        assert.equal(mission.phase, roll < .5 ? 'active' : 'won');
    }
});

test('После последнего неудачного приказа поражение наступает сразу', () => {
    const mission = observe();
    mission.random = () => .1;
    for (let i = 0; i < 4; i++) { playFlight(mission, 'Б'); }
    assert(mission.now < limit);
    assert.equal(mission.phase, 'lost');
    assert.match(mission.reason, /Боекомплект/);
});

test('Недостижимость всех известных орбит завершает вахту', () => {
    const mission = observeRemote();
    for (const unit of mission.craft.slice(1)) { unit.deltaV = 1; }
    playFlight(mission, 'Г');
    assert.equal(mission.phase, 'lost');
    assert.match(mission.reason, /Δv/);
});

test('Дуэль показывает тревогу и автоматически расходует оба слота обороны', () => {
    const mission = start(.25, scenarios[1]);
    runScans(mission, 6);
    assert.equal(mission.incoming, 540);
    assert.equal(mission.enemyStock, 1);
    runScans(mission, 3);
    assert.equal(mission.incoming, null);
    assert.equal(mission.defense, 1);
    runScans(mission, 10);
    assert.equal(mission.defense, 0);
    assert.equal(mission.enemyStock, 0);
    assert(mission.ready);
});

test('Потеря корабля прерывает незавершённый приказ', () => {
    const mission = observe(.75, scenarios[1]);
    runScans(mission, 5);
    selectGroup(mission, 'Г');
    mission.issue();
    mission.tick(15);
    assert.equal(mission.phase, 'lost');
    assert(mission.shipLost);
    assert.equal(mission.now, 540);
    assert.equal(mission.command, null);
    assert.equal(mission.orders[0].outcome, undefined);
});

test('В дуэли можно победить, после победы события остановлены', () => {
    const mission = observe(.75, scenarios[1]);
    playFlight(mission, 'Г');
    mission.advance(limit);
    assert.equal(mission.phase, 'won');
    assert(!mission.shipLost);
    assert.equal(mission.now, 390);
});

test('Точное совпадение с полуднем означает поражение', () => {
    for (const margin of [0, 1]) {
        const mission = observe(.5);
        selectGroup(mission, 'В');
        runScans(mission, 22);
        selectGroup(mission, "В");
        mission.now = limit - mission.draft.duration - margin;
        mission.issue();
        mission.tick(15);
        assert.equal(mission.phase, margin ? 'won' : 'lost');
        assert.equal(mission.speed, 0);
    }
});

test('Ожидание и выбор орбиты не двигают время даже при активной тревоге', () => {
    const mission = start(.25, scenarios[1]);
    mission.tick(3600);
    mission.advance(limit);
    assert.equal(mission.now, 0);
    runScans(mission, 6);
    selectGroup(mission, 'Б');
    mission.tick(3600);
    assert.equal(mission.now, 360);
    assert.equal(mission.incoming, 540);
    assert.equal(mission.defense, 2);
    assert.equal(mission.draft.craftId, '01');
});

test('Длинный кадр не захватывает время после полёта', () => {
    const mission = observe(.25, scenarios[1]);
    selectGroup(mission, 'Б');
    assert(mission.issue());
    mission.tick(600);
    assert.equal(mission.now, 420);
    assert.equal(mission.incoming, 540);
    assert.equal(mission.speed, 0);
});

test('Два события в одном кадре сохраняют очерёдность сцен', () => {
    const mission = observe(.25, scenarios[1]);
    runScans(mission, 2);
    playFlight(mission, 'Б');
    assert.deepEqual(mission.scenes, [
        {incoming: true, outcome: 'intercepted'},
        {incoming: false, outcome: 'intercepted'},
    ]);
    assert.equal(mission.now, 540);
});

test('При потере корабля нет сцены незавершённого полёта', () => {
    const mission = observe(.75, scenarios[1]);
    runScans(mission, 5);
    playFlight(mission, 'Г');
    assert.deepEqual(mission.scenes, [
        {incoming: true, outcome: 'defenseMiss'},
        {incoming: true, outcome: 'disabled'},
    ]);
    assert(mission.finished);
});

test('Промах ПРО станции показывается только при расходе слота и до финала', () => {
    for (const stock of [0, 1]) {
        const mission = observe(.5);
        mission.enemyDefense = stock;
        playFlight(mission, 'В');
        const expected = stock ? ['defenseMiss', 'disabled'] : ['disabled'];
        assert.deepEqual(mission.scenes.map(scene => scene.outcome), expected);
        assert(mission.scenes.every(scene => !scene.incoming));
    }
});

test('Входящая сцена хранит момент старта и орбиту станции только в полёте', () => {
    const mission = start(.25, scenarios[1]);
    assert.equal(mission.incomingFlight, null);
    runScans(mission, 6);
    const flight = mission.incomingFlight;
    assert.equal(flight.issuedAt, mission.now);
    assert.equal(flight.at, mission.now + flight.duration);
    assert.equal(flight.track, 'Б');
    runScans(mission, 1);
    assert.deepEqual(mission.incomingFlight, flight);
    runScans(mission, 2);
    assert.equal(mission.incomingFlight, null);
});

function orbitalView(mission) {
    const fs = require('node:fs');
    const vm = require('node:vm');
    const source = ['mission.js', 'view.js', 'flight.js'].map(file => fs.readFileSync(require.resolve('../site/' + file), 'utf8')).join('\n');
    return vm.runInNewContext(source + `
        setMissionView();
        ({orbits: [home, ...Object.values(tracks)], displayedOrbit, orbitPoint, orbitalPhase, arkPoint, moonRadius, home, tracks, routeFrame, shipPhase, contactPhase});
    `, {mission});
}

test('Эллипсы замкнуты, Луна в фокусе, ближняя точка выше поверхности', () => {
    const mission = start();
    const {orbits, orbitPoint, moonRadius} = orbitalView(mission);
    const distance = (a, b) => Math.hypot(a.x-b.x, a.y-b.y, a.z-b.z);
    const moon = {x: 0, y: 0, z: 0};
    for (const [index, orbit] of orbits.entries()) {
        const {near, far, orientation} = mission.ellipses[index];
        const startPhase = orientation / (2 * Math.PI);
        const focus = orbitPoint(orbit, startPhase + .5, far - near);
        assert(near > moonRadius && far > near);
        assert(Math.abs(distance(orbitPoint(orbit, startPhase), moon) - near) < 1e-8);
        assert(distance(orbitPoint(orbit, 0), orbitPoint(orbit, 1)) < 1e-8);
        for (let i = 0; i < 36; i++) {
            const point = orbitPoint(orbit, i / 36);
            const sum = distance(point, moon) + distance(point, focus);
            assert(Math.abs(sum - near - far) < 1e-8);
        }
    }
});

test('На ближнем участке за одинаковое время модель проходит больший путь', () => {
    const {orbits, orbitPoint, orbitalPhase} = orbitalView(start(.95));
    for (const orbit of orbits) {
        const near = orbit.orientation / (2 * Math.PI);
        function travel(time) {
            const a = orbitPoint(orbit, orbitalPhase(orbit, time));
            const b = orbitPoint(orbit, orbitalPhase(orbit, time + .001));
            return Math.hypot(a.x-b.x, a.y-b.y, a.z-b.z);
        }
        assert(travel(near) > travel(near + .5));
    }
});

test('Положение модели меняется в полёте и совпадает с маркером в конце дуги', () => {
    const mission = observe(.25, scenarios[1]);
    runScans(mission, 5);
    selectGroup(mission, 'Б');
    const view = orbitalView(mission);
    for (const route of [mission.draft, mission.incomingFlight]) {
        const orbit = route.incoming ? view.home : view.displayedOrbit(route.track);
        const phase = route.incoming ? view.shipPhase : time => view.contactPhase(route.track, time);
        const first = view.orbitPoint(orbit, phase(mission.now));
        const last = view.orbitPoint(orbit, phase(mission.now + route.duration));
        const ghost = view.routeFrame(route, mission.now, 1).point;
        assert.notDeepEqual(first, last);
        assert(Math.hypot(last.x-ghost.x, last.y-ghost.y, last.z-ghost.z) < 1e-8);
    }
});

const remote = channels.find(channel => channel.remote);

test('Дальняя разведка доступна со второй вахты, за Луной работают только внешние сводки', () => {
    const first = start();
    first.scan(remote);
    assert(first.ready);
    for (const scenario of scenarios.slice(1,4)) {
        const mission = start(.25, scenario);
        if (scenario.hidden) {
            for (const channel of channels.filter(item => !item.remote)) {
                mission.scan(channel);
                mission.tick(5);
            }
            assert.deepEqual(mission.candidates, []);
        }
        mission.scan(remote);
        mission.advance(299);
        assert.equal(mission.readings.length, 0);
        mission.advance(1);
        assert.equal(mission.candidates.length, 3);
    }
});

test('Обратная сторона завершается уничтожением станции или потерей «Инея»', () => {
    const mission = start(.75, scenarios[2]);
    mission.scan(remote);
    mission.tick(5);
    playFlight(mission, 'Г');
    assert.equal(mission.phase, 'won');
    const lost = start(.75, scenarios[2]);
    runScans(lost, 14);
    assert(lost.shipLost);
    assert.equal(lost.phase, 'lost');
    assert(!lost.visible);
});

test('Выход «Ковчега» требует строго больше 50 м/с, станцию можно оставить целой', () => {
    const mission = start(.25, scenarios[3]);
    mission.escort();
    mission.advance(1199);
    assert.equal(mission.arkDeltaV, 50);
    assert(!mission.finished);
    assert.equal(mission.defense, 4);
    assert.equal(mission.arkDefense, 0);
    mission.advance(1);
    assert.equal(mission.arkDeltaV, 51);
    assert.equal(mission.phase, 'won');
    assert.equal(mission.disabledAt, null);
});

test('При провале эвакуации потерян «Ковчег», «Иней» цел', () => {
    const mission = start(.75, scenarios[3]);
    mission.escort();
    mission.tick(15);
    assert(mission.arkLost);
    assert(!mission.shipLost);
    assert.equal(mission.phase, 'lost');
    assert.equal(mission.now, 900);
    assert.equal(mission.defense, 4);
    assert.equal(mission.arkDefense, 1);
    assert.deepEqual(mission.scenes[0], {incoming: true, outcome: 'defenseMiss'});
});

test('После уничтожения станции переход продолжается, новых угроз нет', () => {
    const mission = start(.75, scenarios[3]);
    mission.scan(remote);
    mission.tick(5);
    playFlight(mission, 'Г');
    assert(mission.ready);
    assert.equal(mission.disabledAt, 630);
    assert.equal(mission.arkDefense, 2);
    mission.escort();
    mission.tick(15);
    assert.equal(mission.phase, 'won');
    assert.equal(mission.defense, 4);
});

test('Начавшееся событие сохраняется после уничтожения станции', () => {
    const mission = start(.75, scenarios[3]);
    runScans(mission, 2);
    mission.scan(remote);
    mission.tick(5);
    playFlight(mission, 'Г');
    assert.equal(mission.incoming, 900);
    const view = orbitalView(mission);
    const flight = mission.incomingFlight;
    const endpoint = view.routeFrame(flight, flight.issuedAt, 1).point;
    const ark = view.arkPoint(flight.at / mission.deadline);
    assert(Math.hypot(endpoint.x-ark.x, endpoint.y-ark.y, endpoint.z-ark.z) < 1e-8);
    mission.escort();
    mission.tick(15);
    assert(mission.arkLost);
    assert.equal(mission.phase, 'lost');
});

test('Сводки оставляют только общие участки, исключённые промежутки не возвращаются', () => {
    const reports = [[[0, 18]], [[4, 9], [15, 21]], [[0, 32]]].map(ranges => ({
        clouds: ranges.map(([left, right]) => ({track: 'А', left, right})),
    }));
    const sectors = splitClouds('А', reports);
    assert.deepEqual(sectors.map(s => [s.label, s.sources.length]), [
        ['А5–9', 3], ['А16–18', 3],
    ]);
    assert.deepEqual(splitClouds('А', [...reports, {clouds: []}]), []);
});

test('Дальняя разведка удаляет ровно одно облако и сужает остальные до точной орбиты', () => {
    for (const seed of [0, .25, .5, .75, .99]) {
        const mission = start(seed, scenarios[2]);
        mission.random = () => .25;
        for (const count of [3, 2, 1]) {
            const previous = mission.sectors;
            mission.scan(remote);
            mission.tick(5);
            assert.equal(mission.candidates.length, count);
            assert.equal(mission.readings.at(-1).clouds.length, count);
            for (const sector of mission.sectors) {
                if (count === 3) { continue; }
                const parent = previous.find(item => item.track === sector.track &&
                    sector.left >= item.left && sector.right <= item.right);
                assert(parent && parent.width >= sector.width);
                assert(sector.left >= parent.left && sector.right <= parent.right);
            }
        }
        const exact = mission.confirmed;
        assert.equal(exact.width, 1);
        assert.equal(exact.label, mission.revealedPosition);
        mission.scan(remote);
        mission.tick(5);
        assert.equal(mission.confirmed, exact);
        assert.equal(mission.readings.length, 3);
    }
});

test('Уточнения из разных источников не возвращают исключённые деления', () => {
    for (let seed = 1; seed <= 40; seed++) {
        let state = seed;
        const mission = new Mission(() => {
            state = state * 16807 % 2147483647;
            return state / 2147483647;
        }, scenarios[1]);
        mission.start();
        let previous = null;
        for (let i = 0; i < 12; i++) {
            mission.receiveObservation(channels[i % channels.length]);
            assert(mission.sectors.length > 0);
            if (previous) {
                for (const next of mission.sectors) {
                    assert(previous.some(s => s.track === next.track && next.left >= s.left && next.right <= s.right));
                }
            }
            previous = mission.sectors;
        }
    }
});

test('После исключения выбранного облака дальняя разведка не выбирает другую версию автоматически', () => {
    const mission = observeRemote();
    selectGroup(mission, 'Д');
    mission.scan(remote);
    mission.tick(5);
    assert(!mission.candidates.includes('Д'));
    assert.equal(mission.selection, null);
    assert.equal(mission.candidates.length, 2);
});

test('Для одной и той же группы ширина выбранной области влияет на игровой бросок', () => {
    for (const precise of [false, true]) {
        const mission = observe();
        if (precise) {
            mission.scan(channels[1]);
            mission.tick(5);
        }
        mission.random = () => .16;
        playFlight(mission, 'Б');
        assert.equal(mission.orders[0].outcome, precise ? 'intercepted' : 'miss');
    }
});

test('Недостижимые группы отбрасываются до отображения и при расходе последнего подходящего слота', () => {
    const mission = observeRemote();
    for (const unit of mission.craft.slice(1)) { unit.deltaV = 21; }
    assert(mission.candidates.includes('Д'));
    playFlight(mission, 'Г');
    assert.deepEqual(mission.candidates, ['Б', 'Г']);
    assert(!mission.reachable('Д'));
    runScans(mission, 1);
    assert.deepEqual(mission.candidates, ['Б', 'Г']);
    assert(!mission.remainingSectors.some(sector => sector.track === 'Д'));
});

test('Проверенный пустой сектор не возвращается при следующем дальнем запросе', () => {
    const mission = observeRemote();
    playFlight(mission, 'Г');
    assert.equal(mission.orders[0].outcome, 'wrongOrbit');
    assert.equal(mission.candidates.length, 3);
    const empty = mission.orders[0].sector;
    assert.equal(mission.sectors.filter(s => s.track === 'Г').length, 2);
    mission.scan(remote);
    mission.tick(5);
    assert.equal(mission.candidates.length, 2);
    assert(!mission.sectors.some(s => s.track === empty.track && s.left < empty.right && s.right > empty.left));
});

test('Промах и отражение подтверждают точную орбиту, повторный обзор не добавляет версий', () => {
    for (const roll of [.1, .25]) {
        const mission = observe();
        mission.random = () => roll;
        playFlight(mission, 'Б');
        assert.equal(mission.orders[0].outcome, roll === .1 ? 'miss' : 'intercepted');
        assert.equal(mission.revealedPosition, 'Б13');
        assert.equal(mission.confirmed.width, 1);
        assert.equal(mission.draft.sector.label, 'Б13');
        assert.deepEqual(mission.sectors, [mission.confirmed]);
        mission.selectSector(null);
        assert(!mission.removeTrack('Б'));
        runScans(mission, 1);
        assert.deepEqual(mission.sectors, [mission.confirmed]);
    }
});

test('Три выбора внутри облака дают разные орбиты, пустая часть исчезает отдельно', () => {
    const mission = observe();
    const view = orbitalView(mission);
    const variants = mission.sectors.map(sector => {
        mission.selectSector(sector);
        return view.displayedOrbit(sector.track).angle;
    });
    assert.equal(new Set(variants).size, 3);
    const empty = mission.sectors[0];
    mission.selectSector(empty);
    assert(mission.issue());
    mission.tick(15);
    assert.equal(mission.orders[0].outcome, 'wrongOrbit');
    assert.equal(mission.sectors.length, 2);
    runScans(mission, 1);
    assert.equal(mission.sectors.length, 2);
    assert(mission.sectors.every(item => item.left >= empty.right));
    mission.scan(channels[1]);
    mission.tick(5);
    assert.equal(mission.confirmed.label, 'Б13');
});

function confirmContacts(index) {
    const game = observe(.75, scenarios[index]);
    game.scan(channels[1]);
    game.tick(5);
    return game;
}

function resolveSector(game, sector) {
    game.selectSector(sector);
    assert(game.issue());
    game.tick(15);
}

test('Общий обзор за минуту даёт два независимых облака и не меняется при повторе', () => {
    const game = observe(.25, scenarios[4]);
    assert.equal(game.now, 60);
    assert.equal(game.candidates.length, 2);
    assert.equal(game.sectors.length, 6);
    game.selectSector(game.sectors[0]);
    runScans(game, 1);
    assert.deepEqual(game.readings[0].clouds, game.readings[1].clouds);
    assert.equal(game.sectors.length, 6);
    game.scan(channels[2]);
    game.tick(5);
    assert.equal(game.sectors.length, 2);
    assert(game.goals.every(goal => goal.exact && game.mapSector(goal.track) === goal.exact));
});

test('Пустой сектор исключается только у проверенного контакта', () => {
    const game = observe(.75, scenarios[4]);
    const [first, second] = game.goals;
    const empty = game.sectors.find(item => item.track === first.track &&
        (first.position < item.left || first.position >= item.right));
    resolveSector(game, empty);
    assert.equal(game.orders[0].outcome, 'wrongOrbit');
    assert.equal(game.sectors.length, 5);
    assert.equal(game.sectors.filter(item => item.track === second.track).length, 3);
    assert.equal(first.enemyDefense, 1);
});

test('Общий запас уменьшается, состояние второго контакта сохраняется', () => {
    const game = confirmContacts(4);
    const [first, second] = game.goals;
    game.random = () => .25;
    resolveSector(game, first.exact);
    assert.equal(first.enemyDefense, 0);
    assert.equal(second.enemyDefense, 1);
    resolveSector(game, first.exact);
    assert.equal(game.selection, null);
    assert.deepEqual(game.sectors, [second.exact]);
    assert.equal(game.availableCraft.length, 2);
    game.random = () => .75;
    resolveSector(game, second.exact);
    assert.equal(game.phase, 'won');
});

test('Уход курьера имеет приоритет при совпадении времени до секунды', () => {
    const game = confirmContacts(5);
    const [goal] = game.goals;
    game.selectSector(goal.exact);
    game.now = goal.end - game.draft.duration;
    assert(game.issue());
    game.tick(15);
    assert.equal(game.phase, 'lost');
    assert.equal(goal.failedAt, 1230);
    assert.equal(goal.completedAt, null);
    assert.equal(game.scenes.at(-1).outcome, 'departure');
});

test('Опознание по исключению сохраняет неопределённость второго контакта', () => {
    const game = observe(.75, scenarios[6]);
    const [first, second] = game.goals;
    assert.equal(game.identified, false);
    assert(!game.goalLabel(second).includes(second.name));
    resolveSector(game, game.sectors.find(item => item.track === first.track &&
        item.left <= first.position && first.position < item.right));
    assert(game.goalLabel(second).includes(second.name));
    assert.equal(second.exact, null);
    assert.equal(game.sectors.length, 3);
});

test('Разные часы допускают оба порядка выполнения задач', () => {
    for (const courierFirst of [true, false]) {
        const game = confirmContacts(6);
        const first = game.goals.find(goal => Boolean(goal.courier) === courierFirst);
        const second = game.goals.find(goal => goal !== first);
        resolveSector(game, first.exact);
        assert.equal(game.deadline, second.end);
        resolveSector(game, second.exact);
        assert.equal(game.phase, 'won');
    }
});

test('После уничтожения курьера передача в полдень завершает игру', () => {
    const game = confirmContacts(6);
    resolveSector(game, game.goals.find(goal => goal.courier).exact);
    runScans(game, 30);
    assert.equal(game.now, limit);
    assert.equal(game.phase, 'lost');
    assert.match(game.reason, /Архив передан/);
});
