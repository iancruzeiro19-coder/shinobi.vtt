import { initCloudConnection } from './config/firebase.js';
import { state, registerRefreshHandler } from './estado/estadoGlobal.js';
import { setupLocalSyncListeners } from './servicos/sincronizacao.js';
import { restoreSession } from './servicos/sala.js';
import { escapeHTML } from './ui/notificacoes.js';
import {
    renderNcSelector,
    renderVillageSelector,
    renderLineageSelector,
    renderAptitudesBuilder,
    renderAbilitiesSelector,
    renderAttributesBuilder,
    renderCombatSkillsBuilder,
    renderSkillsBuilder,
    renderPowersBuilder,
    renderSocialBuilder,
    updateMasterLobbyToggle
} from './ui/lobbyUI.js';
import {
    renderActiveTechniquesChecklist,
    updateTechniquePreviewUI,
    updateDiceTrayUI,
    refreshRoomState
} from './ui/mesaUI.js';
import { bindAllUIEvents } from './ui/eventosUI.js';

function bootShinobiVTT() {
    try {
        const params = new URLSearchParams(window.location.search);
        const sala = params.get('sala');
        if (sala) {
            const codeInput = document.getElementById('invite-code-input');
            if (codeInput) codeInput.value = sala.toUpperCase();
        }
    } catch (e) {}

    registerRefreshHandler(refreshRoomState);
    setupLocalSyncListeners();

    state.authReadyPromise = initCloudConnection({
        onStatus: (color, text) => {
            const statusEl = document.getElementById('auth-status');
            if (statusEl) {
                const dotColor = color === '#f87171' ? '#a855f7' : (color === '#34d399' ? '#10b981' : '#f59e0b');
                statusEl.innerHTML = `<span style="width:8px; height:8px; border-radius:50%; background:${dotColor};"></span><span style="color:${color};">${escapeHTML(text)}</span>`;
            }
        },
        onAuthenticated: (user) => {
            state.currentUser = user;
        }
    });

    renderNcSelector();
    renderVillageSelector();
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
    updateMasterLobbyToggle();
    bindAllUIEvents();
    restoreSession();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootShinobiVTT);
} else {
    bootShinobiVTT();
}