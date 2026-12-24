import { Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Entity('bid_auction_players')
@Unique('UQ_bid_auction_player_id', ['playerId'])
export class BidAuctionPlayer {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'player_id', type: 'varchar', length: 50 })
  playerId: string;

  @Column({ type: 'varchar', length: 16, default: 'AVAILABLE' })
  status: string;

  @Column({ type: 'varchar', length: 16, default: 'STANDARD' })
  category: string;

  @Column({ name: 'purchase_price', type: 'integer', nullable: true })
  purchasePrice: number | null;

  @Column({ name: 'team_id', type: 'integer', nullable: true })
  teamId: number | null;

  @Column({ name: 'auction_order', type: 'integer', nullable: true })
  auctionOrder: number | null;
}
