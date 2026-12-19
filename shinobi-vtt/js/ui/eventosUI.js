import { createDefaultCombatSkills, createDefaultSocialAttributes } from '../dados/regras.js';
import { createDefaultSkills } from '../dados/pericias.js';
import { state, loadLocal, scheduleRoomRefresh } from '../estado/estadoGlobal.js';
import { exportSheet } from '../servicos/ficha.js';
import {
    adjustStat,
    adjustPlayerLevel,
    draftAttributePoint,
    draftSocialPoint,
    confirmAttributeUpgrade
} from '../servicos/personagem.js';
import { enterRoom, leaveRoom, kickPlayerFromRoom } from '../servicos/sala.js';
import {
    addDieToTray,
    clearDiceTray,
    masterRequestRoll,
    executePoolRoll
} from '../servicos/rolagens.js';
import {
    addEnemy,
    enemyAction,
    startInitiative,
    rollInitiative,
    nextTurn,
    endInitiative,
    clearHistory
} from '../servicos/combate.js';
import { showToast } from './notificacoes.js';
import { closeModal, openCharacterSheet, openPowersModal, openSkillsModal } from './modais.js';
import {
    renderLineageSelector,
    renderAptitudesBuilder,
    renderAbilitiesSelector,
    renderAttributesBuilder,
    renderCombatSkillsBuilder,
    renderSkillsBuilder,
    renderSocialBuilder,
    renderPowersBuilder,
    updateMasterLobbyToggle
} from './lobbyUI.js';
import {
    renderActiveTechniquesChecklist,
    updateTechniquePreviewUI,
    updateDiceTrayUI,
    updateMasterRollLabel
} from './mesaUI.js';

function bindExtraEvents() {
    const on = (id, ev, fn) => document.getElementById(id)?.addEventListener(ev, fn);

    on('btn-export-sheet', 'click', exportSheet);
    on('btn-open-powers-modal', 'click', openPowersModal);
    on('btn-add-enemy', 'click', addEnemy);
    on('btn-start-initiative', 'click', startInitiative);
    on('btn-clear-history', 'click', clearHistory);
    on('master-target-select', 'change', () => {
        updateMasterRollLabel();
        scheduleRoomRefresh();
    });

    on('enemy-list', 'click', ev => {
        const b = ev.target.closest('[data-enemy]');
        if (b) enemyAction(b.dataset.enemy, b.dataset.act);
    });

    on('initiative-list', 'click', ev => {
        const b = ev.target.closest('[data-ini="roll"]');
        if (b) rollInitiative(b.dataset.uid);
    });

    on('initiative-actions', 'click', ev => {
        const a = ev.target.closest('[data-ini]')?.dataset.ini;
        if (a === 'next') nextTurn();
        if (a === 'roll') rollInitiative();
        if (a === 'end') endInitiative();
    });

    on('players-list', 'click', ev => {
        const btn = ev.target.closest('[data-player-action]');
        if (!btn) return;
        const { playerAction, playerId, attrKey, delta, uid, name, field } = btn.dataset;

        if (playerAction === 'draft-attr') draftAttributePoint(playerId, attrKey, parseInt(delta, 10));
        else if (playerAction === 'draft-social') draftSocialPoint(playerId, attrKey, parseInt(delta, 10));
        else if (playerAction === 'open-powers') openPowersModal();
        else if (playerAction === 'open-skills') openSkillsModal();
        else if (playerAction === 'confirm-attr') confirmAttributeUpgrade(playerId);
        else if (playerAction === 'adjust-level') adjustPlayerLevel(playerId, parseInt(delta, 10));
        else if (playerAction === 'open-sheet') openCharacterSheet(uid);
        else if (playerAction === 'kick') kickPlayerFromRoom(playerId, uid, name);
        else if (playerAction === 'adjust-stat') adjustStat(playerId, field, parseInt(delta, 10));
    });

    const saved = loadLocal('shinobi_ultima_ficha', null);
    if (saved) {
        const fichaInput = document.getElementById('ficha-input');
        if (fichaInput) fichaInput.value = saved;
    }

    on('chk-have-char', 'change', ev => {
        document.getElementById('import-box').classList.toggle('hidden', !ev.target.checked);
        const last = loadLocal('shinobi_ultima_ficha', null);
        const fichaInput = document.getElementById('ficha-input');
        if (last && fichaInput && !fichaInput.value) fichaInput.value = last;
    });

    on('ficha-file', 'change', async ev => {
        const file = ev.target.files[0];
        if (file) document.getElementById('ficha-input').value = await file.text();
    });
}

