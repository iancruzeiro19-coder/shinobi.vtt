import { useCloudSync } from '../config/firebase.js';
import { VILLAGES } from '../dados/vilas.js';
import { getTestTypeBonusAndLabel } from '../dados/regras.js';
import { getPowerBonuses } from '../dados/poderes.js';
import { getAptitudePassiveBonuses } from '../dados/aptidoes.js';
import {
    state,
    readStore,
    loadLocal,
    saveLocal,
    getActiveChallenge
} from '../estado/estadoGlobal.js';
import {
    is3DReady,
    init3DDiceEngine,
    resizeDice3DCanvas,
    clearActive3DDice,
    animateRollOnStage
} from '../motor3d/cena3d.js';
import {
    fichaTexto,
    getPlayerSelectedTechniqueDefs,
    getActiveTechniquesSummary,
    getCurrentActionInfo,
    getPoolFormulaString
} from '../servicos/ficha.js';
import { turnOrder, applyDamage } from '../servicos/combate.js';
import { escapeHTML, showToast } from './notificacoes.js';
import { renderPlayersList } from './jogadoresUI.js';

export function switchToVTTView() {
    document.getElementById('lobby-screen').classList.add('hidden');
    document.getElementById('vtt-screen').classList.remove('hidden');
    document.getElementById('header-room-controls').classList.remove('hidden');
    document.getElementById('display-room-code').textContent = state.currentRoomCode;

    document.getElementById('btn-throw-3d-dice').classList.toggle('hidden', state.isMasterRole);
    document.getElementById('master-bonus-box').classList.toggle('hidden', !state.isMasterRole);
    if (!state.isMasterRole) state.selectedExtraBonus = 0;
    document.getElementById('btn-export-sheet').classList.toggle('hidden', state.isMasterRole);
    document.getElementById('btn-open-powers-modal').classList.toggle('hidden', state.isMasterRole);
    document.getElementById('btn-clear-history').classList.toggle('hidden', !state.isMasterRole);
    document.getElementById('enemy-form').classList.toggle('hidden', !state.isMasterRole);
    document.getElementById('initiative-panel').classList.add('hidden');
    document.getElementById('enemy-list').innerHTML = '';

    const masterPanel = document.getElementById('master-controls-panel');
    const jutsuSection = document.getElementById('player-jutsu-section');
    if (state.isMasterRole) {
        masterPanel.classList.remove('hidden');
        jutsuSection.classList.add('hidden');
    } else {
        masterPanel.classList.add('hidden');
        jutsuSection.classList.remove('hidden');
    }

    setTimeout(() => {
        if (!is3DReady()) init3DDiceEngine();
        resizeDice3DCanvas();
    }, 40);
}

export function switchToLobbyView() {
    clearActive3DDice();
    document.getElementById('vtt-screen').classList.add('hidden');
    document.getElementById('header-room-controls').classList.add('hidden');
    document.getElementById('lobby-screen').classList.remove('hidden');
}

export function updateAttackLabel() {
    const el = document.getElementById('attack-label');
    if (!el) return;
    const actionInfo = getCurrentActionInfo();
    if (actionInfo.hasManual && actionInfo.autoApplyEffect === 'suporte') {
        const tipo = actionInfo.mechanicalType || 'especial';
        el.textContent = `📋 ALVO (${tipo} • resolução manual, não altera HP automaticamente)`;
        return;
    }
    const textos = {
        dano: '⚔️ ALVO DO ATAQUE (diminui HP)',
        cura: '💚 ALVO DA CURA (aumenta HP)',
        suporte: '✨ ALVO (não altera HP)'
    };
    el.textContent = textos[actionInfo.autoApplyEffect] || textos.suporte;
}

