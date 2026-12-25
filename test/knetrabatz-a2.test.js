import { it } from 'vitest';
import { allMaps } from './knetrabatz-helper.js';

it.each(['rauferei', 'gluehwurm', 'klumpen'])('%s: KI-Runden auf Karte 11 bis 20 laufen bis zum Ende', mode => allMaps(mode, 10, 20), 60000);
