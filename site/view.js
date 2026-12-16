// Ортографическая камера. Единицы сцены условные, с игровой стоимостью орбит не связаны.
const camera = {yaw: 0, pitch: 0, zoom: 1};
const moonRadius = 146;
const home = {angle: -24, tilt: 65};
const tracks = {
    А: {angle: 26, tilt: -56, phase: .94},
    Б: {angle: -32, tilt: 48, phase: .55},
    В: {angle: 42, tilt: 68, phase: .13},
    Г: {angle: -8, tilt: -72, phase: .81},
    Д: {angle: -60, tilt: 52, phase: .3},
    Е: {angle: 66, tilt: -64, phase: .68},
};
const radians = Math.PI / 180;
let viewRevision = 0;
let lastProjection = -1;
let texture;

const initialAngles = Object.values(tracks).map(track => track.angle);

function setMissionView() {
    for (const [index, orbit] of [home, ...Object.values(tracks)].entries()) {
        const {near, far, orientation} = mission.ellipses[index];
        orbit.orientation = orientation;
        orbit.eccentricity = (far - near) / (far + near);
        orbit.parameter = 2 * near * far / (near + far);
    }
    home.angle = -24 + mission.rotation;
    home.tilt = mission.inclination;
    for (const [index, track] of Object.values(tracks).entries()) {
        track.angle = initialAngles[index] + mission.rotation;
    }
    viewRevision++;
}

// Для отрисовки дуги фаза задаёт угол. Для движущихся моделей учитываем
// неравномерный ход по эллипсу, сохраняя условные периоды сценария.
function orbitalPhase(orbit, timeFraction) {
    const turn = 2 * Math.PI;
    const mean = timeFraction * turn - orbit.orientation;
    const e = orbit.eccentricity;
    let eccentric = mean;
    for (let i = 0; i < 5; i++) {
        const error = eccentric - e * Math.sin(eccentric) - mean;
        eccentric -= error / (1 - e * Math.cos(eccentric));
    }
    const angle = Math.atan2(Math.sqrt(1 - e*e) * Math.sin(eccentric), Math.cos(eccentric) - e);
    return (angle + orbit.orientation) / turn;
}

function orbitRadius(orbit, phase) {
    const angle = phase * 2 * Math.PI - orbit.orientation;
    return orbit.parameter / (1 + orbit.eccentricity * Math.cos(angle));
}

function orbitPoint(orbit, phase, radius = orbitRadius(orbit, phase)) {
    const angle = orbit.angle * radians;
    const tilt = orbit.tilt * radians;
    const x = radius * Math.cos(phase * 2 * Math.PI);
    const y = radius * Math.sin(phase * 2 * Math.PI);
    return {
        x: x * Math.cos(angle) - y * Math.cos(tilt) * Math.sin(angle),
        y: x * Math.sin(angle) + y * Math.cos(tilt) * Math.cos(angle),
        z: y * Math.sin(tilt)
    };
}

function freeView({yaw, pitch} = camera) {
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    return {
        right: {x: cy, y: 0, z: sy},
        down: {x: sy*sp, y: cp, z: -cy*sp},
        depth: {x: -sy*cp, y: sp, z: cy*cp}
    };
}

let basis = freeView();
let following = false;
let savedZoom = 1;

function dot(a, b) {
    return a.x*b.x + a.y*b.y + a.z*b.z;
}

function rotateToCamera(point, frame = basis) {
    return {
        x: dot(point, frame.right),
        y: dot(point, frame.down),
        z: dot(point, frame.depth)
    };
}

// Поворачиваем весь кадр вместе с дугой, оставляя Луну ниже аппарата.
function followView(orbit, phase) {
    const radial = orbitPoint(orbit, phase, 1);
    const right = orbitPoint(orbit, phase - .25, 1);
    const normal = {
        x: radial.y*right.z - radial.z*right.y,
        y: radial.z*right.x - radial.x*right.z,
        z: radial.x*right.y - radial.y*right.x
    };
    const down = {};
    const depth = {};
    for (const axis of ['x', 'y', 'z']) {
        down[axis] = .8*normal[axis] - .6*radial[axis];
        depth[axis] = .6*normal[axis] + .8*radial[axis];
    }
    return {right, down, depth};
}

