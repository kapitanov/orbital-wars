const el = id => document.getElementById(id);
const campaign = new Campaign(scenarios);
let finalScore = null;
let mission = new Mission();
let paused = false;
let sound = false;
let audioContext;
let lastFrame = performance.now();



function chime(frequency = 680) {
    if (!sound) { return; }
    const tone = audioContext.createOscillator();
    const volume = audioContext.createGain();
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(.055, audioContext.currentTime);
    volume.gain.exponentialRampToValueAtTime(.001, audioContext.currentTime + .22);
    tone.connect(volume).connect(audioContext.destination);
    tone.start();
    tone.stop(audioContext.currentTime + .23);
}

function canAct() {
    return !playingScene() && mission.phase === 'active' && !paused && !el('modal').open;
}

function canOrder() {
    return canAct() && mission.ready;
}

function bindSector(control, sector) {
    control.onclick = () => {
        if (!canOrder()) { return; }
        mission.selectSector(mission.selection === sector ? null : sector);
        chime();
        render();
    };
    function highlight(active) {
        for (const node of document.querySelectorAll('[data-sector="' + sector.label + '"]')) {
            node.classList.toggle('highlighted', active);
        }
        showSectorInfo(active ? sector : mission.selection);
    }
    control.dataset.sector = sector.label;
    control.onmouseenter = () => highlight(true);
    control.onmouseleave = () => highlight(false);
    control.onfocus = () => highlight(true);
    control.onblur = () => highlight(false);
}

function showSectorInfo(sector) {
    const info = el('sectorInfo');
    if (mission.confirmed) {
        const status = mission.disabledAt === null ? 'Точная орбита' : 'Станция уничтожена';
        info.textContent = status + ' · ' + mission.confirmed.label;
        return;
    }
    if (!sector) {
        const total = mission.readings[0]?.clouds.reduce((sum, band) => sum + band.right-band.left, 0);
        const remaining = mission.remainingSectors.reduce((sum, item) => sum + item.width, 0);
        info.textContent = 'Осталось ' + remaining + ' из ' + total + ' делений';
        return;
    }
    const channels = [...new Set(sector.sources.map(source => source.channel.short))];
    info.textContent = sector.label + ' · ' + sector.width + ' дел. · ' + channels.join(' + ');
}

function renderSector(sector, band, chart, labels) {
    const active = mission.selection ?? mission.flights[0]?.sector;
    const selected = sector === active;
    const button = document.createElement('button');
    button.className = 'slice';
    button.disabled = !canOrder() || mission.disabledAt !== null;
    button.setAttribute('aria-pressed', String(selected));
    button.title = 'Сектор ' + sector.label + ' · ширина ' + sector.width;
    button.setAttribute('aria-label', button.title);
    const label = button.cloneNode();
    button.dataset.range = sector.label;
    label.className = 'sectorLabel';
    label.textContent = sector.label;
    labels.append(label);
    bindSector(label, sector);

    const span = band.right-band.left;
    button.style.left = (sector.left-band.left)/span*100 + '%';
    button.style.width = sector.width/span*100 + '%';
    for (const channel of new Set(sector.sources.map(source => source.channel))) {
        const stripe = document.createElement('span');
        stripe.style.backgroundColor = channel.color;
        button.append(stripe);
    }
    chart.append(button);
    bindSector(button, sector);
    drawCloud(sector, selected);
}

function drawCloud(sector, selected) {
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    group.classList.add('cloud');
    group.classList.toggle('chosen', selected);
    group.classList.toggle('exact', sector === mission.confirmed || sector === mission.goalFor(sector.track)?.exact);
    group.style.setProperty('--tint', sector.sources[0].channel.color);
    group.style.setProperty('--density', Math.min(.48, .13 + sector.sources.length*.055));
    for (let cell = sector.left; cell < sector.right; cell++) {
        const path = document.createElementNS(group.namespaceURI, 'path');
        path.setAttribute('stroke', sector.sources[(cell-sector.left)%sector.sources.length].channel.color);
        path.dataset.cell = cell + .5;
        group.append(path);
    }
    const center = document.createElementNS(group.namespaceURI, 'path');
    center.dataset.cell = (sector.left+sector.right)/2;
    center.classList.add('axis');
    group.append(center);
    group.dataset.track = sector.track;
    bindSector(group, sector);
    el('hypotheses').append(group);
}

