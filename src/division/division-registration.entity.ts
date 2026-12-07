import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

@Entity('division_registrations')
@Unique('UQ_division_registration_division_player', ['divisionId', 'playerId'])
export class DivisionRegistration {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'division_id', type: 'varchar', length: 50 })
  divisionId: string;

  @Column({ name: 'player_id', type: 'varchar', length: 50 })
  playerId: string;

  // The record means the player has agreed to participate.
  @CreateDateColumn({ name: 'created_at', type: 'timestamp' })
  createdAt: Date;
}
