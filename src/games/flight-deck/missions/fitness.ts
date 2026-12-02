/**
 * /flight-deck/fitness — RAF Fitness Test Prep mission page.
 *
 * Deliberately has no squadron board: this module reports whether you meet a
 * standard, it does not produce a score, so a leaderboard would be misleading.
 */
import '@styles/ce-shared-chrome.css';
import '../flight-deck.css';

import { mountFitness } from '../ui/fitnessRuntime';

mountFitness();
