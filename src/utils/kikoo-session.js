import { sendToKikoo } from './kikoo-bridge.js';

/** One session spans the initial attempt and its optional continue. */
export class KikooSession {
  constructor(send = sendToKikoo) {
    this.send = send;
    this.active = false;
    this.nextMilestone = 100;
  }

  snapshot(game) {
    return {
      sessionId: this.sessionId,
      mode: game.gameMode,
      seed: game.courseSeed,
      // The visible score is distance; internal coin/air bonuses are separate.
      score: Math.floor(game.distance),
      distance: Math.floor(game.distance),
      distanceUnit: 'm',
      bonusScore: Math.floor(game.score),
      coins: game.coins,
    };
  }

  start(game) {
    if (this.active) return;
    this.active = true;
    this.sessionId = globalThis.crypto.randomUUID();
    this.nextMilestone = 100;
    this.send('game_start', this.snapshot(game));
  }

  progress(game) {
    if (!this.active) return;
    while (game.distance >= this.nextMilestone) {
      const milestone = this.nextMilestone;
      this.nextMilestone += 100;
      this.send('milestone_reached', {
        ...this.snapshot(game), milestone, milestoneType: 'distance',
      });
    }
  }

  finish(game, outcome) {
    if (!this.active) return;
    this.progress(game);
    this.active = false;
    this.send('game_over', { ...this.snapshot(game), outcome });
  }
}
