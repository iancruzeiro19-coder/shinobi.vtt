export const LINEAGE_NONE = {
    id: 'nenhum',
    category: 'none',
    classification: 'Livre',
    role: 'livre',
    source: 'Livro Básico',
    name: 'Sem Clã ou Hijutsu',
    desc: 'Shinobi sem linhagem sanguínea ou técnica secreta exclusiva.',
    rules: {}
};

export const CLAN_DEFS = [
    {
        id: 'uchiha',
        category: 'cla',
        classification: 'Kekkei Genkai',
        role: 'principal',
        source: 'Livro Básico',
        name: 'Clã Uchiha',
        desc: 'Linhagem do Sharingan, afinidade com Katon e técnicas oculares.',
        rules: {}
    },
    {
        id: 'hyuuga',
        category: 'cla',
        classification: 'Kekkei Genkai',
        role: 'principal',
        source: 'Livro Básico',
        name: 'Clã Hyuuga',
        desc: 'Linhagem do Byakugan e do estilo Punho Gentil (Juuken).',
        rules: {}
    },
    {
        id: 'uzumaki',
        category: 'cla',
        classification: 'Clã',
        role: 'principal',
        source: 'Livro Básico',
        name: 'Clã Uzumaki',
        desc: 'Vitalidade excepcional, grande reserva de chakra e Fuuinjutsu.',
        rules: {}
    },
    {
        id: 'nara',
        category: 'cla',
        classification: 'Hijutsu de Clã',
        role: 'principal',
        source: 'Livro Básico',
        name: 'Clã Nara',
        desc: 'Manipulação das Sombras (Kagemane) e estratégia tática.',
        rules: {}
    },
    {
        id: 'akimichi',
        category: 'cla',
        classification: 'Hijutsu de Clã',
        role: 'principal',
        source: 'Livro Básico',
        name: 'Clã Akimichi',
        desc: 'Expansão corporal e conversão de calorias em força bruta.',
        rules: {}
    },
    {
        id: 'inuzuka',
        category: 'cla',
        classification: 'Hijutsu de Clã',
        role: 'principal',
        source: 'Livro Básico',
        name: 'Clã Inuzuka',
        desc: 'Sentidos animalescos, combate feroz e parceiro ninken.',
        rules: {}
    }
];

export const HIJUTSU_DEFS = [
    {
        id: 'jinchuuriki',
        category: 'hijutsu',
        classification: 'Condição Especial',
        role: 'principal',
        source: 'Livro Básico',
        name: 'Jinchuuriki',
        desc: 'Hospedeiro de uma Bijuu com reserva colossal de chakra.',
        rules: {}
    },
    {
        id: 'hachimon',
        category: 'hijutsu',
        classification: 'Kinjutsu',
        role: 'complementar',
        source: 'Livro Básico',
        name: 'Hachimon Tonkou',
        desc: 'Abertura dos Oito Portões Internos. Pode combinar com Clã ou outro Hijutsu (limitado ao Nv. 1 na regra padrão).',
        rules: {
            complementary: true,
            powerCapWhenCombined: { hachimon: 1 }
        }
    },
    {
        id: 'senjutsu',
        category: 'hijutsu',
        classification: 'Senjutsu',
        role: 'complementar',
        source: 'Livro Básico',
        name: 'Modo Sábio',
        desc: 'Domínio da Energia Natural e técnicas eremitas. Pode combinar como exceção à regra geral.',
        rules: {
            complementary: true
        }
    },
    {
        id: 'sabaku',
        category: 'hijutsu',
        classification: 'Hijutsu',
        role: 'dependente',
        source: 'Suplemento de Hijutsus',
        name: 'Sabaku (Areia)',
        desc: 'Controle ofensivo e defensivo da areia. Normalmente exige Jinchuuriki (independente só com autorização do Mestre).',
        rules: {
            requires: ['jinchuuriki'],
            sharesSlotWith: 'jinchuuriki',
            masterCanUnlock: true
        }
    }
];

export const ALL_LINEAGES = [LINEAGE_NONE, ...CLAN_DEFS, ...HIJUTSU_DEFS];

export function getLineageById(id) {
    return ALL_LINEAGES.find(l => l.id === id) || LINEAGE_NONE;
}

