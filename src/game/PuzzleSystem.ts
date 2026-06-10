/**
 * Puzzle state machine (Feature 09 R4): `playing → won`, driven solely by
 * BeamSimulator.hitReceiver. Win latches until reset; player mirror input is
 * locked while won.
 */
import type { BeamResult } from './BeamSimulator'

export type PuzzleState = 'playing' | 'won'

export class PuzzleSystem {
  private state_: PuzzleState = 'playing'

  get state(): PuzzleState {
    return this.state_
  }

  /** Player input (mirror rotation) is locked once won, until reset. */
  get locked(): boolean {
    return this.state_ === 'won'
  }

  /**
   * Called after every beam re-sim (never per frame). Returns true exactly
   * when this update transitions the puzzle to won.
   */
  onBeamUpdate(result: BeamResult): boolean {
    if (this.state_ === 'playing' && result.hitReceiver) {
      this.state_ = 'won'
      return true
    }
    return false
  }

  reset(): void {
    this.state_ = 'playing'
  }
}