export function updateTechniquePreviewUI() {
    const mine = state.currentRoomPlayers.find(p => p.uid === state.currentUser.uid);
    const techSum = getActiveTechniquesSummary(mine);
    const actionInfo = getCurrentActionInfo(mine);
    const pw = getPowerBonuses(mine?.powers || state.characterPowers);
    const aptBonus = getAptitudePassiveBonuses(mine?.aptitudes || state.selectedAptitudes || []);
    const descEl = document.getElementById('tech-preview-desc');
    const costEl = document.getElementById('tech-preview-cost');
    if (!descEl || !costEl) return;

    const totalRoll = pw.atkBonus + techSum.rollBonus;
    const totalDmg = pw.dmgBonus + techSum.dmgBonus;
    const totalHp = pw.hpBonus + (aptBonus.hpBonus || 0) + techSum.hpBonus;
    const totalCpMax = aptBonus.cpBonus || 0;
    const auto = [];
    if (totalRoll) auto.push(`+${totalRoll} Precisão/Dado`);
    if (totalDmg) auto.push(`+${totalDmg} Dano`);
    if (totalHp) auto.push(`+${totalHp} HP máx.`);
    if (totalCpMax) auto.push(`+${totalCpMax} CP máx.`);

    if (techSum.names.length === 0) {
        descEl.textContent = `Nenhum atalho ativo. Poderes e aptidões passivas aplicam automaticamente${auto.length ? ' (' + auto.join(', ') + ')' : ''}.`;
    } else {
        descEl.textContent = `Ativas: ${techSum.names.join(', ')}${auto.length ? ' • Total Bônus: ' + auto.join(', ') : ''}`;
    }

    if (actionInfo.hasManual) {
        costEl.textContent = techSum.cpCost > 0
            ? `Custo: ${techSum.cpCost} CP + manual`
            : 'Custo: manual';
    } else {
        costEl.textContent = `Custo: ${techSum.cpCost} CP`;
    }
    updateAttackLabel();
}

export function renderActiveTechniquesChecklist() {
    const container = document.getElementById('active-techniques-checklist');
    if (!container) return;
    const mine = state.currentRoomPlayers.find(p => p.uid === state.currentUser.uid);
    const myTechs = getPlayerSelectedTechniqueDefs(mine);

    const validLabels = new Set(myTechs.map(x => x.label));
    state.activeRollTechniques = state.activeRollTechniques.filter(lbl => validLabels.has(lbl));

    if (myTechs.length === 0) {
        container.innerHTML = `<div style="grid-column:1/-1; font-size:0.74rem; color:#94a3b8; background:var(--bg-panel); border:1px solid var(--border-color); border-radius:9px; padding:8px 10px;">Nenhum atalho fixado na mesa. Clique em "Poderes &amp; Aptidões" para fixar técnicas disponíveis.</div>`;
        return;
    }

    container.innerHTML = myTechs.map(({ label, tech }) => {
        const checked = state.activeRollTechniques.includes(label);
        const isManual = !tech.automation;
        const cp = tech.automation ? (tech.automation.cpCost ?? 0) : 0;
        const badgeLabel = isManual ? 'Manual' : (cp > 0 ? `${cp}CP` : '0CP');
        const subText = tech.baseEffectName && tech.baseEffectName !== tech.name
            ? `${tech.baseEffectName} • ${tech.desc || tech.detail || ''}`
            : (tech.desc || tech.detail || '');
        return `
            <button type="button" data-toggle-tech="${escapeHTML(label)}" class="village-btn ${checked ? 'active' : ''}" style="padding:6px 8px; flex-direction:column; align-items:flex-start; gap:1px;">
                <div style="display:flex; justify-content:space-between; width:100%; align-items:center; gap:4px;">
                    <span style="font-size:0.73rem; font-weight:700; color:#fff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${checked ? '☑ ' : '☐ '}${escapeHTML(tech.name)}</span>
                    <span class="font-mono" style="font-size:0.65rem; color:${isManual ? '#fde68a' : '#c084fc'}; flex-shrink:0;">${badgeLabel}</span>
                </div>
                <span style="font-size:0.64rem; color:#94a3b8;">${escapeHTML(subText)}</span>
            </button>
        `;
    }).join('');

    container.querySelectorAll('[data-toggle-tech]').forEach(btn => {
        btn.addEventListener('click', () => {
            const lbl = btn.dataset.toggleTech;
            if (state.activeRollTechniques.includes(lbl)) {
                state.activeRollTechniques = state.activeRollTechniques.filter(x => x !== lbl);
            } else {
                state.activeRollTechniques.push(lbl);
            }
            renderActiveTechniquesChecklist();
            updateTechniquePreviewUI();
            updateDiceTrayUI();
        });
    });
}

