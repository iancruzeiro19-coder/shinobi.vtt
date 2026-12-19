export function createArenaTatamiTexture() {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 1024;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#9ca3af';
    ctx.fillRect(0, 0, 1024, 1024);

    ctx.strokeStyle = '#4b5563';
    ctx.lineWidth = 4;
    for (let y = 0; y < 1024; y += 128) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(1024, y);
        ctx.stroke();
    }

    ctx.fillStyle = '#1f2937';
    ctx.beginPath();
    ctx.arc(0, 480, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#6b7280';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(1024, 480, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const marginX = 96;
    const arenaW = 1024 - marginX * 2;
    ctx.fillStyle = '#6b3410';
    ctx.fillRect(marginX - 18, 0, arenaW + 36, 1024);

    ctx.fillStyle = '#3b1a06';
    for (let y = 24; y < 1024; y += 52) {
        ctx.beginPath();
        ctx.arc(marginX - 9, y, 6, 0, Math.PI * 2);
        ctx.arc(1024 - marginX + 9, y, 6, 0, Math.PI * 2);
        ctx.fill();
    }

    ctx.fillStyle = '#738d58';
    ctx.fillRect(marginX, 0, arenaW, 1024);

    const shadowGradLeft = ctx.createLinearGradient(marginX, 0, marginX + 42, 0);
    shadowGradLeft.addColorStop(0, 'rgba(20, 35, 14, 0.55)');
    shadowGradLeft.addColorStop(1, 'rgba(20, 35, 14, 0)');
    ctx.fillStyle = shadowGradLeft;
    ctx.fillRect(marginX, 0, 42, 1024);

    const shadowGradRight = ctx.createLinearGradient(1024 - marginX, 0, 1024 - marginX - 42, 0);
    shadowGradRight.addColorStop(0, 'rgba(20, 35, 14, 0.55)');
    shadowGradRight.addColorStop(1, 'rgba(20, 35, 14, 0)');
    ctx.fillStyle = shadowGradRight;
    ctx.fillRect(1024 - marginX - 42, 0, 42, 1024);

    ctx.save();
    ctx.beginPath();
    ctx.arc(512, 64, 235, 0, Math.PI, false);
    ctx.fillStyle = '#89a36c';
    ctx.fill();
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#253318';
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#253318';
    ctx.fillRect(marginX, 56, 182, 12);
    ctx.fillRect(1024 - marginX - 182, 56, 182, 12);

    const subGrid = 32;
    ctx.strokeStyle = 'rgba(34, 48, 22, 0.28)';
    ctx.lineWidth = 1.5;
    for (let x = marginX; x <= 1024 - marginX; x += subGrid) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 1024);
        ctx.stroke();
    }
    for (let y = 0; y <= 1024; y += subGrid) {
        ctx.beginPath();
        ctx.moveTo(marginX, y);
        ctx.lineTo(1024 - marginX, y);
        ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(26, 38, 16, 0.65)';
    ctx.lineWidth = 3.5;
    const bigStep = arenaW / 5;
    for (let i = 1; i < 5; i++) {
        const gx = marginX + i * bigStep;
        ctx.beginPath();
        ctx.moveTo(gx, 64);
        ctx.lineTo(gx, 960);
        ctx.stroke();
    }
    for (let gy = 192; gy <= 960; gy += 160) {
        ctx.beginPath();
        ctx.moveTo(marginX, gy);
        ctx.lineTo(1024 - marginX, gy);
        ctx.stroke();
    }

    ctx.fillStyle = '#d1d5db';
    ctx.fillRect(marginX - 12, 956, 230, 68);
    ctx.fillRect(1024 - marginX - 218, 956, 230, 68);
    ctx.strokeStyle = '#6b3410';
    ctx.lineWidth = 8;
    ctx.strokeRect(marginX - 12, 956, 230, 68);
    ctx.strokeRect(1024 - marginX - 218, 956, 230, 68);

    ctx.strokeStyle = '#374151';
    ctx.lineWidth = 3;
    for (let bx = marginX; bx < marginX + 215; bx += 22) {
        ctx.beginPath();
        ctx.moveTo(bx, 956);
        ctx.lineTo(bx, 1024);
        ctx.stroke();
    }
    for (let bx = 1024 - marginX - 210; bx < 1024 - marginX + 10; bx += 22) {
        ctx.beginPath();
        ctx.moveTo(bx, 956);
        ctx.lineTo(bx, 1024);
        ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return tex;
}