export function createFaceTex(num, fontSize) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');

    const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 150);
    grad.addColorStop(0, '#6d28d9');
    grad.addColorStop(1, '#3b1280');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    ctx.font = `900 ${fontSize}px Cinzel, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 11;
    ctx.strokeStyle = 'rgba(20, 0, 50, 0.95)';
    ctx.strokeText(String(num), 128, 130);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(num), 128, 130);

    if (String(num) === '6' || String(num) === '9') {
        ctx.fillRect(128 - fontSize * 0.25, 130 + fontSize * 0.45, fontSize * 0.5, 6);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return tex;
}

export function createDie(sides, value) {
    let geometry;
    if (sides === 4) geometry = new THREE.TetrahedronGeometry(1.15);
    else if (sides === 6) geometry = new THREE.BoxGeometry(1.2, 1.2, 1.2);
    else if (sides === 8) geometry = new THREE.OctahedronGeometry(1.05);
    else if (sides === 12) geometry = new THREE.DodecahedronGeometry(1.0);
    else geometry = new THREE.IcosahedronGeometry(1.05, 0);

    const geo = geometry.index ? geometry.toNonIndexed() : geometry;
    const pos = geo.attributes.position;
    const faces = [];

    for (let i = 0; i < pos.count; i += 3) {
        const a = new THREE.Vector3().fromBufferAttribute(pos, i);
        const b = new THREE.Vector3().fromBufferAttribute(pos, i + 1);
        const c = new THREE.Vector3().fromBufferAttribute(pos, i + 2);
        const normal = new THREE.Vector3().subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)).normalize();
        let face = faces.find(f => f.normal.dot(normal) > 0.99);
        if (!face) faces.push(face = { normal, tris: [], verts: [] });
        face.tris.push(i);
        [a, b, c].forEach(v => {
            if (!face.verts.some(o => o.distanceTo(v) < 0.001)) face.verts.push(v);
        });
    }

    const chosen = (value - 1) % faces.length;
    const font = sides === 6 ? 130 : sides === 12 ? 105 : sides === 4 || sides === 8 ? 88 : 72;
    const uv = new Float32Array(pos.count * 2);
    const materials = [];
    let chosenBasis;

    faces.forEach((f, idx) => {
        const center = f.verts.reduce((acc, v) => acc.add(v), new THREE.Vector3()).divideScalar(f.verts.length);
        let upDir = new THREE.Vector3().subVectors(f.verts[0], center);
        if (sides === 6) upDir.add(new THREE.Vector3().subVectors(f.verts[1], center));
        const up = upDir.normalize();
        const right = new THREE.Vector3().crossVectors(up, f.normal).normalize();
        const radius = Math.max(...f.verts.map(v => v.distanceTo(center)));
        const scale = (sides === 6 ? 0.68 : 0.5) / radius;

        f.tris.forEach(t => {
            for (let k = 0; k < 3; k++) {
                const v = new THREE.Vector3().fromBufferAttribute(pos, t + k).sub(center);
                uv[(t + k) * 2] = 0.5 + v.dot(right) * scale;
                uv[(t + k) * 2 + 1] = 0.5 + v.dot(up) * scale;
            }
        });

        const num = idx === chosen ? value : ((value - 1 + idx - chosen + sides * 2) % sides) + 1;
        materials.push(new THREE.MeshStandardMaterial({
            map: createFaceTex(num, num > 99 ? font * 0.75 : font),
            color: 0xc4c4c4,
            roughness: 0.45,
            metalness: 0.15
        }));

        if (idx === chosen) chosenBasis = new THREE.Matrix4().makeBasis(right, up, f.normal);
    });

    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.clearGroups();
    faces.forEach((f, idx) => f.tris.forEach(t => geo.addGroup(t, 3, idx)));

    const group = new THREE.Group();
    group.add(new THREE.Mesh(geo, materials));
    group.add(new THREE.LineSegments(
        new THREE.EdgesGeometry(geo, 15),
        new THREE.LineBasicMaterial({ color: 0xc4b5fd, transparent: true, opacity: 0.7 })
    ));

    const toCamera = new THREE.Vector3(0, 10.5, 6.9).normalize();
    const screenRight = new THREE.Vector3(1, 0, 0);
    const screenUp = new THREE.Vector3().crossVectors(toCamera, screenRight);
    const target = new THREE.Matrix4().makeBasis(screenRight, screenUp, toCamera);
    const rotation = target.multiply(chosenBasis.transpose());

    return {
        group,
        finalQuat: new THREE.Quaternion().setFromRotationMatrix(rotation)
    };
}