function renderContacts() {
    el('hypotheses').replaceChildren();
    el('contacts').replaceChildren();
    const options = el('options');
    options.replaceChildren();
    const active = mission.selection ?? mission.flights[0]?.sector;
    el('goalCards').replaceChildren();
    for (const goal of mission.goals) {
        if (!mission.readings.length) { break; }
        const card = document.createElement('div');
        card.classList.toggle('active', goal.track === active?.track);
        let status = goal.exact ? goal.exact.label + ' · точно' : 'Облако ' + goal.track;
        if (goal.completedAt !== null) { status = 'Связь потеряна'; }
        if (goal.failedAt !== null) { status = goal.courier ? 'Покинул орбиту' : 'Архив передан'; }
        card.innerHTML = '<span>' + mission.goalLabel(goal) + '</span><span>' + status + '</span>';
        el('goalCards').append(card);
    }
    if (mission.confirmed) {
        const exact = document.createElement('button');
        exact.className = 'sectorLabel';
        exact.textContent = mission.scenario.target + ' · ' + mission.confirmed.label;
        exact.disabled = !canOrder() || mission.disabledAt !== null;
        exact.setAttribute('aria-pressed', String(Boolean(active)));
        bindSector(exact, mission.confirmed);
        options.append(exact);
        drawCloud(mission.confirmed, Boolean(active));
    } else if (mission.readings.length) {
        const chart = document.createElement('div');
        chart.className = 'sectorChart';
        const labels = document.createElement('div');
        labels.className = 'sectorLabels';
        options.append(chart, labels);
        for (const band of mission.readings[0].clouds) {
            const key = band.track;
            if (!mission.remainingSectors.some(sector => sector.track === key)) { continue; }
            const group = document.createElement('div');
            group.className = 'orbitItem';
            const remove = document.createElement('button');
            remove.className = 'removeTrack';
            const locked = mission.protectedTrack(key);
            remove.disabled = locked || !canOrder() || mission.hiddenTracks.has(key);
            const goal = mission.goalFor(key);
            remove.textContent = goal ? goal.symbol + ' ' + goal.code : key;
            if (!remove.disabled) { remove.textContent += ' ×'; }
            remove.title = 'Скрыть группу ' + key;
            if (locked) { remove.title = 'Выбранную или использованную группу скрыть нельзя'; }
            remove.onclick = () => { if (mission.removeTrack(key)) { render(); } };
            const scale = document.createElement('div');
            scale.className = 'scale';
            for (const sector of mission.sectors) {
                if (sector.track === key) { renderSector(sector, goal?.exact ?? band, scale, labels); }
            }
            group.append(remove, scale);
            chart.append(group);
        }
        if (mission.remainingSectors.some(sector => mission.hiddenTracks.has(sector.track))) {
            const restore = document.createElement('button');
            restore.className = 'sectorLabel';
            restore.textContent = 'Показать скрытые';
            restore.disabled = !canOrder();
            restore.onclick = () => { mission.restoreTracks(); render(); };
            labels.append(restore);
        }
    }
    const markers = mission.goals.length
        ? mission.goals.map(goal => mission.mapSector(goal.track))
        : [active ?? mission.confirmed];
    for (const marked of markers.filter(Boolean)) {
        const goal = mission.goalFor(marked.track);
        const marker = document.createElement('button');
        marker.dataset.track = marked.track;
        marker.className = 'marker contact';
        marker.classList.toggle('confirmed', !goal || Boolean(goal.exact) || marked === active);
        marker.disabled = !canOrder();
        const prefix = goal ? goal.symbol + ' ' + goal.code + ' · ' : '';
        marker.innerHTML = '<span>' + prefix + marked.label + '</span>';
        bindSector(marker, marked);
        el('contacts').append(marker);
        const chosen = el('hypotheses').querySelector('.chosen');
        if (chosen) { el('hypotheses').append(chosen); }
    }
    if (!options.childElementCount) {
        options.textContent = mission.scenario.hidden ? 'Запросите дальнюю разведку.' : 'Для поиска запустите любой обзор.';
    }
    el('sectorInfo').hidden = !mission.readings.length;
    showSectorInfo(active);
    el('count').textContent = active ? active.label : 'Нет выбора';
    el('sweep').hidden = !channels.includes(mission.command?.key);
    el('sweep').style.animationPlayState = paused || el('modal').open ? 'paused' : 'running';
}

function renderLog(entries) {
    return entries.map(item => {
        const kind = item.warning ? 'entry warning' : 'entry';
        return '<div class="' + kind + '"><time>' + item.time + '</time><b>' + item.source +
            '</b><span>' + item.text + '</span></div>';
    }).join('');
}

function createJobs() {
    for (const channel of channels) {
        const {name, seconds} = channel;
        const button = document.createElement('button');
        button.className = 'job';
        button.style.setProperty('--source', channel.color);
        button.innerHTML = '<span>' + name + '</span><small></small>';
        button.onclick = () => {
            if (!canOrder()) { return; }
            mission.scan(channel);
            lastFrame = performance.now();
            chime();
            render();
        };
        el('jobs').append(button);
        jobControls.set(channel, {button, seconds});
    }
}

