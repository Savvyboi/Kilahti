import { describe, it, expect } from 'vitest';
import { parseTes, TesSchemaZ, formatTesIssues } from '../../engine/tes/schema';
import {
  buildRegistry,
  findJobTitle,
  getTes,
  listTes,
  searchJobTitles,
} from '../../engine/tes/registry';
import type { TesSchema } from '../../engine/types';

const rawFiles = import.meta.glob('../../engine/tes/data/*.json', { eager: true, import: 'default' });

function validTes(): TesSchema {
  return {
    id: 'test-tes',
    name: { fi: 'Testi TES', en: 'Test CBA' },
    union: 'PAM',
    validFrom: '2026-01-01',
    validTo: '2026-12-31',
    standardWeeklyHours: 37.5,
    monthlyToHourlyDivisor: 160,
    sundayMultiplier: 1,
    regions: ['PKS', 'MUU_SUOMI'],
    vaativuustasot: [
      {
        id: 'A',
        label: { fi: 'A', en: 'A' },
        unit: 'HOURLY',
        jobTitles: [{ id: 'myyja', fi: 'Myyjä', en: 'Sales assistant' }],
        tiers: [
          { minYears: 0, ratesByRegion: { PKS: 13, MUU_SUOMI: 12.5 } },
          { minYears: 3, ratesByRegion: { PKS: 14, MUU_SUOMI: 13.5 } },
        ],
      },
      {
        id: 'B',
        label: { fi: 'B', en: 'B' },
        unit: 'HOURLY',
        jobTitles: [{ id: 'kassa', fi: 'Kassa', en: 'Cashier' }],
        tiers: [{ minYears: 0, ratesByRegion: { PKS: 15, MUU_SUOMI: 14 } }],
      },
    ],
    bonusRules: [
      {
        id: 'evening',
        nameKey: 'bonus.evening',
        daysOfWeek: [1, 2, 3, 4, 5],
        startTime: '18:00',
        endTime: '24:00',
        type: 'FIXED_EUR',
        valueByRegion: { PKS: 4.18, MUU_SUOMI: 4 },
        appliesOnPublicHoliday: false,
      },
      {
        id: 'night',
        nameKey: 'bonus.night',
        daysOfWeek: [1, 2, 3, 4, 5, 6, 7],
        startTime: '22:00',
        endTime: '06:00',
        type: 'PERCENTAGE',
        valueByRegion: { PKS: 0.4, MUU_SUOMI: 0.4 },
        appliesOnPublicHoliday: true,
      },
    ],
    overtime: {
      dailyThresholdHours: 8,
      dailyFirstTierHours: 2,
      dailyFirstTierMultiplier: 0.5,
      dailySecondTierMultiplier: 1,
      weeklyThresholdHours: 40,
      weeklyMultiplier: 0.5,
    },
    sickLeave: {
      fullPayDaysByEmploymentMonths: [
        { minMonths: 0, days: 0 },
        { minMonths: 1, days: 28 },
      ],
      waitingDayIfEmploymentUnderMonths: 1,
    },
    lomarahaRate: 0.5,
  };
}

function expectInvalid(mutate: (t: TesSchema) => void, messagePart: RegExp): void {
  const t = validTes();
  mutate(t);
  expect(() => parseTes(t)).toThrow(messagePart);
}