export function updateDiceTrayUI() {
    const container = document.getElementById('dice-tray-container');
    const countLabel = document.getElementById('tray-total-dice-count');
    const throwBtn = document.getElementById('btn-throw-3d-dice');
    const throwLabel = document.getElementById('btn-throw-label');
    if (!container || !countLabel || !throwBtn || !throwLabel) return;

    const orderedSides = Object.keys(state.dicePool).map(Number).sort((a, b) => a - b);
    const totalDice = orderedSides.reduce((acc, s) => acc + state.dicePool[s], 0);
    countLabel.textContent = `${totalDice} ${totalDice === 1 ? 'dado' : 'dados'}`;

    if (orderedSides.length === 0) {
        container.innerHTML = `<span style="font-size:0.75rem; color:#64748b; font-style:italic;">${state.isMasterRole ? 'Clique nos dados acima para montar a bandeja.' : 'Aguardando o Mestre liberar os dados...'}</span>`;
    } else {
        container.innerHTML = orderedSides.map(sides => `
            <span class="dice-chip">
                <span>${state.dicePool[sides]}x d${sides}</span>
                ${state.isMasterRole ? `<button type="button" data-remove-die="${sides}">×</button>` : ''}
            </span>
        `).join('');

        if (state.isMasterRole) {
            container.querySelectorAll('[data-remove-die]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const sides = parseInt(btn.dataset.removeDie, 10);
                    if (!state.dicePool[sides]) return;
                    state.dicePool[sides]--;
                    if (state.dicePool[sides] <= 0) delete state.dicePool[sides];
                    updateDiceTrayUI();
                });
            });
        }
    }

    const bonusDisplay = document.getElementById('bonus-display');
    if (bonusDisplay) {
        bonusDisplay.textContent = state.selectedExtraBonus > 0
            ? `+${state.selectedExtraBonus}`
            : `${state.selectedExtraBonus}`;
    }
    document.querySelectorAll('.bonus-pill-btn').forEach(btn => {
        btn.classList.toggle('active', parseInt(btn.dataset.bonus, 10) === state.selectedExtraBonus);
    });

    const myPlayer = state.currentRoomPlayers.find(p => p.uid === state.currentUser.uid);
    const activeAttrs = (myPlayer && myPlayer.attributes) ? myPlayer.attributes : state.characterAttributes;
    const activeCombatSkills = (myPlayer && myPlayer.combatSkills) ? myPlayer.combatSkills : state.combatSkills;
    const activeSocial = (myPlayer && myPlayer.socialAttributes) ? myPlayer.socialAttributes : state.socialAttributes;
    const activeSkills = (myPlayer && myPlayer.skills) ? myPlayer.skills : state.skills;
    const challenge = getActiveChallenge();
    const testType = (!state.isMasterRole && challenge && challenge.targetUid === state.currentUser.uid)
        ? (challenge.testType || 'none')
        : 'none';
    const testInfo = (!state.isMasterRole && testType !== 'none')
        ? getTestTypeBonusAndLabel(testType, activeAttrs, activeCombatSkills, activeSocial, activeSkills)
        : { bonus: 0, canTest: true };
    const attrBonus = testInfo.bonus || 0;
    const pw = !state.isMasterRole ? getPowerBonuses(myPlayer?.powers || state.characterPowers) : { atkBonus: 0, dmgBonus: 0 };
    const techSum = !state.isMasterRole ? getActiveTechniquesSummary(myPlayer) : { rollBonus: 0, dmgBonus: 0 };
    const effectiveExtraBonus = state.isMasterRole ? state.selectedExtraBonus : 0;
    const totalMod = effectiveExtraBonus + attrBonus + pw.atkBonus + techSum.rollBonus + techSum.dmgBonus;

    if (totalDice === 0) {
        throwLabel.textContent = state.isMasterRole ? 'Adicione dados na bandeja acima' : 'Aguardando o Mestre liberar os dados...';
        throwBtn.disabled = true;
        throwBtn.style.opacity = '0.55';
    } else if (!state.isMasterRole && testInfo.canTest === false) {
        throwLabel.textContent = testInfo.reason || 'Esta perícia exige treinamento (+1 ponto)';
        throwBtn.disabled = true;
        throwBtn.style.opacity = '0.55';
    } else {
        throwLabel.textContent = `Lançar ${getPoolFormulaString(totalMod)} na Mesa`;
        throwBtn.disabled = false;
        throwBtn.style.opacity = '1';
    }
}

