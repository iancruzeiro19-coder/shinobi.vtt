import { getLineageMaxPowerLevel } from './linhagens.js';

export const COMMON_POWERS = [
    { id: 'ninpou', name: 'Ninpou', subtitle: 'Arte Ninja', cpCost: 3, atkBonus: 1, dmgBonus: 1, hpBonus: 0 },
    { id: 'doton', name: 'Doton', subtitle: 'Elemento Terra', cpCost: 4, atkBonus: 0, dmgBonus: 2, hpBonus: 10 },
    { id: 'fuuton', name: 'Fuuton', subtitle: 'Elemento Vento', cpCost: 4, atkBonus: 1, dmgBonus: 2, hpBonus: 0 },
    { id: 'katon', name: 'Katon', subtitle: 'Elemento Fogo', cpCost: 5, atkBonus: 0, dmgBonus: 3, hpBonus: 0 },
    { id: 'raiton', name: 'Raiton', subtitle: 'Elemento Trovão', cpCost: 4, atkBonus: 1, dmgBonus: 2, hpBonus: 0 },
    { id: 'suiton', name: 'Suiton', subtitle: 'Elemento Água', cpCost: 4, atkBonus: 0, dmgBonus: 2, hpBonus: 0 },
    { id: 'genjutsu', name: 'Genjutsu', subtitle: 'Arte Ilusória', cpCost: 4, atkBonus: 1, dmgBonus: 1, hpBonus: 0 },
    { id: 'taijutsu_arte', name: 'Taijutsu', subtitle: 'Arte Marcial', cpCost: 2, atkBonus: 1, dmgBonus: 2, hpBonus: 4 },
    { id: 'iryou_ninjutsu', name: 'Iryou Ninjutsu', subtitle: 'Ninjutsu Médico', cpCost: 4, atkBonus: 0, dmgBonus: 1, hpBonus: 12 },
    { id: 'fuuinjutsu', name: 'Fuuinjutsu', subtitle: 'Arte de Selamento', cpCost: 4, atkBonus: 1, dmgBonus: 1, hpBonus: 0 },
    { id: 'rasengan', name: 'Rasengan', subtitle: 'Explosão Espiral', cpCost: 6, atkBonus: 1, dmgBonus: 3, hpBonus: 0 },

    // Poderes restritos de Clã / Hijutsu
    { id: 'sharingan', name: 'Sharingan', subtitle: 'Kekkei Genkai • Clã Uchiha', cpCost: 4, atkBonus: 2, dmgBonus: 1, hpBonus: 0, lineageReq: ['uchiha'] },
    { id: 'byakugan', name: 'Byakugan', subtitle: 'Kekkei Genkai • Clã Hyuuga', cpCost: 4, atkBonus: 2, dmgBonus: 1, hpBonus: 0, lineageReq: ['hyuuga'] },
    { id: 'vitalidade_uzumaki', name: 'Vitalidade Uzumaki', subtitle: 'Clã Uzumaki', cpCost: 0, atkBonus: 0, dmgBonus: 1, hpBonus: 18, lineageReq: ['uzumaki'] },
    { id: 'kagemane', name: 'Kagemane', subtitle: 'Hijutsu de Clã • Clã Nara', cpCost: 4, atkBonus: 1, dmgBonus: 2, hpBonus: 0, lineageReq: ['nara'] },
    { id: 'baika', name: 'Baika no Jutsu', subtitle: 'Hijutsu de Clã • Clã Akimichi', cpCost: 4, atkBonus: 0, dmgBonus: 3, hpBonus: 12, lineageReq: ['akimichi'] },
    { id: 'gijuu_ninpou', name: 'Gijuu Ninpou', subtitle: 'Hijutsu de Clã • Clã Inuzuka', cpCost: 3, atkBonus: 2, dmgBonus: 2, hpBonus: 0, lineageReq: ['inuzuka'] },
    { id: 'bijuu_chakra', name: 'Chakra da Bijuu', subtitle: 'Condição Especial • Jinchuuriki', cpCost: 0, atkBonus: 0, dmgBonus: 2, hpBonus: 15, lineageReq: ['jinchuuriki'] },
    { id: 'hachimon', name: 'Hachimon Tonkou', subtitle: 'Kinjutsu • Oito Portões', cpCost: 0, atkBonus: 1, dmgBonus: 3, hpBonus: 0, lineageReq: ['hachimon'] },
    { id: 'senjutsu', name: 'Modo Sábio', subtitle: 'Senjutsu • Energia Natural', cpCost: 5, atkBonus: 1, dmgBonus: 2, hpBonus: 10, lineageReq: ['senjutsu'] },
    { id: 'areia_sabaku', name: 'Manipulação de Areia', subtitle: 'Hijutsu • Sabaku', cpCost: 4, atkBonus: 0, dmgBonus: 2, hpBonus: 12, lineageReq: ['sabaku'] }
];

export function getPowerById(id) {
    return COMMON_POWERS.find(p => p.id === id) || null;
}

export function isPowerAvailableForLineages(powerDef, selectedLineages = [], allowCombo = false) {
    if (!powerDef?.lineageReq || powerDef.lineageReq.length === 0) return true;
    if (allowCombo) return true;
    return powerDef.lineageReq.some(reqId => (selectedLineages || []).includes(reqId));
}

export function getAvailablePowers(selectedLineages = [], allowCombo = false) {
    return COMMON_POWERS.filter(p => isPowerAvailableForLineages(p, selectedLineages, allowCombo));
}

export function getEffectivePowerCap(powerId, baseCap, selectedLineages = [], allowCombo = false) {
    return getLineageMaxPowerLevel(powerId, baseCap, selectedLineages, allowCombo);
}

export function getUsedPowerPoints(powersObj) {
    return Object.values(powersObj || {}).reduce((acc, v) => acc + (v || 0), 0);
}

export function getPowerBonuses(powersObj) {
    let atkBonus = 0;
    let dmgBonus = 0;
    let hpBonus = 0;

    Object.entries(powersObj || {}).forEach(([pid, lvl]) => {
        if (!lvl) return;
        const def = getPowerById(pid);
        if (def) {
            atkBonus += (def.atkBonus || 0) * lvl;
            dmgBonus += (def.dmgBonus || 0) * lvl;
            hpBonus += (def.hpBonus || 0) * lvl;
        }
    });

    return { atkBonus, dmgBonus, hpBonus };
}