export function getLineageCategoryLabel(category) {
    if (category === 'cla') return 'Clã';
    if (category === 'hijutsu') return 'Hijutsu';
    return 'Livre';
}

export function getLineageClassificationLabel(lineageOrId) {
    const def = typeof lineageOrId === 'string' ? getLineageById(lineageOrId) : (lineageOrId || LINEAGE_NONE);
    return def.classification || getLineageCategoryLabel(def.category);
}

export function getLineageRoleLabel(lineageOrId) {
    const def = typeof lineageOrId === 'string' ? getLineageById(lineageOrId) : (lineageOrId || LINEAGE_NONE);
    if (def.role === 'complementar') return 'Complementar';
    if (def.role === 'dependente') return 'Dependente';
    if (def.role === 'principal') return 'Principal';
    return 'Livre';
}

export function validateLineageSelection(selectedIds = [], allowCombo = false) {
    const validIds = new Set(ALL_LINEAGES.filter(l => l.id !== 'nenhum').map(l => l.id));
    const clean = [...new Set((selectedIds || []).filter(id => id && id !== 'nenhum' && validIds.has(id)))];

    if (clean.length === 0) {
        return { valid: true, normalized: [], powerCaps: {}, warnings: [] };
    }

    if (allowCombo) {
        return { valid: true, normalized: clean, powerCaps: {}, warnings: [] };
    }

    const warnings = [];
    const powerCaps = {};

    // Regras de dependência (ex.: Sabaku exige Jinchuuriki na regra padrão)
    for (const id of clean) {
        const def = getLineageById(id);
        const reqs = def.rules?.requires || [];
        if (reqs.length > 0) {
            const missing = reqs.filter(reqId => !clean.includes(reqId));
            if (missing.length > 0) {
                const reqNames = missing.map(reqId => getLineageById(reqId).name).join(', ');
                return {
                    valid: false,
                    reason: `${def.name} exige ${reqNames} pela regra padrão (ou ative a autorização do Mestre).`,
                    normalized: clean.filter(x => x !== id),
                    powerCaps: {},
                    warnings: []
                };
            }
        }
    }

    // Separa escolhas principais das complementares e dependentes satisfeitas
    const primaryIds = clean.filter(id => {
        const def = getLineageById(id);
        if (def.rules?.complementary) return false;
        if (def.rules?.sharesSlotWith && clean.includes(def.rules.sharesSlotWith)) return false;
        return true;
    });

    if (primaryIds.length > 1) {
        const keptPrimary = primaryIds[0];
        const normalized = clean.filter(id => {
            if (primaryIds.includes(id)) return id === keptPrimary;
            const dep = getLineageById(id).rules?.sharesSlotWith;
            return !dep || dep === keptPrimary;
        });
        return {
            valid: false,
            reason: 'Pela regra padrão, escolha apenas 1 Clã ou 1 Hijutsu principal (exceções: Hachimon Tonkou, Modo Sábio e Sabaku com Jinchuuriki).',
            normalized,
            powerCaps: {},
            warnings: []
        };
    }

    // Travas de nível em combinações permitidas (ex.: Hachimon Tonkou Nv. 1)
    for (const id of clean) {
        const def = getLineageById(id);
        const capsWhenCombined = def.rules?.powerCapWhenCombined;
        if (capsWhenCombined && clean.length > 1) {
            for (const [powerId, maxLvl] of Object.entries(capsWhenCombined)) {
                powerCaps[powerId] = powerCaps[powerId] ? Math.min(powerCaps[powerId], maxLvl) : maxLvl;
            }
            if (id === 'hachimon') {
                warnings.push('Hachimon Tonkou combinado com Clã ou outro Hijutsu: limitado ao Nv. 1 pela regra padrão.');
            }
        }
    }

    return { valid: true, normalized: clean, powerCaps, warnings };
}

export function getLineagePowerCaps(selectedIds = [], allowCombo = false) {
    return validateLineageSelection(selectedIds, allowCombo).powerCaps || {};
}

export function getLineageMaxPowerLevel(powerId, baseCap, selectedIds = [], allowCombo = false) {
    const caps = getLineagePowerCaps(selectedIds, allowCombo);
    const specialCap = caps[powerId];
    if (typeof specialCap === 'number') {
        return Math.min(baseCap, specialCap);
    }
    return baseCap;
}