export const MODES = [
  { id: 'rauferei', name: 'Rauferei', team: true, time: 180, goal: 20, icon: 'i_rauferei', txt: 'Vier gegen vier. Das Team mit 20 Plattmachern gewinnt.', unit: 'Platt' },
  { id: 'klumpen', name: 'Letzter Klumpen', team: false, time: 170, goal: 1, icon: 'i_klumpen', txt: 'Acht gegen jeden. Die Herdplatte wird immer größer. Wer übrig bleibt, gewinnt.', unit: 'übrig' },
  { id: 'kissen', name: 'Kissenstreit', team: true, time: 180, goal: 60, icon: 'i_kissen', txt: 'Haltet das Kissen, ohne dass ein Gegner draufsteht. Es zieht regelmäßig um.', unit: 'Punkte' },
  { id: 'faehnchen', name: 'Fähnchenklau', team: true, time: 210, goal: 3, icon: 'flag', txt: 'Holt das gegnerische Fähnchen und bringt es zu eurem Sockel.', unit: 'Fähnchen' },
  { id: 'ente', name: 'Entenmarsch', team: true, time: 180, goal: 100, icon: 'duck', txt: 'Die Aufziehente folgt dem Team, das bei ihr steht. Schiebt sie ins gegnerische Lager.', unit: 'Prozent' },
  { id: 'gluehwurm', name: 'Glühwürmchen', team: true, time: 180, goal: 40, icon: 'basket', txt: 'Sammelt Glühwürmchen und tragt sie in euren Korb. Wer platt ist, verliert alle.', unit: 'im Korb' },
];
export const modeById = Object.fromEntries(MODES.map(m => [m.id, m]));