function updateJobs() {
    el('escort').hidden = !mission.scenario.escapeAt;
    el('escort').disabled = !canOrder();
    for (const [channel, control] of jobControls) {
        const {button, seconds} = control;
        const job = mission.command;
        const busy = job?.key === channel;
        button.hidden = !mission.channels.includes(channel) || mission.disabledAt !== null;
        button.disabled = !canOrder();
        button.classList.toggle('working', busy);
        const value = busy ? Math.ceil((job.at - mission.now) / job.speed) : seconds;
        const label = button.lastElementChild;
        const text = busy ? 'Ещё ' + value + ' с' : value + ' с';
        if (label.textContent !== text) { label.textContent = text; }
        button.style.setProperty('--done', busy ? (mission.now - job.start) / seconds * 100 + '%' : '0%');
    }
}

function renderSlot(unit) {
    const order = mission.orders.find(item => item.craftId === unit.id);
    const slot = document.createElement('span');
    slot.className = 'slot';
    let status = 'На борту';
    if (order) {
        if (order.outcome || mission.finished) {
            slot.classList.add('spent');
            status = outcomeLabels[order.outcome] ?? 'Полёт прерван';
        } else {
            slot.classList.add('flying');
            status = 'В полёте · Δv ' + unit.deltaV + ' м/с';
        }
    }
    slot.title = '№' + unit.id + ' · ' + status;
    slot.setAttribute('role', 'img');
    slot.setAttribute('aria-label', slot.title);
    slot.innerHTML = '<svg viewBox="0 0 16 24" aria-hidden="true"><path d="M8 2L11 8V15L14 20L8 18L2 20L5 15V8Z"/></svg>';
    return slot;
}

function renderInventory() {
    el('carrier').textContent = 'Иней · ' + mission.shipDeltaV + ' м/с';
    el('stock').textContent = mission.availableCraft.length + ' / ' + mission.craft.length;
    const inventory = el('craft');
    inventory.replaceChildren();
    const groups = new Map();
    for (const unit of mission.craft) {
        if (!groups.has(unit.capacity)) { groups.set(unit.capacity, []); }
        groups.get(unit.capacity).push(unit);
    }
    for (const [capacity, units] of groups) {
        const row = document.createElement('div');
        row.className = 'stockRow';
        row.innerHTML = '<span>РУ-21 «Клён»<small>Δv ' + capacity + ' м/с</small></span>';
        row.append(...units.map(renderSlot));
        inventory.append(row);
    }
    if (mission.scenario.defense) {
        inventory.append(defenseRow(mission.defense, mission.scenario.defense));
    }
    if (mission.scenario.arkDefense) {
        el('arkDefense').replaceChildren(defenseRow(mission.arkDefense, mission.scenario.arkDefense));
    } else {
        el('arkDefense').replaceChildren();
    }
}

function defenseRow(remaining, capacity) {
    const defense = document.createElement('div');
    defense.className = 'stockRow';
    defense.innerHTML = '<span>РУ-31 «Арба»<small>Авто · ' + remaining + ' из ' + capacity + '</small></span>';
    for (let i = 0; i < capacity; i++) {
        const slot = document.createElement('span');
        slot.className = i < remaining ? 'slot' : 'slot spent';
        slot.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 2L21 6V12Q20 18 12 22Q4 18 3 12V6Z"/></svg>';
        defense.append(slot);
    }
    return defense;
}

function renderBudget() {
    renderInventory();
    const draft = mission.draft;
    const launch = el('launch');
    launch.disabled = !canOrder() || !draft || draft.remaining < 0;
    launch.textContent = 'Пуск';
    let estimate = mission.confirmed ? 'Выберите подтверждённую орбиту.' : 'Первое облако делится на три сектора. Выберите сектор на диаграмме или карте.';
    if (mission.track && mission.ready && !draft && mission.availableCraft.length) {
        const capacity = Math.max(...mission.availableCraft.map(unit => unit.deltaV));
        estimate = 'Не хватает Δv · ' + (routeCost(mission.track) - capacity) + ' м/с';
    }
    if (!mission.availableCraft.length) { estimate = 'Все аппараты израсходованы.'; }
    if (draft) {
        launch.textContent = 'Пуск ' + draft.sector.label + ' · удар в ' + stamp(draft.at);
        estimate = 'Δv ' + draft.cost + ' м/с · промах ' + draft.risk + '%';
        if (!mission.confirmed && !mission.goalFor(draft.track)?.exact) { estimate += ' при верном секторе'; }
        const goal = mission.goalFor(draft.track);
        if (goal) {
            const end = mission.identified ? goal.end : mission.deadline;
            const margin = end - draft.at;
            estimate += margin > 0 ? ' · запас ' + interval(margin) : ' · опоздание ' + interval(-margin);
            if (margin === 0) { estimate = 'Срок наступит одновременно с ударом. Задача будет провалена.'; }
            if (end > mission.deadline && draft.at >= mission.deadline) { estimate += ' · курьер уйдёт раньше'; }
        } else if (draft.at >= mission.deadline) {
            estimate = mission.scenario.escapeAt ? '«Ковчег» выйдет из зоны раньше удара.' : 'До срока уже не успеть.';
        }
    }
    if (mission.disabledAt !== null) { estimate = 'Станция уничтожена. Сопровождайте «Ковчег» до выхода.'; }
    if (mission.command) { estimate = 'Следующий приказ доступен после завершения текущего.'; }
    if (mission.command?.key === 'flight') {
        launch.textContent = 'Удар в ' + stamp(mission.command.at);
    }
    if (paused) { estimate = 'Пауза · для продолжения нажмите пробел.'; }
    if (mission.finished) {
        launch.textContent = 'Итоги вахты';
        launch.disabled = false;
        estimate = mission.log[0].text;
    }
    el('estimate').textContent = estimate;
    el('estimate').classList.toggle('shortfall', Boolean(mission.track && mission.ready && !draft));
}

