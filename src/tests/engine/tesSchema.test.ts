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
