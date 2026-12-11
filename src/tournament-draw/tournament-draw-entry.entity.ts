import { Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Entity('tournament_draw_entries')
@Unique('UQ_tournament_draw_player', ['playerId'])
export class TournamentDrawEntry {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'player_id', type: 'varchar', length: 50 })
  playerId: string;

  @Column({ type: 'smallint' })
  pot: number;

  @Column({ name: 'group_name', type: 'varchar', length: 1, nullable: true })
  groupName: string | null;

  @Column({ name: 'draw_order', type: 'integer', nullable: true, unique: true })
  drawOrder: number | null;
}