describe('bundled TES data files', () => {
  const ids = [
    'kaupan-tes-2026',
    'mara-tes-2026',
    'sote-tes-2026',
    'kiinteistopalvelu-tes-2026',
    'vartiointi-tes-2026',
  ];

  it('registry loads the five Tier 1 TES files', () => {
    const loaded = listTes().map((t) => t.id);
    for (const id of ids) expect(loaded).toContain(id);
  });

  it.each(Object.entries(rawFiles))('%s validates against TesSchemaZ', (path, json) => {
    const result = TesSchemaZ.safeParse(json);
    if (!result.success) throw new Error(formatTesIssues(result.error, path));
    expect(path.endsWith(`/${result.data.id}.json`)).toBe(true);
    expect(result.data.sourceNote).toMatch(/https:\/\//);
    expect(result.data.lomarahaRate).toBe(0.5);
    // Työaikalaki § 34: Sunday / church holiday work is paid at least +100 %.
    expect(result.data.sundayMultiplier).toBeGreaterThanOrEqual(1);
  });

  it('listTes is sorted by Finnish name', () => {
    const names = listTes().map((t) => t.name.fi);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'fi')));
  });

  it('getTes returns by id or undefined', () => {
    expect(getTes('kaupan-tes-2026')?.union).toBe('PAM');
    expect(getTes('nope')).toBeUndefined();
  });

  it('Kaupan TES carries the spec reference supplements', () => {
    const k = getTes('kaupan-tes-2026')!;
    const byId = Object.fromEntries(k.bonusRules.map((b) => [b.id, b]));
    expect(byId.evening.valueByRegion).toEqual({ PKS: 4.18, MUU_SUOMI: 4 });
    expect(byId.evening.daysOfWeek).toEqual([1, 2, 3, 4, 5, 7]);
    expect(byId.night.valueByRegion).toEqual({ PKS: 6.28, MUU_SUOMI: 6.01 });
    expect(byId.saturday).toMatchObject({ startTime: '13:00', endTime: '24:00', daysOfWeek: [6] });
    expect(byId.saturday.valueByRegion).toEqual({ PKS: 5.46, MUU_SUOMI: 5.27 });
    expect(k.sundayMultiplier).toBe(1);
  });

  it('SOTE uses monthly pay and a 3-week period of 114.75 h', () => {
    const s = getTes('sote-tes-2026')!;
    expect(s.vaativuustasot.every((v) => v.unit === 'MONTHLY')).toBe(true);
    expect(s.overtime.period3wThresholdHours).toBe(114.75);
  });

  it('SOTE carries the tasopalkka tables of 1.10.2026 (level A is the job title default)', () => {
    const s = getTes('sote-tes-2026')!;
    expect(findJobTitle(s, 'sairaanhoitaja')?.vaativuustaso.id).toBe('S3TAT1-A1');
    expect(findJobTitle(s, 'katilo')?.vaativuustaso.id).toBe('S3TVA1-A1');
    const byId = Object.fromEntries(s.vaativuustasot.map((v) => [v.id, v]));
    expect(byId['S3TAT1-A1'].tiers.map((t) => t.ratesByRegion.MUU_SUOMI)).toEqual([2915, 3002.45, 3148.2]);
    expect(byId['S4TAM1-C1'].tiers[0].ratesByRegion.PKS).toBe(2645);
    expect(byId['S1ESI1-D1'].tiers[0].ratesByRegion.PKS).toBe(4100);
  });

  it('KVTES uses the level pay of 1.8.2026', () => {
    const k = getTes('kvtes-2026')!;
    expect(findJobTitle(k, 'lastenhoitaja')?.vaativuustaso.tiers[0].ratesByRegion.PKS).toBe(2439.91);
    expect(findJobTitle(k, 'kokki-kunta')?.vaativuustaso.id).toBe('4RUO60-A1');
    expect(k.monthlyToHourlyDivisor).toBe(163);
  });

  it('Posti TES has regional tables of 1.2.2026', () => {
    const p = getTes('viestinvalitys-logistiikka-tes-2026')!;
    const p1 = findJobTitle(p, 'postinjakaja')!.vaativuustaso;
    expect(p1.tiers[0].ratesByRegion).toEqual({ MUU_SUOMI: 2102.81, PKS: 2163.05 });
    expect(p1.tiers.map((t) => t.minYears)).toEqual([0, 2, 6, 10, 16]);
  });
});

