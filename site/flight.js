function shipPhase(time) {
    return orbitalPhase(home, .38 - time / 7900);
}

function contactPhase(key, time) {
    return orbitalPhase(tracks[key], tracks[key].phase - time / 9200);
}

// Положение транспорта на условной переходной дуге в координатах сцены.
function arkPoint(progress) {
    const arc = {angle: 8, tilt: 26};
    return orbitPoint(arc, .31 - .32*progress, moonRadius + 204*progress);
}

function paintArk(ctx, x, y, scale, orientation) {
    ctx.save();
    ctx.translate(x, y);
    paintMesh(ctx, models.ark, scale, orientation);
    ctx.restore();
}

function paintSceneTarget(ctx, x, y, scale, incoming, orientation) {
    if (mission.scenes[sceneIndex]?.courier || (incoming && mission.scenario.escapeAt)) {
        paintArk(ctx, x, y, scale, orientation);
    } else {
        paintStation(ctx, x, y, scale, incoming, orientation);
    }
}

// Кривая полёта для модели и камеры.
function routeFrame(order, startTime, t) {
    const station = order.incoming ? tracks[order.track] : displayedOrbit(order.track);
    const origin = order.incoming ? station : home;
    const target = order.incoming ? home : station;
    const endTime = startTime + order.duration;
    const start = order.incoming ? contactPhase(order.track, startTime) : shipPhase(startTime);
    let finish = order.incoming ? shipPhase(endTime) : contactPhase(order.track, endTime);
    while (finish < start - 1.15) { finish++; }
    while (finish > start - .15) { finish--; }
    const blend = t*t*(3 - 2*t);
    const orbit = {
        angle: origin.angle + (target.angle - origin.angle) * blend,
        tilt: origin.tilt + (target.tilt - origin.tilt) * blend,
    };
    const phase = start + (finish - start) * t;
    const from = orbitRadius(origin, phase);
    const to = orbitRadius(target, phase);
    const radius = from + (to - from) * blend + routes[order.track].lift * Math.sin(Math.PI*t);
    const point = orbitPoint(orbit, phase, radius);
    if (order.ark) {
        const destination = arkPoint(endTime / mission.deadline);
        const original = orbitPoint(home, finish);
        for (const axis of ['x', 'y', 'z']) {
            point[axis] += (destination[axis] - original[axis]) * blend;
        }
    }
    return {orbit, phase, point};
}

function paintStation(ctx, x, y, scale, carrier, orientation) {
    ctx.save();
    ctx.translate(x,y);
    paintMesh(ctx,carrier ? models.ship : models.station,scale,orientation);
    ctx.restore();
}

// Пунктир впереди аппарата, сплошная линия позади. Обе части сходятся на модели.
function paintTrack(ctx, pointAt, progress, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.45;
    for (const [from, to] of [[0, progress], [progress, 1]]) {
        if (from === to) { continue; }
        ctx.setLineDash(from === progress ? [5, 5] : []);
        ctx.beginPath();
        let move = true;
        const steps = Math.ceil((to - from) * 240);
        for (let i = 0; i <= steps; i++) {
            const point = pointAt(from + (to - from) * i / steps);
            if (!point.hidden) {
                if (move) { ctx.moveTo(point.x, point.y); }
                else { ctx.lineTo(point.x, point.y); }
            }
            move = point.hidden;
        }
        ctx.stroke();
    }
    ctx.restore();
}

// Световой импульс совпадает с отметкой манёвра на шкале анимации.
function maneuverActive(progress) {
    return cues.some(cue => Math.abs(progress - cue) < .035);
}

function paintManeuvers(ctx, route, position, width, height) {
    ctx.save();
    ctx.font = 'bold 12px monospace';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 2;
    for (const [index, cue] of cues.entries()) {
        const {x, y, hidden} = position(cue);
        if (hidden || x < 0 || x > width || y < 0 || y > height) { continue; }
        const spent = index < (route.stage ?? 0);
        const color = spent ? '#ac9cba' : '#ebcaff';
        const label = '−' + routes[route.track].costs[index] + ' м/с';
        const labelWidth = ctx.measureText(label).width + 10;
        const left = Math.max(2, Math.min(width - labelWidth - 2, x - labelWidth/2));
        const top = y < height/2 ? y+15 : y-35;
        ctx.strokeStyle = color;
        ctx.fillStyle = '#0b1021';
        ctx.beginPath();
        ctx.arc(x, y, 6, 0, Math.PI*2);
        ctx.fill();
        ctx.stroke();
        if (spent) {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(x, y, 3, 0, Math.PI*2);
            ctx.fill();
        }
        ctx.fillStyle = '#0b1021ed';
        ctx.fillRect(left, top, labelWidth, 20);
        ctx.fillStyle = color;
        ctx.fillText(label, left+5, top+10);
    }
    ctx.restore();
}