function syncFlightCamera() {
    const scene = el('scene');
    const order = mission.command?.key === 'flight' && mission.flights[0];
    if (!order) {
        if (following) {
            following = false;
            camera.zoom = savedZoom;
            el('world').style.transform = '';
            scene.classList.remove('following');
            document.querySelector('.hint').textContent = 'Перетащите для вращения';
            viewRevision++;
        }
        basis = freeView();
        return;
    }
    if (!following) {
        following = true;
        savedZoom = camera.zoom;
        camera.zoom = 1.35;
        scene.classList.add('following');
        document.querySelector('.hint').textContent = 'Камера сопровождения';
    }
    const t = (mission.now - order.issuedAt) / order.duration;
    const frame = routeFrame(order, order.issuedAt, t);
    basis = followView(frame.orbit, frame.phase);
    const focus = project(frame.point);
    const scale = Math.min(scene.clientWidth, scene.clientHeight) / 800;
    el('world').style.transform = 'translate(' + (-focus.x*scale) + 'px,' + (-focus.y*scale) + 'px)';
    viewRevision++;
}

function project(point) {
    const {x, y, z} = rotateToCamera(point);
    const hidden = z < 0 && x*x + y*y < moonRadius * moonRadius;
    return {x: x * camera.zoom, y: y * camera.zoom, hidden};
}

// Небесная сфера остаётся неизменной при поворотах и изменении размера окна.
const stars = Array.from({length: 14000}, () => {
    const z = Math.random() * 2 - 1;
    const angle = Math.random() * 2 * Math.PI;
    const radius = Math.sqrt(1 - z*z);
    return {
        x: radius * Math.cos(angle),
        y: radius * Math.sin(angle),
        z,
        size: .4 + Math.random() ** 5 * 1.4,
        opacity: .14 + Math.random() * .58
    };
});
const sunDirection = {x: -.74, y: -.5, z: .45};
const earthDirection = {x: .44, y: -.38, z: -1};

// Земля на небесной сфере всегда видна с Луны под одним углом.
const earthView = freeView({
    yaw: Math.atan2(earthDirection.x, -earthDirection.z),
    pitch: Math.atan2(-earthDirection.y, Math.hypot(earthDirection.x, earthDirection.z))
});

function drawSun(ctx, width, height, centerY, focal) {
    const {x, y, z} = rotateToCamera(sunDirection);
    if (z >= 0) { return; }
    const left = width / 2 - focal * x / z;
    const top = centerY - focal * y / z;
    const radius = focal * .15;
    if (left < -radius || left > width+radius || top < -radius || top > height+radius) { return; }
    const glow = ctx.createRadialGradient(left, top, 0, left, top, radius);
    glow.addColorStop(0, '#fffefa');
    glow.addColorStop(.055, '#fff9df');
    glow.addColorStop(.09, '#ffdc9c99');
    glow.addColorStop(.32, '#ffc68528');
    glow.addColorStop(1, '#ffc68500');
    ctx.globalAlpha = 1;
    ctx.fillStyle = glow;
    ctx.fillRect(left-radius, top-radius, 2*radius, 2*radius);
}

function drawSky() {
    const canvas = el('stars');
    const scene = el('scene');
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const ratio = Math.min(devicePixelRatio, 2);
    const focal = Math.min(width, height) * .72;
    const centerY = scene.offsetTop + scene.clientHeight / 2;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#bed8ef';
    // Камера смотрит вдоль −Z. На дальнем плане учитываем только направление.
    for (const star of stars) {
        const {x, y, z} = rotateToCamera(star);
        if (z >= 0) { continue; }
        const left = width / 2 - focal * x / z;
        const top = centerY - focal * y / z;
        if (left < 0 || left > width || top < 0 || top > height) { continue; }
        ctx.globalAlpha = star.opacity;
        ctx.fillRect(left, top, star.size, star.size);
    }
    drawSun(ctx, width, height, centerY, focal);
    const earth = el('earth');
    const {x, y, z} = rotateToCamera(earthDirection);
    earth.hidden = z >= 0;
    if (!earth.hidden) {
        const left = width / 2 - focal * x / z;
        const top = centerY - focal * y / z;
        earth.hidden = left < -40 || left > width + 40 || top < -40 || top > height + 40;
        if (!earth.hidden) {
            // Направление касательной после перспективной проекции.
            const right = rotateToCamera(earthView.right);
            const roll = Math.atan2(y*right.z - z*right.y, x*right.z - z*right.x);
            earth.style.transform = 'translate(-50%,-50%) rotate(' + roll + 'rad)';
            earth.style.left = left + 'px';
            earth.style.top = top - scene.offsetTop + 'px';
        }
    }
}

