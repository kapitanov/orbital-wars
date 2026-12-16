// Небольшие полигональные модели. Координаты заданы в локальных единицах макета.
const steel = [149, 169, 185];
const ceramic = [232, 235, 230];
const graphite = [61, 76, 96];
const foil = [232, 155, 64];
const glass = [47, 94, 157];

function box(mesh, x, y, z, width, height, depth, color) {
    const corners = [];
    for (const dz of [-depth/2, depth/2]) {
        for (const dy of [-height/2, height/2]) {
            for (const dx of [-width/2, width/2]) {
                corners.push([x+dx,y+dy,z+dz]);
            }
        }
    }
    for (const indices of [[0,2,3,1],[4,5,7,6],[1,3,7,5],[0,4,6,2],[0,1,5,4],[2,6,7,3]]) {
        mesh.push({vertices: indices.map(i => corners[i]), color});
    }
}

function hull(mesh, rings, y = 0, z = 0) {
    const segments = 14;
    const sections = rings.map(([x, radius]) => Array.from({length: segments}, (_, i) => {
        const a = i * 2 * Math.PI / segments;
        return [x, y + Math.cos(a)*radius, z + Math.sin(a)*radius];
    }));
    for (let i = 1; i < rings.length; i++) {
        const left = sections[i-1];
        const right = sections[i];
        for (let j = 0; j < segments; j++) {
            const k = (j+1) % segments;
            mesh.push({vertices: [left[j],left[k],right[k],right[j]], color: rings[i][2]});
        }
    }
    mesh.push({vertices: sections[0].slice().reverse(), color: graphite});
    mesh.push({vertices: sections.at(-1), color: steel});
}

function stationMesh() {
    const mesh = [];
    box(mesh,0,0,0,48,5,6,steel);
    for (const side of [-1,1]) {
        const x = side*57;
        for (const edge of [-1,1]) {
            box(mesh,x,edge*20.8,0,70,1.3,1.8,steel);
            box(mesh,x+edge*34.4,0,0,1.4,42,2,steel);
        }
        for (let column = 0; column < 8; column++) {
            for (let row = 0; row < 4; row++) {
                const cell = (row+column)%3 === 0 ? glass.map(value => value*1.23) : glass;
                box(mesh,x-29.75+column*8.5,-15+row*10,0,7.8,9.3,1.6,cell);
            }
        }
        box(mesh,x,0,0,71,1.3,3,steel);
        box(mesh,side*21,0,0,3,44,4,foil);
        box(mesh,side*14,-6,0,6,41,9,ceramic);
        box(mesh,side*14,15,0,6,6,10,foil);
        box(mesh,side*10,-34,0,1,22,1,steel);
        box(mesh,side*10,-44,0,2,3,2,ceramic);
    }
    box(mesh,0,0,0,19,66,17,steel);
    for (const y of [-27,-10,8,24]) {
        box(mesh,0,y,0,21,12,20,ceramic);
        box(mesh,0,y-6,0,22,2,21,graphite);
    }
    box(mesh,0,0,13,24,13,8,foil);
    box(mesh,0,0,18,16,5,3,graphite);
    box(mesh,0,-37,0,10,8,10,foil);
    hull(mesh,[[-17,6],[-10,9,steel],[9,9,ceramic],[13,7,foil],[19,7,steel]],31,0);
    hull(mesh,[[-8,2],[-1,4,graphite],[5,11,ceramic],[6,11,steel]],-42,0);
    return mesh;
}

// «Иней». Продольная ось от кормы к стыковочному узлу.
function ineyMesh() {
    const mesh = [];
    const blanket = [90, 124, 101];
    const seam = [52, 78, 70];
    const red = [218, 42, 30];
    const enamel = [243, 238, 210];

    // Приборный отсек с ребристой юбкой и светлым радиатором.
    hull(mesh, [
        [-59, 18], [-56, 20, graphite], [-53, 20, steel], [-44, 16, blanket],
        [-42, 16, graphite], [-39, 16, red], [-33, 16, enamel], [-17, 16, enamel],
        [-13, 16, enamel], [-10, 16, steel], [-8, 15, graphite], [-6, 15, foil],
    ]);
    for (const side of [-1, 1]) {
        hull(mesh, [[-69, 6], [-67, 6, steel], [-61, 4, graphite], [-58, 6, steel]], side*8);
        box(mesh, -48, 0, side*18, 12, 3, 3, steel);
        addInsignia(mesh, side, enamel, red);
        addSolarWing(mesh, side);
    }

    // Колоколообразная капсула и шар бытового отсека в зелёной теплоизоляции.
    hull(mesh, [
        [-6, 16], [-3, 17, graphite], [1, 17, steel], [10, 15, blanket],
        [17, 12, blanket], [20, 9, seam], [23, 8, steel], [25, 9, foil],
        [29, 13, blanket], [35, 16, blanket], [41, 17, blanket], [43, 17, seam],
        [49, 16, blanket], [55, 13, blanket], [59, 9, blanket], [61, 8, graphite],
        [64, 8, enamel], [66, 8, red], [68, 7, steel], [70, 3, graphite], [79, 1, steel],
    ]);
    for (const side of [-1, 1]) {
        addPorthole(mesh, 8, side, 15, 3.8);
        addPorthole(mesh, 42, side, 17, 5);
    }
    box(mesh, 33, -20, 0, 2, 14, 2, steel);
    hull(mesh, [[30, 2], [34, 3, graphite], [38, 9, enamel], [39, 9, steel]], -27);
    box(mesh, 43, -27, 0, 9, 1, 1, steel);
    box(mesh, 47, -27, 0, 2, 3, 3, foil);
    box(mesh, 36, 24, 0, 1, 18, 1, steel);
    box(mesh, 36, 33, 0, 3, 3, 3, enamel);
    return mesh;
}