function paintFlightMarker(ctx, x, y, angle, enemy) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(-7, 6);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-7, -6);
    ctx.closePath();
    ctx.fillStyle = enemy ? '#ff886d' : '#ecd2ff';
    ctx.strokeStyle = '#09111a';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.fill();
    ctx.restore();
}

function paintMapDrone(ctx, pointAt, progress, enemy) {
    const point = pointAt(progress);
    if (point.hidden) { return; }
    const before = pointAt(Math.max(0, progress - .001));
    const after = pointAt(Math.min(1, progress + .001));
    const angle = Math.atan2(after.y - before.y, after.x - before.x);
    paintFlightMarker(ctx, point.x, point.y, angle, enemy);
}

function paintShipMarker(ctx, x, y, ark) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#07141d';
    ctx.strokeStyle = ark ? '#9bffdb' : '#81eee2';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (ark) {
        ctx.rect(-7, -7, 14, 14);
    } else {
        ctx.arc(0, 0, 8, 0, Math.PI*2);
    }
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fillRect(-4, -1, 8, 2);
    ctx.fillRect(-1, -4, 2, 8);
    ctx.restore();
}

// Для маркера используем последнюю точку уже нарисованной игровой дуги.
function paintForecast(ctx, point, route, width, height) {
    const carrier = Boolean(route.incoming);
    const color = carrier ? '#81eee2' : '#ecd2ff';
    const friendly = route.ark ? 'КОВЧЕГ' : 'ИНЕЙ';
    const name = carrier ? friendly : 'ЦЕЛЬ ' + route.sector.label;
    const outside = point.x < 0 || point.x > width || point.y < 0 || point.y > height;
    const label = name + ' · ' + stamp(route.at);
    const x = Math.max(12, Math.min(width - 12, point.x));
    const y = Math.max(12, Math.min(height - 12, point.y));
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    if (!outside) {
        ctx.fillStyle = '#09111a';
        ctx.beginPath();
        ctx.arc(x, y, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, Math.PI * 2);
        ctx.fill();
    }
    let text = label;
    if (point.hidden) { text += ' · ЗА ЛУНОЙ'; }
    if (outside) { text = label + ' · ВНЕ КАДРА'; }
    ctx.font = 'bold 12px monospace';
    const w = ctx.measureText(text).width + 14;
    const left = Math.max(6, Math.min(width-w-6, x < width/2 ? x+14 : x-w-14));
    const top = y > height-125 ? y-60 : y+35;
    ctx.beginPath();
    ctx.moveTo(x, y + (top > y ? 7 : -7));
    ctx.lineTo(Math.max(left+5,Math.min(left+w-5,x)),top > y ? top : top+22);
    ctx.stroke();
    ctx.fillStyle = '#09111af0';
    ctx.fillRect(left,top,w,22);
    ctx.fillStyle = color;
    ctx.fillText(text,left+7,top+15);
    ctx.restore();
}

function insetTop(forecast, height) {
    if (forecast && forecast.y > height-216) {
        const heading = document.querySelector('.brief');
        return Math.min(heading.offsetHeight, height/2-92);
    }
    return height-148;
}

function paintReportMarker(ctx, x, y, track) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI/4);
    ctx.fillStyle = '#101b26';
    ctx.beginPath();
    if (mission.goalFor(track)?.symbol === '○') {
        ctx.arc(0,0,8,0,2*Math.PI);
    } else {
        ctx.rect(-6,-6,12,12);
    }
    ctx.fill();
    ctx.strokeStyle = '#ffcb86';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
}