function visiblePath(points) {
    let move = true;
    let path = '';
    for (const point of points) {
        if (!point.hidden) {
            path += (move ? 'M' : 'L') + point.x.toFixed(2) + ',' + point.y.toFixed(2);
        }
        move = point.hidden;
    }
    return path;
}

function cloudOrbit(key, cell, sector) {
    const orbit = tracks[key];
    const spread = cell - cloudSize/2;
    const local = sector?.sources.find(source => source.tilts);
    const index = local ? cell - .5 - local.left : 0;
    const adjustment = local ? local.tilts[Math.floor(index)] + (index%1)*local.channel.slope : 0;
    return {...orbit, angle: orbit.angle + spread*.7, tilt: orbit.tilt + spread*.44 + adjustment};
}

function displayedOrbit(key) {
    const sector = mission.mapSector(key);
    if (sector?.track !== key) { return tracks[key]; }
    return cloudOrbit(key, (sector.left+sector.right)/2, sector);
}

function projectOrbit(path, orbit, steps = 360) {
    const points = [];
    for (let i = 0; i <= steps; i++) {
        points.push(project(orbitPoint(orbit, i / steps)));
    }
    path.setAttribute('d', visiblePath(points));
}

function placeMarker(marker, orbit, phase) {
    const point = project(orbitPoint(orbit, phase));
    marker.hidden = point.hidden;
    const scene = el('scene');
    const scale = Math.min(scene.clientWidth / 800, scene.clientHeight / 800);
    marker.style.left = scene.clientWidth / 2 + point.x * scale + 'px';
    marker.style.top = scene.clientHeight / 2 + point.y * scale + 'px';
}

function showOrbits() {
    syncFlightCamera();
    const changed = lastProjection !== viewRevision;
    if (changed) {
        projectOrbit(el('ourPath'), home);
        el('scene').style.setProperty('--zoom', camera.zoom);
        el('tilt').textContent = Math.round(camera.zoom * 100) + '%';
        drawMoon();
        drawSky();
        lastProjection = viewRevision;
    }
    placeMarker(el('ours'), home, shipPhase(mission.now));
    for (const group of el('hypotheses').children) {
        if (!changed && group.firstElementChild.hasAttribute('d')) { continue; }
        const sector = mission.sectors.find(item => item.label === group.dataset.sector);
        for (const path of group.children) {
            projectOrbit(path, cloudOrbit(group.dataset.track, Number(path.dataset.cell), sector), 96);
        }
    }
    for (const marker of el('contacts').children) {
        const key = marker.dataset.track;
        placeMarker(marker, displayedOrbit(key), contactPhase(key, mission.now));
    }
    drawFlight();
}

// Обратная проекция на сферу. Для невидимого на снимке полушария повторяем фактуру.
function drawMoon() {
    if (!texture) { return; }
    const canvas = el('globe');
    const size = canvas.width;
    const ctx = canvas.getContext('2d');
    const frame = ctx.createImageData(size, size);
    const {right, down, depth} = basis;
    const sun = rotateToCamera(sunDirection);
    for (let j = 0; j < size; j++) {
        const y = 2 * j / size - 1;
        for (let i = 0; i < size; i++) {
            const x = 2 * i / size - 1;
            const square = 1 - x*x - y*y;
            if (square < 0) { continue; }
            const z = Math.sqrt(square);
            const u = right.x*x + down.x*y + depth.x*z;
            const v = right.y*x + down.y*y + depth.y*z;
            const src = (Math.round(511 + v*510) * 1024 + Math.round(511 + u*510)) * 4;
            const dest = (j * size + i) * 4;
            const light = .12 + 1.17 * Math.sqrt(Math.max(0, sun.x*x + sun.y*y + sun.z*z));
            const value = texture[src + 1] * light;
            frame.data[dest] = value;
            frame.data[dest + 1] = value * 1.04;
            frame.data[dest + 2] = value * 1.1 + 6;
            frame.data[dest + 3] = 255;
        }
    }
    ctx.putImageData(frame, 0, 0);
}