export function renderRollHistory(rolls) {
    const el = document.getElementById('roll-history-list');
    if (!el) return;
    if (!rolls.length) {
        el.innerHTML = `<div style="text-align:center; padding:40px 12px; color:rgba(120,53,15,0.65); font-size:0.85rem; font-style:italic;">O pergaminho está em branco.<br>As invocações de dados aparecerão aqui!</div>`;
        return;
    }
    el.innerHTML = rolls.map(r => {
        const v = VILLAGES.find(item => item.id === r.village) || VILLAGES[0];
        const tStr = new Date(r.timestamp).toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        });
        const dcTag = (r.dc !== null && r.dc !== undefined)
            ? `<span style="font-size:0.65rem; font-weight:800; padding:1px 6px; border-radius:6px; margin-left:4px; background:${r.dcPassed ? 'rgba(16,185,129,0.2)' : 'rgba(220,38,38,0.2)'}; color:${r.dcPassed ? '#065f46' : '#991b1b'};">${r.dcPassed ? 'PASSOU' : 'FALHOU'} CD ${r.dc}</span>`
            : '';
        return `
            <div class="log-entry">
                <div style="min-width:0; flex:1;">
                    <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                        <span>${v.symbol}</span>
                        <span style="font-weight:700; font-size:0.78rem; color:#3b0764;">${r.secret ? '🔒 ' : ''}${escapeHTML(r.playerName)}</span>
                        <span class="font-mono" style="font-size:0.68rem; color:rgba(59,7,100,0.68);">• ${tStr}</span>
                        ${dcTag}
                    </div>
                    ${r.jutsu ? `<div class="font-ninja" style="font-size:0.76rem; font-weight:700; color:#581c87; margin-top:2px;">「${escapeHTML(r.jutsu)}」</div>` : ''}
                    <div class="font-mono" style="font-size:0.7rem; color:rgba(69,26,3,0.88); margin-top:2px;">
                        <strong>${escapeHTML(r.formula)}</strong> ➔ ${escapeHTML(r.breakdownText || '')}
                    </div>
                </div>
                <div class="log-total-badge">${r.total}</div>
            </div>
        `;
    }).join('');
}

function fillSelect(el, none, groups) {
    const prev = el.value;
    el.innerHTML = `<option value="">${none}</option>` + groups
        .filter(([, items]) => items.length)
        .map(([titulo, items]) =>
            `<optgroup label="${titulo}">` +
            items.map(([value, name, down]) =>
                `<option value="${value}" data-name="${escapeHTML(name)}">${escapeHTML(name)}${down ? ' (derrotado)' : ''}</option>`
            ).join('') +
            '</optgroup>'
        ).join('');
    el.value = groups.some(([, items]) => items.some(([v]) => v === prev)) ? prev : '';
}

function renderAttackSelects(players, list) {
    const groups = [
        ['Aliados', players.map(p => ['pl:' + p.uid, p.uid === state.currentUser.uid ? `${p.name} (você)` : p.name, p.hp <= 0])],
        ['NPCs', list.map(e => ['npc:' + e.id, e.name, state.isMasterRole ? e.hp <= 0 : e.down])]
    ];
    fillSelect(document.getElementById(state.isMasterRole ? 'attack-master' : 'attack-npc'), 'Ninguém (só rolar)', groups);
    const liberado = !state.isMasterRole && getActiveChallenge()?.targetUid === state.currentUser.uid;
    document.getElementById('attack-box').classList.toggle('hidden', !liberado);
    if (!liberado) document.getElementById('attack-npc').value = '';
    updateAttackLabel();
}