function paintTargetMotion(ctx, order, width, height, screenPoint, forecast) {
    const orbit = displayedOrbit(order.track);
    const start = order.issuedAt;
    const time = mission.now;
    const samples = [];
    for (let i=0; i<=32; i++) {
        const phase = contactPhase(order.track, start + (time-start)*i/32);
        samples.push(orbitPoint(orbit, phase));
    }
    ctx.save();
    ctx.strokeStyle = '#ffbd76';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    let move = true;
    for (const sample of samples) {
        const p = screenPoint(sample);
        if (!p.hidden) {
            if (move) { ctx.moveTo(p.x,p.y); }
            else { ctx.lineTo(p.x,p.y); }
        }
        move = p.hidden;
    }
    ctx.stroke();

    // Неподвижная проекция в плоскости орбиты, начало отсчёта — положение при пуске.
    const inset = Math.min(196, width/2-18);
    ctx.translate(14,insetTop(forecast, height));
    ctx.fillStyle = '#090f18f2';
    ctx.fillRect(0,0,inset,82);
    ctx.strokeStyle = '#976a43';
    ctx.lineWidth = 1;
    ctx.strokeRect(.5,.5,inset-1,81);
    ctx.font = 'bold 12px monospace';
    ctx.fillStyle = '#ffbd76';
    ctx.fillText(order.sector.label + ' · УДАР В ' + stamp(order.at),8,18,inset-16);
    const initialPhase = contactPhase(order.track, start);
    const axis = orbitPoint(orbit,initialPhase-.25,1);
    const origin = dot(samples[0],axis);
    const extent = dot(orbitPoint(orbit,contactPhase(order.track,order.at)),axis) - origin;
    const x = 25 + (inset-50) * (dot(samples.at(-1),axis) - origin) / extent;
    ctx.beginPath();
    ctx.moveTo(25,54);
    ctx.lineTo(x,54);
    ctx.strokeStyle = '#ffbd76';
    ctx.lineWidth = 2;
    ctx.stroke();
    paintReportMarker(ctx, x, 54, order.track);
    ctx.restore();
}