export function bindAllUIEvents() {
    bindExtraEvents();

    document.getElementById('chk-is-master')?.addEventListener('change', updateMasterLobbyToggle);
    document.getElementById('btn-create-room')?.addEventListener('click', () => enterRoom(true));
    document.getElementById('btn-join-room')?.addEventListener('click', () => enterRoom(false));
    document.getElementById('btn-leave-room')?.addEventListener('click', () => leaveRoom(false));

    document.getElementById('btn-reset-attributes')?.addEventListener('click', () => {
        Object.keys(state.characterAttributes).forEach(k => {
            state.characterAttributes[k] = 0;
        });
        state.combatSkills = createDefaultCombatSkills();
        state.skills = createDefaultSkills();
        state.socialAttributes = createDefaultSocialAttributes();
        state.selectedLineages = [];
        state.allowLineageCombo = false;
        state.characterPowers = {};
        state.selectedAptitudes = [];
        state.selectedAbilities = [];
        state.activeRollTechniques = [];

        renderLineageSelector();
        renderAttributesBuilder();
        renderCombatSkillsBuilder();
        renderSkillsBuilder();
        renderSocialBuilder();
        renderPowersBuilder();
        renderAptitudesBuilder();
        renderAbilitiesSelector();
        renderActiveTechniquesChecklist();
        updateTechniquePreviewUI();
        updateDiceTrayUI();
    });

    document.getElementById('btn-reset-combat-skills')?.addEventListener('click', () => {
        state.combatSkills = createDefaultCombatSkills();
        renderCombatSkillsBuilder();
        renderAptitudesBuilder();
    });

    document.getElementById('btn-reset-skills')?.addEventListener('click', () => {
        state.skills = createDefaultSkills();
        renderSkillsBuilder();
    });

    document.getElementById('btn-reset-aptitudes')?.addEventListener('click', () => {
        state.selectedAptitudes = [];
        renderAptitudesBuilder();
        renderSkillsBuilder();
        renderPowersBuilder();
        renderAttributesBuilder();
        renderAbilitiesSelector();
        renderActiveTechniquesChecklist();
        updateTechniquePreviewUI();
        updateDiceTrayUI();
    });

    document.getElementById('btn-reset-social')?.addEventListener('click', () => {
        state.socialAttributes = createDefaultSocialAttributes();
        renderSocialBuilder();
    });

    document.getElementById('btn-close-sheet')?.addEventListener('click', closeModal);
    document.getElementById('character-sheet-modal')?.addEventListener('click', (e) => {
        if (e.target.id === 'character-sheet-modal') closeModal();
    });

    document.getElementById('btn-copy-invite')?.addEventListener('click', async () => {
        if (!state.currentRoomCode) return;
        let shareUrl = '';
        try {
            const u = new URL(window.location.href);
            u.searchParams.set('sala', state.currentRoomCode);
            shareUrl = ` | Link: ${u.toString()}`;
        } catch (e) {}

        const inviteText = `Entre na minha Mesa Virtual Shinobi! Código da Sala: ${state.currentRoomCode}${shareUrl}`;
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(inviteText);
                showToast(`Convite e código ${state.currentRoomCode} copiados!`, 'success');
                return;
            }
        } catch (e) {}

        const ta = document.createElement('textarea');
        ta.value = inviteText;
        document.body.appendChild(ta);
        ta.select();
        try {
            document.execCommand('copy');
            showToast(`Convite e código ${state.currentRoomCode} copiados!`, 'success');
        } catch (e) {}
        document.body.removeChild(ta);
    });

    document.getElementById('btn-toggle-sound')?.addEventListener('click', () => {
        state.soundEnabled = !state.soundEnabled;
        const icon = document.getElementById('sound-icon');
        if (icon) {
            icon.className = state.soundEnabled ? 'fa-solid fa-volume-high' : 'fa-solid fa-volume-xmark';
        }
    });

    document.querySelectorAll('[data-add-die]').forEach(btn => {
        btn.addEventListener('click', () => addDieToTray(parseInt(btn.dataset.addDie, 10)));
    });

    document.getElementById('btn-clear-tray')?.addEventListener('click', clearDiceTray);

    document.querySelectorAll('.bonus-pill-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            state.selectedExtraBonus = parseInt(btn.dataset.bonus, 10);
            updateDiceTrayUI();
        });
    });

    document.getElementById('btn-bonus-minus')?.addEventListener('click', () => {
        state.selectedExtraBonus--;
        updateDiceTrayUI();
    });

    document.getElementById('btn-bonus-plus')?.addEventListener('click', () => {
        state.selectedExtraBonus++;
        updateDiceTrayUI();
    });

    document.getElementById('btn-throw-3d-dice')?.addEventListener('click', () => executePoolRoll(false));
    document.getElementById('btn-master-request-roll')?.addEventListener('click', masterRequestRoll);
    document.getElementById('btn-master-execute-roll')?.addEventListener('click', () => executePoolRoll(true));
}