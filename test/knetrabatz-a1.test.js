import { it } from 'vitest';
import { allMaps } from './knetrabatz-helper.js';

it.each(['rauferei', 'gluehwurm', 'klumpen'])('%s: KI-Runden auf Karte 1 bis 10 laufen bis zum Ende', mode => allMaps(mode, 0, 10), 60000);