function drawFlight() {
    const canvas = el('objects');
    const {ctx,width,height} = surface(canvas);
    const rect = canvas.getBoundingClientRect();
    const world = el('world').getBoundingClientRect();
    const scale = Math.min(world.width,world.height) / 800;
    const cx = world.x - rect.x + world.width / 2;
    const cy = world.y - rect.y + world.height / 2;
    const order = mission.command?.key === 'flight' && mission.flights[0];
    function screenPoint(sample) {
        const point = project(sample);
        return {x: cx + point.x*scale, y: cy + point.y*scale, hidden: point.hidden};
    }
    function plot(route, color) {
        const start = route.issuedAt ?? mission.now;
        const progress = (mission.now - start) / route.duration;
        function position(t) {
            const point = screenPoint(routeFrame(route, start, t).point);
            if (route.incoming && mission.scenario.hidden && t < .35) { point.hidden = true; }
            return point;
        }
        paintTrack(ctx, position, progress, color);
        return {position, progress};
    }
    if (mission.scenario.escapeAt && !mission.arkLost) {
        const position = t => screenPoint(arkPoint(t));
        paintTrack(ctx, position, mission.arkProgress, '#60e1ba');
        const ark = position(mission.arkProgress);
        if (!ark.hidden) {
            paintShipMarker(ctx, ark.x, ark.y, true);
            ctx.save();
            ctx.font = 'bold 12px monospace';
            ctx.fillStyle = '#9bffdb';
            ctx.strokeStyle = '#08111c';
            ctx.lineWidth = 4;
            ctx.strokeText('КОВЧЕГ',ark.x-24,ark.y-23);
            ctx.fillText('КОВЧЕГ',ark.x-24,ark.y-23);
            ctx.restore();
        }
    }
    const route = order || mission.draft;
    const outbound = route && plot(route, '#ceb1ee');
    const threat = mission.incomingFlight;
    const inbound = threat && plot(threat, '#ff886d');
    const ownForecast = inbound && inbound.position(1);
    const targetForecast = !order && outbound && outbound.position(1);
    const label = el('mapKey');
    label.textContent = order ? 'РУ-21 · КАМЕРА ПОЛЁТА' : 'ЛУНА / ОРБИТАЛЬНАЯ СХЕМА';
    for (const marker of [el('ours'), ...el('contacts').children]) {
        const carrier = marker.id === 'ours';
        const destroyed = carrier ? mission.shipLost : mission.disabledAt !== null && marker.dataset.track === mission.revealedTrack;
        if (destroyed) { marker.hidden = true; }
        if (marker.hidden) { continue; }
        const x = world.x - rect.x + parseFloat(marker.style.left);
        const y = world.y - rect.y + parseFloat(marker.style.top);
        if (carrier) {
            paintShipMarker(ctx, x, y, false);
        } else {
            paintReportMarker(ctx, x, y, marker.dataset.track);
        }
    }

    for (const goal of mission.goals) {
        if (!goal.courier || !goal.exact || goal.completedAt !== null) { continue; }
        const orbit = displayedOrbit(goal.track);
        const point = screenPoint(orbitPoint(orbit, contactPhase(goal.track, goal.end)));
        ctx.save();
        ctx.fillStyle = '#ffcb86';
        ctx.font = 'bold 12px monospace';
        ctx.fillRect(point.x-2, point.y-6, 4, 12);
        ctx.fillText(point.hidden ? 'УХОД · ЗА ЛУНОЙ' : 'УХОД', point.x+7, point.y+5);
        ctx.restore();
    }
    if (outbound) { paintManeuvers(ctx, route, outbound.position, width, height); }

    if (inbound) {
        const {position, progress} = inbound;
        const station = tracks[threat.track];
        if (!mission.scenario.hidden && !mission.candidates.includes(threat.track)) {
            const source = project(orbitPoint(station, contactPhase(threat.track, mission.now)));
            if (!source.hidden) {
                paintReportMarker(ctx, cx + source.x*scale, cy + source.y*scale);
            }
        }
        paintMapDrone(ctx, position, progress, true);
        const insetWidth = Math.min(196,width/2-18);
        const conflict = [ownForecast, targetForecast].find(p => p && p.x > width-insetWidth-92 && p.y > height-216);
        ctx.save();
        ctx.translate(width-insetWidth-14,insetTop(conflict, height));
        ctx.fillStyle = '#090f18f2';
        ctx.fillRect(0,0,insetWidth,82);
        ctx.strokeStyle = '#aa5643';
        ctx.strokeRect(.5,.5,insetWidth-1,81);
        ctx.fillStyle = '#ffa28c';
        ctx.font = 'bold 12px monospace';
        ctx.fillText(threat.ark ? 'РУ-22 → КОВЧЕГ' : 'ВХОДЯЩИЙ · РУ-21',9,18);
        ctx.fillRect(22, 50, insetWidth-44, 1);
        paintFlightMarker(ctx, insetWidth-22-progress*(insetWidth-44), 51, Math.PI, true);
        ctx.restore();
    }

    if (targetForecast) { paintForecast(ctx, targetForecast, route, width, height); }
    if (ownForecast) { paintForecast(ctx, ownForecast, threat, width, height); }
    if (order) {
        const nearLeft = ownForecast && ownForecast.x < width/2 ? ownForecast : null;
        paintTargetMotion(ctx, order, width, height, screenPoint, nearLeft);
        paintMapDrone(ctx, outbound.position, outbound.progress, false);
    }
}

// Визуальные события проигрываются последовательно и не расходуют бортовое время.
let sceneIndex = 0;
let sceneTime = 0;
let fragments = [];

function playingScene() {
    return sceneIndex < mission.scenes.length;
}

function clearScenes() {
    sceneIndex = 0;
    sceneTime = 0;
    el('cinema').hidden = true;
    document.querySelector('.chart').classList.remove('cinematic');
    document.querySelector('main').inert = false;
}

function startScene() {
    sceneTime = 0;
    fragments = Array.from({length: 340}, () => {
        const angle = Math.random() * Math.PI*2;
        const radius = Math.sqrt(Math.random());
        return {
            x: Math.cos(angle)*radius, y: Math.sin(angle)*radius,
            z: Math.random()-.5, speed: .1 + Math.random()**2,
            spin: 14*Math.random()-7, life: .45+Math.random()*1.75,
            size: .7+Math.random()*3
        };
    });
    document.querySelector('main').inert = true;
    document.querySelector('.chart').classList.add('cinematic');
    el('cinema').hidden = false;
    el('running').textContent = 'СОБЫТИЕ';
    el('cost').textContent = 'Внешняя камера';
    el('toggle').hidden = true;
    el('launch').disabled = true;
    el('launch').textContent = 'Ожидание доклада';
    el('estimate').textContent = 'Бортовое время остановлено.';
    el('clock').textContent = stamp(mission.now);
    el('remaining').textContent = interval(mission.deadline-mission.now);
    paintScene();
}