export function renderExtras(players) {
    const mine = !state.isMasterRole && players.find(p => p.uid === state.currentUser.uid);
    if (mine) saveLocal('shinobi_ultima_ficha', fichaTexto(mine));

    if (state.isMasterRole && state.enemies === null && state.currentRoomMeta) {
        state.enemies = loadLocal('shinobi_enemies_' + state.currentRoomCode, null)
            || (state.currentRoomMeta.enemies || []).map(e => ({ hp: e.down ? 0 : 20, maxHp: 20, ...e }));
    }

    const list = (state.isMasterRole ? state.enemies : state.currentRoomMeta?.enemies) || [];
    const ini = state.currentRoomMeta?.initiative;
    const btn = (id, a, label) => `<button type="button" class="x-btn" data-enemy="${id}" data-act="${a}">${label}</button>`;

    document.getElementById('enemy-list').innerHTML = list.map(e => {
        const down = state.isMasterRole ? e.hp <= 0 : e.down;
        const secret = !state.isMasterRole && e.hidden;
        return `
        <div class="x-row ${ini?.turn === e.id ? 'turn' : ''}" style="${down ? 'opacity:0.6;' : ''}">
            <strong>${escapeHTML(e.name)}</strong>${down ? ' <span style="color:#f87171; font-weight:800;">💀 DERROTADO</span>' : ''}
            <div class="font-mono">${secret ? 'HP ???' : `HP ${e.hp}/${e.maxHp}`}</div>
            ${state.isMasterRole ? `<div class="x-actions">${btn(e.id, 'hp-5', '-5')}${btn(e.id, 'hp-1', '-1')}${btn(e.id, 'hp1', '+1')}${btn(e.id, 'hp5', '+5')}${btn(e.id, 'eye', e.hidden ? '🙈 Escondido' : '👁 Visível')}${btn(e.id, 'del', '✕')}</div>` : ''}
        </div>`;
    }).join('') || '<p style="font-size:0.76rem; color:#64748b; margin-top:8px;">Nenhum inimigo na mesa.</p>';

    renderAttackSelects(players, list);
    applyDamage();

    const panel = document.getElementById('initiative-panel');
    panel.classList.toggle('hidden', !ini);
    if (ini) {
        const order = turnOrder(ini);
        document.getElementById('initiative-title').textContent = ini.turn === state.currentUser.uid
            ? 'É a SUA vez!'
            : `Iniciativa • Rodada ${ini.round}`;
        document.getElementById('initiative-list').innerHTML = order.map(([k, v], i) => `
            <div class="x-row ${ini.turn === k ? 'turn' : ''}" style="display:flex; justify-content:space-between; gap:8px;">
                <span>${i + 1}º ${escapeHTML(v.name)}${ini.turn === k ? ' ◀ vez' : ''}</span><strong class="font-mono">${v.value}</strong>
            </div>`).join('') || '<p style="font-size:0.76rem; color:#94a3b8; margin-top:8px;">Aguardando as rolagens...</p>';
        document.getElementById('initiative-list').insertAdjacentHTML('beforeend', players.filter(p => !ini.entries[p.uid]).map(p => `
            <div class="x-row" style="display:flex; justify-content:space-between; align-items:center; gap:8px; opacity:0.85;">
                <span>⏳ ${escapeHTML(p.name)}: falta rolar</span>
                ${state.isMasterRole ? `<button type="button" class="x-btn" data-ini="roll" data-uid="${p.uid}">Rolar por ele</button>` : ''}
            </div>`).join(''));
        document.getElementById('initiative-actions').innerHTML = state.isMasterRole
            ? '<button type="button" class="x-btn" data-ini="next">Próximo turno ▶</button><button type="button" class="x-btn" data-ini="end">Encerrar</button>'
            : (!ini.entries[state.currentUser.uid] ? '<button type="button" class="btn-primary-ninja" data-ini="roll">🎲 Rolar minha iniciativa</button>' : '');
        if (ini.turn === state.currentUser.uid && state.lastTurn !== ini.turn) showToast('É a sua vez!', 'success');
    }
    state.lastTurn = ini?.turn || null;
}

