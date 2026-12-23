import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('bid_auction_bids')
export class BidAuctionBid {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'player_id', type: 'varchar', length: 50 })
  playerId: string;

  @Column({ name: 'team_id', type: 'integer' })
  teamId: number;

  @Column({ type: 'integer' })
  amount: number;

  @Column({ name: 'created_at', type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
  createdAt: Date;
}
