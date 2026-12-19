import { getCombatSkillFinal } from './regras.js';
import { getLineageById } from './linhagens.js';

export const FREE_APTITUDES_COUNT = 3;
export const APTITUDE_PP_COST = 2;

const ELEMENT_POWER_IDS = ['katon', 'suiton', 'doton', 'fuuton', 'raiton'];

export const APTITUDE_DEFS = [
    // Aptidões Abertas (Combate / Manobra / Geral / Shinobi)
    {
        id: 'acuidade',
        name: 'Acuidade',
        category: 'Combate',
        desc: 'Usa Destreza no lugar de Força para precisão corporal com armas leves.',
        reqText: 'DES 2',
        req: { attrs: { destreza: 2 } }
    },
    {
        id: 'reflexos',
        name: 'Reflexos',
        category: 'Combate',
        desc: 'Reações mais rápidas em emboscadas, Iniciativa e Esquiva.',
        reqText: 'AGI 2',
        req: { attrs: { agilidade: 2 } }
    },
    {
        id: 'lutador',
        name: 'Lutador',
        category: 'Combate',
        desc: 'Melhora técnicas e golpes desarmados em Combate Corporal.',
        reqText: 'FOR 2, CC Final 5',
        req: { attrs: { forca: 2 }, combat: { cc: 5 } }
    },
    {
        id: 'velocista',
        name: 'Velocista',
        category: 'Geral',
        desc: 'Aumenta velocidade de deslocamento e perseguição.',
        reqText: 'AGI 3',
        req: { attrs: { agilidade: 3 } }
    },
    {
        id: 'duro_de_matar',
        name: 'Duro de Matar',
        category: 'Geral',
        desc: '+10 de Vitalidade (HP) máxima e maior resistência a nocaute.',
        reqText: 'VIG 3',
        req: { attrs: { vigor: 3 } },
        hpBonus: 10
    },
    {
        id: 'especialista_arremesso',
        name: 'Especialista: Arremesso',
        category: 'Manobra',
        desc: 'Maior precisão e alcance com kunais, shurikens e senbons.',
        reqText: 'DES 2, CD Final 5',
        req: { attrs: { destreza: 2 }, combat: { cd: 5 } }
    },
    {
        id: 'perito',
        name: 'Perito',
        category: 'Geral',
        desc: 'Especialização em uma área específica (pode ser comprada mais de uma vez).',
        reqText: 'INT 2',
        req: { attrs: { inteligencia: 2 } },
        repeatable: true
    },
    {
        id: 'quimico',
        name: 'Químico',
        category: 'Geral',
        desc: 'Domínio de toxinas, reagentes e venenos (habilita investir na perícia Venefício).',
        reqText: 'INT 8',
        req: { attrs: { inteligencia: 8 } }
    },
    {
        id: 'elemento_natural',
        name: 'Elemento Natural',
        category: 'Shinobi',
        desc: 'Afinidade elemental natural; reduz gasto de chakra no elemento escolhido.',
        reqText: 'ESP 2 + 1 Elemento Nv.1',
        req: { attrs: { espirito: 2 }, anyElementPower: 1 },
        repeatable: true
    },
    {
        id: 'mestre_selos',
        name: 'Mestre dos Selos',
        category: 'Shinobi',
        desc: 'Executa selos de mão com velocidade superior (ou com uma mão).',
        reqText: 'DES 3, INT 2',
        req: { attrs: { destreza: 3, inteligencia: 2 } }
    },
    {
        id: 'chakra_ampliado',
        name: 'Reserva de Chakra',
        category: 'Shinobi',
        desc: '+6 de Chakra (CP) máximo permanente.',
        reqText: 'ESP 3',
        req: { attrs: { espirito: 3 } },
        cpBonus: 6
    },
    {
        id: 'sentidos_agucados',
        name: 'Sentidos Aguçados',
        category: 'Geral',
        desc: 'Percepção refinada contra emboscadas e rastreamento.',
        reqText: 'PER 3',
        req: { attrs: { percepcao: 3 } }
    },
    {
        id: 'medico_campo',
        name: 'Médico de Campo',
        category: 'Shinobi',
        desc: 'Estabiliza aliados feridos e potencializa Iryou Ninjutsu.',
        reqText: 'INT 2, Iryou Ninjutsu 1',
        req: { attrs: { inteligencia: 2 }, powers: { iryou_ninjutsu: 1 } }
    },

    // Aptidões Restritas (sem exigir linhagem — elegíveis na regra Genin NC4)
    {
        id: 'golpe_letal',
        name: 'Golpe Letal',
        category: 'Combate (Restrita)',
        desc: 'Amplia margem crítica de ataques físicos precisos.',
        reqText: 'Restrita • FOR 3, DES 3, CC Final 7',
        restricted: true,
        req: { attrs: { forca: 3, destreza: 3 }, combat: { cc: 7 } }
    },
    {
        id: 'ataque_furtivo',
        name: 'Ataque Furtivo',
        category: 'Manobra (Restrita)',
        desc: 'Causa dano extra pesado contra alvos surpreendidos.',
        reqText: 'Restrita • AGI 3, DES 2, ESQ Final 6',
        restricted: true,
        req: { attrs: { agilidade: 3, destreza: 2 }, combat: { esq: 6 } }
    },

    // Aptidões Restritas de Clã / Hijutsu
    {
        id: 'despertar_sharingan',
        name: 'Despertar do Sharingan',
        category: 'Clã Uchiha (Restrita)',
        desc: 'Desbloqueia a leitura visual de movimentos pelo Sharingan.',
        reqText: 'Uchiha • PER 2, Sharingan 1',
        restricted: true,
        lineageReq: ['uchiha'],
        req: { attrs: { percepcao: 2 }, powers: { sharingan: 1 } }
    },
    {
        id: 'olho_copiador',
        name: 'Olho Copiador',
        category: 'Clã Uchiha (Restrita)',
        desc: 'Copia selos e técnicas vistas em combate.',
        reqText: 'Uchiha • PER 5, Sharingan 3',
        restricted: true,
        lineageReq: ['uchiha'],
        req: { attrs: { percepcao: 5 }, powers: { sharingan: 3 } }
    },
    {
        id: 'visao_360',
        name: 'Visão 360° (Byakugan)',
        category: 'Clã Hyuuga (Restrita)',
        desc: 'Enxerga fluxo de chakra e quase todo o entorno.',
        reqText: 'Hyuuga • PER 3, Byakugan 1',
        restricted: true,
        lineageReq: ['hyuuga'],
        req: { attrs: { percepcao: 3 }, powers: { byakugan: 1 } }
    },
    {
        id: 'mestre_juuken',
        name: 'Mestre do Juuken',
        category: 'Clã Hyuuga (Restrita)',
        desc: 'Golpes atingem diretamente os tenketsus de chakra.',
        reqText: 'Hyuuga • DES 4, CC Final 7, Byakugan 2',
        restricted: true,
        lineageReq: ['hyuuga'],
        req: { attrs: { destreza: 4 }, combat: { cc: 7 }, powers: { byakugan: 2 } }
    },
    {
        id: 'corrente_uzumaki',
        name: 'Linhagem Uzumaki',
        category: 'Clã Uzumaki (Restrita)',
        desc: 'Resistência física fora do comum e recuperação acelerada.',
        reqText: 'Uzumaki • VIG 3, ESP 2',
        restricted: true,
        lineageReq: ['uzumaki'],
        req: { attrs: { vigor: 3, espirito: 2 } }
    },
    {
        id: 'sombra_estendida',
        name: 'Sombra Estendida',
        category: 'Clã Nara (Restrita)',
        desc: 'Aumenta alcance e controle do Kagemane.',
        reqText: 'Nara • INT 3, Kagemane 1',
        restricted: true,
        lineageReq: ['nara'],
        req: { attrs: { inteligencia: 3 }, powers: { kagemane: 1 } }
    },
    {
        id: 'manto_bijuu',
        name: 'Manto da Bijuu',
        category: 'Condição Especial • Jinchuuriki (Restrita)',
        desc: 'Libera manto protetor de chakra vermelho.',
        reqText: 'Jinchuuriki • VIG 4, ESP 4, Chakra Bijuu 2',
        restricted: true,
        lineageReq: ['jinchuuriki'],
        req: { attrs: { vigor: 4, espirito: 4 }, powers: { bijuu_chakra: 2 } }
    },
    {
        id: 'forma_bijuu',
        name: 'Controle Total da Bijuu',
        category: 'Condição Especial • Jinchuuriki (Restrita)',
        desc: 'Transformação completa em harmonia com a Bijuu.',
        reqText: 'Jinchuuriki • VIG 7, ESP 7, Chakra Bijuu 5',
        restricted: true,
        lineageReq: ['jinchuuriki'],
        req: { attrs: { vigor: 7, espirito: 7 }, powers: { bijuu_chakra: 5 } }
    },
    {
        id: 'portoes_iniciais',
        name: 'Portões Iniciais (1º–3º)',
        category: 'Kinjutsu • Hachimon (Restrita)',
        desc: 'Abre os primeiros portões limitadores para explosão física.',
        reqText: 'Hachimon • FOR 3, VIG 3, Hachimon 1',
        restricted: true,
        lineageReq: ['hachimon'],
        req: { attrs: { forca: 3, vigor: 3 }, powers: { hachimon: 1 } }
    },
    {
        id: 'portoes_avancados',
        name: 'Portões Avançados (6º–8º)',
        category: 'Kinjutsu • Hachimon (Restrita)',
        desc: 'Libera os portões extremos de velocidade e destruição.',
        reqText: 'Hachimon • FOR 7, VIG 7, Hachimon 5',
        restricted: true,
        lineageReq: ['hachimon'],
        req: { attrs: { forca: 7, vigor: 7 }, powers: { hachimon: 5 } }
    },
    {
        id: 'absorcao_natural',
        name: 'Absorção de Energia Natural',
        category: 'Senjutsu • Modo Sábio (Restrita)',
        desc: 'Reúne energia da natureza para ativar o Modo Sábio.',
        reqText: 'Modo Sábio • ESP 4, Modo Sábio 2',
        restricted: true,
        lineageReq: ['senjutsu'],
        req: { attrs: { espirito: 4 }, powers: { senjutsu: 2 } }
    },
    {
        id: 'armadura_areia',
        name: 'Armadura de Areia',
        category: 'Hijutsu • Sabaku (Restrita)',
        desc: 'Reveste o corpo com uma camada protetora de areia.',
        reqText: 'Sabaku • ESP 2, Manipulação de Areia 1',
        restricted: true,
        lineageReq: ['sabaku'],
        req: { attrs: { espirito: 2 }, powers: { areia_sabaku: 1 } }
    }
];