function updateTime() {
    el('deadline').textContent = stamp(mission.deadline);
    if (mission.goals.length) {
        const pending = mission.goals.find(goal => goal.end === mission.deadline && goal.completedAt === null);
        el('dueLabel').textContent = pending?.courier ? 'До ухода' : 'До передачи';
        if (!pending) { el('dueLabel').textContent = 'Запас времени'; }
    }
    if (mission.scenario.anonymous) {
        const timers = [...mission.goals].sort((a,b) => a.end-b.end);
        el('goalTimers').innerHTML = timers.map(goal => {
            const sign = mission.identified ? goal.symbol + ' ' : '';
            const title = goal.courier ? 'Уход курьера' : 'Передача станции';
            let time = interval(goal.end-mission.now);
            if (goal.completedAt !== null) { time = 'Выполнено'; }
            if (goal.failedAt !== null) { time = 'Срок истёк'; }
            return '<div>' + sign + title + ' <strong>' + time + '</strong></div>';
        }).join('');
    }
    el('clock').textContent = stamp(mission.now);
    el('remaining').textContent = interval(mission.deadline - mission.now);
    if (mission.scenario.escapeAt) {
        el('arkProgress').value = mission.arkProgress * 51;
        el('arkStatus').textContent = 'Δv ' + mission.arkDeltaV + ' м/с';
        let distance = 'До безопасной зоны · ' + (51 - mission.arkDeltaV) + ' м/с';
        if (mission.arkLost) { distance = 'Корабль потерян'; }
        if (mission.arkDeltaV > 50) { distance = 'В безопасной зоне'; }
        el('arkDistance').textContent = distance;
    }
    const flying = mission.command?.key === 'flight';
    const flight = flying ? mission.command : mission.draft;
    const arrival = flight?.at ?? mission.now + 300;
    el('remaining').style.color = arrival >= mission.deadline ? 'var(--orange)' : '';
    if (flight) {
        const duration = interval(arrival - mission.now).slice(3);
        const label = flying ? 'До удара ' : 'Полёт ';
        el('cost').textContent = label + duration + ' · ' + stamp(arrival);
    }
    const threat = el('threat');
    threat.hidden = !mission.incoming || mission.finished;
    if (!threat.hidden) {
        threat.textContent = (mission.scenario.escapeAt ? '«Ковчег» под атакой в ' : 'Атака в ') + stamp(mission.incoming) + ' · через ' + interval(mission.incoming - mission.now).slice(3);
    }
    if (mission.command && !paused) {
        const left = Math.ceil((mission.command.at - mission.now) / mission.speed);
        el('running').textContent = 'ЕЩЁ ' + left + ' С';
    }
    updateJobs();
    showOrbits();
}

function render() {
    const active = mission.phase === 'active';
    const command = mission.command;
    el('running').textContent = active ? 'ПЛАНИРОВАНИЕ' : 'ОЖИДАНИЕ';
    if (paused) { el('running').textContent = 'ПАУЗА'; }
    if (mission.finished) { el('running').textContent = 'ОТБОЙ'; }

    let cost = 'Часы остановлены';
    if (command) {
        cost = 'Цена приказа · ' + interval(command.at - command.start);
    } else if (mission.finished) {
        cost = 'Потрачено · ' + interval(mission.now);
    }
    el('cost').textContent = cost;
    el('toggle').hidden = !command;
    el('toggle').disabled = !command;
    el('toggle').querySelector('use').setAttribute('href', paused ? '#play' : '#pause');
    el('toggle').title = paused ? 'Продолжить' : 'Пауза';
    el('toggle').setAttribute('aria-label', el('toggle').title);
    el('sector').hidden = mission.visible || mission.finished || Boolean(mission.confirmed);
    el('sector').textContent = mission.scenario.remote
        ? 'За Луной работает дальняя разведка.' : 'Сектор за Луной. Данных пока нет.';
    const entries = el('entries');
    if (entries.childElementCount !== mission.log.length || mission.phase === 'brief') {
        entries.innerHTML = renderLog(mission.log);
        entries.scrollTop = 0;
    }
    for (const [channel, control] of jobControls) {
        const seen = mission.readings.some(report => report.channel === channel);
        let hint = 'Одно облако. Для уточнения нужен другой бортовой прибор.';
        if (seen) { hint = 'Повтор даст то же облако.'; }
        if (channel.remote) { hint = 'Три облака, затем два, затем точная орбита.'; }
        if (mission.confirmed) { hint = 'Орбита уже подтверждена.'; }
        control.button.title = hint;
        control.button.classList.toggle('observed', seen && !channel.remote);
    }
    const report = mission.log.find(item =>
        ['Командование', 'Наблюдение', 'Тревога', 'Оборона'].includes(item.source)
    );
    el('report').innerHTML = renderLog([report]);
    el('status').textContent = 'Сводок · ' + mission.readings.length;
    renderContacts();
    renderBudget();
    updateTime();
}