function loadMoon(source) {
    const image = new Image();
    image.onload = () => {
        const surface = document.createElement('canvas');
        surface.width = surface.height = 1024;
        const ctx = surface.getContext('2d');
        ctx.drawImage(image, 240, 195, 2070, 2070, 0, 0, 1024, 1024);
        texture = ctx.getImageData(0, 0, 1024, 1024).data;
        drawMoon();
        el('globe').parentElement.classList.add('textured');
    };
    image.src = source;
}

// Дальний план. Цветовые пятна условны, географической карты здесь нет.
function drawEarth() {
    const sun = rotateToCamera(sunDirection, earthView);
    const ctx = el('earth').getContext('2d');
    const frame = ctx.createImageData(160,160);
    for (let i = 0; i < 160*160; i++) {
        const x = (i % 160 - 80) / 80;
        const y = (Math.floor(i / 160) - 80) / 80;
        const z = Math.sqrt(1 - x*x - y*y);
        if (!Number.isFinite(z)) { continue; }
        const light = .08 + Math.max(0, sun.x*x + sun.y*y + sun.z*z);
        const bands = Math.sin(x*11+y*8) + Math.cos(z*16-y*7) + Math.sin(x*21-z*13);
        const clouds = Math.max(0, Math.sin(32*y+bands*2) + Math.sin(x*28+y*43) + Math.sin(z*61) - .55) * 75;
        const land = bands > .7 ? 46 : 0;
        const glow = 115 * (1-z)**3;
        frame.data[i*4] = (32+land+clouds)*light+glow;
        frame.data[i*4+1] = (105+land+clouds)*light+glow;
        frame.data[i*4+2] = (178-land+clouds)*light+glow;
        frame.data[i*4+3] = 255;
    }
    ctx.putImageData(frame,0,0);
}

function updateCamera(yaw, pitch, zoom) {
    if (!following) {
        camera.yaw = yaw;
        camera.pitch = Math.max(-Math.PI/2, Math.min(Math.PI/2, pitch));
    }
    camera.zoom = Math.max(.65, Math.min(1.7, zoom));
    viewRevision++;
    showOrbits();
}

function resetCamera() {
    if (following && mission.command?.key !== 'flight') { syncFlightCamera(); }
    updateCamera(0, 0, 1);
}

function setupCamera() {
    // file:// не позволяет читать пиксели соседнего JPEG через Canvas.
    if (location.protocol === 'file:') {
        const script = document.createElement('script');
        script.src = 'moon-local.js';
        document.head.append(script);
    } else {
        loadMoon('moon.jpg');
    }
    drawEarth();
    const scene = el('scene');
    let drag;
    let rotated = false;
    scene.onpointerdown = event => {
        if (following || event.button !== 0) { return; }
        rotated = false;
        drag = {x: event.clientX, y: event.clientY, yaw: camera.yaw, pitch: camera.pitch};
    };
    scene.onpointerleave = () => {
        if (!rotated) { drag = null; }
    };
    scene.onpointermove = event => {
        if (following || !drag) { return; }
        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        if (!rotated && Math.hypot(dx, dy) < 5) { return; }
        rotated = true;
        scene.setPointerCapture(event.pointerId);
        updateCamera(drag.yaw + dx / 150, drag.pitch - dy / 150, camera.zoom);
    };
    scene.onpointerup = scene.onpointercancel = scene.onlostpointercapture = () => { drag = null; };
    scene.addEventListener('click', event => {
        if (rotated && event.detail) { event.stopPropagation(); }
    }, true);
    function zoomBy(step) {
        updateCamera(camera.yaw, camera.pitch, camera.zoom + step);
    }
    scene.onwheel = event => {
        event.preventDefault();
        zoomBy(-Math.sign(event.deltaY) * .1);
    };
    el('in').onclick = () => zoomBy(.1);
    el('out').onclick = () => zoomBy(-.1);
    el('tilt').onclick = resetCamera;
    scene.onkeydown = event => {
        const moves = {ArrowLeft: [-.15,0], ArrowRight: [.15,0], ArrowUp: [0,.15], ArrowDown: [0,-.15]};
        if (!moves[event.key]) { return; }
        event.preventDefault();
        const [yaw, pitch] = moves[event.key];
        updateCamera(camera.yaw + yaw, camera.pitch + pitch, camera.zoom);
    };
}
