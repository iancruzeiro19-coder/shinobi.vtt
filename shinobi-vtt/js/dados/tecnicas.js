import {
    normalizeMechanicalType,
    getPowerEffectById,
    getAutoTechniquesForPower,
    buildEffectChoiceKey,
    isEffectChoiceKey
} from './efeitosPoderes.js';

export const PDF_TECHNIQUES = [
    // Jutsus Básicos da Academia (disponíveis para todos)
    { id: 'bunshin', name: 'Bunshin no Jutsu', type: 'Jutsu Básico', basic: true, cpCost: 2, rollBonus: 1, dmgBonus: 0, hpBonus: 0, effect: 'suporte', detail: 'Ilusões rápidas para desviar atenção.', desc: '+1 precisão/finta (2 CP)' },
    { id: 'kawarimi', name: 'Substituição Ninja', type: 'Jutsu Básico', basic: true, cpCost: 3, rollBonus: 2, dmgBonus: 0, hpBonus: 0, effect: 'suporte', detail: 'Troca de lugar no último instante com um tronco ou objeto.', desc: '+2 esquiva/substituição (3 CP)' },
    { id: 'henge', name: 'Henge no Jutsu (Transformação)', type: 'Jutsu Básico', basic: true, cpCost: 1, rollBonus: 1, dmgBonus: 0, hpBonus: 0, effect: 'suporte', detail: 'Altera aparência para disfarce ou distração tática.', desc: '+1 disfarce/finta (1 CP)' },

    // Técnicas legadas ligadas a Poderes, Aptidões ou Clãs/Hijutsus
    { id: 'kage_bunshin', name: 'Kage Bunshin no Jutsu', type: 'Técnica', powerReq: { ninpou: 1 }, cpCost: 3, rollBonus: 1, dmgBonus: 0, hpBonus: 0, effect: 'suporte', detail: 'Cria clones sólidos de chakra para flanquear e confundir.', desc: '+1 precisão/finta (3 CP)' },
    { id: 'katon_goukakyuu', name: 'Estilo Fogo: Grande Bola de Fogo', type: 'Técnica', powerReq: { katon: 1 }, cpCost: 6, rollBonus: 1, dmgBonus: 4, hpBonus: 0, effect: 'dano', detail: 'Expele uma esfera de chamas em área à frente.', desc: '+1 precisão, +4 dano (6 CP)' },
    { id: 'raiton_chidori', name: 'Estilo Raio: Chidori', type: 'Técnica', powerReq: { raiton: 2 }, cpCost: 6, rollBonus: 2, dmgBonus: 4, hpBonus: 0, effect: 'dano', detail: 'Concentra chakra elétrico na mão para perfuração rápida.', desc: '+2 precisão, +4 dano (6 CP)' },
    { id: 'iryou_cura', name: 'Iryou Ninjutsu: Cura', type: 'Cura', powerReq: { iryou_ninjutsu: 1 }, cpCost: 5, rollBonus: 0, dmgBonus: 3, hpBonus: 0, effect: 'cura', detail: 'Restaura o HP de um aliado com chakra médico.', desc: 'Cura um aliado: dado +3 (5 CP)' },
    { id: 'suiton_nevoa', name: 'Suiton: Névoa Oculta', type: 'Técnica', powerReq: { suiton: 1 }, cpCost: 4, rollBonus: 2, dmgBonus: 0, hpBonus: 0, effect: 'suporte', detail: 'Névoa densa de água para camuflagem.', desc: '+2 camuflagem/cegar (4 CP)' },
    { id: 'taijutsu_fluxo', name: 'Fluxo de Taijutsu Ninja', type: 'Habilidade', powerReq: { taijutsu_arte: 1 }, cpCost: 0, rollBonus: 2, dmgBonus: 1, hpBonus: 0, effect: 'dano', detail: 'Aumenta precisão e cadência em combate corpo a corpo (sem custo de CP).', desc: '+2 precisão, +1 dano (0 CP)' },
    { id: 'sensor_chakra', name: 'Sentido de Chakra', type: 'Habilidade', aptitudeReq: ['sentidos_agucados'], cpCost: 2, rollBonus: 2, dmgBonus: 0, hpBonus: 0, effect: 'suporte', detail: 'Percebe assinaturas de chakra e presenças próximas.', desc: '+2 detecção/sentidos (2 CP)' },
    { id: 'raiken', name: 'Raiken – Soco do Trovão', type: 'Em desenvolvimento', powerReq: { raiton: 1 }, cpCost: 5, rollBonus: 1, dmgBonus: 4, hpBonus: 0, effect: 'dano', detail: 'Golpes corpo a corpo pesados e eletrificados com chakra Raiton nos punhos.', desc: '+1 precisão, +4 dano (5 CP)' },
    { id: 'liberacao_total', name: 'Liberação Total (Rage)', type: 'Estágio inicial', powerReq: { raiton: 2 }, cpCost: 10, rollBonus: 2, dmgBonus: 4, hpBonus: 0, effect: 'dano', detail: 'Ergue a faixa preta para a testa, olhos brilhando em raio azul.', desc: '+2 precisão, +4 dano, ativa o Rage (10 CP)' },
    { id: 'ecolocalizacao', name: 'Ecolocalização por Pulso Estático', type: 'Liberação Total', powerReq: { raiton: 2 }, cpCost: 3, rollBonus: 2, dmgBonus: 0, hpBonus: 0, effect: 'suporte', detail: 'Pulsos elétricos funcionam como radar para mapear terreno e movimentos.', desc: '+2 para sentir o ambiente (3 CP)' },
    { id: 'nevoa_estatica', name: 'Névoa Estática', type: 'Liberação Total', powerReq: { raiton: 2 }, cpCost: 8, rollBonus: 2, dmgBonus: 0, hpBonus: 0, effect: 'suporte', detail: 'Névoa eletrificada atrapalha a visão dos inimigos.', desc: '+2 atrapalhando a visão (8 CP)' },
    { id: 'kyoudo_kyouka', name: 'Kyoudo Kyouka', type: 'Técnica', powerReq: { doton: 1 }, cpCost: 5, rollBonus: 1, dmgBonus: 3, hpBonus: 0, effect: 'dano', detail: 'Reforço físico de impacto.', desc: '+1 precisão, +3 dano (5 CP)' },
    { id: 'nevoa_cegante', name: 'Névoa para Cegar Inimigos', type: 'Técnica Restrita', powerReq: { suiton: 2 }, cpCost: 4, rollBonus: 2, dmgBonus: 0, hpBonus: 0, effect: 'suporte', detail: 'Névoa densa que impõe cegueira/camuflagem.', desc: '+2 camuflagem/cegar (4 CP)' },
    { id: 'teletransporte', name: 'Teletransporte', type: 'Técnica Restrita', powerReq: { ninpou: 2 }, cpCost: 5, rollBonus: 0, dmgBonus: 0, hpBonus: 0, effect: 'suporte', detail: 'Deslocamento instantâneo para reposicionamento estratégico.', desc: 'Reposicionamento, esquiva ou fuga (5 CP)' },
    { id: 'soco_eletrico', name: 'Soco Elétrico', type: 'Técnica Restrita', powerReq: { raiton: 1 }, cpCost: 4, rollBonus: 1, dmgBonus: 3, hpBonus: 0, effect: 'dano', detail: 'Descarga elétrica no golpe.', desc: '+1 precisão, +3 dano (4 CP)' },
    { id: 'parede_cristal', name: 'Parede de Cristal', type: 'Cristal', cpCost: 5, rollBonus: 0, dmgBonus: 1, hpBonus: 15, effect: 'suporte', detail: 'Barreira cristalina protetora.', desc: '+15 HP, +1 dano (5 CP)' },
    { id: 'cristal_bomba', name: 'Cristal Bomba', type: 'Cristal', cpCost: 6, rollBonus: 1, dmgBonus: 4, hpBonus: 0, effect: 'dano', detail: 'Detonação de cristais.', desc: '+1 precisão, +4 dano (6 CP)' },
    { id: 'canhao_ametista', name: 'Canhão Ametista', type: 'Cristal', cpCost: 6, rollBonus: 2, dmgBonus: 4, hpBonus: 0, effect: 'dano', detail: 'Disparo de ametista.', desc: '+2 precisão, +4 dano (6 CP)' },
    { id: 'espinhos_prismaticos', name: 'Espinhos Prismáticos', type: 'Cristal', cpCost: 5, rollBonus: 1, dmgBonus: 3, hpBonus: 0, effect: 'dano', detail: 'Estacas prismáticas.', desc: '+1 precisão, +3 dano (5 CP)' }
];

