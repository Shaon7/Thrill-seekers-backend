import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

@Entity('division_registrations')
@Unique('UQ_division_registration_division_player', ['divisionId', 'playerId'])
@Index('IDX_division_registration_division_status', ['divisionId', 'status'])
export class DivisionRegistration {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'division_id', type: 'varchar', length: 50 })
  divisionId: string;

  @Column({ name: 'player_id', type: 'varchar', length: 50 })
  playerId: string;

  @Column({ type: 'varchar', length: 20, default: 'PENDING' })
  status: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp' })
  updatedAt: Date;
}
