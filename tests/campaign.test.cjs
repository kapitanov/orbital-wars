const test = require('node:test');
const assert = require('node:assert/strict');
const {Campaign, missionScore} = require('../site/campaign.js');
const {Mission, scenarios} = require('../site/mission.js');

function memoryStorage() {
    const data = new Map();
    return {
        getItem(key) { return data.get(key) ?? null; },
        setItem(key, value) { data.set(key, value); },
    };
}

function victory(index, time = 600) {
    const game = new Mission(() => .5, scenarios[index]);
    game.now = time;
    game.finish('Задача выполнена', true);
    return game;
}

test('Восстановление после каждой победы открывает ровно одну следующую миссию', () => {
    const storage = memoryStorage();
    let campaign = new Campaign(scenarios, () => storage);
    let total = 0;
    for (const [index, scenario] of scenarios.entries()) {
        assert.deepEqual(scenarios.filter(item => campaign.available(item)), scenarios.slice(0,index+1));
        const game = victory(index);
        total += campaign.record(game).points;
        campaign = new Campaign(scenarios, () => storage);
        assert.equal(campaign.completed, index+1);
        assert.equal(campaign.total, total);
        assert.equal(campaign.best(scenario), missionScore(game).points);
    }
    assert(scenarios.every(item => campaign.available(item)));
});

test('Поражение, повторный показ итогов и худший результат не изменяют рекорд', () => {
    const store = memoryStorage();
    const campaign = new Campaign(scenarios, () => store);
    const loss = new Mission();
    loss.finish('Срок истёк');
    assert.equal(campaign.record(loss).points, 0);
    assert.equal(campaign.completed, 0);
    campaign.record(victory(1));
    assert.equal(campaign.best(scenarios[1]), 0);
    campaign.record(victory(0));
    campaign.record(victory(0));
    campaign.record(victory(0, 900));
    campaign.record(loss);
    assert.equal(campaign.total, 3200);
    const better = campaign.record(victory(0, 500));
    assert.equal(better.previous, 3200);
    assert.equal(new Campaign(scenarios, () => store).total, 3300);
});

test('Расход учитывает оба вида аппаратов и оба корабля, исключая противника', () => {
    const game = victory(3, 1200);
    game.orders.push({}, {});
    game.defense--;
    game.arkDefense -= 2;
    game.enemyDefense = 0;
    const score = missionScore(game);
    assert.equal(score.seconds, 0);
    assert.equal(score.penalty, 500);
    assert.equal(score.points, 1500);
});

test('В «Разных часах» общий срок не зависит от порядка задач', () => {
    const game = victory(6, 750);
    for (const goal of game.goals) {
        game.deadline = goal.end;
        assert.equal(missionScore(game).seconds, 1050);
    }
    assert.equal(missionScore(victory(5, 750)).seconds, 480);
});

test('Недоступное хранилище и отказ при записи сохраняют прогресс в памяти', () => {
    function blocked() { throw new Error('Storage unavailable'); }
    for (const access of [blocked, () => ({getItem: () => null, setItem: blocked})]) {
        const campaign = new Campaign(scenarios, access);
        campaign.record(victory(0));
        campaign.refresh();
        assert.equal(campaign.persistent, false);
        assert.equal(campaign.completed, 1);
    }
});

test('Повреждённая запись не открывает следующие миссии', () => {
    const store = memoryStorage();
    const campaign = new Campaign(scenarios, () => store);
    for (const invalid of ['-1', 'NaN', 'Infinity', '0.5', '9999']) {
        store.setItem(campaign.key(scenarios[0]), invalid);
        campaign.refresh();
        assert.equal(campaign.completed, 0);
    }
});