export const SHINOBI_ABILITIES = PDF_TECHNIQUES;

function normalizeAutomation(auto, mechanicalType) {
    if (!auto || typeof auto !== 'object') return null;
    const defaultApplyHp = mechanicalType === 'dano' || mechanicalType === 'cura';
    return {
        cpCost: Number(auto.cpCost) || 0,
        rollBonus: Number(auto.rollBonus) || 0,
        dmgBonus: Number(auto.dmgBonus) || 0,
        hpBonus: Number(auto.hpBonus) || 0,
        applyHp: auto.applyHp !== undefined ? Boolean(auto.applyHp) : defaultApplyHp
    };
}

function buildRuleLine(def) {
    const parts = [];
    if (def.costText) parts.push(`Custo: ${def.costText}`);
    if (def.rangeText) parts.push(`Alcance: ${def.rangeText}`);
    if (def.durationText) parts.push(`Duração: ${def.durationText}`);
    if (def.damageText) parts.push(`Dano: ${def.damageText}`);
    return parts.join(' • ');
}

export function resolveEffectChoiceTechnique(powerId, choice) {
    const def = getPowerEffectById(choice?.effectId);
    if (!def) return null;

    // Separação explícita: natureza mecânica independe de haver automação
    const mechanicalType = normalizeMechanicalType(def.mechanicalType);
    const auto = normalizeAutomation(def.automation, mechanicalType);
    const key = buildEffectChoiceKey(powerId, choice.id);
    const displayName = (choice.customName && def.allowCustomName !== false)
        ? choice.customName
        : def.name;
    const ruleLine = buildRuleLine(def);

    return {
        id: key,
        shortcutKey: key,
        sourceKind: 'effectChoice',
        sourceLabel: `Efeito • ${def.powerId} Nv.${choice.acquiredAtLevel || 1}`,
        powerId,
        choiceId: choice.id,
        effectId: def.id,
        acquiredAtLevel: choice.acquiredAtLevel || 1,
        // Nome livre, descrição narrativa e regra mecânica oficial separados
        name: displayName,
        baseEffectName: def.name,
        flavorText: choice.flavorText || '',
        ruleSummary: def.ruleSummary || '',
        costText: def.costText || '',
        rangeText: def.rangeText || '',
        durationText: def.durationText || '',
        damageText: def.damageText || '',
        type: def.name,
        detail: def.ruleSummary || ruleLine || 'Consulte a regra deste efeito no livro.',
        desc: ruleLine || (auto ? 'Automação ativa' : `Regra manual (${mechanicalType})`),
        // Natureza mecânica preservada mesmo quando resolutionMode === 'manual'
        mechanicalType,
        effect: mechanicalType,
        resolutionMode: auto ? 'auto' : 'manual',
        automation: auto,
        cpCost: auto ? auto.cpCost : 0,
        rollBonus: auto ? auto.rollBonus : 0,
        dmgBonus: auto ? auto.dmgBonus : 0,
        hpBonus: auto ? auto.hpBonus : 0
    };
}

