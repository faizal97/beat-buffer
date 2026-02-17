import { SFX_FILES, type SfxName } from '../sfx';

describe('SFX Manifest', () => {
  it('maps every SfxName to a file path', () => {
    const expectedNames: SfxName[] = [
      'arrow-blip', 'arrow-wrong',
      'perfect', 'great', 'cool', 'bad', 'miss',
      'combo-break', 'round-start', 'game-over', 'level-up',
    ];
    for (const name of expectedNames) {
      expect(SFX_FILES[name]).toMatch(/^\/sfx\/.+\.wav$/);
    }
  });

  it('has no extra entries beyond the defined SfxName union', () => {
    expect(Object.keys(SFX_FILES)).toHaveLength(11);
  });

  it('maps grade names to SfxName values', () => {
    const grades = ['perfect', 'great', 'cool', 'bad', 'miss'] as const;
    for (const grade of grades) {
      expect(SFX_FILES[grade]).toBeDefined();
    }
  });
});
