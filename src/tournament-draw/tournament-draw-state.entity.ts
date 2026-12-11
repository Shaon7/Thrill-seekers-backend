import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

@Entity('tournament_draw_state')
export class TournamentDrawState {
  @PrimaryColumn({ type: 'smallint', default: 1 })
  id: number;

  @Column({ name: 'is_finalized', type: 'boolean', default: false })
  isFinalized: boolean;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}