function paintDebris(ctx, age) {
    ctx.save();
    ctx.globalAlpha = Math.max(0,1-age/2.1);
    for (const [i,f] of fragments.slice(0,28).entries()) {
        const mesh = [];
        const panel = i%3 === 0;
        box(mesh,0,0,0,panel ? 22 : 6,panel ? 10 : 5,panel ? 1 : 7,panel ? glass : steel);
        const travel = 34 + age*(75+f.speed*150);
        ctx.save();
        ctx.translate(f.x*travel*1.55,f.y*travel);
        paintMesh(ctx,mesh,.75+f.z,attitude(f.spin*age,f.z*age*10,f.spin*age*.7));
        ctx.restore();
    }
    ctx.restore();
}

function explosion(ctx, age, size) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const flash = Math.exp(-age*7);
    ctx.globalAlpha = flash;
    glow(ctx,0,0,size*1.6,['#fffef3','#ff954d','#ff671400']);
    ctx.save();
    ctx.scale(1,.06);
    glow(ctx,0,0,size*3,['#fffaf1','#ffd28f80','#ffb24000']);
    ctx.restore();
    for (const [i,f] of fragments.entries()) {
        const fraction = age/f.life;
        if (fraction >= 1) { continue; }
        const distance = size*age*f.speed / (1-age*f.z*.52);
        const x = distance*f.x;
        const y = distance*f.y;
        ctx.globalAlpha = (1-fraction)**1.5;
        if (i < 46) {
            glow(ctx,x*.7,y*.7,size*(.045+fraction*.21),['#ffd774b0','#ff510c60','#ff3c0600']);
        } else if (i % 5) {
            ctx.lineWidth = f.size*.55;
            ctx.strokeStyle = i%2 ? '#ff8b38' : '#ffe4aa';
            ctx.beginPath();
            ctx.moveTo(x,y);
            ctx.lineTo(x*(.87+fraction*.12),y*(.87+fraction*.12));
            ctx.stroke();
        } else {
            ctx.save();
            ctx.globalCompositeOperation = 'source-over';
            ctx.translate(x,y);
            ctx.rotate(f.spin*age);
            ctx.fillStyle = i%3 ? '#8393a2' : '#312c29';
            ctx.fillRect(-f.size,-1,2.4*f.size,f.size);
            ctx.restore();
        }
    }
    ctx.restore();
}

function paintDefenseMiss(ctx, event, width, height, scale) {
    const direction = event.incoming ? -1 : 1;
    const t = sceneTime / 1.95;
    const pass = t - .5;
    ctx.save();
    ctx.translate(width/2, height*.46);
    ctx.scale(scale,scale);
    paintSceneTarget(ctx, direction*183, 41, .83, event.incoming, attitude(.4+t*.3,.54,-.22));
    // Два разных плана. В момент расхождения оба аппарата остаются в кадре.
    const attackAngle = event.incoming ? Math.PI-.12 : .12;
    const guardAngle = event.incoming ? -.62 : Math.PI+.62;
    paintDrone(ctx, direction*pass*383, 20+pass*46, .97, attackAngle, event.incoming, sceneTime);
    paintDrone(ctx, -direction*pass*427, -64-pass*300, .72, guardAngle, !event.incoming,
        sceneTime, maneuverActive(t));
    ctx.restore();
    if (pass > 0) {
        ctx.fillStyle = '#08111be6';
        ctx.fillRect(0,height-65,width,65);
        ctx.fillStyle = '#ffc98e';
        ctx.font = 'bold 17px Arial';
        ctx.textAlign = 'center';
        const ship = mission.scenario.escapeAt ? '«Ковчега»' : '«Инея»';
        const owner = event.incoming ? ship : 'цели';
        ctx.fillText('ПРО ' + owner + ' промахнулась',width/2,height-27);
    }
}