export function getAptitudeById(id) {
    return APTITUDE_DEFS.find(a => a.id === id) || null;
}

export function isGeninNC4Reachable(apt) {
    const req = apt?.req || {};
    const attrsOk = Object.values(req.attrs || {}).every(v => v <= 4);
    const combatOk = Object.values(req.combat || {}).every(v => v <= 9);
    const powersOk = Object.values(req.powers || {}).every(v => v <= 2);
    return attrsOk && combatOk && powersOk;
}

export function checkAptitudePrerequisites(apt, ctx = {}) {
    if (!apt) return { ok: false, reason: 'Aptidão inválida.' };

    const attributes = ctx.attributes || ctx.attrs || {};
    const combatSkills = ctx.combatSkills || ctx.combat || {};
    const powers = ctx.powers || {};
    const lineages = ctx.lineages || [];
    const allowCombo = Boolean(ctx.allowLineageCombo ?? ctx.allowCombo);
    const ownedAptitudes = (ctx.ownedAptitudes || ctx.selectedAptitudes || ctx.aptitudes || [])
        .map(item => (typeof item === 'string' ? item : item?.id));

    const alreadyCount = ownedAptitudes.filter(id => id === apt.id).length;
    if (alreadyCount > 0 && !apt.repeatable) {
        return { ok: false, reason: 'Já adquirida (não acumula).' };
    }

    const freeSlice = ownedAptitudes.slice(0, FREE_APTITUDES_COUNT);
    const freeGeninRestrictedCount = freeSlice.filter(id => {
        const def = getAptitudeById(id);
        return def && def.restricted && !def.lineageReq;
    }).length;

    if (apt.lineageReq && apt.lineageReq.length > 0 && !allowCombo) {
        const hasLineage = apt.lineageReq.some(l => lineages.includes(l));
        if (!hasLineage) {
            const names = apt.lineageReq.map(id => getLineageById(id).name).join(' ou ');
            return { ok: false, reason: `Exige: ${names}.` };
        }
    } else if (apt.restricted && !apt.lineageReq && !allowCombo) {
        const canUseFreeGeninSlot = ownedAptitudes.length < FREE_APTITUDES_COUNT
            && freeGeninRestrictedCount === 0
            && isGeninNC4Reachable(apt);
        if (!canUseFreeGeninSlot) {
            return { ok: false, reason: 'Aptidão restrita: só pode escolher 1 gratuita alcançável no NC 4.' };
        }
    }

    const req = apt.req || {};
    for (const [attrKey, minVal] of Object.entries(req.attrs || {})) {
        if ((attributes?.[attrKey] || 0) < minVal) {
            return { ok: false, reason: `Exige ${attrKey.toUpperCase()} ${minVal}+.` };
        }
    }
    for (const [csKey, minVal] of Object.entries(req.combat || {})) {
        if (getCombatSkillFinal(csKey, combatSkills, attributes) < minVal) {
            return { ok: false, reason: `Exige ${csKey.toUpperCase()} Final ${minVal}+.` };
        }
    }
    for (const [pwrId, minVal] of Object.entries(req.powers || {})) {
        if ((powers?.[pwrId] || 0) < minVal) {
            return { ok: false, reason: `Exige poder ${pwrId} Nv.${minVal}+.` };
        }
    }
    if (req.anyElementPower) {
        const hasElement = ELEMENT_POWER_IDS.some(id => (powers?.[id] || 0) >= req.anyElementPower);
        if (!hasElement) {
            return { ok: false, reason: `Exige um Elemento (Katon/Suiton/Doton/Fuuton/Raiton) Nv.${req.anyElementPower}+.` };
        }
    }

    return { ok: true, reason: '' };
}

