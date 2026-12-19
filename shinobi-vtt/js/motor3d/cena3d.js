import { VILLAGES } from "../dados/vilas.js";
import { playNinjaSound } from "../servicos/audio.js";
import { createArenaTatamiTexture } from "./texturaArena.js";
import { createDie } from "./fabricaDados.js";

let scene3D = null;
let camera3D = null;
let renderer3D = null;
let active3DDice = [];
let is3DInitialized = false;
let pendingCb = null;
let lastT = performance.now();

export const is3DReady = () => is3DInitialized;

export function init3DDiceEngine() {
    const canvas = document.getElementById('dice-3d-canvas');
    if (!canvas || is3DInitialized || typeof THREE === 'undefined') return;

    scene3D = new THREE.Scene();
    const parent = canvas.parentElement;
    const w = parent.clientWidth || 600;
    const h = parent.clientHeight || 300;

    camera3D = new THREE.PerspectiveCamera(38, w / h, 0.1, 100);
    camera3D.position.set(0, 10.5, 7.2);
    camera3D.lookAt(0, 0, 0.3);

    renderer3D = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer3D.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer3D.setSize(w, h, false);

    scene3D.add(new THREE.AmbientLight(0xffffff, 0.82));
    const dirLight = new THREE.DirectionalLight(0xfffbeb, 0.85);
    dirLight.position.set(4, 14, 6);
    scene3D.add(dirLight);

    const tableGeo = new THREE.PlaneGeometry(17.5, 14.5);
    const tableMat = new THREE.MeshStandardMaterial({
        map: createArenaTatamiTexture(),
        roughness: 0.82,
        metalness: 0.05
    });
    const table = new THREE.Mesh(tableGeo, tableMat);
    table.rotation.x = -Math.PI / 2;
    scene3D.add(table);

    is3DInitialized = true;
    window.addEventListener('resize', resizeDice3DCanvas);
    loop3D();
}

export function resizeDice3DCanvas() {
    const canvas = document.getElementById('dice-3d-canvas');
    if (!canvas || !renderer3D || !camera3D) return;
    const parent = canvas.parentElement;
    if (!parent || parent.clientWidth <= 0 || parent.clientHeight <= 0) return;

    camera3D.aspect = parent.clientWidth / parent.clientHeight;
    camera3D.updateProjectionMatrix();
    renderer3D.setSize(parent.clientWidth, parent.clientHeight, false);
}

export function clearActive3DDice() {
    if (!scene3D) return;
    active3DDice.forEach(d => scene3D.remove(d.mesh));
    active3DDice = [];
}

export function animateRollOnStage(roll) {
    if (!is3DInitialized) init3DDiceEngine();
    resizeDice3DCanvas();
    clearActive3DDice();
    pendingCb = null;

    document.getElementById('stage-empty-hint').classList.add('hidden');
    document.getElementById('stage-active-header').classList.remove('hidden');
    document.getElementById('stage-hud-bottom').classList.add('hidden');

    const village = VILLAGES.find(v => v.id === roll.village) || VILLAGES[0];
    document.getElementById('stage-player-badge').textContent = `${village.symbol} ${roll.playerName}`;
    document.getElementById('stage-formula').textContent = roll.formula;
    document.getElementById('stage-jutsu').textContent = roll.jutsu ? `「 ${roll.jutsu} 」` : 'Rolagem na Mesa';
    document.getElementById('stage-crit-label').innerHTML = `<span class="font-mono" style="font-size:0.72rem; color:#d8b4fe;">Rolando...</span>`;

    playNinjaSound('roll');

    const items = (roll.diceDetails && roll.diceDetails.length)
        ? roll.diceDetails.slice(0, 10)
        : [{ sides: 20, value: roll.total }];

    items.forEach((it, idx) => {
        const die = createDie(it.sides, it.value);
        const mesh = die.group;
        const targetX = (idx - (items.length - 1) / 2) * 1.85;
        const targetZ = (idx % 2 === 0 ? -0.45 : 0.75);
        mesh.position.set(targetX - 6, 4.6, targetZ - 2);
        scene3D.add(mesh);

        const axis = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, -1).normalize();
        active3DDice.push({
            mesh,
            targetX,
            targetZ,
            startX: targetX - 6,
            startZ: targetZ - 2,
            floorY: 0.85,
            elapsed: 0,
            duration: 2.0 + idx * 0.06,
            axis,
            finalQuat: die.finalQuat
        });
    });

    pendingCb = () => {
        document.getElementById('stage-hud-bottom').classList.remove('hidden');
        document.getElementById('stage-total').textContent = roll.total;
        const modStr = roll.modifier > 0 ? ` + ${roll.modifier}` : (roll.modifier < 0 ? ` - ${Math.abs(roll.modifier)}` : '');
        document.getElementById('stage-breakdown').textContent = `${roll.breakdownText || ''}${modStr}`;

        let statusBadge = '';
        if (roll.dc !== null && roll.dc !== undefined) {
            statusBadge = roll.dcPassed
                ? `<span style="padding:3px 8px; border-radius:999px; background:rgba(16,185,129,0.25); color:#6ee7b7; font-size:0.68rem; font-weight:800;">SUCESSO (CD ${roll.dc})</span>`
                : `<span style="padding:3px 8px; border-radius:999px; background:rgba(239,68,68,0.25); color:#fca5a5; font-size:0.68rem; font-weight:800;">FALHA (CD ${roll.dc})</span>`;
        }
        document.getElementById('stage-crit-label').innerHTML = statusBadge;
        playNinjaSound('crit');
    };
}

function loop3D() {
    requestAnimationFrame(loop3D);
    const now = performance.now();
    const dt = Math.min((now - lastT) / 1000, 0.05);
    lastT = now;

    if (active3DDice.length > 0) {
        let doneAll = true;
        active3DDice.forEach(d => {
            d.elapsed += dt;
            const t = Math.min(d.elapsed / d.duration, 1);
            const ease = 1 - Math.pow(1 - t, 3);
            d.mesh.position.x = d.startX + (d.targetX - d.startX) * ease;
            d.mesh.position.z = d.startZ + (d.targetZ - d.startZ) * ease;
            d.mesh.position.y = d.floorY + Math.abs(Math.cos(t * Math.PI * 3.5)) * 3.6 * Math.pow(1 - t, 2);
            const tumble = new THREE.Quaternion().setFromAxisAngle(d.axis, Math.pow(1 - t, 2) * Math.PI * 12);
            d.mesh.quaternion.copy(tumble.multiply(d.finalQuat));
            if (t < 1) doneAll = false;
        });

        if (doneAll && pendingCb) {
            const fn = pendingCb;
            pendingCb = null;
            fn();
        }
    }

    if (renderer3D && scene3D && camera3D) {
        renderer3D.render(scene3D, camera3D);
    }
}