export function resolveAutoPowerTechnique(def) {
    const mechanicalType = normalizeMechanicalType(def.mechanicalType);
    const auto = normalizeAutomation(def.automation, mechanicalType);
    const ruleLine = buildRuleLine(def);

    return {
        id: def.id,
        shortcutKey: `${def.name} (${def.type || 'Técnica'})`,
        sourceKind: 'autoPowerTechnique',
        sourceLabel: `${def.powerId} Nv.${def.requiredLevel || 1}`,
        powerId: def.powerId,
        requiredLevel: def.requiredLevel || 1,
        name: def.name,
        baseEffectName: def.name,
        flavorText: '',
        ruleSummary: def.ruleSummary || '',
        costText: def.costText || '',
        rangeText: def.rangeText || '',
        durationText: def.durationText || '',
        damageText: def.damageText || '',
        type: def.type || 'Técnica',
        detail: def.ruleSummary || ruleLine || 'Técnica concedida automaticamente pelo poder.',
        desc: ruleLine || (auto ? 'Automação ativa' : `Regra manual (${mechanicalType})`),
        mechanicalType,
        effect: mechanicalType,
        resolutionMode: auto ? 'auto' : 'manual',
        automation: auto,
        cpCost: auto ? auto.cpCost : 0,
        rollBonus: auto ? auto.rollBonus : 0,
        dmgBonus: auto ? auto.dmgBonus : 0,
        hpBonus: auto ? auto.hpBonus : 0
    };
}

