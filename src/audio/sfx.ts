export type SfxName =
  | 'arrow-blip'
  | 'arrow-wrong'
  | 'perfect'
  | 'great'
  | 'cool'
  | 'bad'
  | 'miss'
  | 'combo-break'
  | 'round-start'
  | 'game-over'
  | 'level-up';

export const SFX_FILES: Record<SfxName, string> = {
  'arrow-blip': '/sfx/arrow-blip.wav',
  'arrow-wrong': '/sfx/arrow-wrong.wav',
  'perfect': '/sfx/perfect.wav',
  'great': '/sfx/great.wav',
  'cool': '/sfx/cool.wav',
  'bad': '/sfx/bad.wav',
  'miss': '/sfx/miss.wav',
  'combo-break': '/sfx/combo-break.wav',
  'round-start': '/sfx/round-start.wav',
  'game-over': '/sfx/game-over.wav',
  'level-up': '/sfx/level-up.wav',
};