function openPanel(title, html, kind = '') {
    el('modal').className = kind;
    el('contents').innerHTML = '<h2 id="modalTitle">' + title + '</h2>' + html;
    el('close').textContent = 'Вернуться';
    el('modal').showModal();
    el('modal').scrollTop = 0;
    el('sweep').style.animationPlayState = 'paused';
}

function showScenario() {
    const number = scenarios.indexOf(mission.scenario) + 1;
    document.title = 'Orbital Wars — ' + mission.scenario.name;
    el('scenarioLabel').textContent = 'Миссия 0' + number + ' / ' + mission.scenario.name;
    const escort = Boolean(mission.scenario.escapeAt);
    el('objective').textContent = escort ? 'Защитить «Ковчег»' : 'Уничтожить станцию «' + mission.scenario.target + '»';
    if (mission.scenario.objective) { el('objective').textContent = mission.scenario.objective; }
    el('deadline').parentElement.hidden = Boolean(mission.scenario.anonymous);
    el('goalTimers').replaceChildren();
    el('dueLabel').textContent = escort ? 'До выхода' : 'До срока';
    el('evacuation').hidden = !escort;
    el('craft').classList.toggle('expanded', mission.craft.length > 5);
    setMissionView();
}

function saveNotice() {
    if (campaign.persistent) { return ''; }
    return '<p class="saveWarning" role="alert">Хранилище недоступно. Новые рекорды действуют только до перезагрузки.</p>';
}

function campaignMenu() {
    campaign.refresh();
    const completed = campaign.completed;
    const complete = completed === scenarios.length;
    const rows = scenarios.map((scenario, index) => {
        const locked = !campaign.available(scenario);
        const best = campaign.best(scenario);
        let status = 'Начать →';
        if (locked) { status = 'Закрыто'; }
        else if (best) { status = '✓ ' + best + ' очк.'; }
        return `<button data-scenario="${index}" ${locked ? 'disabled' : ''} class="${best ? 'passed' : ''}">
            <span>0${index+1}</span><b>${scenario.name}</b><span>${status}</span>
        </button>`;
    }).join('');
    document.title = 'Orbital Wars — Кампания';
    openPanel('Кампания', `
        <div class="campaignGrid">
            <section class="campaignCover">
                <div class="identity"><svg><use href="#brand"/></svg>ORBITAL <b>WARS</b></div>
                <div class="lunarArt" aria-hidden="true"><i></i><i></i></div>
                <div class="campaignStats">
                    <div class="eyebrow">${complete ? 'Кампания пройдена' : 'Общий счёт'}</div>
                    <strong>${campaign.total}</strong>
                    <div class="progress">${scenarios.map((_, i) => '<i class="' + (i < completed ? 'done' : '') + '"></i>').join('')}</div>
                    Пройдено миссий · ${completed} из ${scenarios.length}
                </div>
            </section>
            <section class="campaignList">
                <h1>Лунная кампания</h1>
                <p class="note">${completed ? 'Перепройдите миссию, чтобы улучшить рекорд.' : 'Победа открывает следующую миссию.'}</p>
                ${rows}
                ${saveNotice()}
                <details><summary>Как начисляются очки</summary>
                <p class="note">Победа даёт 2 000 очков. Каждая оставшаяся секунда добавляет одно очко.
                Каждый потраченный РУ-21 и РУ-31 «Инея» и «Ковчега» стоит 100 очков.
                В общий счёт входит лучший результат каждой миссии.</p></details>
            </section>
        </div>`, 'campaign');
    for (const button of document.querySelectorAll('[data-scenario]')) {
        button.onclick = () => reset(scenarios[Number(button.dataset.scenario)]);
    }
    const current = Math.min(completed, scenarios.length-1);
    document.querySelector('[data-scenario="' + current + '"]').focus({preventScroll:true});
}