describe('registry helpers', () => {
  const tes = parseTes(validTes());

  it('findJobTitle returns the job title and its vaativuustaso', () => {
    const m = findJobTitle(tes, 'kassa');
    expect(m?.vaativuustaso.id).toBe('B');
    expect(m?.jobTitle.en).toBe('Cashier');
    expect(findJobTitle(tes, 'missing')).toBeUndefined();
  });

  it('findJobTitle works on bundled data (myyja -> B)', () => {
    expect(findJobTitle(getTes('kaupan-tes-2026')!, 'myyja')?.vaativuustaso.id).toBe('B');
  });

  it('searchJobTitles is case/diacritic-insensitive and locale-aware', () => {
    expect(searchJobTitles(tes, 'MYYJA', 'fi').map((m) => m.jobTitle.id)).toEqual(['myyja']);
    expect(searchJobTitles(tes, 'cash', 'en').map((m) => m.jobTitle.id)).toEqual(['kassa']);
    expect(searchJobTitles(tes, 'cash', 'fi')).toEqual([]);
    expect(searchJobTitles(tes, 'kass', 'fi').map((m) => m.vaativuustaso.id)).toEqual(['B']);
  });

  it('searchJobTitles matches ids, returns all sorted for empty query, falls back to fi for sv', () => {
    expect(searchJobTitles(tes, 'kassa', 'en').map((m) => m.jobTitle.id)).toEqual(['kassa']);
    expect(searchJobTitles(tes, '  ', 'en').map((m) => m.jobTitle.en)).toEqual(['Cashier', 'Sales assistant']);
    expect(searchJobTitles(tes, 'myyjä', 'sv').map((m) => m.jobTitle.id)).toEqual(['myyja']);
    const k = getTes('kaupan-tes-2026')!;
    expect(searchJobTitles(k, 'försäljare', 'sv').map((m) => m.jobTitle.id)).toContain('myyja');
  });
});

describe('buildRegistry', () => {
  it('accepts modules with or without a default export', () => {
    const t = validTes();
    const map = buildRegistry({ './data/test-tes.json': { default: t } });
    expect(map.get('test-tes')?.id).toBe('test-tes');
    expect(buildRegistry({ 'test-tes.json': t }).size).toBe(1);
  });

  it('rejects a file whose name does not equal the TES id', () => {
    expect(() => buildRegistry({ './data/other.json': { default: validTes() } })).toThrow(
      /must be named 'test-tes.json'/,
    );
  });

  it('rejects duplicate ids', () => {
    expect(() =>
      buildRegistry({ './data/test-tes.json': validTes(), './more/test-tes.json': validTes() }),
    ).toThrow(/Duplicate TES id/);
  });

  it('reports the file name for invalid files', () => {
    expect(() => buildRegistry({ './data/test-tes.json': { default: { id: 'x' } } })).toThrow(
      /TES file 'test-tes.json'/,
    );
  });
});