function addSolarWing(mesh, side) {
    box(mesh, -32, side*22, 0, 4, 16, 4, steel);
    box(mesh, -32, side*25, 0, 8, 5, 6, foil);
    for (const edge of [-1, 1]) {
        box(mesh, -32+edge*15, side*58, 0, 1, 60, 2, ceramic);
    }
    const cells = [[40, 78, 143], [51, 101, 172]];
    for (let row = 0; row < 6; row++) {
        const y = side*(33+row*10);
        box(mesh, -32, y+side*4.9, 0, 30, 0.8, 2, steel);
        for (let column = 0; column < 3; column++) {
            box(mesh, -42+column*10, y, 0, 9.2, 9, 1.6, cells[(row+column)%2]);
        }
    }
}

function addInsignia(mesh, side, enamel, red) {
    const z = side*17;
    const plate = [[-32,-7,z], [-18,-7,z], [-18,7,z], [-32,7,z]];
    if (side < 0) { plate.reverse(); }
    const points = [];
    for (let i = 0; i < 10; i++) {
        const angle = i*Math.PI/5;
        const radius = i%2 === 0 ? 5.6 : 2.5;
        points.push([-25+radius*Math.sin(angle), -radius*Math.cos(angle), z]);
    }
    mesh.push({vertices: plate, color: enamel, decal: {vertices: points, color: red}});
}

function addPorthole(mesh, x, side, depth, radius) {
    const rim = [];
    hull(rim, [[-3, radius], [1, radius, steel], [2, radius*.75, ceramic]]);
    for (const face of rim) {
        const vertices = face.vertices.map(([u, v, w]) => [x-side*w, v, side*(depth+u)]);
        const color = face.vertices.length > 4 ? graphite : face.color;
        mesh.push({vertices, color});
    }
}

function droneMesh(accent) {
    const mesh = [];
    hull(mesh,[[-47,7],[-40,5,steel],[-36,9,graphite],[-30,10,accent],
        [-27,10,steel],[-11,10,ceramic],[-10,10,graphite],[12,10,ceramic],
        [13,10,steel],[19,10,accent],[25,9,graphite],[35,8,ceramic],[41,5,steel],[43,3,glass]]);
    for (const sign of [-1,1]) {
        hull(mesh,[[-35,3],[-30,4,graphite],[-22,4,accent],[6,4,steel],[12,1,ceramic]],sign*10,0);
        box(mesh,-2,0,sign*10,38,4,2,graphite);
        for (const x of [-24,-21,6,9,12]) {
            box(mesh,x,0,sign*9.5,1.1,10,1,steel);
        }
        box(mesh,2,0,sign*11,25,1.4,1,foil);
    }
    return mesh;
}

// Транспорт с тремя рядами пассажирских модулей и кольцевым носовым отсеком.
function arkMesh() {
    const mesh = [];
    const jade = [38, 178, 153];
    hull(mesh, [[-69, 13], [-55, 10, graphite], [-49, 18, steel], [-43, 18, foil],
        [30, 16, steel], [34, 24, graphite], [40, 24, jade], [50, 23, ceramic],
        [56, 20, graphite], [64, 14, ceramic], [68, 8, steel]]);
    for (let i = 0; i < 6; i++) {
        const angle = i*Math.PI/3;
        const y = 18*Math.cos(angle);
        const z = 18*Math.sin(angle);
        hull(mesh, [[-49, 6], [-45, 9, steel], [-39, 9, jade], [-11, 9, ceramic],
            [-7, 9, graphite], [20, 9, ceramic], [25, 8, jade], [31, 5, steel]], y, z);
        box(mesh, -18, y*1.48, z*1.48, 24, 2, 2, glass);
    }
    return mesh;
}