function briefing() {
    const selected = mission.scenario;
    let situation = 'Станция не ведёт ответный огонь. На её борту две противоракеты РУ-31.';
    let objective = 'Уничтожьте станцию <b>«' + selected.target + '»</b> до <strong>12:00:00</strong> и сохраните «Иней».';
    let equipment = 'РУ-21 «Клён» · Δv 25 м/с.';
    if (selected.defense) {
        situation = 'Станция вооружена двумя РУ-21 и защищена двумя РУ-31. «Иней» под угрозой.';
        equipment += ' РУ-31 «Арба» работают автоматически.';
    }
    if (selected.hidden) {
        equipment = 'Станция за Луной. Запросите дальнюю разведку за 300 бортовых секунд. Ромб отмечает выбранный сектор.';
    }
    if (selected.escapeAt) {
        objective = 'Сохраните «Ковчег» до <strong>' + stamp(mission.deadline) + '</strong>, когда его Δv превысит 50 м/с.';
        situation = '«Зигзаг-9» видит место старта. Две РУ-22 угрожают только «Ковчегу». У «Ковчега» свои две РУ-31. Четыре РУ-31 «Инея» защищают только «Иней». Можно завершить переход без уничтожения станции.';
    }
    if (selected.goals) {
        situation = selected.story;
        objective = selected.goals.map(goal =>
            'Уничтожьте «' + goal.name + '» до <strong>' + stamp(goal.end) + '</strong> (' + goal.slots + ' × РУ-31).'
        ).join('<br>');
        equipment = selected.goals.length === 2 ? 'Один обзор охватывает обе цели. Боекомплект общий.' : 'Учитывайте время полёта до цели.';
    }
    openPanel('Миссия 0' + (scenarios.indexOf(selected)+1) + ' / Брифинг', `
        <button id="backMenu">← Кампания</button>
        <div class="dossier">
            <div><h1>${selected.name}</h1><p>«Иней» · Луна · 250 км</p></div>
            <canvas id="portrait" width="640" height="320" aria-label="Станция ${selected.target}"></canvas>
        </div>
        <p>${objective}</p>
        <p>${situation}</p>
        <div class="facts"><div>Начало<b>11:30:00</b></div><div>Боекомплект<b>${selected.stock} × РУ-21</b></div><div>Оборона<b>${selected.defense ? selected.defense + ' × РУ-31' : 'Нет'}</b></div></div>
        <p>${equipment}</p>
        <p class="note">Бортовые часы идут только при исполнении приказов. ${selected.hidden ? 'Дальняя разведка покажет три облака, затем два, затем точную орбиту.' : 'Два разных бортовых прибора подтверждают точную орбиту. Повтор того же обзора не даёт уточнений.'} В каждом облаке три сектора. Выберите участок шкалы или его подпись.</p>`, 'briefing');
    const portrait = el('portrait');
    const orientation = attitude(.45,.44,-.16);
    if (selected.goals) {
        portrait.setAttribute('aria-label', selected.target);
        const context = portrait.getContext('2d');
        const pair = selected.goals.length === 2;
        selected.goals.forEach((goal, i) => {
            const x = pair ? 165 + i*310 : 320;
            if (goal.courier) { paintArk(context,x,160,pair ? 2 : 3.35,orientation); }
            else { paintStation(context,x,160,2,false,orientation); }
        });
    } else if (selected.escapeAt) {
        portrait.setAttribute('aria-label', 'Корабль Ковчег');
        paintArk(portrait.getContext('2d'),320,160,3.35,orientation);
    } else {
        paintStation(portrait.getContext('2d'),320,160,3.35,false,orientation);
    }
    el('backMenu').onclick = campaignMenu;
    el('close').textContent = 'Принять вахту';
    el('close').focus({preventScroll:true});
}

function reset(scenario = mission.scenario) {
    if (!campaign.available(scenario)) { return; }
    finalScore = null;
    clearScenes();
    mission = new Mission(Math.random, scenario);
    paused = false;
    showScenario();
    resetCamera();
    render();
    briefing();
}

function scorePanel() {
    const score = finalScore;
    const best = score.points > score.previous ? 'Новый рекорд' : 'Рекорд миссии';
    const spent = 'РУ-21 × ' + score.launches + ' · РУ-31 «Инея» × ' + score.ship;
    const ark = mission.scenario.arkDefense ? ' · РУ-31 «Ковчега» × ' + score.ark : '';
    let breakdown = 'За поражение очки не начисляются.';
    if (score.points) {
        breakdown = 'Победа +' + score.base + ' · Остаток ' + interval(score.seconds) +
            ' (+' + score.seconds + ') · Расход −' + score.penalty;
    }
    return `<section class="scorePanel">
        <div class="row"><strong>${score.points} очк.</strong><span>${best} · ${score.best}</span></div>
        <div>${breakdown}</div><small>${spent + ark}</small>
    </section>${saveNotice()}`;
}