function resolveLegacyTechnique(t) {
    const mechanicalType = normalizeMechanicalType(t.effect || 'suporte');
    return {
        ...t,
        sourceKind: t.basic ? 'basic' : 'legacy',
        shortcutKey: `${t.name} (${t.type})`,
        mechanicalType,
        effect: mechanicalType,
        resolutionMode: 'auto',
        automation: {
            cpCost: t.cpCost || 0,
            rollBonus: t.rollBonus || 0,
            dmgBonus: t.dmgBonus || 0,
            hpBonus: t.hpBonus || 0,
            applyHp: mechanicalType === 'dano' || mechanicalType === 'cura'
        }
    };
}

export function isTechniqueUnlocked(tech, { powers = {}, aptitudes = [], lineages = [] } = {}) {
    if (tech.basic) return true;
    const hasPowerReq = tech.powerReq && Object.keys(tech.powerReq).length > 0;
    const hasAptReq = Array.isArray(tech.aptitudeReq) && tech.aptitudeReq.length > 0;
    const hasLinReq = Array.isArray(tech.lineageReq) && tech.lineageReq.length > 0;

    if (!hasPowerReq && !hasAptReq && !hasLinReq) return false;

    const aptIds = (aptitudes || []).map(item => (typeof item === 'string' ? item : item?.id));
    const powerOk = !hasPowerReq || Object.entries(tech.powerReq).every(([pid, lvl]) => (powers?.[pid] || 0) >= lvl);
    const aptOk = !hasAptReq || tech.aptitudeReq.every(id => aptIds.includes(id));
    const linOk = !hasLinReq || tech.lineageReq.some(id => (lineages || []).includes(id));

    return powerOk && aptOk && linOk;
}

export function getTechniqueShortcutKey(tech) {
    if (!tech) return '';
    return tech.shortcutKey || `${tech.name} (${tech.type})`;
}

export function getUnlockedTechniques(context = {}) {
    const powers = context.powers || {};
    const powerEffectChoices = context.powerEffectChoices || {};

    const legacyList = PDF_TECHNIQUES
        .filter(t => isTechniqueUnlocked(t, context))
        .map(resolveLegacyTechnique);

    const autoPowerList = [];
    for (const [powerId, lvl] of Object.entries(powers)) {
        if (!lvl) continue;
        getAutoTechniquesForPower(powerId, lvl).forEach(def => {
            autoPowerList.push(resolveAutoPowerTechnique(def));
        });
    }

    const effectChoiceList = [];
    for (const [powerId, choices] of Object.entries(powerEffectChoices)) {
        if (!Array.isArray(choices) || !(powers?.[powerId] > 0)) continue;
        choices.forEach(choice => {
            const resolved = resolveEffectChoiceTechnique(powerId, choice);
            if (resolved) effectChoiceList.push(resolved);
        });
    }

    return [...legacyList, ...autoPowerList, ...effectChoiceList];
}

export function findTechniqueByLabel(label, context = null) {
    if (!label) return null;
    const clean = String(label).trim();

    if (context && isEffectChoiceKey(clean)) {
        const [, powerId, choiceId] = clean.split(':');
        const list = context.powerEffectChoices?.[powerId];
        if (Array.isArray(list)) {
            const foundChoice = list.find(c => c.id === choiceId);
            if (foundChoice) {
                const resolved = resolveEffectChoiceTechnique(powerId, foundChoice);
                if (resolved) return resolved;
            }
        }
    }

    if (context?.powers) {
        for (const [powerId, lvl] of Object.entries(context.powers)) {
            if (!lvl) continue;
            const autoMatch = getAutoTechniquesForPower(powerId, lvl).find(def => {
                const full = `${def.name} (${def.type || 'Técnica'})`;
                return full === clean || def.name === clean || def.id === clean;
            });
            if (autoMatch) return resolveAutoPowerTechnique(autoMatch);
        }
    }

    const legacy = PDF_TECHNIQUES.find(t => {
        const full = `${t.name} (${t.type})`;
        return full === clean || t.name === clean || t.id === clean;
    });
    if (legacy) return resolveLegacyTechnique(legacy);

    return {
        id: 'custom_' + clean.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
        name: clean,
        type: 'Técnica',
        mechanicalType: 'especial',
        effect: 'especial',
        resolutionMode: 'manual',
        automation: null,
        cpCost: 0,
        rollBonus: 0,
        dmgBonus: 0,
        hpBonus: 0,
        desc: 'Regra manual (sem custo automático)'
    };
}