describe('parseTes', () => {
  it('accepts a valid TES and returns it', () => {
    expect(parseTes(validTes()).id).toBe('test-tes');
  });

  it('lists every issue with paths in a readable error', () => {
    const t = validTes() as unknown as Record<string, unknown>;
    t.union = '';
    t.monthlyToHourlyDivisor = -1;
    let msg = '';
    try {
      parseTes(t);
    } catch (e) {
      msg = (e as Error).message;
    }
    expect(msg).toMatch(/^Invalid TES 'test-tes' \(2 issues\):/);
    expect(msg).toContain('union:');
    expect(msg).toContain('monthlyToHourlyDivisor:');
  });

  it('labels non-object input generically and handles root issues', () => {
    expect(() => parseTes(null)).toThrow(/^Invalid TES \(1 issue\):\n {2}- \(root\):/);
    expect(() => parseTes({ id: 5 })).toThrow(/^Invalid TES \(/);
  });

  it('rejects unknown keys (strict objects)', () => {
    expectInvalid((t) => Object.assign(t, { extra: 1 }), /extra/);
    expectInvalid((t) => Object.assign(t.vaativuustasot[0], { foo: 1 }), /foo/);
    expectInvalid((t) => Object.assign(t.bonusRules[0], { bar: 1 }), /bar/);
    expectInvalid((t) => Object.assign(t.overtime, { baz: 1 }), /baz/);
  });

  it('rejects a non-kebab id and unknown regions', () => {
    expectInvalid((t) => (t.id = 'Bad Id'), /kebab-case/);
    expectInvalid((t) => ((t.regions as string[]) = ['PKS', 'LAPPI']), /regions\.1/);
    expectInvalid((t) => (t.regions = ['PKS', 'PKS']), /Duplicate region id 'PKS'/);
  });

  it('rejects invalid dates and validFrom > validTo', () => {
    expectInvalid((t) => (t.validFrom = '2026-02-30'), /validFrom: Expected a valid date/);
    expectInvalid((t) => (t.validTo = '31.12.2026'), /validTo: Expected a valid date/);
    expectInvalid((t) => {
      t.validFrom = '2027-01-01';
    }, /validFrom \(2027-01-01\) must be on or before validTo/);
  });

  it('accepts validFrom == validTo', () => {
    const t = validTes();
    t.validTo = t.validFrom;
    expect(() => parseTes(t)).not.toThrow();
  });

  it('rejects duplicate vaativuustaso ids', () => {
    expectInvalid((t) => (t.vaativuustasot[1].id = 'A'), /vaativuustasot\.1\.id: Duplicate vaativuustaso id 'A'/);
  });

  it('rejects duplicate job title ids across the whole TES', () => {
    expectInvalid(
      (t) => (t.vaativuustasot[1].jobTitles[0].id = 'myyja'),
      /vaativuustasot\.1\.jobTitles\.0\.id: Duplicate job title id 'myyja'/,
    );
  });

  it('rejects duplicate bonus rule ids', () => {
    expectInvalid((t) => (t.bonusRules[1].id = 'evening'), /Duplicate bonus rule id 'evening'/);
  });

  it.each(['25:00', '24:01', '7:00', '18:60', 'abc'])('rejects time %s', (time) => {
    expectInvalid((t) => (t.bonusRules[0].startTime = time), /startTime: Expected time/);
  });

  it('accepts 00:00 and 24:00 as endTime but not 24:00 as startTime', () => {
    const t = validTes();
    t.bonusRules[0].startTime = '00:00';
    t.bonusRules[0].endTime = '24:00';
    expect(() => parseTes(t)).not.toThrow();
    expectInvalid((x) => (x.bonusRules[0].startTime = '24:00'), /startTime cannot be 24:00/);
  });

  it('rejects daysOfWeek outside 1..7, non-integers, duplicates, and empty lists', () => {
    expectInvalid((t) => (t.bonusRules[0].daysOfWeek = [0]), /daysOfWeek\.0/);
    expectInvalid((t) => (t.bonusRules[0].daysOfWeek = [8]), /daysOfWeek\.0/);
    expectInvalid((t) => (t.bonusRules[0].daysOfWeek = [1.5]), /daysOfWeek\.0/);
    expectInvalid((t) => (t.bonusRules[0].daysOfWeek = [1, 1]), /daysOfWeek contains duplicates/);
    expectInvalid((t) => (t.bonusRules[0].daysOfWeek = []), /daysOfWeek is empty/);
  });

  it('allows an empty daysOfWeek for holiday-only rules', () => {
    const t = validTes();
    t.bonusRules[0].daysOfWeek = [];
    t.bonusRules[0].appliesOnPublicHoliday = true;
    expect(() => parseTes(t)).not.toThrow();
  });

  it('rejects appliesOnPublicHoliday together with excludeOnPublicHoliday', () => {
    expectInvalid((t) => {
      t.bonusRules[1].excludeOnPublicHoliday = true;
    }, /mutually exclusive/);
  });

  it('rejects tiers whose first minYears is not 0', () => {
    expectInvalid((t) => (t.vaativuustasot[0].tiers[0].minYears = 1), /First tier of 'A' must have minYears 0/);
  });

  it('rejects tiers not sorted ascending', () => {
    expectInvalid((t) => (t.vaativuustasot[0].tiers[1].minYears = 0), /sorted strictly ascending/);
    expectInvalid(
      (t) => t.vaativuustasot[0].tiers.reverse(),
      /First tier of 'A' must have minYears 0/,
    );
  });

  it('rejects empty tier lists and empty vaativuustaso lists', () => {
    expectInvalid((t) => (t.vaativuustasot[0].tiers = []), /vaativuustasot\.0\.tiers/);
    expectInvalid((t) => (t.vaativuustasot = []), /vaativuustasot/);
  });

  it('rejects a tier missing a region value or containing an unlisted region', () => {
    expectInvalid(
      (t) => delete t.vaativuustasot[0].tiers[1].ratesByRegion.MUU_SUOMI,
      /tiers\.1\.ratesByRegion\.MUU_SUOMI: Missing value for region 'MUU_SUOMI'/,
    );
    expectInvalid(
      (t) => (t.vaativuustasot[0].tiers[0].ratesByRegion.KL_1 = 13),
      /Region 'KL_1' is not listed in TES regions/,
    );
  });

  it('rejects FIXED_EUR bonus rules missing a region value', () => {
    expectInvalid(
      (t) => delete t.bonusRules[0].valueByRegion.PKS,
      /bonusRules\.0\.valueByRegion\.PKS: Missing value for region 'PKS'/,
    );
  });

  it('rejects PERCENTAGE rules missing a region value too', () => {
    expect(() => parseTes(validTes())).not.toThrow();
    expectInvalid(
      (t) => delete t.bonusRules[1].valueByRegion.MUU_SUOMI,
      /bonusRules\.1\.valueByRegion\.MUU_SUOMI: Missing value for region 'MUU_SUOMI'/,
    );
    expectInvalid((t) => (t.bonusRules[1].valueByRegion = {}), /Missing value for region 'PKS'/);
  });

  it('rejects non-positive rates and bonus values', () => {
    expectInvalid((t) => (t.vaativuustasot[0].tiers[0].ratesByRegion.PKS = 0), /ratesByRegion\.PKS/);
    expectInvalid((t) => (t.vaativuustasot[0].tiers[0].ratesByRegion.PKS = -5), /ratesByRegion\.PKS/);
    expectInvalid((t) => (t.bonusRules[0].valueByRegion.PKS = 0), /valueByRegion\.PKS/);
    expectInvalid((t) => (t.standardWeeklyHours = 0), /standardWeeklyHours/);
    expectInvalid((t) => (t.overtime.dailyThresholdHours = 0), /dailyThresholdHours/);
    expectInvalid((t) => (t.sundayMultiplier = -1), /sundayMultiplier/);
  });

  it('rejects unsorted sick leave steps', () => {
    expectInvalid(
      (t) => t.sickLeave!.fullPayDaysByEmploymentMonths.reverse(),
      /Sick leave steps must be sorted strictly ascending/,
    );
  });

  it('accepts optional fields being absent', () => {
    const t = validTes();
    delete t.sickLeave;
    delete t.lomarahaRate;
    t.bonusRules = [];
    expect(() => parseTes(t)).not.toThrow();
  });
});

/**
 * Payroll rule audit of every bundled TES file (external audit, 2026-12, section 6).
 * Adapted from the audit's proposal: overlapping windows of DIFFERENT supplement
 * kinds (e.g. a Saturday supplement and a night supplement) are allowed, because
 * TES supplements of different kinds normally stack; only two windows of the same
 * kind (same nameKey) overlapping is a double count.
 */
describe('TES data integrity & payroll rule audit (all bundled files)', () => {
  const toMin = (hhmm: string): number => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };
  const expandWindows = (startTime: string, endTime: string): Array<[number, number]> => {
    const s = toMin(startTime);
    const e = toMin(endTime);
    if (e > s) return [[s, e]];
    const out: Array<[number, number]> = [];
    if (e > 0) out.push([0, e]);
    out.push([s, 1440]);
    return out;
  };
  const overlap = (a: [number, number], b: [number, number]) => Math.min(a[1], b[1]) > Math.max(a[0], b[0]);
  const SATURDAY_KEYS = new Set(['bonus.saturday', 'bonus.saturdayEveningSundayRate']);

  const audit = (tes: TesSchema): string[] => {
    const issues: string[] = [];

    for (const rule of tes.bonusRules) {
      // Saturday supplements (and Saturday evenings paid at the Sunday rate) must not
      // stack with Sunday pay on a Saturday public holiday (Midsummer Day, All Saints' Day).
      const saturdayOnly = rule.daysOfWeek.length === 1 && rule.daysOfWeek[0] === 6;
      if (saturdayOnly && SATURDAY_KEYS.has(rule.nameKey) && !rule.excludeOnPublicHoliday) {
        issues.push(`Saturday rule '${rule.id}' stacks with Sunday pay on Saturday public holidays`);
      }
      // 'bonus.sunday' would print a second "Sunday compensation" line beside 'sunday'.
      if (rule.nameKey === 'bonus.sunday') issues.push(`rule '${rule.id}' uses nameKey 'bonus.sunday'`);
    }

    // Weekday/Sunday doubled pairs: on public holidays the Sunday rule applies, not the weekday one.
    for (const sun of tes.bonusRules.filter((r) => r.daysOfWeek.length === 1 && r.daysOfWeek[0] === 7)) {
      const peer = tes.bonusRules.find((r) => r.id !== sun.id && r.nameKey === sun.nameKey && !r.daysOfWeek.includes(7));
      if (!peer) continue;
      if (!sun.appliesOnPublicHoliday) issues.push(`Sunday rule '${sun.id}' should apply on public holidays`);
      if (!peer.excludeOnPublicHoliday) issues.push(`weekday rule '${peer.id}' should be excluded on public holidays`);
    }

    // Same-kind windows overlapping on a shared weekday pay the same supplement twice.
    for (let i = 0; i < tes.bonusRules.length; i++) {
      for (let j = i + 1; j < tes.bonusRules.length; j++) {
        const a = tes.bonusRules[i];
        const b = tes.bonusRules[j];
        if (a.nameKey !== b.nameKey) continue;
        if (!a.daysOfWeek.some((d) => b.daysOfWeek.includes(d))) continue;
        const wa = expandWindows(a.startTime, a.endTime);
        const wb = expandWindows(b.startTime, b.endTime);
        if (wa.some((x) => wb.some((y) => overlap(x, y)))) issues.push(`'${a.id}' and '${b.id}' overlap (${a.nameKey})`);
      }
    }

    // § 34 is derogation by TES; Sunday +100 % is in § 20.
    if (tes.sourceNote && /Työaikalaki\s+872\/2019\s*§\s*34/i.test(tes.sourceNote)) {
      issues.push("sourceNote cites Työaikalaki § 34 for Sunday pay (should be § 20)");
    }
    // A note must not contradict the data on Sunday pay.
    if (tes.sundayMultiplier > 0 && tes.sourceNote && /sundayMultiplier (?:set to )?0\b/.test(tes.sourceNote)) {
      issues.push('sourceNote says sundayMultiplier is 0');
    }
    if (/not verified/i.test(tes.union)) issues.push(`union field holds placeholder text: '${tes.union}'`);
    // An agreement with no supplements modelled must say so (dataQuality) unless the note
    // states it has none.
    if (tes.bonusRules.length === 0 && !tes.dataQuality && !/no (?:evening|bonus|supplement)/i.test(tes.sourceNote ?? '')) {
      issues.push('no bonus rules and no dataQuality flag');
    }
    return issues;
  };

  it.each(Object.entries(rawFiles))('%s passes payroll rule checks', (_path, json) => {
    const tes = parseTes(json);
    expect(audit(tes), `Audit issues in ${tes.id}`).toEqual([]);
  });

  it('catches each kind of problem in a synthetic file', () => {
    const tes = parseTes(validTes());
    const rule = (over: Partial<TesSchema['bonusRules'][number]>): TesSchema['bonusRules'][number] => ({
      id: 'r',
      nameKey: 'bonus.saturday',
      daysOfWeek: [6],
      startTime: '13:00',
      endTime: '24:00',
      type: 'FIXED_EUR',
      valueByRegion: { PKS: 1, MUU_SUOMI: 1 },
      appliesOnPublicHoliday: false,
      ...over,
    });
    const bad: TesSchema = {
      ...tes,
      union: 'not verified',
      sourceNote: 'Työaikalaki 872/2019 § 34',
      bonusRules: [
        rule({ id: 'sat' }),
        rule({ id: 'ext', nameKey: 'bonus.sunday', startTime: '18:00', excludeOnPublicHoliday: true }),
        rule({ id: 'eve', nameKey: 'bonus.evening', daysOfWeek: [1, 2, 3, 4, 5], startTime: '18:00', endTime: '24:00' }),
        rule({ id: 'eve-sun', nameKey: 'bonus.evening', daysOfWeek: [7], startTime: '18:00', endTime: '24:00' }),
        rule({ id: 'night', nameKey: 'bonus.evening', daysOfWeek: [1], startTime: '22:00', endTime: '06:00' }),
      ],
    };
    expect(audit(bad)).toEqual([
      "Saturday rule 'sat' stacks with Sunday pay on Saturday public holidays",
      "rule 'ext' uses nameKey 'bonus.sunday'",
      "Sunday rule 'eve-sun' should apply on public holidays",
      "weekday rule 'eve' should be excluded on public holidays",
      "'eve' and 'night' overlap (bonus.evening)",
      'sourceNote cites Työaikalaki § 34 for Sunday pay (should be § 20)',
      "union field holds placeholder text: 'not verified'",
    ]);
  });
});
