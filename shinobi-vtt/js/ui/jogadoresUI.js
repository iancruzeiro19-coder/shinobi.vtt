import { VILLAGES } from '../dados/vilas.js';
import {
    ATTRIBUTE_DEFS,
    COMBAT_SKILL_DEFS,
    SOCIAL_ATTR_DEFS,
    getCombatSkillFinal,
    getSocialCapForLevel,
    getRankAndPointsForLevel,
    getMaxAttributeCapForLevel
} from '../dados/regras.js';
import { getLineageById } from '../dados/linhagens.js';
import { getAptitudeById } from '../dados/aptidoes.js';
import { state } from '../estado/estadoGlobal.js';
import { escapeHTML } from './notificacoes.js';

export function renderPlayersList(players) {
    document.getElementById('player-count').textContent = players.length;
    const listEl = document.getElementById('players-list');
    if (!listEl) return;

    if (players.length === 0) {
        listEl.innerHTML = `<p style="text-align:center; font-size:0.8rem; color:#64748b; padding:16px;">Nenhum shinobi na sala ainda.</p>`;
        return;
    }

    listEl.innerHTML = players.map(p => {
        const village = VILLAGES.find(v => v.id === p.village) || VILLAGES[0];
        const isMe = p.uid === state.currentUser.uid;
        const hpPct = Math.max(0, Math.min(100, Math.round((p.hp / (p.maxHp || 1)) * 100)));
        const cpPct = Math.max(0, Math.min(100, Math.round((p.chakra / (p.maxChakra || 1)) * 100)));
        const attrs = p.attributes || {};
        const lvl = p.level || 4;
        const rankLabel = p.rank || getRankAndPointsForLevel(lvl).rank;
        const unspentPts = p.unspentAttrPoints || 0;
        const unspentPwr = p.unspentPowerPoints || 0;
        const unspentSocial = p.unspentSocialPoints || 0;
        const unspentSkills = p.unspentSkillPoints || 0;
        const lockedAttrs = p.lockedAttributes || attrs;
        const maxAttrCap = getMaxAttributeCapForLevel(lvl);

        const socialAttrs = p.socialAttributes || { carisma: 0, manipulacao: 0 };
        const lockedSocial = p.lockedSocialAttributes || socialAttrs;
        const socialCap = getSocialCapForLevel(lvl);

        const lineages = Array.isArray(p.lineages) ? p.lineages : [];
        const lineageNames = lineages.map(id => getLineageById(id)?.name || id);
        const aptitudes = Array.isArray(p.aptitudes) ? p.aptitudes : [];
        const aptitudeNames = aptitudes.map(item => {
            const id = typeof item === 'string' ? item : item?.id;
            return getAptitudeById(id)?.name || id;
        });

        const miniAttrs = ATTRIBUTE_DEFS.map(a => {
            const curVal = attrs[a.key] || 0;
            const minLocked = lockedAttrs[a.key] !== undefined ? lockedAttrs[a.key] : curVal;
            const canSpend = isMe && unspentPts > 0 && curVal < maxAttrCap;
            const canRefundDraft = isMe && curVal > minLocked;

            return `
                <div class="mini-attr-cell" title="${a.label}: ${curVal}">
                    <span style="display:block; font-size:0.58rem; color:#94a3b8; text-transform:uppercase;">${a.label.slice(0, 3)}</span>
                    <span class="font-mono" style="font-weight:800; font-size:0.74rem; color:#d8b4fe;">${curVal}</span>
                    ${(isMe && (unspentPts > 0 || canRefundDraft)) ? `
                        <div style="display:flex; justify-content:center; gap:2px; margin-top:2px;">
                            ${canRefundDraft ? `<button type="button" data-player-action="draft-attr" data-player-id="${p.id}" data-attr-key="${a.key}" data-delta="-1" style="background:#312e81; border:none; color:#fff; width:14px; height:14px; border-radius:3px; font-size:0.65rem; font-weight:800; cursor:pointer; line-height:1;">-</button>` : ''}
                            ${canSpend ? `<button type="button" data-player-action="draft-attr" data-player-id="${p.id}" data-attr-key="${a.key}" data-delta="1" style="background:#9333ea; border:none; color:#fff; width:14px; height:14px; border-radius:3px; font-size:0.65rem; font-weight:800; cursor:pointer; line-height:1;">+</button>` : ''}
                        </div>
                    ` : ''}
                </div>
            `;
        }).join('');

        const combatSkillsHtml = COMBAT_SKILL_DEFS.map(s => {
            const finalVal = getCombatSkillFinal(s.key, p.combatSkills, attrs);
            return `
                <div class="mini-attr-cell" title="${s.label}: ${finalVal}">
                    <span style="display:block; font-size:0.56rem; color:#94a3b8;">${s.short}</span>
                    <span class="font-mono" style="font-weight:800; font-size:0.72rem; color:#34d399;">${finalVal}</span>
                </div>
            `;
        }).join('');

        const socialAttrsHtml = SOCIAL_ATTR_DEFS.map(s => {
            const curVal = socialAttrs[s.key] || 0;
            const minLocked = lockedSocial[s.key] !== undefined ? lockedSocial[s.key] : curVal;
            const canSpend = isMe && unspentSocial > 0 && curVal < socialCap;
            const canRefund = isMe && curVal > minLocked;
            return `
                <div class="mini-attr-cell" title="${s.label}: ${curVal}">
                    <span style="display:block; font-size:0.56rem; color:#94a3b8;">${s.label.slice(0, 3).toUpperCase()}</span>
                    <span class="font-mono" style="font-weight:800; font-size:0.72rem; color:#f472b6;">${curVal}</span>
                    ${(isMe && (unspentSocial > 0 || canRefund)) ? `
                        <div style="display:flex; justify-content:center; gap:2px; margin-top:2px;">
                            ${canRefund ? `<button type="button" data-player-action="draft-social" data-player-id="${p.id}" data-attr-key="${s.key}" data-delta="-1" style="background:#312e81; border:none; color:#fff; width:14px; height:14px; border-radius:3px; font-size:0.65rem; font-weight:800; cursor:pointer; line-height:1;">-</button>` : ''}
                            ${canSpend ? `<button type="button" data-player-action="draft-social" data-player-id="${p.id}" data-attr-key="${s.key}" data-delta="1" style="background:#db2777; border:none; color:#fff; width:14px; height:14px; border-radius:3px; font-size:0.65rem; font-weight:800; cursor:pointer; line-height:1;">+</button>` : ''}
                        </div>
                    ` : ''}
                </div>
            `;
        }).join('');

        const hasUnconfirmedSocial = isMe && SOCIAL_ATTR_DEFS.some(
            s => (socialAttrs[s.key] || 0) > (lockedSocial[s.key] !== undefined ? lockedSocial[s.key] : (socialAttrs[s.key] || 0))
        );
        const hasUnconfirmedPoints = hasUnconfirmedSocial || (isMe && Object.keys(attrs).some(
            k => (attrs[k] || 0) > (lockedAttrs[k] !== undefined ? lockedAttrs[k] : (attrs[k] || 0))
        ));

        const levelUpBox = (isMe && (unspentPts > 0 || hasUnconfirmedPoints || unspentPwr > 0 || unspentSocial > 0 || unspentSkills > 0)) ? `
            <div style="background:rgba(147,51,234,0.22); border:1px solid #c084fc; border-radius:8px; padding:7px 9px; margin-top:6px; display:flex; align-items:center; justify-content:space-between; gap:6px; flex-wrap:wrap;">
                <span style="font-size:0.7rem; font-weight:700; color:#f3e8ff;">
                    <i class="fa-solid fa-arrow-up-right-dots" style="color:#fbbf24;"></i>
                    ${[
                        unspentPts > 0 ? `${unspentPts} pt(s) atributo` : '',
                        unspentSkills > 0 ? `${unspentSkills} pt(s) perícia` : '',
                        unspentSocial > 0 ? `${unspentSocial} pt(s) social` : '',
                        unspentPwr > 0 ? `${unspentPwr} PP livre(s)` : ''
                    ].filter(Boolean).join(' • ') || 'Confirmar melhoria?'}
                </span>
                <div style="display:flex; gap:4px; flex-wrap:wrap;">
                    ${unspentSkills > 0 ? `
                        <button type="button" data-player-action="open-skills" style="background:#0891b2; border:none; color:#fff; padding:4px 8px; border-radius:6px; font-size:0.68rem; font-weight:800; cursor:pointer;">
                            Perícias
                        </button>
                    ` : ''}
                    ${unspentPwr > 0 ? `
                        <button type="button" data-player-action="open-powers" style="background:#7e22ce; border:none; color:#fff; padding:4px 8px; border-radius:6px; font-size:0.68rem; font-weight:800; cursor:pointer;">
                            Poderes/Apt.
                        </button>
                    ` : ''}
                    ${hasUnconfirmedPoints ? `
                        <button type="button" data-player-action="confirm-attr" data-player-id="${p.id}" style="background:linear-gradient(90deg, #10b981, #059669); border:none; color:#fff; padding:4px 9px; border-radius:6px; font-size:0.68rem; font-weight:800; cursor:pointer;">
                            Confirmar
                        </button>
                    ` : ''}
                </div>
            </div>
        ` : '';

        return `
            <div class="player-card ${isMe ? 'is-me' : ''} ${state.currentRoomMeta?.initiative?.turn === p.uid ? 'turn' : ''}">
                ${p.hp <= 0 ? '<div style="color:#f87171; font-weight:800; font-size:0.78rem;">💀 DERROTADO</div>' : ''}
                <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
                    <div style="display:flex; align-items:center; gap:8px; min-width:0;">
                        <span style="width:28px; height:28px; border-radius:8px; background:rgba(147,51,234,0.18); border:1px solid rgba(168,85,247,0.4); display:flex; align-items:center; justify-content:center; font-size:0.95rem; flex-shrink:0;">
                            ${village.symbol}
                        </span>
                        <div style="min-width:0;">
                            <div style="font-size:0.86rem; font-weight:700; color:#fff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                                ${escapeHTML(p.name)}
                                ${isMe ? '<span style="font-size:0.65rem; background:rgba(147,51,234,0.3); color:#e9d5ff; padding:1px 5px; border-radius:4px; margin-left:4px;">Você</span>' : ''}
                            </div>
                            <div style="display:flex; align-items:center; gap:6px; margin-top:2px; flex-wrap:wrap;">
                                <span style="font-size:0.72rem; font-weight:600; color:${village.color};">${village.name}</span>
                                <span class="level-badge-box">
                                    ${escapeHTML(rankLabel)} • Nv.${lvl}
                                    ${state.isMasterRole ? `<button type="button" class="lvl-btn" data-player-action="adjust-level" data-player-id="${p.id}" data-delta="-1">-</button><button type="button" class="lvl-btn" data-player-action="adjust-level" data-player-id="${p.id}" data-delta="1">+</button>` : ''}
                                </span>
                            </div>
                            ${(lineageNames.length > 0 || aptitudeNames.length > 0) ? `
                                <div style="display:flex; align-items:center; gap:4px; margin-top:4px; flex-wrap:wrap;">
                                    ${lineageNames.length > 0 ? `<span style="font-size:0.63rem; font-weight:700; background:rgba(56,189,248,0.16); border:1px solid rgba(56,189,248,0.35); color:#7dd3fc; padding:1px 6px; border-radius:5px;">🧬 ${escapeHTML(lineageNames.join(' + '))}</span>` : ''}
                                    ${aptitudeNames.length > 0 ? `<span title="${escapeHTML(aptitudeNames.join(', '))}" style="font-size:0.63rem; font-weight:700; background:rgba(251,191,36,0.14); border:1px solid rgba(251,191,36,0.32); color:#fde68a; padding:1px 6px; border-radius:5px;">🏅 ${aptitudeNames.length} aptidão(ões)</span>` : ''}
                                </div>
                            ` : ''}
                        </div>
                    </div>
                    <div style="display:flex; gap:4px; flex-shrink:0;">
                        <button type="button" data-player-action="open-sheet" data-uid="${p.uid}" class="btn-hdr" style="padding:4px 8px; font-size:0.72rem;">
                            <i class="fa-solid fa-id-card" style="color:#c084fc;"></i> Ficha
                        </button>
                        ${state.isMasterRole ? `<button type="button" data-player-action="kick" data-player-id="${p.id}" data-uid="${p.uid}" data-name="${escapeHTML(p.name)}" class="x-btn-danger" title="Remover jogador da sala">✕</button>` : ''}
                    </div>
                </div>

                <div class="mini-attrs-grid">${miniAttrs}</div>
                <div style="display:grid; grid-template-columns:repeat(4, 1fr); gap:4px; margin-top:4px;">${combatSkillsHtml}</div>
                <div style="display:grid; grid-template-columns:repeat(2, 1fr); gap:4px; margin-top:4px;">${socialAttrsHtml}</div>
                ${levelUpBox}

                <div style="margin-top:8px; font-size:0.74rem;">
                    <div style="display:flex; justify-content:space-between;">
                        <span style="color:#f87171; font-weight:600;"><i class="fa-solid fa-heart" style="margin-right:4px;"></i>Vitalidade</span>
                        <span class="font-mono" style="color:#cbd5e1;">${p.hp}/${p.maxHp}</span>
                    </div>
                    <div class="stat-bar-bg">
                        <div style="height:100%; width:${hpPct}%; background:linear-gradient(90deg, #dc2626, #f43f5e);"></div>
                    </div>
                    ${state.isMasterRole ? `
                    <div class="stat-adjust-row">
                        <button type="button" class="stat-mini-btn" data-player-action="adjust-stat" data-player-id="${p.id}" data-field="hp" data-delta="-10">-10</button>
                        <button type="button" class="stat-mini-btn" data-player-action="adjust-stat" data-player-id="${p.id}" data-field="hp" data-delta="-1">-1</button>
                        <button type="button" class="stat-mini-btn" data-player-action="adjust-stat" data-player-id="${p.id}" data-field="hp" data-delta="1">+1</button>
                        <button type="button" class="stat-mini-btn" data-player-action="adjust-stat" data-player-id="${p.id}" data-field="hp" data-delta="10">+10</button>
                    </div>` : ''}
                </div>

                <div style="margin-top:8px; font-size:0.74rem;">
                    <div style="display:flex; justify-content:space-between;">
                        <span style="color:#c084fc; font-weight:600;"><i class="fa-solid fa-fire" style="margin-right:4px;"></i>Chakra</span>
                        <span class="font-mono" style="color:#cbd5e1;">${p.chakra}/${p.maxChakra}</span>
                    </div>
                    <div class="stat-bar-bg">
                        <div style="height:100%; width:${cpPct}%; background:linear-gradient(90deg, #7e22ce, #d946ef);"></div>
                    </div>
                    ${state.isMasterRole ? `
                    <div class="stat-adjust-row">
                        <button type="button" class="stat-mini-btn" data-player-action="adjust-stat" data-player-id="${p.id}" data-field="chakra" data-delta="-10">-10</button>
                        <button type="button" class="stat-mini-btn" data-player-action="adjust-stat" data-player-id="${p.id}" data-field="chakra" data-delta="-5">-5</button>
                        <button type="button" class="stat-mini-btn" data-player-action="adjust-stat" data-player-id="${p.id}" data-field="chakra" data-delta="5">+5</button>
                        <button type="button" class="stat-mini-btn" data-player-action="adjust-stat" data-player-id="${p.id}" data-field="chakra" data-delta="10">+10</button>
                    </div>` : ''}
                </div>
            </div>
        `;
    }).join('');
}