function debrief() {
    finalScore ??= campaign.record(mission);
    const next = scenarios[scenarios.indexOf(mission.scenario)+1];
    const won = mission.phase === 'won';
    const reason = mission.reason;
    const losses = mission.scenario.defense - mission.defense;
    const rows = mission.orders.map(order => {
        let result = outcomeLabels[order.outcome] ?? 'Полёт не завершён';
        if (mission.goalFor(order.track)?.courier && order.outcome === 'disabled') { result = 'Курьер уничтожен'; }
        const unit = mission.craft.find(item => item.id === order.craftId);
        return '<div class="outcome"><div><b>№' + unit.id + ' · Сектор ' + order.sector.label + '</b><small>' +
            stamp(order.issuedAt) + ' → ' + stamp(order.completedAt ?? mission.now) + ' · Δv ' + unit.deltaV + ' м/с осталось</small></div><span>' + result + '</span></div>';
    }).join('');
    const results = mission.goals.map(goal => {
        let status = 'Задача не выполнена';
        if (goal.completedAt !== null) { status = 'Связь потеряна · ' + stamp(goal.completedAt); }
        if (goal.failedAt !== null) { status = (goal.courier ? 'Уход · ' : 'Передача · ') + stamp(goal.failedAt); }
        return '<div class="outcome"><b>' + goal.symbol + ' ' + goal.name + '</b><span>' + status + '</span></div>';
    }).join('');
    openPanel('Итоги вахты / ' + stamp(mission.now), `
        <h1 class="${won ? 'victory' : 'failure'}">${won ? 'Миссия выполнена' : 'Миссия провалена'}</h1>
        <p>${reason}</p>
        ${scorePanel()}
        <div class="menuActions">
            ${won && next ? '<button id="next" class="primary">Следующая миссия →</button>' : ''}
            <button id="again">Пройти заново</button>
            <button id="toMenu">Кампания</button>
        </div>
        ${mission.scenario.escapeAt ? '<p>«Ковчег» · Δv ' + mission.arkDeltaV + ' м/с · ' + (mission.disabledAt === null ? 'станция уцелела' : 'станция уничтожена') + '</p>' : ''}
        <p class="note">${mission.scenario.name} · ${mission.scenario.target} · «Иней» ${mission.shipLost ? 'потерян' : 'сохранён'}</p>
        <div class="facts">
            <div>${results ? 'Выполнено' : 'Позиция станции'}<b>${results ? mission.goals.filter(goal => goal.completedAt !== null).length + ' из ' + mission.goals.length : mission.revealedPosition}</b></div>
            <div>Обзоры<b>${mission.readings.length}</b></div>
            <div>Пуски<b>${mission.orders.length} из ${mission.craft.length}</b></div>
        </div>
        ${results}
        ${rows}
        <p class="note" ${results ? 'hidden' : ''}>Расход РУ-31 · «Иней» ${losses} из ${mission.scenario.defense}
        ${mission.scenario.arkDefense ? ' · «Ковчег» ' + (mission.scenario.arkDefense - mission.arkDefense) + ' из ' + mission.scenario.arkDefense : ''} · ${mission.scenario.target} ${2 - mission.enemyDefense} из 2</p>
        <details><summary>Журнал событий · ${mission.log.length}</summary>${renderLog(mission.log.slice().reverse())}</details>
        `, 'summary');
    if (won && next) { el('next').onclick = () => reset(next); }
    el('again').onclick = () => reset();
    el('toMenu').onclick = campaignMenu;
    el('close').textContent = 'Осмотреть рубку';
}

function step(seconds) {
    const count = mission.log.length;
    const stages = mission.orders.reduce((sum, order) => sum + order.stage, 0);
    mission.tick(seconds);
    if (mission.finished) { finalScore ??= campaign.record(mission); }
    if (playingScene()) {
        startScene();
        return;
    }
    if (mission.finished) {
        render();
        debrief();
        return;
    }
    if (count !== mission.log.length) {
        chime(410);
        render();
    } else {
        const changed = mission.orders.reduce((sum, order) => sum + order.stage, 0) !== stages;
        if (changed) {
            renderBudget();
            chime(520);
        }
        updateTime();
    }
}

function frame(now) {
    const elapsed = Math.max(0, now - lastFrame) / 1000;
    lastFrame = now;
    if (playingScene()) {
        if (!document.hidden && !el('modal').open) { advanceScene(elapsed); }
    } else if (mission.command && canAct()) {
        step(elapsed);
    }
    requestAnimationFrame(frame);
}

