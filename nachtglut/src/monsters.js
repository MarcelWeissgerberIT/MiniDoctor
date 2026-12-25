// Werte der Gegner; Leben/Schaden wachsen mit der Tiefe.
export const MONSTERS = {
  husk: { name: 'Wurzler', hp: 34, dmg: 12, speed: 2.3, r: 0.5, h: 1.85, range: 1.5, wind: 0.55, cool: 1.5, xp: 8, hit: 'hit_wood', die: 'die_husk', color: 0x4fe0c0 },
  spore: { name: 'Sporenschleuder', hp: 28, dmg: 14, speed: 1.7, r: 0.55, h: 1.65, range: 8.5, wind: 0.75, cool: 2.7, xp: 11, ranged: true, hit: 'hit_wood', die: 'die_spore', color: 0xe05adf },
  runner: { name: 'Blindläufer', hp: 24, dmg: 11, speed: 4.5, r: 0.42, h: 1.75, range: 1.35, wind: 0.34, cool: 1.0, xp: 10, hit: 'hit_wood', die: 'screech', color: 0x9fd8ff },
  brute: { name: 'Erzbrocken', hp: 120, dmg: 30, speed: 1.55, r: 0.85, h: 2.5, range: 2.2, wind: 1.0, cool: 2.4, xp: 26, slam: 2.5, hit: 'hit_rock', die: 'die_brute', color: 0x3fe08a },
  final: { name: 'Der Nachtgießer', big: true, hp: 3300, dmg: 32, speed: 2.2, r: 1.5, h: 5.2, range: 3.6, wind: 1.0, cool: 1.5, xp: 420, hit: 'hit_rock', die: 'die_brute', color: 0xff8a30 },
  boss: { big: true, name: 'Der Glöckner der Tiefe', hp: 1450, dmg: 30, speed: 2.1, r: 1.3, h: 4.4, range: 3.4, wind: 1.0, cool: 1.5, xp: 160, hit: 'hit_rock', die: 'die_brute', color: 0x43f0e0 },
};
export const ELITE_NAMES = ['Grimmholz', 'Moderzahn', 'Kaltschlag', 'Düsterwurz', 'Schieferhohn', 'Nebelfraß', 'Rostlunge', 'Tiefenspott'];
export const hpScale = (d) => 1 + (d - 1) * 0.46 + Math.pow(Math.max(0, d - 6), 1.6) * 0.09;
export const dmgScale = (d) => 1 + (d - 1) * 0.25;
// Jeder Tod beim Boss schwächt ihn für den nächsten Versuch: je 12 % weniger Leben, höchstens 60 %.
export const bossEase = (tries) => Math.max(0.4, 1 - 0.12 * (tries || 0));
// Empfohlene Stufe für den Boss einer Sohle.
export const bossAdvice = (depth) => Math.round(2 + depth);