const models = {
    ark: arkMesh(),
    ship: ineyMesh(),
    station: stationMesh(),
    friendly: droneMesh([38,196,200]),
    enemy: droneMesh([247,65,28])
};

function paintMesh(ctx, mesh, scale, transform) {
    const faces = [];
    for (const face of mesh) {
        const vertices = face.vertices.map(transform);
        const [a,b,c] = vertices;
        const ux = b.x-a.x, uy = b.y-a.y, uz = b.z-a.z;
        const vx = c.x-a.x, vy = c.y-a.y, vz = c.z-a.z;
        const nz = ux*vy - uy*vx;
        if (nz <= 0) { continue; }
        const nx = uy*vz-uz*vy;
        const ny = uz*vx-ux*vz;
        const length = Math.hypot(nx,ny,nz);
        const sun = Math.max(0, (-.46*nx-.69*ny+.55*nz)/length);
        const specular = Math.max(0, (-.26*nx-.4*ny+.88*nz)/length)**16;
        const light = .27 + sun + .55*specular;
        const [r,g,bv] = face.color;
        const color = 'rgb(' + r*light + ',' + (g*light+4) + ',' + (bv*light+12) + ')';
        const depth = vertices.reduce((sum,v) => sum + v.z, 0) / vertices.length;
        faces.push({vertices, color, depth});
        // Рисуем эмблему сразу после её основания на той же глубине.
        if (face.decal) {
            faces.push({
                vertices: face.decal.vertices.map(transform),
                color: 'rgb(' + face.decal.color.join(',') + ')',
                depth,
            });
        }
    }
    faces.sort((a,b) => a.depth-b.depth);
    ctx.save();
    ctx.scale(scale,scale);
    ctx.lineWidth = .4 / scale;
    for (const face of faces) {
        ctx.beginPath();
        for (const point of face.vertices) { ctx.lineTo(point.x,point.y); }
        ctx.closePath();
        ctx.fillStyle = ctx.strokeStyle = face.color;
        ctx.fill();
        ctx.stroke();
    }
    ctx.restore();
}

function attitude(yaw, pitch, roll, world = false) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const cr = Math.cos(roll), sr = Math.sin(roll);
    return ([x,y,z]) => {
        const u = cy*x + sy*z;
        const v = cp*y - sp*(cy*z-sy*x);
        const point = {x: cr*u-sr*v, y: sr*u+cr*v, z: sp*y+cp*(cy*z-sy*x)};
        return world ? rotateToCamera(point) : point;
    };
}

function glow(ctx, x, y, radius, colors) {
    const gradient = ctx.createRadialGradient(x,y,0,x,y,radius);
    colors.forEach((color,i) => gradient.addColorStop(i / (colors.length-1),color));
    ctx.fillStyle = gradient;
    ctx.fillRect(x-radius,y-radius,2*radius,2*radius);
}

function paintPlume(ctx, enemy, time) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const plume = enemy ? '#fa4823' : '#308cf3';
    const pulse = 1 + .12*Math.sin(time*47) + .08*Math.sin(time*73);
    ctx.translate(-45,0);
    ctx.scale(pulse,1);
    glow(ctx,0,0,22,[plume,plume+'66',plume+'00']);
    ctx.scale(3.9,.76);
    glow(ctx,-9,0,13,['#fffafa',plume+'aa',plume+'00']);
    glow(ctx,-4,0,8,['#ffffff','#fffdebd8','#ffffff00']);
    for (let i=0; i<7; i++) {
        const phase = (time*3 + i/7) % 1;
        ctx.globalAlpha = .65*(1-phase);
        glow(ctx,-phase*24,Math.sin(i*12+time*8)*phase*3,2+phase*2,['#ffffff',plume+'00']);
    }
    ctx.restore();
}

function paintDrone(ctx, x, y, scale, angle, enemy, time, burning = false) {
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(angle);
    ctx.scale(scale,scale);
    if (burning) { paintPlume(ctx, enemy, time); }
    paintMesh(ctx,enemy ? models.enemy : models.friendly,1,attitude(-.21,time*.55,0));
    ctx.restore();
}

function surface(canvas) {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const ratio = Math.min(devicePixelRatio,2);
    if (canvas.width !== Math.round(width*ratio) || canvas.height !== Math.round(height*ratio)) {
        canvas.width = Math.round(width*ratio);
        canvas.height = Math.round(height*ratio);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.clearRect(0,0,width,height);
    return {ctx,width,height};
}
