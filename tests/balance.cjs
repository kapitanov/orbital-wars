// Проверка миссий 5–7 через игровые приказы. Запуск из корня — node tests/balance.cjs
const {Mission, channels, scenarios} = require('../site/mission.js');
const assert = require('node:assert/strict');

const trials = 100_000;

function play(scenario, extraScans, random) {
    const game = new Mission(random, scenario);
    game.start();
    for (let i = 0; i < extraScans+2; i++) {
        game.scan(channels[i === 1 ? 1 : 0]);
        game.tick(5);
    }
    const goals = [...game.goals].sort((a,b) => a.end-b.end);
    for (const goal of goals) {
        assert(goal.exact);
        while (!game.finished && goal.completedAt === null) {
            game.selectSector(goal.exact);
            assert(game.issue());
            game.tick(15);
        }
    }
    assert(game.finished);
    return game.phase === 'won';
}

function simulate(scenario, extraScans) {
    let seed = 20261216;
    function random() {
        seed = seed * 16807 % 2147483647;
        return seed / 2147483647;
    }
    let wins = 0;
    for (let i = 0; i < trials; i++) {
        if (play(scenario, extraScans, random)) { wins++; }
    }
    return wins / trials;
}

for (const scenario of scenarios.filter(item => item.goals)) {
    const rates = [0, 1, 2].map(extra => simulate(scenario, extra));
    console.log(scenario.name, rates.map(rate => (100*rate).toFixed(1) + '%').join(' / '));
    assert(rates.every(rate => rate >= .6));
}