export function getAptitudesSummary(ownedAptitudes = [], totalPowerPoints = 4, usedPowerPointsOnPowers = 0) {
    const list = Array.isArray(ownedAptitudes) ? ownedAptitudes : [];
    const freeList = list.slice(0, FREE_APTITUDES_COUNT);
    const paidList = list.slice(FREE_APTITUDES_COUNT);
    const paidCostPP = paidList.length * APTITUDE_PP_COST;
    const totalPPUsed = usedPowerPointsOnPowers + paidCostPP;
    const remainingPP = totalPowerPoints - totalPPUsed;

    return {
        freeList,
        paidList,
        freeCount: freeList.length,
        freeRemaining: Math.max(0, FREE_APTITUDES_COUNT - freeList.length),
        paidCount: paidList.length,
        paidCostPP,
        paidPP: paidCostPP,
        totalPPUsed,
        remainingPP
    };
}

export function getAptitudePassiveBonuses(ownedAptitudes = []) {
    let hpBonus = 0;
    let cpBonus = 0;
    (ownedAptitudes || []).forEach(item => {
        const id = typeof item === 'string' ? item : item?.id;
        const def = getAptitudeById(id);
        if (def) {
            hpBonus += def.hpBonus || 0;
            cpBonus += def.cpBonus || 0;
        }
    });
    return { hpBonus, cpBonus };
}