function paintScene() {
    const {ctx,width,height} = surface(el('cinema'));
    const event = mission.scenes[sceneIndex];
    const destroyed = event.outcome === 'disabled';
    const intercepted = event.outcome === 'intercepted';
    const empty = event.outcome === 'wrongOrbit';
    const direction = event.incoming ? -1 : 1;
    const age = sceneTime - .86;
    const scale = Math.min(width,height)/540;
    ctx.fillStyle = '#040912';
    ctx.fillRect(0,0,width,height);
    ctx.drawImage(el('stars'),0,0,width,height);
    const radius = width*.9;
    ctx.drawImage(el('globe'),-width*.4,height*.79,radius*2,radius*2);
    ctx.fillStyle = '#9bafc0';
    ctx.font = 'bold 13px monospace';
    if (event.outcome === 'departure') {
        const t = sceneTime / 1.95;
        paintArk(ctx,width*(.38+.75*t*t),height*(.56-.45*t),scale*(2.5-2.4*t),attitude(.45,.44,-.48));
        ctx.fillText('«' + event.name + '» покидает орбиту',20,32);
        return;
    }
    const defenseTitle = mission.scenario.escapeAt ? 'КОВЧЕГ  /  СОПРОВОЖДЕНИЕ' : 'ИНЕЙ  /  ОБОРОНА';
    ctx.fillText(event.incoming ? defenseTitle : 'РУ-21  /  ВНЕШНЯЯ КАМЕРА',20,32);
    if (event.outcome === 'defenseMiss') {
        paintDefenseMiss(ctx, event, width, height, scale);
        return;
    }
    ctx.save();
    ctx.translate(width/2,height*.47);
    ctx.scale(scale,scale);
    const targetX = intercepted ? 130*direction : 0;
    if (!empty && (!destroyed || age < 0)) {
        const orientation = attitude(.42+.15*sceneTime,.54,-.27+.06*sceneTime);
        paintSceneTarget(ctx,targetX,0,intercepted ? .97 : 1.88,event.incoming,orientation);
    }
    const flyby = !destroyed && !intercepted;
    if (age < 0 || flyby) {
        const x = direction*age*380;
        const y = (flyby ? -104 : 0)-age*45;
        paintDrone(ctx,x,y,.81,direction === 1 ? -.12 : Math.PI+.12,event.incoming,sceneTime);
        if (intercepted && age > -.48) {
            const reverse = direction === 1 ? Math.PI+.35 : -.35;
            paintDrone(ctx,-age*direction*245,-age*92,.55,reverse,!event.incoming,sceneTime,maneuverActive((age+.48)/.48));
        }
    } else {
        if (destroyed) { paintDebris(ctx,age); }
        explosion(ctx,age,destroyed ? 278 : 155);
    }
    ctx.restore();
    if (age > .15) {
        ctx.fillStyle = '#e2eaf4';
        ctx.font = 'bold 17px Arial';
        ctx.textAlign = 'center';
        let caption = outcomeLabels[event.outcome];
        if (event.courier && destroyed) { caption = 'Курьер уничтожен'; }
        if (event.incoming && destroyed) { caption = mission.scenario.escapeAt ? '«Ковчег» уничтожен' : '«Иней» уничтожен'; }
        if (event.incoming && intercepted) { caption = 'Атака отражена'; }
        if (event.incoming && flyby) { caption = 'Противник промахнулся'; }
        ctx.strokeStyle = '#080f1bee';
        ctx.lineWidth = 5;
        ctx.lineJoin = 'round';
        ctx.strokeText(caption,width/2,height-36);
        ctx.fillText(caption,width/2,height-36);
    }
}

function advanceScene(elapsed) {
    const outcome = mission.scenes[sceneIndex].outcome;
    const burst = outcome === 'disabled' || outcome === 'intercepted';
    sceneTime += Math.min(elapsed,.08);
    if (sceneTime < (burst ? 3.12 : 1.95)) {
        paintScene();
        return;
    }
    sceneIndex++;
    if (playingScene()) {
        startScene();
        return;
    }
    el('cinema').hidden = true;
    document.querySelector('.chart').classList.remove('cinematic');
    document.querySelector('main').inert = false;
    render();
    if (mission.finished) { debrief(); }
}