export function updateMasterRollLabel() {
    const paraMestre = document.getElementById('master-target-select').value === 'MASTER';
    document.getElementById('master-roll-label').textContent = paraMestre ? 'Rolar (Mestre)' : 'Rolar pelo Jogador';
}

export function refreshRoomState() {
    if (!state.currentRoomCode) return;

    let players = [];
    let rolls = [];
    let hasMaster = state.isMasterRole;

    if (useCloudSync) {
        players = [...state.currentRoomPlayers];
        rolls = state.isMasterRole
            ? [...state.currentRoomRolls, ...state.secretRolls].sort((a, b) => b.timestamp - a.timestamp)
            : [...state.currentRoomRolls];
        if (state.currentRoomMeta && state.currentRoomMeta.masterUid) {
            hasMaster = true;
        }
    } else {
        const store = readStore();
        players = Object.values(store.players || {})
            .filter(p => p.roomCode === state.currentRoomCode)
            .sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
        state.currentRoomPlayers = players;
        rolls = (store.rolls || [])
            .filter(r => r.roomCode === state.currentRoomCode)
            .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
        if (store.rooms[state.currentRoomCode] && store.rooms[state.currentRoomCode].masterUid) {
            hasMaster = true;
        }
    }

    renderPlayersList(players);
    renderExtras(players);
    renderActiveTechniquesChecklist();
    updateTechniquePreviewUI();
    document.getElementById('master-presence-banner').classList.toggle('hidden', !hasMaster);

    if (state.isMasterRole) {
        const sel = document.getElementById('master-target-select');
        const prev = sel.value;
        sel.innerHTML = `<option value="MASTER">Mestre (Rolagem Direta)</option>` +
            players.map(p => `<option value="${p.uid}">${escapeHTML(p.name)} (Nv. ${p.level || 4})</option>`).join('');
        if (prev && Array.from(sel.options).some(o => o.value === prev)) sel.value = prev;
        updateMasterRollLabel();
    }

    const challenge = getActiveChallenge();
    const banner = document.getElementById('player-challenge-banner');
    const lockBadge = document.getElementById('dice-lock-badge');

    if (!state.isMasterRole && challenge && challenge.targetUid === state.currentUser.uid) {
        if (state.appliedChallengeId !== challenge.id) {
            state.dicePool = { ...(challenge.dicePool || { 20: 1 }) };
            state.appliedChallengeId = challenge.id;
        }
        banner.classList.remove('hidden');
        const testInfo = challenge.testLabel ? ` • Teste: ${challenge.testLabel}` : '';
        document.getElementById('challenge-banner-text').textContent = (challenge.label || 'Teste liberado pelo Mestre') + testInfo;
        document.getElementById('challenge-dc-badge').textContent = challenge.dc ? `Meta: ${challenge.dc}+` : 'Sem restrição';
        lockBadge.textContent = 'Dados definidos pelo Mestre';
        lockBadge.style.color = '#34d399';
    } else if (!state.isMasterRole) {
        state.dicePool = {};
        state.appliedChallengeId = null;
        banner.classList.add('hidden');
        lockBadge.textContent = 'Bloqueado (Aguardando Mestre)';
        lockBadge.style.color = '#f87171';
    } else {
        banner.classList.add('hidden');
        lockBadge.textContent = 'Controle do Mestre';
        lockBadge.style.color = '#fbbf24';
    }

    updateDiceTrayUI();
    renderRollHistory(rolls);

    if (rolls.length > 0 && !state.animatedRollIds.has(rolls[0].id)) {
        state.animatedRollIds.add(rolls[0].id);
        animateRollOnStage(rolls[0]);
    }
}