const jobControls = new Map();
createJobs();
el('escort').onclick = () => {
    if (!canOrder()) { return; }
    mission.escort();
    lastFrame = performance.now();
    render();
};
el('launch').onclick = () => {
    if (playingScene()) { return; }
    if (mission.finished) { debrief(); return; }
    if (canOrder() && mission.issue()) {
        lastFrame = performance.now();
        chime(510);
        render();
    }
};
el('modal').oncancel = event => {
    const panel = el('modal').className;
    if (panel === 'campaign' || panel === 'briefing') { event.preventDefault(); }
    if (panel === 'briefing') { campaignMenu(); }
};
el('modal').onclose = () => {
    if (el('modal').open) { return; }
    if (mission.phase === 'brief') { mission.start(); }
    lastFrame = performance.now();
    render();
};
el('toggle').onclick = () => {
    if (!mission.command) { return; }
    paused = !paused;
    lastFrame = performance.now();
    render();
};
el('restart').onclick = () => {
    if (mission.finished) { campaignMenu(); return; }
    openPanel('Меню вахты', `
        <h1>${mission.scenario.name}</h1>
        <p>При перезапуске или выходе в кампанию текущая попытка будет потеряна. Рекорды сохранятся.</p>
        <div class="menuActions"><button id="again">Начать заново</button><button id="toMenu">Выйти в кампанию</button></div>`);
    el('again').onclick = () => reset();
    el('toMenu').onclick = campaignMenu;
    el('close').textContent = 'Продолжить вахту';
};
el('history').onclick = () => openPanel('Бортовой журнал', renderLog(mission.log));
el('help').onclick = () => openPanel('Приказ на вахту', `
<p>При прямой видимости оптика, радио и ИК дают по одному облаку на контакт. Два разных прибора определяют точную орбиту по пересечению облаков. Повтор того же обзора расходует время и возвращает прежнее облако.</p>
<p>В вахтах 2–4 доступна дальняя разведка. Она работает и за Луной. Первый запрос даёт три облака. Каждый следующий исключает одно и сужает остальные. Последняя орбита точная.</p>
<p>Первое облако делится на три сектора. Выберите сектор на диаграмме или карте. Повторный клик снимает выбор. При сужении выбор сохраняется. Если сектор исчез, выберите новый.</p>
<p>Слева показан боекомплект. Бирюзовый слот — на борту, оранжевый — в полёте, пустой — израсходован.</p>
<p>Бортовое время полёта зависит от дуги. Камера следует за аппаратом. Входящий аппарат отмечен красным. До завершения текущего приказа новый отдать нельзя.</p>
<p>Обзор занимает 5 секунд на экране. Полёт идёт с ускорением ×30. Время удара равно бортовому времени пуска плюс длительность полёта. Бортовое время расходуется только при исполнении приказов. Между ними часы и события остановлены.</p>
<p>Крестик скрывает группу. Кнопка «Показать скрытые» возвращает только оставшиеся участки. Выбранную и подтверждённую орбиту скрыть нельзя.</p>
<p>Телеметрия перехватчика обрывается в конце полёта при любом исходе.
Командование сразу сообщает результат в журнале. Пустой сектор исключается из поиска. При промахе или срабатывании ПРО на карте остаётся точная орбита цели.</p>
<p>Базовая вероятность промаха — ${missPercent}%. Если промаха нет, автоматическая оборона тратит одну «Арбу» с шансом ${defensePercent}% отразить атаку.</p>
<p>В «Эвакуации» приказ «Сопровождать до выхода» проматывает остаток перехода с автоматической защитой. Потеря «Ковчега» означает поражение.</p>
<p>Вахта проиграна при потере «Инея», исчерпании доступного боекомплекта или истечении времени.</p>
<p>Карту можно вращать мышью, пальцем или стрелками. Колесо меняет масштаб, кнопка с процентами сбрасывает вид. Пробел приостанавливает и продолжает исполнение приказа.</p>
<small>Орбиты условные. Фотография Луны — <a href="https://commons.wikimedia.org/wiki/File:FullMoon2010.jpg" target="_blank" rel="noopener">Gregory H. Revera</a>,
<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener">CC BY-SA 3.0</a>. Кадрирование, тон и тень под той же лицензией.</small>`);
el('audio').onclick = () => {
    audioContext ??= new AudioContext();
    sound = !sound;
    el('audio').querySelector('use').setAttribute('href', sound ? '#sound' : '#muted');
    el('audio').title = sound ? 'Выключить звук' : 'Включить звук';
    el('audio').setAttribute('aria-label', el('audio').title);
    chime();
};
showScenario();
setupCamera();
document.addEventListener('keydown', event => {
    if (!playingScene() && event.code === 'Space' && !el('modal').open && !event.repeat) {
        event.preventDefault();
        el('toggle').click();
    }
});
document.addEventListener('visibilitychange', () => {
    if (document.hidden && mission.command && canAct()) {
        paused = true;
        render();
    }
});
new ResizeObserver(() => { drawSky(); showOrbits(); }).observe(document.querySelector('.chart'));
render();
campaignMenu();
requestAnimationFrame(frame);
